/* ============================================================
   실시간 촬영 코치 — v0.6.0 (004)
   · 카메라 화면 위에 전신 프레임 · 각도 · 밝기 · 거리를 실시간으로 안내합니다.
   · 포즈 추정은 기기 안(MediaPipe Pose Landmarker, GPU→CPU)에서만 하고
     영상은 저장·전송하지 않습니다.
   · 포즈 엔진을 못 쓰는 기기에서는 프레임·밝기만 안내하는 기본 모드로 전환합니다.
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var A = CFG.analysis || {};
  var BASES = A.tasksVision || ["https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20"];
  var MODEL = A.modelUrl || "";

  var LM = {
    nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
    lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32
  };

  var root = null, video = null, canvas = null, ctx = null, box = null;
  var stream = null, raf = 0, lastTick = 0, lastLight = 0, light = 160;
  var engine = null, enginePromise = null, engineFailed = false;
  var facing = "user", running = false, pose = null;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function setChip(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.className = "lc-chip" + (cls ? " " + cls : "");
    if (el.dataset.txt === text) return;
    el.dataset.txt = text;
    el.innerHTML = "<i></i>" + text;
  }

  function build() {
    if ($("liveCoach")) return;
    root = document.createElement("div");
    root.className = "lc-overlay";
    root.id = "liveCoach";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "실시간 촬영 코치");
    root.innerHTML =
      '<div class="lc-top"><b>실시간 촬영 코치</b><span class="badge gray" id="lcMode">준비</span>' +
        '<button type="button" class="lc-x" id="lcClose">닫기</button></div>' +
      '<div class="lc-stage" id="lcStage">' +
        '<video id="lcVideo" playsinline muted autoplay></video>' +
        '<div class="lc-guidebox" id="lcBox"></div>' +
        '<canvas id="lcCanvas"></canvas>' +
      '</div>' +
      '<div class="lc-chips">' +
        '<span class="lc-chip" id="lcFrame"><i></i>전신 — 확인 중</span>' +
        '<span class="lc-chip" id="lcAngle"><i></i>각도 — 확인 중</span>' +
        '<span class="lc-chip" id="lcLight"><i></i>밝기 — 확인 중</span>' +
        '<span class="lc-chip" id="lcDist"><i></i>거리 — 확인 중</span>' +
      '</div>' +
      '<p class="lc-guide" id="lcGuide">카메라를 준비하는 중입니다.</p>' +
      '<p class="lc-note">영상은 기기 안에서만 보고 저장하지 않습니다. 정면 → 좌 45° → 측면 → 후면 순서로 천천히 돌며 확인하세요.</p>' +
      '<div class="lc-foot">' +
        '<button type="button" class="lc-ghost" id="lcFlip">전·후면</button>' +
        '<button type="button" class="lc-ghost" id="lcShot">사진으로</button>' +
        '<button type="button" class="lc-primary" id="lcStop">닫기</button>' +
      '</div>';
    document.body.appendChild(root);
    video = $("lcVideo");
    canvas = $("lcCanvas");
    ctx = canvas.getContext("2d");
    box = $("lcBox");
    $("lcClose").addEventListener("click", close);
    $("lcStop").addEventListener("click", close);
    $("lcFlip").addEventListener("click", function () {
      facing = facing === "user" ? "environment" : "user";
      startStream();
    });
    $("lcShot").addEventListener("click", function () {
      close();
      var input = $("mediaInput");
      if (input) { try { input.click(); } catch (e) { console.warn("[livecam] 선택 기능 실패", e && e.message); } }
    });
    document.addEventListener("keydown", onKey, true);
  }

  function onKey(e) {
    if (e.key === "Escape" && root && !root.hidden) close();
  }

  function startStream() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setChip("lcFrame", "카메라를 열 수 없습니다", "bad");
      var g = $("lcGuide");
      if (g) g.textContent = "이 브라우저에서는 카메라를 열 수 없습니다. [사진으로] 버튼으로 촬영한 사진을 올려 주세요.";
      return;
    }
    stopStream();
    var constraints = {
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 720 }, height: { ideal: 1280 } }
    };
    navigator.mediaDevices.getUserMedia(constraints).then(function (s) {
      stream = s;
      video.srcObject = s;
      video.style.transform = facing === "user" ? "scaleX(-1)" : "none";
      var stage = $("lcStage");
      if (stage) stage.classList.toggle("mirror-off", facing !== "user");
      var play = video.play ? video.play() : null;
      if (play && play.catch) play.catch(function (err) {
        /* 자동재생이 막혀도 다음 탭/터치에서 이어집니다 — 조용히 넘기지 않고 한 줄 남깁니다. */
        console.warn("[livecam] 카메라 자동재생 대기", err && err.name);
      });
      running = true;
      loadEngine();
      loop(performance.now());
    }).catch(function (err) {
      var g = $("lcGuide");
      if (g) g.textContent = "카메라 권한이 필요합니다. 브라우저 주소창의 카메라 허용을 켜고 다시 시도하거나, [사진으로] 촬영해 주세요.";
      setChip("lcFrame", "카메라 권한 필요", "bad");
      setChip("lcAngle", "각도 — 대기", "");
      setChip("lcLight", "밝기 — 대기", "");
      setChip("lcDist", "거리 — 대기", "");
    });
  }

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { console.warn("[livecam] 선택 기능 실패", e && e.message); } });
      stream = null;
    }
  }

  function loadEngine() {
    if (engine || enginePromise || engineFailed) return enginePromise;
    var i = 0;
    function tryBase() {
      if (i >= BASES.length) return Promise.reject(new Error("module_import_failed"));
      var base = BASES[i++];
      return import(base + "/vision_bundle.mjs")
        .then(function (mp) { return { mp: mp, base: base }; })
        .catch(tryBase);
    }
    enginePromise = tryBase().then(function (r) {
      return r.mp.FilesetResolver.forVisionTasks(r.base + "/wasm").then(function (fileset) {
        var opts = {
          baseOptions: { modelAssetPath: MODEL, delegate: "GPU" },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5
        };
        return r.mp.PoseLandmarker.createFromOptions(fileset, opts).then(function (lm) {
          return lm;
        }).catch(function () {
          opts.baseOptions.delegate = "CPU";
          return r.mp.PoseLandmarker.createFromOptions(fileset, opts);
        });
      });
    }).then(function (lm) {
      engine = lm;
      var mode = $("lcMode");
      if (mode) mode.textContent = "포즈 인식";
      return lm;
    }).catch(function () {
      engineFailed = true;
      var mode = $("lcMode");
      if (mode) mode.textContent = "기본 모드";
      var g = $("lcGuide");
      if (g) g.textContent = "이 기기에서는 포즈 인식을 쓰지 못해 프레임·밝기만 안내합니다. 전신이 보이게 서 주세요.";
      return null;
    });
    return enginePromise;
  }

  function mirrorX(x) { return facing === "user" ? 1 - x : x; }

  function drawPose(lms) {
    var stage = $("lcStage");
    if (!canvas || !ctx || !stage || !video) return;
    var r = stage.getBoundingClientRect();
    var w = Math.max(2, Math.round(r.width));
    var h = Math.max(2, Math.round(r.height));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.clearRect(0, 0, w, h);
    if (!lms) return;
    var vw = video.videoWidth || 720, vh = video.videoHeight || 1280;
    var scale = Math.max(w / vw, h / vh);          /* object-fit: cover */
    var offX = (w - vw * scale) / 2, offY = (h - vh * scale) / 2;
    function pt(i) {
      var p = lms[i];
      if (!p) return null;
      return { x: offX + mirrorX(p.x) * vw * scale, y: offY + p.y * vh * scale, v: p.visibility == null ? 1 : p.visibility };
    }
    var links = [[11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [11, 13], [13, 15], [12, 14], [14, 16], [27, 31], [28, 32]];
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(74,222,128,.85)";
    links.forEach(function (l) {
      var a = pt(l[0]), b = pt(l[1]);
      if (!a || !b || a.v < 0.35 || b.v < 0.35) return;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });
    ctx.fillStyle = "rgba(255,255,255,.95)";
    [0, 11, 12, 23, 24, 25, 26, 27, 28, 31, 32].forEach(function (i) {
      var p = pt(i);
      if (!p || p.v < 0.35) return;
      ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
    });
  }

  function measureLight() {
    if (!video || !video.videoWidth) return light;
    try {
      var c = document.createElement("canvas");
      c.width = 48; c.height = 64;
      var cx = c.getContext("2d");
      cx.drawImage(video, 0, 0, c.width, c.height);
      var d = cx.getImageData(0, 0, c.width, c.height).data;
      var sum = 0, n = 0;
      for (var i = 0; i < d.length; i += 16) {
        sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        n++;
      }
      light = n ? sum / n : 160;
    } catch (e) { console.warn("[livecam] 선택 기능 실패", e && e.message); }
    return light;
  }

  function statusOf(lms) {
    var out = { frame: { t: "전신 — 확인 중", c: "" }, angle: { t: "각도 — 확인 중", c: "" }, dist: { t: "거리 — 확인 중", c: "" } };
    if (!lms) {
      out.frame = { t: "사람을 못 찾았어요", c: "bad" };
      out.angle = { t: "각도 — 사람이 보이게", c: "" };
      out.dist = { t: "거리 — 사람이 보이게", c: "" };
      return out;
    }
    var need = [0, 11, 12, 23, 24, 25, 26, 27, 28, 31, 32];
    var inFrame = true;
    need.forEach(function (i) {
      var p = lms[i];
      if (!p || (p.visibility != null && p.visibility < 0.5)) inFrame = false;
      else if (p.x < 0.015 || p.x > 0.985 || p.y < 0.015 || p.y > 0.985) inFrame = false;
    });
    var nose = lms[0], lA = lms[27], rA = lms[28];
    var footY = Math.max(lA ? lA.y : 0, rA ? rA.y : 0);
    var headY = nose ? nose.y : 0.2;
    var cover = footY - headY;
    var lSh = lms[11], rSh = lms[12], lHip = lms[23], rHip = lms[24];
    var spanPx = 0, torsoPx = 0, ratio = 0;
    if (lSh && rSh && lHip && rHip) {
      var vw = video.videoWidth || 720, vh = video.videoHeight || 1280;
      spanPx = Math.abs(lSh.x - rSh.x) * vw;
      torsoPx = Math.abs(((lHip.y + rHip.y) / 2) - ((lSh.y + rSh.y) / 2)) * vh;
      ratio = torsoPx > 1 ? spanPx / torsoPx : 0;
    }
    var angleTxt = ratio > 0.65 ? "정면" : ratio < 0.40 ? "측면" : "45°";
    if (ratio === 0) angleTxt = "각도 — 확인 중";
    out.angle = { t: "각도 — " + angleTxt, c: angleTxt === "각도 — 확인 중" ? "" : "ok" };
    out.frame = inFrame ? { t: "전신 — 프레임 안", c: "ok" } : { t: "전신 — 프레임 밖", c: "bad" };
    if (cover < 0.55) out.dist = { t: "거리 — 멀어요", c: "warn" };
    else if (cover > 0.97 || footY > 0.985) out.dist = { t: "거리 — 발끝 잘림", c: "bad" };
    else out.dist = { t: "거리 — 좋아요", c: "ok" };
    out._ratio = ratio;
    out._cover = cover;
    out._inFrame = inFrame;
    return out;
  }

  function paint(st) {
    setChip("lcFrame", st.frame.t, st.frame.c);
    setChip("lcAngle", st.angle.t, st.angle.c);
    var lc = light < 55 ? "bad" : light > 215 ? "warn" : "ok";
    var lt = light < 55 ? "밝기 — 어두움" : light > 215 ? "밝기 — 너무 밝음" : "밝기 — 좋아요";
    setChip("lcLight", lt, lc);
    setChip("lcDist", st.dist.t, st.dist.c);
    if (box) box.className = "lc-guidebox" + (st._inFrame && st.dist.c === "ok" ? " ok" : (!st._inFrame ? " bad" : ""));

    var guide = $("lcGuide");
    if (!guide) return;
    var msg;
    if (!st._inFrame) msg = "전신이 화면에 다 들어오게 0.5~1m 뒤로 가 주세요. 머리 위 여백 10~15%, 발끝까지 보이게.";
    else if (light < 55) msg = "조명이 어두워요. 창가나 밝은 벽 앞으로 이동해 주세요.";
    else if (light > 215) msg = "빛이 너무 강해 실루엣이 날아갑니다. 역광을 피해 주세요.";
    else if (st.dist.c === "bad") msg = "발끝이 잘렸어요. 조금 뒤로 가거나 카메라 각도를 낮춰 주세요.";
    else if (st.dist.c === "warn") msg = "조금 더 가까이 — 인물이 화면 세로의 70~90%를 채우게 해 주세요.";
    else if (!engine) msg = "프레임과 밝기는 좋아요. 포즈 엔진을 준비하는 중입니다.";
    else if (st._ratio > 0.65) msg = "정면 좋아요 — 2초 정지. 다음은 몸을 45° 돌려 주세요.";
    else if (st._ratio < 0.40) msg = "측면 좋아요 — 2초 정지. 다음은 후면(180°)입니다.";
    else msg = "45° 좋아요 — 2초 정지. 정면 → 측면 순서로 천천히 이어 가세요.";
    guide.textContent = msg;
  }

  function loop(t) {
    if (!running || !root || root.hidden) return;
    raf = requestAnimationFrame(loop);
    if (t - lastTick < 120) return;
    lastTick = t;
    if (t - lastLight > 320) { lastLight = t; measureLight(); }

    if (engine && video && video.readyState >= 2) {
      try {
        var res = engine.detectForVideo(video, t);
        pose = res && res.landmarks && res.landmarks.length ? res.landmarks[0] : null;
      } catch (e) {
        pose = null;
      }
    }
    drawPose(pose);
    var st = statusOf(pose);
    if (engineFailed) {
      st.frame = { t: "전신 — 수동 확인", c: "warn" };
      st.angle = { t: "각도 — 정면 → 45° → 측면", c: "" };
      st.dist = { t: "거리 — 1.8~2.2m", c: "" };
    }
    paint(st);
  }

  function open() {
    build();
    root.hidden = false;
    document.body.style.overflow = "hidden";
    var mode = $("lcMode");
    if (mode) mode.textContent = engine ? "포즈 인식" : engineFailed ? "기본 모드" : "준비";
    setChip("lcFrame", "전신 — 확인 중", "");
    setChip("lcAngle", "각도 — 확인 중", "");
    setChip("lcLight", "밝기 — 확인 중", "");
    setChip("lcDist", "거리 — 확인 중", "");
    var g = $("lcGuide");
    if (g) g.textContent = "카메라를 준비하는 중입니다.";
    document.addEventListener("keydown", onKey, true);
    startStream();
  }

  function close() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    stopStream();
    if (video) video.srcObject = null;
    if (root) root.hidden = true;
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (ctx && canvas) { try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) { console.warn("[livecam] 선택 기능 실패", e && e.message); } }
  }

  window.LiveCoach = {
    open: open,
    close: close,
    isOpen: function () { return !!(root && !root.hidden); },
    state: function () { return { engine: !!engine, failed: engineFailed, light: light }; }
  };
})();
