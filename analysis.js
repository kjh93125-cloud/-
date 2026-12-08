/* ============================================================
   온디바이스 포즈 분석 — MediaPipe Pose Landmarker
   · 영상/사진은 브라우저 안에서만 처리하고 어디에도 보내지 않습니다.
   · 영상 → 프레임 샘플링 → 각도 판별(3신호 자기보정) → 5각도 선별
     → 품질 확인(±12°·가시성 0.6) → 비율 계측
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG;
  var A = CFG.analysis;

  var LM = {
    nose: 0, lEye: 2, rEye: 5, lEar: 7, rEar: 8,
    lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
    lHip: 23, rHip: 24, lKnee: 25, rKnee: 26,
    lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32
  };

  var engine = null;
  var loading = null;
  var engineMeta = { cdn: "", delegate: "", error: null };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function deg(r) { return (r * 180) / Math.PI; }
  function norm360(a) { return ((a % 360) + 360) % 360; }
  function pct(arr, p) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (x, y) { return x - y; });
    var i = clamp(Math.round((p / 100) * (s.length - 1)), 0, s.length - 1);
    return s[i];
  }

  /* ---------------- engine ---------------- */
  function importTasks() {
    var bases = A.tasksVision;
    var i = 0;
    function next() {
      if (i >= bases.length) return Promise.reject(new Error("module_import_failed"));
      var base = bases[i++];
      return import(base + "/vision_bundle.mjs").then(function (m) {
        engineMeta.cdn = base;
        return m;
      }).catch(next);
    }
    return next();
  }

  function load(onStage) {
    if (engine) return Promise.resolve(engine);
    if (loading) return loading;

    loading = importTasks().then(function (mp) {
      if (onStage) onStage("엔진 파일 준비");
      return mp.FilesetResolver.forVisionTasks(engineMeta.cdn + "/wasm").then(function (fileset) {
        var opts = {
          baseOptions: { modelAssetPath: A.modelUrl, delegate: "GPU" },
          runningMode: "IMAGE",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
          outputSegmentationMasks: true
        };
        return mp.PoseLandmarker.createFromOptions(fileset, opts).then(function (lm) {
          engineMeta.delegate = "GPU";
          return lm;
        }).catch(function () {
          opts.baseOptions.delegate = "CPU";
          return mp.PoseLandmarker.createFromOptions(fileset, opts).then(function (lm) {
            engineMeta.delegate = "CPU";
            return lm;
          });
        });
      }).then(function (lm) {
        engine = lm;
        return lm;
      });
    }).catch(function (e) {
      engineMeta.error = String(e && e.message || e);
      loading = null;
      throw e;
    });

    return loading;
  }

  /* ---------------- media helpers ---------------- */
  function once(el, ev, timeout) {
    return new Promise(function (resolve, reject) {
      var done = false;
      function fin(ok, err) {
        if (done) return; done = true;
        el.removeEventListener(ev, on); clearTimeout(t);
        ok ? resolve() : reject(err);
      }
      function on() { fin(true); }
      el.addEventListener(ev, on, { once: true });
      var t = setTimeout(function () { fin(false, new Error(ev + "_timeout")); }, timeout || 8000);
    });
  }

  function seek(video, t) {
    return new Promise(function (resolve) {
      var done = false;
      function fin() { if (done) return; done = true; video.removeEventListener("seeked", fin); resolve(); }
      video.addEventListener("seeked", fin);
      try { video.currentTime = t; } catch (e) { fin(); }
      setTimeout(fin, 1800);
    });
  }

  function makeCanvas(w, h) {
    var c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(w));
    c.height = Math.max(2, Math.round(h));
    return c;
  }

  function sharpenScore(canvas) {
    try {
      var w = 96, h = Math.max(2, Math.round((canvas.height / canvas.width) * 96));
      var c = makeCanvas(w, h);
      var g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(canvas, 0, 0, w, h);
      var d = g.getImageData(0, 0, w, h).data;
      var gray = new Float32Array(w * h);
      for (var i = 0; i < w * h; i++) {
        gray[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
      }
      var sum = 0, sum2 = 0, n = 0;
      for (var y = 1; y < h - 1; y++) {
        for (var x = 1; x < w - 1; x++) {
          var v = 4 * gray[y * w + x] - gray[(y - 1) * w + x] - gray[(y + 1) * w + x]
            - gray[y * w + x - 1] - gray[y * w + x + 1];
          sum += v; sum2 += v * v; n++;
        }
      }
      if (!n) return 0;
      var m = sum / n;
      return sum2 / n - m * m;
    } catch (e) { return 0; }
  }

  function thumb(canvas) {
    try {
      var w = 150, h = Math.max(2, Math.round((canvas.height / canvas.width) * w));
      var c = makeCanvas(w, h);
      c.getContext("2d").drawImage(canvas, 0, 0, w, h);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return ""; }
  }

  /* ---------------- mask measurement ---------------- */
  function rowRun(data, mw, mh, y, cx) {
    y = clamp(Math.round(y), 0, mh - 1);
    cx = clamp(Math.round(cx), 0, mw - 1);
    var base = y * mw;
    var start = -1;
    if (data[base + cx] > 0.5) start = cx;
    else {
      for (var d = 1; d < 60; d++) {
        if (cx - d >= 0 && data[base + cx - d] > 0.5) { start = cx - d; break; }
        if (cx + d < mw && data[base + cx + d] > 0.5) { start = cx + d; break; }
      }
    }
    if (start < 0) return null;
    var l = start, r = start;
    while (l > 0 && data[base + l - 1] > 0.5) l--;
    while (r < mw - 1 && data[base + r + 1] > 0.5) r++;
    return { w: r - l + 1, l: l, r: r };
  }

  function measureMask(mask, lm) {
    if (!mask || !mask.getAsFloat32Array) return null;
    var data, mw, mh;
    try { data = mask.getAsFloat32Array(); mw = mask.width; mh = mask.height; }
    catch (e) { return null; }
    if (!data || !mw || !mh) return null;

    var top = -1, bot = -1, left = mw, right = -1, count = 0;
    for (var y = 0; y < mh; y++) {
      var base = y * mw;
      for (var x = 0; x < mw; x++) {
        if (data[base + x] > 0.5) {
          count++;
          if (top < 0) top = y;
          bot = y;
          if (x < left) left = x;
          if (x > right) right = x;
        }
      }
    }
    if (count < 100 || bot <= top) return null;

    var W = mw, H = mh;
    function px(k) { return { x: lm[k].x * W, y: lm[k].y * H }; }
    var lsh = px(LM.lSh), rsh = px(LM.rSh), lhp = px(LM.lHip), rhp = px(LM.rHip);
    var shoulderY = (lsh.y + rsh.y) / 2;
    var hipY = (lhp.y + rhp.y) / 2;
    var kneeY = (px(LM.lKnee).y + px(LM.rKnee).y) / 2;
    var cx = (lhp.x + rhp.x) / 2;
    if (shoulderY >= hipY - 4 || hipY >= kneeY - 4) return null;

    var pxH = bot - top + 1;
    var shoulderSpan = Math.abs(rsh.x - lsh.x);
    var hipJointSpan = Math.abs(rhp.x - lhp.x);

    var waist = null, spanY = hipY - shoulderY;
    for (var yy = Math.round(shoulderY + 0.95 * spanY); yy > shoulderY + 0.45 * spanY; yy -= 2) {
      var rr = rowRun(data, mw, mh, yy, cx);
      if (rr && (waist === null || rr.w < waist.w)) waist = { w: rr.w, y: yy };
    }
    var chest = null;
    for (var yc = Math.round(shoulderY + 0.20 * spanY); yc <= shoulderY + 0.40 * spanY; yc += 2) {
      var rc = rowRun(data, mw, mh, yc, cx);
      if (rc && (chest === null || rc.w > chest.w)) chest = { w: rc.w, y: yc };
    }
    var hip = null;
    for (var yh = Math.round(hipY); yh < kneeY; yh += 2) {
      var rh = rowRun(data, mw, mh, yh, cx);
      if (rh && (hip === null || rh.w > hip.w)) hip = { w: rh.w, y: yh };
    }
    var thigh = null;
    if (hip) {
      var rt = rowRun(data, mw, mh, (hip.y + kneeY) / 2, cx);
      thigh = rt ? rt.w : null;
    }
    if (!waist || !hip) return null;

    var aspect = W / H;
    function tilt(a, b) {
      return deg(Math.atan2((b.y - a.y) * (1 / H), (b.x - a.x) * (1 / W))) * 1;
    }
    var shTilt = tilt(lsh, rsh);
    while (shTilt > 90) shTilt -= 180;
    while (shTilt < -90) shTilt += 180;
    var hipTilt = tilt(lhp, rhp);
    while (hipTilt > 90) hipTilt -= 180;
    while (hipTilt < -90) hipTilt += 180;

    return {
      pxHeight: pxH,
      shoulderSpanPx: shoulderSpan,
      hipJointSpanPx: hipJointSpan,
      waistW: waist.w, waistY: waist.y,
      chestW: chest ? chest.w : null,
      hipW: hip.w, hipY: hip.y,
      thighW: thigh,
      shoulderY: shoulderY, hipJointY: hipY,
      shoulderFrac: shoulderSpan / pxH,
      waistFrac: waist.w / pxH,
      hipFrac: hip.w / pxH,
      legRatio: (bot - hipY) / pxH,
      swr: waist.w > 0 ? shoulderSpan / waist.w : null,
      shoulderHip: hipJointSpan > 0 ? shoulderSpan / hipJointSpan : null,
      torsoRatio: chest && chest.w ? chest.w / waist.w : null,
      shoulderTilt: shTilt,
      hipTilt: hipTilt,
      maskBox: { top: top, bot: bot, left: left, right: right, count: count, w: mw, h: mh }
    };
  }

  function cvaFrom(lm) {
    var vals = [];
    for (var i = 0; i < 2; i++) {
      var ear = i === 0 ? LM.lEar : LM.rEar;
      var sh = i === 0 ? LM.lSh : LM.rSh;
      var ve = lm[ear].visibility == null ? 1 : lm[ear].visibility;
      if (ve < 0.4) continue;
      var faceDir = (lm[LM.nose].x - lm[ear].x) >= 0 ? 1 : -1;
      var dx = (lm[sh].x - lm[ear].x) * faceDir;
      var dy = lm[sh].y - lm[ear].y;
      if (Math.abs(dx) < 1e-6) continue;
      vals.push(deg(Math.atan2(Math.abs(dy), Math.abs(dx))));
    }
    if (!vals.length) return null;
    return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
  }

  /* ---------------- frame collection ---------------- */
  function vis(lm, k) { return lm[k].visibility == null ? 1 : lm[k].visibility; }

  function frameStats(lm) {
    var span = Math.abs(lm[LM.rSh].x - lm[LM.lSh].x);
    var faceVis = (vis(lm, LM.nose) + vis(lm, LM.lEye) + vis(lm, LM.rEye) + vis(lm, LM.lEar) + vis(lm, LM.rEar)) / 5;
    var core = Math.min(vis(lm, LM.lSh), vis(lm, LM.rSh), vis(lm, LM.lHip), vis(lm, LM.rHip), vis(lm, LM.lAnk), vis(lm, LM.rAnk));
    return { span: span, faceVis: faceVis, coreVis: core };
  }

  function detectFrame(lm, canvas, idx) {
    var res = engine.detect(canvas);
    if (!res || !res.landmarks || !res.landmarks.length) return null;
    var pts = res.landmarks[0];
    var world = res.worldLandmarks && res.worldLandmarks[0] ? res.worldLandmarks[0] : null;
    var st = frameStats(pts);
    var dz = world ? (world[LM.rSh].z - world[LM.lSh].z) : 0;
    var m = null;
    if (res.segmentationMasks && res.segmentationMasks[0]) m = measureMask(res.segmentationMasks[0], pts);
    return {
      idx: idx,
      lm: pts,
      span: st.span,
      faceVis: st.faceVis,
      coreVis: st.coreVis,
      dz: dz,
      sharp: sharpenScore(canvas),
      m: m,
      cva: cvaFrom(pts),
      thumb: thumb(canvas)
    };
  }

  function analyzeVideo(file, hooks) {
    var hooksS = hooks || {};
    return load(hooksS.onStage).then(function () {
      return new Promise(function (resolve, reject) {
        var v = document.createElement("video");
        v.muted = true;
        v.playsInline = true;
        v.setAttribute("playsinline", "");
        v.preload = "auto";
        var url = URL.createObjectURL(file);
        var canvas = null, ctx = null, settled = false;

        /* iOS Safari 는 프레임·Blob 을 오래 붙들면 탭이 통째로 죽습니다.
           끝나는 즉시(성공·실패·취소 모두) 영상 소스·Blob URL·캔버스를 놓아 줍니다. */
        function release() {
          try { if (v) { v.removeAttribute("src"); v.srcObject = null; v.load(); } } catch (e) { console.warn("[analysis] 영상 해제 실패", e && e.message); }
          try { URL.revokeObjectURL(url); } catch (e) { console.warn("[analysis] Blob URL 해제 실패", e && e.message); }
          try { if (canvas) { canvas.width = 0; canvas.height = 0; } } catch (e) { console.warn("[analysis] 캔버스 해제 실패", e && e.message); }
          canvas = null; ctx = null;
        }
        function finish(err, value) {
          if (settled) return;
          settled = true;
          release();
          if (err) reject(err); else resolve(value);
        }

        v.src = url;

        once(v, "loadedmetadata", 10000).then(function () {
          var dur = isFinite(v.duration) ? v.duration : 0;
          if (dur < 0.4) return finish(new Error("video_too_short"));
          dur = Math.min(dur, A.maxVideoSeconds);
          var vw = v.videoWidth, vh = v.videoHeight;
          if (!vw || !vh) return finish(new Error("video_read_failed"));
          var scale = Math.min(1, A.frameMaxWidth / vw);
          canvas = makeCanvas(vw * scale, vh * scale);
          ctx = canvas.getContext("2d", { willReadFrequently: true });

          var step = Math.max(0.18, dur / A.maxFrames);
          var times = [];
          for (var t = 0.04; t < dur; t += step) times.push(t);

          /* 프레임은 한 장씩 처리하고, 남겨야 하는 수치만 담습니다.
             (MediaPipe 원본 좌표 배열 lm 은 finalize 가 쓰지 않으므로 즉시 버립니다) */
          var frames = [];
          var i = 0;
          function nextFrame() {
            /*@v070:abort*/ if (hooksS.cancelled && hooksS.cancelled()) return finish(new Error("aborted"));
            if (i >= times.length) return finish(null, frames);
            var t = times[i++];
            seek(v, t).then(function () {
              try {
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                var f = detectFrame(null, canvas, i);
                if (f) {
                  f.t = t;
                  delete f.lm;                 // 원본 관절 좌표는 여기서 해제
                  frames.push(f);
                }
              } catch (e) { console.warn("[analysis] 프레임 분석 실패", e && e.message); }
              if (hooksS.onFrame) hooksS.onFrame(i / times.length, frames.length);
              setTimeout(nextFrame, 0);
            }).catch(function (err) { finish(err || new Error("video_read_failed")); });
          }
          nextFrame();
        }).catch(function () { finish(new Error("video_read_failed")); });
      });
    }).then(function (frames) {
      try {
        return finalize(frames, { temporal: true, mode: "video" });
      } finally {
        /* finalize 뒤에는 프레임 배열을 붙들지 않습니다(참조 즉시 해제). */
        frames.length = 0;
      }
    });
  }

  function loadImage(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () { resolve({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image_read_failed")); };
      img.src = url;
    });
  }

  function analyzeImages(files, hooks) {
    var hooksS = hooks || {};
    return load(hooksS.onStage).then(function () {
      var list = Array.prototype.slice.call(files).filter(function (f) { return /^image\//.test(f.type); }).slice(0, 5);
      if (!list.length) return Promise.reject(new Error("no_image"));
      var frames = [];
      var chain = Promise.resolve();
      list.forEach(function (file, i) {
        chain = chain.then(function () {
          /*@v070:abort*/ if (hooksS.cancelled && hooksS.cancelled()) return Promise.reject(new Error("aborted"));
          return loadImage(file).then(function (o) {
            var scale = Math.min(1, A.frameMaxWidth / o.img.width);
            var canvas = makeCanvas(o.img.width * scale, o.img.height * scale);
            canvas.getContext("2d", { willReadFrequently: true }).drawImage(o.img, 0, 0, canvas.width, canvas.height);
            var f = detectFrame(null, canvas, i);
            if (f) { f.t = i; delete f.lm; frames.push(f); }
            URL.revokeObjectURL(o.url);
            canvas.width = 0; canvas.height = 0;   // 사진 한 장 처리 후 즉시 해제
            o.img = null;
            if (hooksS.onFrame) hooksS.onFrame((i + 1) / list.length, frames.length);
          }).catch(function (err) { console.warn("[analysis] 사진 한 장 건너뜀", err && err.message); });
        });
      });
      return chain.then(function () { return frames; });
    }).then(function (frames) {
      return finalize(frames, { temporal: false, mode: "photos" });
    });
  }

  /* ---------------- angle estimate & selection ---------------- */
  function angleOf(f, spanMax) {
    var a = deg(Math.acos(clamp(f.span / (spanMax || 1), 0, 1)));
    var front = f.faceVis >= 0.35;
    var leftNear = f.dz > 0;
    var th = front ? (leftNear ? a : -a) : (leftNear ? 180 - a : 180 + a);
    return norm360(th);
  }

  function smoothCircular(frames) {
    var ang = frames.map(function (f) { return f.angle; });
    if (frames.length < 3) return;
    var sm = [];
    for (var i = 0; i < ang.length; i++) {
      var lo = Math.max(0, i - 2), hi = Math.min(ang.length, i + 3);
      var sx = 0, sy = 0;
      for (var j = lo; j < hi; j++) { sx += Math.cos((ang[j] * Math.PI) / 180); sy += Math.sin((ang[j] * Math.PI) / 180); }
      sm.push(norm360(deg(Math.atan2(sy / (hi - lo), sx / (hi - lo)))));
    }
    frames.forEach(function (f, i) { f.angle = sm[i]; });
  }

  function angDiff(a, b) { return Math.abs(((a - b + 540) % 360) - 180); }

  function finalize(frames, opts) {
    opts = opts || {};
    if (!frames.length) throw new Error("no_pose");
    var spans = frames.map(function (f) { return f.span; }).filter(function (s) { return s > 0.005; });
    if (!spans.length) throw new Error("no_pose");
    var spanMax = pct(spans, 95);

    frames.forEach(function (f) { f.angle = angleOf(f, spanMax); });
    if (opts.temporal) smoothCircular(frames);

    var sharpCut = pct(frames.map(function (f) { return f.sharp; }), 25);
    var picked = [];
    A.targets.forEach(function (t) {
      var pool = frames.filter(function (f) { return f.sharp >= sharpCut && f.coreVis >= 0.3; });
      if (!pool.length) pool = frames;
      var best = null, bestErr = 1e9;
      pool.forEach(function (f) {
        var d = angDiff(f.angle, t.deg);
        var penalty = (f.coreVis < A.minCoreVis ? 8 : 0) + (f.m ? 0 : 3) + Math.abs(f.span - spanMax) * 40;
        var score = d + penalty;
        if (score < bestErr) { bestErr = score; best = f; }
      });
      var err = best ? angDiff(best.angle, t.deg) : 999;
      var ok = !!best && err <= A.gateDeg && best.coreVis >= A.minCoreVis && !!best.m;
      var why = "";
      var isPhotos = opts.mode === "photos";
      if (!ok && best) {
        if (err > A.gateDeg) why = isPhotos ? "이 각도 사진 없음(가장 가까운 오차 " + err.toFixed(0) + "°)" : "각도 오차 " + err.toFixed(0) + "° (허용 12°)";
        else if (best.coreVis < A.minCoreVis) why = "핵심 관절 가려짐";
        else if (!best.m) why = "전신·실루엣 부족";
      }
      picked.push({ key: t.key, label: t.label, deg: t.deg, frame: best, err: err, ok: ok, why: why });
    });

    var passed = picked.filter(function (p) { return p.ok; }).length;

    // 정면·후면 중 계측이 유효한 프레임
    var frontPick = picked.filter(function (p) { return p.key === "front" || p.key === "back"; })
      .sort(function (a, b) { return (a.ok === b.ok) ? a.err - b.err : (a.ok ? -1 : 1); });
    var fFrame = null;
    for (var i = 0; i < frontPick.length; i++) {
      if (frontPick[i].frame && frontPick[i].frame.m && frontPick[i].err <= 25) { fFrame = frontPick[i]; break; }
    }
    var side = picked.filter(function (p) { return p.key === "left90" && p.frame && p.err <= 25; })[0];
    var cva = side && side.frame.cva != null ? side.frame.cva : null;
    if (cva == null) {
      var anySide = picked.filter(function (p) { return (p.key === "left45" || p.key === "right45") && p.frame && p.frame.cva != null && p.err <= 25; })[0];
      if (anySide) cva = anySide.frame.cva;
    }

    var metrics = null;
    if (fFrame && fFrame.frame.m) {
      var m = fFrame.frame.m;
      metrics = {
        swr: m.swr,
        shoulderHip: m.shoulderHip,
        legRatio: m.legRatio,
        torsoRatio: m.torsoRatio,
        shoulderTilt: m.shoulderTilt,
        hipTilt: m.hipTilt,
        cva: cva,
        shoulderFrac: m.shoulderFrac,
        waistFrac: m.waistFrac,
        hipFrac: m.hipFrac,
        waistToThigh: m.thighW ? m.waistW / m.thighW : null
      };
    }

    var notes = [];
    if (metrics && metrics.waistToThigh && metrics.waistToThigh > 1.02) {
      notes.push("허리 폭이 허벅지 폭보다 크게 잡혔습니다. 팔을 몸에 붙인 채 찍었을 수 있어 다음 스캔에서는 팔을 10~15° 벌려 주세요.");
    }
    if (!metrics) notes.push("실루엣을 읽지 못해 이번 비율은 기본값으로 계산했습니다. 정면·후면이 포함되게 다시 찍으면 정확해집니다.");
    if (cva != null) notes.push("목 위치(귀–어깨) 지표는 추세 비교용입니다. 이번 값 " + cva.toFixed(0) + "°.");
    if (passed < 5) notes.push(opts.mode === "photos"
      ? "사진을 더 올리면 각도가 채워집니다(정면 · 좌 45° · 좌 90° · 후면 · 우 45°)."
      : "빠진 각도는 회전을 더 천천히 하거나, 정면·측면에서 2초 정지해 다시 찍으면 채워집니다.");

    return {
      mode: opts.mode || "video",
      picks: picked.map(function (p) {
        return {
          key: p.key, label: p.label, deg: p.deg, ok: p.ok,
          err: Math.round(p.err), why: p.why,
          thumb: p.frame ? p.frame.thumb : "",
          angle: p.frame ? p.frame.angle : null
        };
      }),
      gate: { passed: passed, total: 5, maxErr: Math.round(Math.max.apply(null, picked.map(function (p) { return Math.min(p.err, 180); }))) },
      metrics: metrics,
      reliability: passed >= 4 && metrics ? "보통" : "낮음",
      notes: notes,
      engine: "mediapipe"
    };
  }

  /* ---------------- demo / fallback ---------------- */
  function demoMetrics(p) {
    var h = p.height || 175, w = p.weight || 72;
    var bmi = w / Math.pow(h / 100, 2);
    var female = p.gender === "female";
    var swr = (female ? 1.44 : 1.62) - (bmi - 22) * (female ? 0.030 : 0.034);
    swr = Math.round(clamp(swr, 1.06, 1.95) * 100) / 100;
    var shoulderFrac = female ? 0.208 : 0.231;
    shoulderFrac *= 1 + (h - 175) * 0.0004;
    var hipFrac = (shoulderFrac / swr) * (female ? 1.15 : 1.07);
    var legRatio = clamp(0.50 + (h - 170) * 0.0006, 0.45, 0.55);
    return {
      swr: swr,
      shoulderHip: female ? 1.30 : 1.52,
      legRatio: Math.round(legRatio * 1000) / 1000,
      torsoRatio: 1.16,
      shoulderTilt: 1.2,
      hipTilt: 0.6,
      cva: female ? 46 : 48,
      shoulderFrac: Math.round(shoulderFrac * 1000) / 1000,
      waistFrac: Math.round((shoulderFrac / swr) * 1000) / 1000,
      hipFrac: Math.round(hipFrac * 1000) / 1000,
      waistToThigh: 0.94
    };
  }

  function demoFrames(p) {
    var m = demoMetrics(p);
    return A.targets.map(function (t) {
      var c = makeCanvas(150, 205);
      var g = c.getContext("2d");
      var grd = g.createLinearGradient(0, 0, 0, 205);
      grd.addColorStop(0, "#eef3f7"); grd.addColorStop(1, "#dfe7ee");
      g.fillStyle = grd; g.fillRect(0, 0, 150, 205);
      var sideFactor = Math.abs(Math.cos((t.deg * Math.PI) / 180));
      var sh = 46 * (0.26 + 0.74 * sideFactor);
      var wa = sh * (1 / m.swr) * (0.92 + 0.08 * sideFactor);
      g.fillStyle = "#9fb3c8";
      g.beginPath();
      g.arc(75, 30, 13, 0, Math.PI * 2); g.fill();
      g.beginPath();
      g.moveTo(75 - sh / 2, 55); g.lineTo(75 + sh / 2, 55);
      g.lineTo(75 + wa / 2, 115); g.lineTo(75 + wa / 2 + 5, 165);
      g.lineTo(75 - wa / 2 - 5, 165); g.lineTo(75 - wa / 2, 115);
      g.closePath(); g.fill();
      g.fillStyle = "rgba(15,118,110,.18)";
      g.fillRect(0, 0, 150, 205);
      return { thumb: c.toDataURL("image/jpeg", 0.7), angle: t.deg, ok: true };
    });
  }

  function demo(p) {
    var frames = demoFrames(p);
    return {
      mode: "demo",
      picks: frames.map(function (f, i) {
        return { key: A.targets[i].key, label: A.targets[i].label, deg: A.targets[i].deg, ok: true, err: 0, why: "", thumb: f.thumb, angle: f.angle };
      }),
      gate: { passed: 5, total: 5, maxErr: 0 },
      metrics: demoMetrics(p),
      reliability: "보통",
      notes: ["샘플 데모는 예시 프로필로 계산한 화면입니다. 내 몸의 측정값이 아닙니다."],
      engine: "demo"
    };
  }

  /* 사진 없이 자기 상태 1문항으로 만드는 예시 비율 (측정값 아님) */
  function selfReport(p, selfState) {
    var m = demoMetrics(p);
    var s = selfState || "normal";
    if (s === "lean") {
      m.swr = Math.round(clamp(m.swr + 0.07, 1.06, 1.95) * 100) / 100;
      m.shoulderHip = Math.round((m.shoulderHip + 0.03) * 100) / 100;
    } else if (s === "fat") {
      m.swr = Math.round(clamp(m.swr - 0.06, 1.06, 1.95) * 100) / 100;
      m.legRatio = Math.round((m.legRatio - 0.002) * 1000) / 1000;
    } else if (s === "muscle") {
      m.shoulderHip = Math.round((m.shoulderHip + 0.06) * 100) / 100;
      m.shoulderFrac = Math.round((m.shoulderFrac + 0.004) * 1000) / 1000;
    }
    m.waistFrac = Math.round((m.shoulderFrac / m.swr) * 1000) / 1000;

    var label = { lean: "마른 편", normal: "보통", fat: "살이 좀 붙은 편", muscle: "근육이 잡힌 편" }[s];
    return {
      mode: "skip",
      picks: A.targets.map(function (t) {
        return { key: t.key, label: t.label, deg: t.deg, ok: false, err: 0, why: "촬영 건너뜀", thumb: "", angle: null };
      }),
      gate: { passed: 0, total: 5, maxErr: 0 },
      metrics: m,
      reliability: "자기 기록",
      notes: [
        "촬영 없이 '지금 내 상태: " + label + "' 1문항으로 계산한 예시 비율입니다. 측정값이 아닙니다.",
        "원할 때 언제든 촬영을 추가하면 실제 비율로 바꿔 다시 볼 수 있습니다."
      ],
      selfState: s,
      engine: "self"
    };
  }

  function fallback(p, reason) {
    var d = demo(p);
    d.mode = "fallback";
    d.engine = "fallback";
    d.reliability = "낮음";
    d.gate = { passed: 0, total: 5, maxErr: 0 };
    d.picks = A.targets.map(function (t) {
      return { key: t.key, label: t.label, deg: t.deg, ok: false, err: 0, why: "엔진 미연결", thumb: "", angle: null };
    });
    d.notes = ["포즈 엔진을 불러오지 못해(" + reason + ") 화면을 체험할 수 있도록 간이 추정값으로 채웠습니다. 측정값이 아닙니다."];
    return d;
  }

  window.Analysis = {
    load: load,
    analyzeVideo: analyzeVideo,
    analyzeImages: analyzeImages,
    demo: demo,
    selfReport: selfReport,
    fallback: fallback,
    meta: function () { return engineMeta; }
  };
})();
