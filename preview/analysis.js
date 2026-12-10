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

  /* ============================================================
     측정 신뢰도 6종 (v0.9.2) — 기본값은 config.js analysis.* 에서 옵니다.
     #1 경계 접촉 프레이밍 게이트 / #2 각도별 중앙값 / #3 서브픽셀 마스크
     #4 분석 폭 1080·세로 촬영 / #5 미검출 시 비율 표시 금지 / #6 엔진 1회당 재생성
     ============================================================ */
  var SUB = { lo: 0.2, hi: 0.8 };
  if (A.subpixel) {
    if (A.subpixel.lo != null) SUB.lo = Math.max(0, Math.min(0.5, Number(A.subpixel.lo)));
    if (A.subpixel.hi != null) SUB.hi = Math.max(SUB.lo + 0.05, Math.min(1, Number(A.subpixel.hi)));
  }
  var EDGE_PX = A.edgeMarginPx != null ? A.edgeMarginPx : 1.0;
  var MEDIAN_MAX = Math.max(1, A.medianMaxFrames || 6);
  var FRAME_MAX = A.frameMaxWidth || 720;
  var lastDims = { w: 0, h: 0 };
  var dbgInfo = { fail: "", mask: null, lm: null };
  function lastCanvasDims() { return lastDims; }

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

  /* #6 엔진 정리 — 스캔 1회가 끝나면 GPU 컨텍스트를 놓습니다.
     한 페이지에서 5~8회 연속 돌리면 GPU 컨텍스트가 죽어 이후 검출이 모두 no_pose 로
     떨어지는 문제(1차 실험 실측)를 막기 위해 다음 스캔은 엔진을 새로 만듭니다. */
  function dispose() {
    try { if (engine && engine.close) engine.close(); } catch (e) { console.warn("[analysis] 엔진 정리 실패", e && e.message); }
    engine = null;
    loading = null;
    engineMeta.delegate = "";
    return true;
  }

  /* no_pose 한 번은 GPU 컨텍스트 사망일 수 있으니 엔진을 새로 만들어 1회만 재시도 */
  function withEngineRetry(fn) {
    return fn().catch(function (err) {
      var msg = String(err && err.message || err);
      if (msg !== "no_pose") throw err;
      dispose();
      return fn();
    });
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
  /* 마스크 값 0~1. 0.2 이상이면 실루엣으로 보고(0.2~0.8 가중 구간),
     0.5 교차점을 선형 보간해 반픽셀 단위의 폭을 얻습니다.
     → 하드 0.5 임계값과 같은 절대 기준을 유지한 채(스캔 이력과 이어짐)
       조건마다 경계가 1~2px 튀는 양자화 오차를 없앱니다. */
  function crossL(data, base, l) {
    var v = data[base + l], vo = l > 0 ? data[base + l - 1] : 0;
    if (l > 0 && v > vo) return (l - 1) + (0.5 - vo) / (v - vo);
    return l - 0.5;
  }
  function crossR(data, base, r, mw) {
    var v = data[base + r], vo = r < mw - 1 ? data[base + r + 1] : 0;
    if (r < mw - 1 && v > vo) return r + (v - 0.5) / (v - vo);
    return r + 0.5;
  }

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
    var w = crossR(data, base, r, mw) - crossL(data, base, l);
    return { w: w, l: l, r: r, wpx: r - l + 1 };
  }

  function measureMask(mask, lm) {
    if (!mask || !mask.getAsFloat32Array) { dbgInfo.fail = "no_mask"; return null; }
    var data, mw, mh;
    try { data = mask.getAsFloat32Array(); mw = mask.width; mh = mask.height; }
    catch (e) { dbgInfo.fail = "mask_read"; return null; }
    if (!data || !mw || !mh) { dbgInfo.fail = "mask_empty"; return null; }
    dbgInfo.fail = ""; dbgInfo.mask = { w: mw, h: mh };

    /* 존재 판정은 0.2(부드러운 헤일로 포함), 실루엣 기준선은 0.5,
       '단단히 닿음'은 0.8(0.2~0.8 가중 구간) — 경계 오탐을 줄입니다. */
    var LO = Math.max(0.05, Math.min(0.5, SUB.lo));
    var top = -1, bot = -1, left = mw, right = -1, count = 0;
    var rowMax = new Float32Array(mh);
    for (var y = 0; y < mh; y++) {
      var base = y * mw;
      var rmax = 0;
      for (var x = 0; x < mw; x++) {
        var v = data[base + x];
        if (v <= LO) continue;
        count++;
        if (v > rmax) rmax = v;
        if (top < 0) top = y;
        bot = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
      rowMax[y] = rmax;
    }
    if (count < 100 || bot <= top) { dbgInfo.fail = "mask_small:" + count; return null; }

    /* 실루엣이 실제로 서 있는 위·아래 행(가중치 0.5 이상)만 신장에 씁니다 */
    var topS = -1, botS = -1;
    for (var ry = top; ry <= bot; ry++) { if (rowMax[ry] >= 0.5) { if (topS < 0) topS = ry; botS = ry; } }
    if (topS < 0 || botS <= topS) { dbgInfo.fail = "mask_flat"; return null; }
    top = topS; bot = botS;

    /* 서브픽셀 신장 — 위·아래 0.5 교차점 보간(이전 값과 같은 절대 기준) */
    var tv = rowMax[top], tvp = top > 0 ? rowMax[top - 1] : 0;
    var yTop = (top > 0 && tv > tvp) ? (top - 1) + (0.5 - tvp) / (tv - tvp) : top - 0.5;
    var bv = rowMax[bot], bvn = bot < mh - 1 ? rowMax[bot + 1] : 0;
    var yBot = (bot < mh - 1 && bv > bvn) ? bot + (bv - 0.5) / (bv - bvn) : bot + 0.5;
    var pxH = yBot - yTop;

    /* 화면 경계 접촉(#1) — 경계 행/열에 실루엣(0.5 이상)이 닿았는가 */
    function borderMaxRow(yy) { var b = yy * mw, mx = 0; for (var xx = 0; xx < mw; xx++) { var q = data[b + xx]; if (q > mx) mx = q; } return mx; }
    function borderMaxCol(xx) { var mx = 0; for (var yy2 = 0; yy2 < mh; yy2++) { var q = data[yy2 * mw + xx]; if (q > mx) mx = q; } return mx; }
    var SOLID = Math.max(0.5, Math.min(1, SUB.hi));
    var eTop = top <= EDGE_PX && borderMaxRow(0) >= SOLID;
    var eBot = bot >= mh - 1 - EDGE_PX && borderMaxRow(mh - 1) >= SOLID;
    var eLeft = left <= EDGE_PX && borderMaxCol(0) >= SOLID;
    var eRight = right >= mw - 1 - EDGE_PX && borderMaxCol(mw - 1) >= SOLID;
    var edgeTouch = eTop || eBot || eLeft || eRight;

    var W = mw, H = mh;
    function px(k) { return { x: lm[k].x * W, y: lm[k].y * H }; }
    var lsh = px(LM.lSh), rsh = px(LM.rSh), lhp = px(LM.lHip), rhp = px(LM.rHip);
    var shoulderY = (lsh.y + rsh.y) / 2;
    var hipY = (lhp.y + rhp.y) / 2;
    var kneeY = (px(LM.lKnee).y + px(LM.rKnee).y) / 2;
    var cx = (lhp.x + rhp.x) / 2;
    if (shoulderY >= hipY - 4 || hipY >= kneeY - 4) { dbgInfo.fail = "torso_invalid"; return null; }

    var shoulderSpan = Math.abs(rsh.x - lsh.x);
    var hipJointSpan = Math.abs(rhp.x - lhp.x);

    /* 행 폭 배열 → 3행 중앙값. 단일 행의 최소/최대(잡음 고르기) 대신
       이웃 행까지의 중앙값으로 고른 뒤 극값을 잡습니다(#2 중앙값 계측). */
    function smooth3(arr, i) {
      var s3 = [];
      for (var k = i - 1; k <= i + 1; k++) if (k >= 0 && k < arr.length && arr[k] != null) s3.push(arr[k]);
      if (!s3.length) return null;
      s3.sort(function (a, b) { return a - b; });
      return s3.length % 2 ? s3[Math.floor(s3.length / 2)] : (s3[s3.length / 2 - 1] + s3[s3.length / 2]) / 2;
    }
    function bandWidths(y0, y1) {
      var arr = [];
      var ys = Math.round(y0), ye = Math.round(y1);
      for (var yy = ys; yy <= ye; yy++) {
        var rr = rowRun(data, mw, mh, yy, cx);
        arr.push(rr ? rr.w : null);
      }
      return arr;
    }
    var spanY = hipY - shoulderY;
    var waist = null;
    var waistArr = bandWidths(shoulderY + 0.45 * spanY, shoulderY + 0.95 * spanY);
    for (var wi = 0; wi < waistArr.length; wi++) {
      var ws = smooth3(waistArr, wi);
      if (ws != null && (waist === null || ws < waist.w)) waist = { w: ws, y: Math.round(shoulderY + 0.45 * spanY) + wi };
    }
    var chest = null;
    var chestArr = bandWidths(shoulderY + 0.20 * spanY, shoulderY + 0.40 * spanY);
    for (var ci = 0; ci < chestArr.length; ci++) {
      var cs = smooth3(chestArr, ci);
      if (cs != null && (chest === null || cs > chest.w)) chest = { w: cs, y: Math.round(shoulderY + 0.20 * spanY) + ci };
    }
    var hip = null;
    var hipArr = bandWidths(hipY, kneeY);
    for (var hi = 0; hi < hipArr.length; hi++) {
      var hs = smooth3(hipArr, hi);
      if (hs != null && (hip === null || hs > hip.w)) hip = { w: hs, y: Math.round(hipY) + hi };
    }
    var thigh = null;
    if (hip) {
      var tMid = Math.round((hip.y + kneeY) / 2);
      var tArr = [rowRun(data, mw, mh, tMid - 1, cx), rowRun(data, mw, mh, tMid, cx), rowRun(data, mw, mh, tMid + 1, cx)]
        .map(function (r) { return r ? r.w : null; });
      thigh = smooth3(tArr, 1);
    }
    if (!waist || !hip) { dbgInfo.fail = "no_waist_or_hip"; return null; }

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
      legRatio: (yBot - hipY) / pxH,
      swr: waist.w > 0 ? shoulderSpan / waist.w : null,
      shoulderHip: hipJointSpan > 0 ? shoulderSpan / hipJointSpan : null,
      torsoRatio: chest && chest.w ? chest.w / waist.w : null,
      shoulderTilt: shTilt,
      hipTilt: hipTilt,
      edge: { top: eTop, bottom: eBot, left: eLeft, right: eRight },
      edgeTouch: edgeTouch,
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
    /* 계측에 실제로 쓰는 몸통 관절(어깨·골반) 가시성 — 발목 가시성은 계측에 필요 없습니다 */
    var trunk = Math.min(vis(lm, LM.lSh), vis(lm, LM.rSh), vis(lm, LM.lHip), vis(lm, LM.rHip));
    return { span: span, faceVis: faceVis, coreVis: core, trunkVis: trunk };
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
      trunkVis: st.trunkVis,
      dz: dz,
      sharp: sharpenScore(canvas),
      m: m,
      cva: cvaFrom(pts),
      thumb: thumb(canvas)
    };
  }

  function analyzeVideo(file, hooks) {
    return withEngineRetry(function () { return analyzeVideoOnce(file, hooks); });
  }

  function analyzeVideoOnce(file, hooks) {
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
          var scale = Math.min(1, FRAME_MAX / vw, (A.frameMaxHeight || 1920) / vh);
          canvas = makeCanvas(vw * scale, vh * scale);
          ctx = canvas.getContext("2d", { willReadFrequently: true });
          lastDims = { w: canvas.width, h: canvas.height };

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
      var dims = lastCanvasDims();
      try {
        return finalize(frames, { temporal: true, mode: "video", frameW: dims.w, frameH: dims.h, qaFramingBypass: !!hooksS.qaFramingBypass });
      } finally {
        /* finalize 뒤에는 프레임 배열을 붙들지 않습니다(참조 즉시 해제). */
        frames.length = 0;
        dispose();   /* #6 — 다음 스캔은 새 엔진으로 시작 */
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
    return withEngineRetry(function () { return analyzeImagesOnce(files, hooks); });
  }

  function analyzeImagesOnce(files, hooks) {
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
            var scale = Math.min(1, FRAME_MAX / o.img.width, (A.frameMaxHeight || 1920) / o.img.height);
            var canvas = makeCanvas(o.img.width * scale, o.img.height * scale);
            lastDims = { w: canvas.width, h: canvas.height };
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
      var dims = lastCanvasDims();
      try {
        return finalize(frames, { temporal: false, mode: "photos", frameW: dims.w, frameH: dims.h, qaFramingBypass: !!hooksS.qaFramingBypass });
      } finally {
        dispose();   /* #6 — 다음 스캔은 새 엔진으로 시작 */
      }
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

  function median(arr) {
    var s = (arr || []).filter(function (x) { return typeof x === "number" && isFinite(x); }).sort(function (a, b) { return a - b; });
    if (!s.length) return null;
    var i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  }

  /* 사분위 범위/중앙값 — 스캔 1회 안에서 프레임이 얼마나 흔들렸는지 */
  function spreadPct(arr) {
    var s = (arr || []).filter(function (x) { return typeof x === "number" && isFinite(x); }).sort(function (a, b) { return a - b; });
    if (s.length < 2) return 0;
    var q1 = s[Math.floor((s.length - 1) * 0.25)];
    var q3 = s[Math.floor((s.length - 1) * 0.75)];
    var med = median(s);
    return med ? Math.abs((q3 - q1) / med) * 100 : 0;
  }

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
      /* #1 경계 접촉 프레임은 '이 각도 통과'로 세지 않습니다(pxH가 잘려 비율이 오염됨) */
      var edge = !!(best && best.m && best.m.edgeTouch);
      var ok = !!best && err <= A.gateDeg && best.coreVis >= A.minCoreVis && !!best.m && !edge;
      var why = "";
      var isPhotos = opts.mode === "photos";
      if (!ok && best) {
        if (err > A.gateDeg) why = isPhotos ? "이 각도 사진 없음(가장 가까운 오차 " + err.toFixed(0) + "°)" : "각도 오차 " + err.toFixed(0) + "° (허용 12°)";
        else if (best.coreVis < A.minCoreVis) why = "핵심 관절 가려짐";
        else if (!best.m) why = "전신·실루엣 부족";
        else if (edge) why = "머리·발끝이 화면 경계에 닿음";
      }
      picked.push({ key: t.key, label: t.label, deg: t.deg, frame: best, err: err, ok: ok, why: why, edge: edge });
    });

    var passed = picked.filter(function (p) { return p.ok; }).length;

    /* ---- 정면·후면 계측: 각도 게이트(±12°) 안의 프레임 전체의 중앙값(#2) ----
       QA 하네스만 qaFramingBypass 로 경계 접촉을 무시하고 계측 정밀도만 따로 봅니다. */
    var bypass = !!opts.qaFramingBypass;
    function measurable(f) {
      return !!f.m && (f.trunkVis == null ? true : f.trunkVis >= 0.5) && (bypass || !f.m.edgeTouch);
    }
    function nearDeg(f, d) { return angDiff(f.angle, d) <= A.gateDeg; }
    function fbErr(f) { return Math.min(angDiff(f.angle, 0), angDiff(f.angle, 180)); }
    var fbPool = frames.filter(function (f) { return nearDeg(f, 0) || nearDeg(f, 180); });
    var fbGood = fbPool.filter(measurable).sort(function (a, b) { return fbErr(a) - fbErr(b); }).slice(0, MEDIAN_MAX);

    var side = picked.filter(function (p) { return p.key === "left90" && p.frame && p.err <= 25; })[0];
    var cva = side && side.frame.cva != null ? side.frame.cva : null;
    if (cva == null) {
      var anySide = picked.filter(function (p) { return (p.key === "left45" || p.key === "right45") && p.frame && p.frame.cva != null && p.err <= 25; })[0];
      if (anySide) cva = anySide.frame.cva;
    }

    var metrics = null, measure = null;
    if (fbGood.length) {
      var ratios = fbGood.map(function (f) {
        var m = f.m;
        return {
          swr: m.swr, shoulderHip: m.shoulderHip, legRatio: m.legRatio, torsoRatio: m.torsoRatio,
          shoulderTilt: m.shoulderTilt, hipTilt: m.hipTilt,
          shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac,
          waistToThigh: m.thighW ? m.waistW / m.thighW : null
        };
      });
      metrics = {};
      ["swr", "shoulderHip", "legRatio", "torsoRatio", "shoulderTilt", "hipTilt", "shoulderFrac", "waistFrac", "hipFrac", "waistToThigh"].forEach(function (k) {
        metrics[k] = median(ratios.map(function (r) { return r[k]; }));
      });
      metrics.cva = cva;
      measure = {
        n: fbGood.length,
        fps: frames.length,
        maxAngleErr: Math.round(Math.max.apply(null, fbGood.map(fbErr))),
        pxHeight: Math.round(median(fbGood.map(function (f) { return f.m.pxHeight; })) || 0),
        edges: fbGood.reduce(function (acc, f) {
          var e = f.m.edge || {};
          acc.top = acc.top || !!e.top; acc.bottom = acc.bottom || !!e.bottom;
          acc.left = acc.left || !!e.left; acc.right = acc.right || !!e.right;
          return acc;
        }, { top: false, bottom: false, left: false, right: false }),
        edgeTouching: fbGood.filter(function (f) { return f.m.edgeTouch; }).length,
        bypass: bypass,
        spreadPct: {}
      };
      ["waistFrac", "hipFrac", "shoulderFrac", "legRatio", "torsoRatio", "swr"].forEach(function (k) {
        measure.spreadPct[k] = Math.round(spreadPct(ratios.map(function (r) { return r[k]; })) * 10) / 10;
      });
    }

    var notes = [];
    if (metrics && metrics.waistToThigh && metrics.waistToThigh > 1.02) {
      notes.push("허리 폭이 허벅지 폭보다 크게 잡혔습니다. 팔을 몸에 붙인 채 찍었을 수 있어 다음 스캔에서는 팔을 10~15° 벌려 주세요.");
    }
    /* #5 정면 미검출 시 비율을 채우지 않습니다 — 왜 안 나오는지, 무엇을 바꿀지 한 줄씩 */
    if (!metrics) {
      var edgeFrames = frames.filter(function (f) { return f.m && f.m.edgeTouch; }).length;
      var nearestFb = frames.length ? Math.round(Math.min.apply(null, frames.map(function (f) { return Math.min(angDiff(f.angle, 0), angDiff(f.angle, 180)); }))) : null;
      if (!frames.length) notes.push("사람을 찾지 못했습니다. 밝은 곳에서 전신이 화면 가운데 오게 다시 찍어 주세요.");
      else if (!fbPool.length) notes.push("정면·후면 각도를 잡지 못했습니다(가장 가까운 오차 " + nearestFb + "°, 허용 12°). 정면에서 2초 멈춘 뒤 천천히 돌아 다시 찍어 주세요.");
      else if (!fbPool.some(function (f) { return f.m; })) notes.push("몸통 관절(어깨·골반)이 가려져 이번 비율은 표시하지 않습니다. 팔을 몸에서 10~15° 벌리고 상체가 보이게 다시 찍어 주세요.");
      else if (edgeFrames && !bypass) notes.push("머리나 발끝이 화면 경계에 닿아 이번 비율은 표시하지 않습니다. 2m 거리에서 폰을 세로로 세우고 머리 위 여백 10~15%를 두고 다시 찍어 주세요.");
      else notes.push("전신 실루엣을 읽지 못해 이번 비율은 표시하지 않습니다. 몸에 붙는 옷으로 전신이 화면에 들어오게 다시 찍어 주세요.");
    }
    if (metrics && measure && measure.n > 1) {
      notes.push("같은 각도 프레임 " + measure.n + "개의 중앙값으로 계산했습니다(프레임 간 흔들림 허리 " + measure.spreadPct.waistFrac + "%).");
    }
    if (cva != null) notes.push("목 위치(귀–어깨) 지표는 추세 비교용입니다. 이번 값 " + cva.toFixed(0) + "°.");
    if (passed < 5) notes.push(opts.mode === "photos"
      ? "사진을 더 올리면 각도가 채워집니다(정면 · 좌 45° · 좌 90° · 후면 · 우 45°)."
      : "빠진 각도는 회전을 더 천천히 하거나, 정면·측면에서 2초 정지해 다시 찍으면 채워집니다.");

    return {
      mode: opts.mode || "video",
      picks: picked.map(function (p) {
        return {
          key: p.key, label: p.label, deg: p.deg, ok: p.ok,
          err: Math.round(p.err), why: p.why, edge: !!p.edge,
          thumb: p.frame ? p.frame.thumb : "",
          angle: p.frame ? p.frame.angle : null
        };
      }),
      gate: { passed: passed, total: 5, maxErr: Math.round(Math.max.apply(null, picked.map(function (p) { return Math.min(p.err, 180); }))) },
      metrics: metrics,
      metricsStatus: metrics ? "measured" : "not_detected",
      measure: measure,
      frame: opts.frameW ? { width: opts.frameW, height: opts.frameH, portrait: opts.frameH >= opts.frameW } : null,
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
    reset: dispose,
    analyzeVideo: analyzeVideo,
    analyzeImages: analyzeImages,
    demo: demo,
    selfReport: selfReport,
    fallback: fallback,
    meta: function () { return engineMeta; },
    dbg: function () { return dbgInfo; }
  };
})();
