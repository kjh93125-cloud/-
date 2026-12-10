/* ============================================================
   실시간 촬영 코치 — v0.9.0 (004 · 실시간 코치 완성)
   · 카메라 화면 위에 전신 프레임 · 각도 · 밝기 · 거리 · 수평을 실시간으로 안내합니다.
   · 정면 → 오른쪽 45° → 측면 90° → 후면 180° 4단계를 자동 판정하고,
     통과할 때마다 비프음 + 한국어 음성으로 다음 동작을 알려 줍니다.
   · 정면 통과 시 18초 회전 영상 녹화를 자동 시작하고, 후면 통과 또는 시간 종료 시 멈춥니다.
   · 녹화본은 메모리에만 두며, 「저장」을 눌러야 분석으로 넘어갑니다. 「삭제」는 즉시 폐기합니다.
   · 촬영 메타(4단계·밝기·전신·거리·길이)로 검증 게이트를 만들고,
     미달이면 분석을 시작하지 않고 「다시 찍기 / 사진 3장으로」를 띄웁니다.
   · 포즈 추정은 기기 안(MediaPipe Pose Landmarker, GPU→CPU)에서만 하고
     영상은 전송하지 않습니다. 포즈 엔진을 못 쓰는 기기에서는 사진 3장 흐름으로 안내합니다.
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var A = CFG.analysis || {};
  var LCC = CFG.liveCoach || {};
  var BASES = A.tasksVision || ["https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20"];
  var MODEL = A.modelUrl || "";

  function num(v, lo, hi, dft) {
    v = Number(v);
    if (!isFinite(v)) return dft;
    return Math.max(lo, Math.min(hi, v));
  }

  var REC_MS = num(LCC.recordMs, 8000, 20000, 18000);   /* 기본 18초 회전 영상 */
  var HOLD_MS = num(LCC.holdMs, 400, 4000, 1400);       /* 단계 유지 시간 */
  var MIN_SEC = 10;                                     /* 게이트: 최소 길이 */
  var GOOD_SEC = 15;                                    /* 신뢰도 '높음': 최소 길이 */

  /* 판정 임계값 — 정면/후면은 어깨너비비가 둘 다 커서 얼굴 가시성으로 가릅니다. */
  var LIM = { front: 0.72, midLo: 0.42, midHi: 0.78, side: 0.42, back: 0.72, faceOn: 0.5, faceOff: 0.4, earOff: 0.6 };

  var STAGES = [
    { key: "front", label: "정면", word: "정면", say: "정면 좋아요. 오른쪽 45도로 돌아 주세요.",
      hint: "정면을 봐 주세요. 발끝까지 화면에 들어오면 시작합니다.", short: "정면" },
    { key: "q45", label: "오른쪽 45°", word: "오른쪽 45°", say: "45도 좋아요. 옆모습까지 이어서 돌아 주세요.",
      hint: "오른쪽으로 45도만 돌고 잠깐 멈춰 주세요.", short: "45°" },
    { key: "side", label: "측면 90°", word: "측면 90°", say: "측면 좋아요. 이제 뒤로 돌아 주세요.",
      hint: "옆모습(90도)이 되게 더 돌아 주세요.", short: "측면" },
    { key: "back", label: "후면 180°", word: "후면 180°", say: "후면 좋아요. 촬영을 마칩니다.",
      hint: "뒤를 보여 주세요(180도).", short: "후면" }
  ];

  var LM = {
    nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16,
    lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32
  };

  var root = null, video = null, canvas = null, ctx = null, box = null;
  var stream = null, raf = 0, lastTick = 0, lastLight = 0, light = 160;
  var engine = null, enginePromise = null, engineFailed = false;
  var facing = "user", running = false, pose = null;

  var phase = "idle";                     /* idle | camera | recording | review */
  var stage = 0;
  var passed = [false, false, false, false];
  var stageAt = [0, 0, 0, 0];
  var holds = [0, 0, 0, 0];
  var refRatio = 0;

  var rec = null, chunks = [], recMime = "", recStart = 0, recTimer = 0;
  var recStopReason = "", recSupported = null, recError = "";
  var kept = null, meta = null;
  var spoken = [], beepCount = 0, actx = null;
  var tiltDeg = null, tiltOk = null;
  var tickTotal = 0, tickInFrame = 0, tickFeetCut = 0, lastSt = null;
  var maskEdge = null, maskTick = 0, tickEdge = 0, recW = 0, recH = 0;
  var narrowSince = 0, narrowShown = false;
  var specSince = 0, engineFailAt = 0, recWarn = "";

  /* 테스트 훅(프로덕션 동작에는 영향 없음) */
  var testPose = null, testLight = null, testHold = 0, testRec = 0, testForceEngineFail = false;
  var testPortrait = null, testEdge = false;

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]; }); }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function holdMs() { return testHold || HOLD_MS; }
  function recMs() { return testRec || REC_MS; }

  function setChip(id, text, cls) {
    var el = $(id);
    if (!el) return;
    el.className = "lc-chip" + (cls ? " " + cls : "");
    if (el.dataset.txt === text) return;
    el.dataset.txt = text;
    el.innerHTML = "<i></i>" + esc(text);
  }

  /* ============================================================
     화면 골격
     ============================================================ */
  function build() {
    if ($("liveCoach")) return;
    root = document.createElement("div");
    root.className = "lc-overlay";
    root.id = "liveCoach";
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "실시간 촬영 코치");
    root.innerHTML =
      '<div class="lc-top"><b>실시간 촬영 코치</b><span class="badge gray" id="lcMode">준비</span>' +
        '<button type="button" class="lc-x" id="lcClose">닫기</button></div>' +
      '<div class="lc-stage" id="lcStage">' +
        '<video id="lcVideo" playsinline muted autoplay></video>' +
        '<div class="lc-guidebox" id="lcBox"></div>' +
        '<div class="lc-level" id="lcLevel"><span>허리 높이 기준선</span></div>' +
        '<canvas id="lcCanvas"></canvas>' +
        '<div class="lc-word" id="lcWord"><b id="lcWordMain">정면</b><span id="lcWordSub">1 / 4</span></div>' +
        '<div class="lc-ring" id="lcRing" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
        '<div class="lc-rec" id="lcRec" hidden><b>● REC</b><span id="lcRecTxt">0.0초</span><em id="lcRecBar"><i></i></em></div>' +
        '<div class="lc-narrow" id="lcNarrow" hidden><b>전신이 한 화면에 안 들어옵니다</b>' +
          '<span>좁은 방이면 상·하체 분할 2회 촬영이 가장 정확합니다.</span>' +
          '<div><button type="button" class="lc-primary" id="lcNarrowGo">분할 촬영 안내</button>' +
          '<button type="button" class="lc-ghost" id="lcNarrowNo">계속</button></div></div>' +
      '</div>' +
      '<div class="lc-chips">' +
        '<span class="lc-chip" id="lcFrame"><i></i>전신 — 확인 중</span>' +
        '<span class="lc-chip" id="lcAngle"><i></i>각도 — 확인 중</span>' +
        '<span class="lc-chip" id="lcLight"><i></i>밝기 — 확인 중</span>' +
        '<span class="lc-chip" id="lcDist"><i></i>거리 — 확인 중</span>' +
        '<span class="lc-chip" id="lcTilt"><i></i>수평 — 확인 중</span>' +
      '</div>' +
      '<p class="lc-guide" id="lcGuide">카메라를 준비하는 중입니다.</p>' +
      '<p class="lc-note" id="lcPrivacy">영상은 기기 안에서만 분석하고 <b>전송하지 않습니다</b>. 저장은 「저장」을 누를 때만, 메모리에만 합니다. 촬영을 시작하면 이 안내에 동의한 것으로 봅니다.</p>' +
      '<div class="lc-foot">' +
        '<button type="button" class="lc-ghost" id="lcFlip">전·후면</button>' +
        '<button type="button" class="lc-ghost" id="lcShot">사진 3장으로</button>' +
        '<button type="button" class="lc-primary" id="lcStop">닫기</button>' +
      '</div>' +
      '<div class="lc-review" id="lcReview">' +
        '<div class="lc-rv-head"><b>촬영 결과</b><button type="button" class="lc-x" id="lcRvClose">닫기</button></div>' +
        '<video id="lcPlay" playsinline muted loop></video>' +
        '<ul class="lc-meta" id="lcMetaList"></ul>' +
        '<p class="lc-verdict" id="lcVerdict"></p>' +
        '<div class="lc-rv-foot" id="lcRvFoot"></div>' +
      '</div>';
    document.body.appendChild(root);
    video = $("lcVideo");
    canvas = $("lcCanvas");
    ctx = canvas.getContext("2d");
    box = $("lcBox");

    $("lcClose").addEventListener("click", close);
    $("lcStop").addEventListener("click", close);
    $("lcRvClose").addEventListener("click", close);
    $("lcFlip").addEventListener("click", function () {
      facing = facing === "user" ? "environment" : "user";
      restart();
    });
    $("lcShot").addEventListener("click", photosFlow);
    $("lcNarrowNo").addEventListener("click", function () {
      narrowShown = true;
      var n = $("lcNarrow"); if (n) n.hidden = true;
    });
    $("lcNarrowGo").addEventListener("click", function () {
      close();
      var card = $("splitCard");
      if (card) {
        try { card.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { console.warn("[livecam] 안내 이동 실패", e && e.message); }
      }
    });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("visibilitychange", onVisible);
  }

  function onKey(e) {
    if (e.key === "Escape" && root && !root.hidden) close();
  }

  function onVisible() {
    if (!root || root.hidden) return;
    if (document.hidden) return;
    /* 화면을 다녀오면 카메라가 멈춰 있는 경우가 있어 한 번 다시 확인합니다. */
    if (phase === "camera" && (!stream || !stream.active)) startStream();
  }

  /* ============================================================
     소리 — 비프(Web Audio) + 한국어 안내(speechSynthesis)
     iOS는 사용자 제스처 없이 소리를 내지 못하므로 여는 탭에서 한 번 깨웁니다.
     ============================================================ */
  function unlockAudio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !actx) actx = new AC();
      if (actx && actx.state === "suspended" && actx.resume) actx.resume().catch(function () { /* 무시 */ });
    } catch (e) { actx = null; console.warn("[livecam] 오디오 준비 실패", e && e.message); }
    try {
      if (window.speechSynthesis && !unlockAudio.done) {
        unlockAudio.done = true;
        window.speechSynthesis.getVoices();
      }
    } catch (e) { /* 음성 미지원 기기 — 라벨만 */ }
  }

  function beep() {
    beepCount++;
    if (actx && actx.state === "suspended" && actx.resume) { try { actx.resume(); } catch (e) { /* 무시 */ } }
    if (!actx) return;
    try {
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = 880;
      g.gain.value = 0.0001;
      o.connect(g); g.connect(actx.destination);
      var t = actx.currentTime;
      g.gain.linearRampToValueAtTime(0.14, t + 0.01);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.12);
      o.start(t); o.stop(t + 0.14);
    } catch (e) { console.warn("[livecam] 비프 실패", e && e.message); }
  }

  function speak(text) {
    if (!text) return;
    spoken.push(text);
    if (spoken.length > 20) spoken.shift();
    var ss = window.speechSynthesis;
    if (!ss || !window.SpeechSynthesisUtterance) return;
    try {
      ss.cancel();
      var u = new window.SpeechSynthesisUtterance(text);
      u.lang = "ko-KR"; u.rate = 1.05; u.pitch = 1;
      ss.speak(u);
    } catch (e) { console.warn("[livecam] 음성 안내 실패", e && e.message); }
  }

  /* ============================================================
     수평·기울기
     ============================================================ */
  function requestTilt() {
    if (tiltOk !== null) return;
    var DOE = window.DeviceOrientationEvent;
    if (!DOE) { applyTilt(null); return; }
    if (typeof DOE.requestPermission === "function") {
      try {
        DOE.requestPermission().then(function (res) {
          if (res === "granted") window.addEventListener("deviceorientation", onOrient, true);
          else applyTilt(null);
        }).catch(function () { applyTilt(null); });
      } catch (e) { applyTilt(null); }
      return;
    }
    window.addEventListener("deviceorientation", onOrient, true);
  }

  function onOrient(e) {
    var g = e && typeof e.gamma === "number" ? e.gamma : null;
    applyTilt(g);
  }

  function applyTilt(g) {
    if (g == null || !isFinite(g)) { tiltDeg = null; tiltOk = null; return; }
    tiltDeg = Math.round(g);
    tiltOk = Math.abs(tiltDeg) <= 4;
  }

  /* ============================================================
     카메라
     ============================================================ */
  function startStream() {
    closeReview();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setChip("lcFrame", "카메라를 열 수 없습니다", "bad");
      var g0 = $("lcGuide");
      if (g0) g0.textContent = "이 브라우저에서는 카메라를 열 수 없습니다. [사진 3장으로]를 눌러 촬영한 사진을 올려 주세요.";
      showPhotosOnly("카메라를 열 수 없습니다");
      return;
    }
    stopStream();
    var constraints = {
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 720 }, height: { ideal: 1280 } }
    };
    navigator.mediaDevices.getUserMedia(constraints).then(function (s) {
      var track = s.getVideoTracks ? s.getVideoTracks()[0] : null;
      if (!track || track.readyState !== "live") {
        try { s.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* 무시 */ }
        recWarn = "카메라가 켜지지 않았습니다. 다른 앱을 닫고 다시 시도하거나 [사진 3장으로] 진행해 주세요.";
        showPhotosOnly("카메라를 켜지 못했습니다");
        return;
      }
      stream = s;
      video.srcObject = s;
      video.style.transform = facing === "user" ? "scaleX(-1)" : "none";
      var stageEl = $("lcStage");
      if (stageEl) stageEl.classList.toggle("mirror-off", facing !== "user");
      var play = video.play ? video.play() : null;
      if (play && play.catch) play.catch(function (err) {
        /* 자동재생이 막혀도 다음 탭/터치에서 이어집니다 — 조용히 넘기지 않고 한 줄 남깁니다. */
        console.warn("[livecam] 카메라 자동재생 대기", err && err.name);
      });
      running = true;
      phase = "camera";
      loadEngine();
      loop(now());
    }).catch(function (err) {
      var g = $("lcGuide");
      var name = (err && err.name) || "";
      if (g) {
        g.textContent = name === "NotAllowedError" || name === "SecurityError"
          ? "카메라 권한이 필요합니다. 브라우저 주소창의 카메라 허용을 켜고 다시 시도하거나, [사진 3장으로] 촬영해 주세요."
          : "카메라를 열지 못했습니다(" + (name || "unknown") + "). 다른 앱에서 카메라를 쓰고 있으면 닫고 다시 시도하거나, [사진 3장으로] 촬영해 주세요.";
      }
      setChip("lcFrame", "카메라 권한 필요", "bad");
      setChip("lcAngle", "각도 — 대기", "");
      setChip("lcLight", "밝기 — 대기", "");
      setChip("lcDist", "거리 — 대기", "");
      showPhotosOnly("카메라 권한이 필요합니다");
    });
  }

  function stopStream() {
    if (stream) {
      stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { console.warn("[livecam] 트랙 정지 실패", e && e.message); } });
      stream = null;
    }
  }

  function showPhotosOnly(reason) {
    var f = $("lcRvFoot");
    if (!f) return;
    var g = $("lcGuide");
    if (g && reason) g.textContent = reason + " — [사진 3장으로]를 눌러 사진 흐름으로 진행해 주세요.";
  }

  function photosFlow() {
    close();
    var input = $("mediaInput");
    if (input) {
      try {
        input.setAttribute("accept", "image/*");
        input.click();
      } catch (e) { console.warn("[livecam] 사진 선택 실패", e && e.message); }
    }
  }

  /* ============================================================
     포즈 엔진
     ============================================================ */
  function loadEngine() {
    if (engine || enginePromise) return enginePromise;
    if (testForceEngineFail || engineFailed) { engineFailed = true; onEngineFail("forced"); return null; }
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
          minTrackingConfidence: 0.5,
          outputSegmentationMasks: true   /* #1 마스크 경계 접촉 판정용 */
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
      onEngineFail("load");
      return null;
    });
    return enginePromise;
  }

  function onEngineFail(why) {
    engineFailed = true;
    engineFailAt = now();
    var mode = $("lcMode");
    if (mode) mode.textContent = "기본 모드";
    var g = $("lcGuide");
    if (g) g.textContent = "이 기기에서는 포즈 인식을 쓰지 못해 4단계 자동 판정과 자동 녹화를 할 수 없습니다. [사진 3장으로] 진행해 주세요.";
    var foot = $("lcRvFoot");
    if (foot && phase === "camera") {
      foot.innerHTML = '<button type="button" class="lc-primary" id="lcPhotos2">사진 3장으로</button>' +
        '<button type="button" class="lc-ghost" id="lcKeep">프레임만 보기</button>';
      var p2 = $("lcPhotos2");
      if (p2) p2.addEventListener("click", photosFlow);
      var kp = $("lcKeep");
      if (kp) kp.addEventListener("click", function () { if (foot) foot.innerHTML = ""; });
    }
    console.warn("[livecam] 포즈 엔진 사용 불가", why);
  }

  /* 전·후면 전환·다시 찍기: 녹화 상태를 모두 초기화하고 카메라를 다시 엽니다. */
  function restart() {
    discard();
    resetStages();
    phase = "camera";
    if (!running || !stream) { startStream(); return; }
    startStream();
  }

  function resetStages() {
    stage = 0; passed = [false, false, false, false]; stageAt = [0, 0, 0, 0]; holds = [0, 0, 0, 0];
    refRatio = 0; tickTotal = 0; tickInFrame = 0; tickFeetCut = 0; lastSt = null;
    tickEdge = 0; maskEdge = null; recW = 0; recH = 0;
    narrowSince = 0; narrowShown = false; specSince = 0;
    var n = $("lcNarrow"); if (n) n.hidden = true;
    var rb = $("lcRing"); if (rb) rb.innerHTML = "<i></i><i></i><i></i><i></i>";
    paintStage();
  }

  /* ============================================================
     포즈 그리기
     ============================================================ */
  function mirrorX(x) { return facing === "user" ? 1 - x : x; }

  function drawPose(lms) {
    var stageEl = $("lcStage");
    if (!canvas || !ctx || !stageEl || !video) return;
    var r = stageEl.getBoundingClientRect();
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
    if (testLight != null) return testLight;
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
    } catch (e) { console.warn("[livecam] 밝기 측정 실패", e && e.message); }
    return light;
  }

  /* ============================================================
     각도·전신·거리 판정
     ============================================================ */
  /* #1 마스크가 화면 경계에 닿았는지 — 상·하·좌·우
     마스크가 실제 실루엣(0.5 이상)으로 경계까지 이어지면 머리·발끝이 잘린 것이므로
     인물의 세로 길이(pxH)가 실제 키보다 작아져 모든 비율이 같이 틀어집니다. */
  function maskEdgeOf(mask) {
    if (!mask || !mask.getAsFloat32Array) return null;
    var d, w, h;
    try { d = mask.getAsFloat32Array(); w = mask.width; h = mask.height; } catch (e) { return null; }
    if (!d || !w || !h) return null;
    var cnt = 0, top = h, bot = -1;
    for (var i = 0; i < d.length; i += 3) {
      if (d[i] > 0.5) { cnt++; var yy = (i / w) | 0; if (yy < top) top = yy; if (yy > bot) bot = yy; }
    }
    if (cnt < 120) return null;                 /* 사람 실루엣이 아니면 판단하지 않습니다 */
    var eT = false, eB = false, eL = false, eR = false, x, y2;
    for (x = 0; x < w; x++) { if (d[x] > 0.5) eT = true; if (d[(h - 1) * w + x] > 0.5) eB = true; }
    for (y2 = 0; y2 < h; y2++) { if (d[y2 * w] > 0.5) eL = true; if (d[y2 * w + w - 1] > 0.5) eR = true; }
    return { top: eT, bottom: eB, left: eL, right: eR, on: !!(eT || eB || eL || eR) };
  }

  /* #4 세로 촬영 강제 — 가로로 찍힌 영상은 비율이 아니라 거리만큼 정밀도가 떨어집니다 */
  function portraitOk() {
    if (testPortrait != null) return !!testPortrait;   /* 시험 훅이 방향 판정을 대신합니다 */
    if (testPose) return true;                          /* 합성 포즈 시험에서는 카메라 방향을 따지지 않음 */
    var w = recW || (video && video.videoWidth) || 0;
    var h = recH || (video && video.videoHeight) || 0;
    if (!w || !h) return true;
    return h >= w;
  }

  function statusOf(lms) {
    var out = {
      frame: { t: "전신 — 확인 중", c: "" }, angle: { t: "각도 — 확인 중", c: "" },
      dist: { t: "거리 — 확인 중", c: "" }, _hasPose: !!lms, _ratio: 0, _faceVisible: false, _inFrame: false
    };
    if (!lms) {
      out.frame = { t: "사람을 못 찾았어요", c: "bad" };
      out.angle = { t: "각도 — 사람이 보이게", c: "" };
      out.dist = { t: "거리 — 사람이 보이게", c: "" };
      return out;
    }
    var need = [11, 12, 23, 24, 25, 26, 27, 28, 31, 32];
    var inFrame = true;
    need.forEach(function (i) {
      var p = lms[i];
      if (!p || (p.visibility != null && p.visibility < 0.5)) inFrame = false;
      else if (p.x < 0.015 || p.x > 0.985 || p.y < 0.015 || p.y > 0.985) inFrame = false;
    });
    var nose = lms[LM.nose], lA = lms[LM.lAnk], rA = lms[LM.rAnk];
    var lSh0 = lms[LM.lSh], rSh0 = lms[LM.rSh];
    var noseVis0 = nose && nose.visibility != null ? nose.visibility : (nose ? 1 : 0);
    /* 후면(180°)에서는 코가 가려져 visibility가 낮다 — 머리 높이는 귀·어께로 대신 잡습니다. */
    var headY;
    if (nose && noseVis0 >= 0.4) headY = nose.y;
    else {
      var earY = Math.min(
        lms[LM.lEar] && lms[LM.lEar].visibility >= 0.3 ? lms[LM.lEar].y : 1,
        lms[LM.rEar] && lms[LM.rEar].visibility >= 0.3 ? lms[LM.rEar].y : 1
      );
      var shY = lSh0 && rSh0 ? Math.min(lSh0.y, rSh0.y) : 0.4;
      headY = earY < 1 ? earY : shY - 0.12;
    }
    var footY = Math.max(lA ? lA.y : 0, rA ? rA.y : 0);
    var cover = footY - headY;
    var lSh = lms[LM.lSh], rSh = lms[LM.rSh], lHip = lms[LM.lHip], rHip = lms[LM.rHip];
    var spanPx = 0, torsoPx = 0, ratio = 0;
    if (lSh && rSh && lHip && rHip) {
      var vw = video.videoWidth || 720, vh = video.videoHeight || 1280;
      spanPx = Math.abs(lSh.x - rSh.x) * vw;
      torsoPx = Math.abs(((lHip.y + rHip.y) / 2) - ((lSh.y + rSh.y) / 2)) * vh;
      ratio = torsoPx > 1 ? spanPx / torsoPx : 0;
    }
    var noseV = nose && nose.visibility != null ? nose.visibility : 1;
    var earV = Math.max(
      lms[LM.lEar] && lms[LM.lEar].visibility != null ? lms[LM.lEar].visibility : 1,
      lms[LM.rEar] && lms[LM.rEar].visibility != null ? lms[LM.rEar].visibility : 1
    );
    out._faceVisible = noseV >= LIM.faceOn;
    out._faceHidden = noseV < LIM.faceOff && earV < LIM.earOff;
    out._noseV = noseV;
    out._earMax = earV;
    out._ratio = ratio;
    out._cover = cover;
    out._inFrame = inFrame;
    var angleTxt = ratio > LIM.front ? "정면" : ratio < LIM.side ? "측면" : "45°";
    if (ratio === 0) angleTxt = "확인 중";
    out.angle = { t: "각도 — " + angleTxt, c: angleTxt === "확인 중" ? "" : "ok" };
    out.frame = inFrame ? { t: "전신 — 프레임 안", c: "ok" } : { t: "전신 — 프레임 밖", c: "bad" };
    out._edge = !!(testEdge || (maskEdge && maskEdge.on));
    if (out._edge && inFrame) out.frame = { t: "전신 — 경계 닿음", c: "bad" };
    if (!portraitOk()) out.frame = { t: "화면 — 가로(세로로 세워 주세요)", c: "bad" };
    if (cover < 0.55) out.dist = { t: "거리 — 멀어요", c: "warn" };
    else if (cover > 0.97 || footY > 0.985) out.dist = { t: "거리 — 발끝 잘림", c: "bad" };
    else out.dist = { t: "거리 — 좋아요", c: "ok" };
    return out;
  }

  /* ============================================================
     4단계 상태머신
     ============================================================ */
  function stageOk(i, st) {
    if (!st || !st._hasPose || !st._inFrame) return false;
    if (st._edge) return false;                 /* #1 경계 접촉 프레임은 단계 통과가 아닙니다 */
    if (!portraitOk()) return false;            /* #4 세로 촬영 강제 */
    var frac = refRatio > 0 ? st._ratio / refRatio : st._ratio / 0.9;
    if (i === 0) return st._ratio >= LIM.front && st._faceVisible;
    if (i === 1) return frac >= LIM.midLo && frac <= LIM.midHi;
    if (i === 2) return frac < LIM.side;
    if (i === 3) return frac >= LIM.back && (st._noseV < LIM.faceOn || st._earMax < 0.45);
    return false;
  }

  function evalStage(st) {
    if (phase === "review") return;
    /* 기본 모드(엔진 실패)에서는 자동 판정·녹화를 하지 않습니다. 합성 포즈(시험 훅)만 예외. */
    if (engineFailed && !testPose) return;
    var i = stage;
    if (i > 3) return;
    if (stageOk(i, st)) {
      if (!holds[i]) holds[i] = now();
      else if (now() - holds[i] >= holdMs()) passStage(i, st);
    } else {
      holds[i] = 0;
    }
  }

  function passStage(i, st) {
    passed[i] = true;
    stageAt[i] = Math.round(now());
    holds[i] = 0;
    if (i === 0) {
      refRatio = st._ratio;
      startRec();                        /* 정면 통과 → 녹화 시작 */
    }
    beep();
    speak(STAGES[i].say);
    if (i < 3) { stage = i + 1; }
    else {
      stage = 4;
      setTimeout(function () { if (phase === "recording") stopRec("complete"); }, 600);
    }
    paintStage();
  }

  function paintStage() {
    var w = $("lcWordMain"), sub = $("lcWordSub"), ring = $("lcRing");
    if (w) w.textContent = stage > 3 ? "완료" : STAGES[stage].word;
    if (sub) sub.textContent = stage > 3 ? "4 / 4" : (stage + 1) + " / 4";
    if (ring) {
      var cells = ring.querySelectorAll("i");
      for (var i = 0; i < cells.length; i++) {
        cells[i].className = passed[i] ? "done" : (i === stage ? "now" : "");
      }
    }
    var rl = $("lcRec");
    if (rl) rl.hidden = phase !== "recording";
  }

  /* ============================================================
     녹화 — MediaRecorder, 메모리에만
     ============================================================ */
  function pickMime() {
    if (!window.MediaRecorder || !window.MediaRecorder.isTypeSupported) return "";
    var list = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm"
    ];
    for (var i = 0; i < list.length; i++) {
      try { if (window.MediaRecorder.isTypeSupported(list[i])) return list[i]; } catch (e) { /* 다음 후보 */ }
    }
    return "";
  }

  function startRec() {
    if (rec || phase === "review") return;
    recW = video ? video.videoWidth || 0 : 0;
    recH = video ? video.videoHeight || 0 : 0;
    if (!window.MediaRecorder || !stream) { recSupported = false; recError = "unsupported"; onRecFail(); return; }
    recMime = pickMime();
    try {
      rec = recMime ? new window.MediaRecorder(stream, { mimeType: recMime, videoBitsPerSecond: 2200000 }) : new window.MediaRecorder(stream);
    } catch (e) {
      rec = null; recSupported = false; recError = (e && e.name) || "ctor"; onRecFail(); return;
    }
    chunks = [];
    recStopReason = "";
    rec.ondataavailable = function (e) { if (e && e.data && e.data.size) chunks.push(e.data); };
    rec.onerror = function (e) { recError = (e && e.error && e.error.name) || "error"; console.warn("[livecam] 녹화 오류", recError); };
    rec.onstop = onRecStop;
    try { rec.start(1000); } catch (e) {
      rec = null; recSupported = false; recError = (e && e.name) || "start"; onRecFail(); return;
    }
    recSupported = true;
    recStart = now();
    phase = "recording";
    var rl = $("lcRec");
    if (rl) rl.hidden = false;
    paintRec();
    if (recTimer) clearInterval(recTimer);
    recTimer = setInterval(function () {
      if (phase !== "recording") { clearInterval(recTimer); recTimer = 0; return; }
      paintRec();
      if (now() - recStart >= recMs()) stopRec("timeout");
    }, 200);
  }

  function paintRec() {
    var el = $("lcRecTxt"), bar = $("lcRecBar");
    var el2 = el;
    if (!el2) return;
    var sec = (now() - recStart) / 1000;
    var left = Math.max(0, recMs() / 1000 - sec);
    el2.textContent = r1(sec) + "초 · " + r1(left) + "초 남음";
    if (bar) {
      var pct = clamp(sec * 1000 / recMs(), 0, 1) * 100;
      var inner = bar.querySelector("i");
      if (inner) inner.style.width = pct.toFixed(1) + "%";
    }
  }

  function stopRec(reason) {
    recStopReason = reason || "manual";
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    if (!rec || rec.state === "inactive") {
      /* 녹화가 시작되지 않았으면 바로 검토(게이트 차단)로 넘깁니다. */
      if (phase === "recording") buildReview(null);
      return;
    }
    try { rec.stop(); } catch (e) { console.warn("[livecam] 녹화 정지 실패", e && e.message); rec = null; buildReview(null); }
  }

  function onRecStop() {
    var seconds = Math.min((now() - recStart) / 1000, recMs() / 1000);
    var blob = null;
    try {
      if (chunks.length) blob = new Blob(chunks, { type: recMime || (chunks[0] && chunks[0].type) || "video/webm" });
    } catch (e) { console.warn("[livecam] 녹화본 생성 실패", e && e.message); }
    rec = null;
    chunks = [];
    stopStream();                       /* 검토 중에는 카메라를 끕니다 */
    phase = "review";
    buildReview(blob, seconds);
  }

  function onRecFail() {
    recWarn = "이 기기에서는 영상 녹화를 쓸 수 없습니다(" + (recError || "unsupported") + "). [사진 3장으로] 진행해 주세요.";
    var g = $("lcGuide");
    if (g) g.textContent = recWarn;
    var rl = $("lcRec");
    if (rl) rl.hidden = true;
    var foot = $("lcRvFoot");
    if (foot) {
      foot.innerHTML = '<button type="button" class="lc-primary" id="lcPhotos3">사진 3장으로</button>' +
        '<button type="button" class="lc-ghost" id="lcKeep2">프레임만 보기</button>';
      var p = $("lcPhotos3"); if (p) p.addEventListener("click", photosFlow);
      var k = $("lcKeep2"); if (k) k.addEventListener("click", function () { foot.innerHTML = ""; });
    }
    if (phase === "recording") { phase = "camera"; paintStage(); }
  }

  /* ============================================================
     촬영 메타 · 검증 게이트 · 신뢰도
     ============================================================ */
  function countPassed() {
    var n = 0;
    for (var i = 0; i < 4; i++) if (passed[i]) n++;
    return n;
  }

  function buildMeta(blob, seconds, recReason) {
    var inFrameRatio = tickTotal ? tickInFrame / tickTotal : 0;
    var feetCutRatio = tickTotal ? tickFeetCut / tickTotal : 1;
    var edgeRatio = tickTotal ? tickEdge / tickTotal : 0;
    var pOk = portraitOk();
    var m = {
      app: "0.9.2",
      at: new Date().toISOString(),
      source: "livecoach",
      seconds: r1(seconds),
      startAt: stageAt[0] ? new Date().toISOString() : null,
      stages: STAGES.map(function (s, i) { return { key: s.key, label: s.label, ok: !!passed[i], at: stageAt[i] || null }; }),
      stagesPassed: countPassed(),
      fullBody: inFrameRatio >= 0.8,
      inFrameRatio: Math.round(inFrameRatio * 100) / 100,
      edgeTouchRatio: Math.round(edgeRatio * 100) / 100,
      framingOk: inFrameRatio >= 0.8 && edgeRatio < 0.2,
      portrait: pOk,
      camera: recW && recH ? recW + "x" + recH : null,
      distance: lastSt ? lastSt.dist.c : "bad",
      distanceOk: feetCutRatio < 0.2,
      light: Math.round(light),
      lightOk: light >= 55 && light <= 215,
      tilt: tiltDeg,
      tiltOk: tiltOk,
      engine: !!engine && !engineFailed,
      mode: engineFailed ? "basic" : "pose",
      mime: recMime || (blob && blob.type) || "",
      bytes: blob ? blob.size : 0,
      autoStopped: recReason === "timeout",
      stopReason: recReason || ""
    };
    var fails = [];
    if (m.stagesPassed < 4) {
      var miss = STAGES[m.stagesPassed] || STAGES[0];
      fails.push("각도 " + miss.short + " 미달");
    }
    if (!m.fullBody) fails.push("전신이 화면에 다 안 들어옴");
    if (m.edgeTouchRatio >= 0.2) fails.push("머리·발끝이 화면 경계에 닿음");
    if (m.portrait === false) fails.push("가로 화면 — 폰을 세로로");
    if (!m.lightOk) fails.push(m.light < 55 ? "밝기 어두움" : "밝기 너무 밝음");
    if (!m.distanceOk) fails.push("발끝 잘림");
    if (!(m.seconds >= MIN_SEC)) fails.push("길이 " + r1(m.seconds) + "초(10초 이상 필요)");
    if (!blob) fails.push("영상 없음");
    m.failReasons = fails;
    m.passed = fails.length === 0;
    var c = confidenceOf(m);
    m.confidence = c.level;
    m.confidenceReason = c.reason;
    return m;
  }

  function confidenceOf(m) {
    if (!m.passed) return { level: "낮음", reason: m.failReasons[0] || "촬영 조건 미달" };
    if (!m.engine) return { level: "보통", reason: "포즈 엔진 없이 촬영(기울기·거리는 참고)" };
    if (m.seconds >= GOOD_SEC && m.seconds <= 20 && m.tiltOk !== false) {
      return { level: "높음", reason: "4/4 각도 · " + r1(m.seconds) + "초 · 밝기 좋아요" };
    }
    if (m.seconds < GOOD_SEC) return { level: "보통", reason: "길이 " + r1(m.seconds) + "초(15초 이상 권장)" };
    return { level: "보통", reason: "폰 기울기 " + (m.tilt == null ? "확인 불가" : m.tilt + "°") };
  }

  /* ============================================================
     검토 패널
     ============================================================ */
  function buildReview(blob, seconds) {
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    var rv = $("lcReview");
    if (rv) rv.classList.add("on");
    var rl = $("lcRec");
    if (rl) rl.hidden = true;
    if (kept && kept.url) { try { URL.revokeObjectURL(kept.url); } catch (e) { /* 무시 */ } kept = null; }

    meta = buildMeta(blob, seconds || 0, recStopReason);
    if (blob && blob.size) {
      var url = URL.createObjectURL(blob);
      kept = { blob: blob, meta: meta, url: url };
    }

    var play = $("lcPlay");
    if (play) {
      if (kept) { play.src = kept.url; play.hidden = false; try { play.play().catch(function () { /* 사용자 탭 대기 */ }); } catch (e) { /* 무시 */ } }
      else { play.removeAttribute("src"); play.hidden = true; }
    }

    var list = $("lcMetaList");
    if (list) {
      var rows = [
        ["각도 4단계", meta.stagesPassed + " / 4", meta.stagesPassed === 4],
        ["전신 포함", meta.fullBody ? "포함" : Math.round((meta.inFrameRatio || 0) * 100) + "% (미달)", meta.fullBody],
        ["경계 접촉", meta.edgeTouchRatio >= 0.2 ? Math.round(meta.edgeTouchRatio * 100) + "% (미달)" : "없음", meta.edgeTouchRatio < 0.2],
        ["화면 방향", meta.portrait === false ? "가로 — 세로로 촬영 필요" : "세로", meta.portrait !== false],
        ["밝기", meta.light + (meta.lightOk ? " · 좋아요" : meta.light < 55 ? " · 어두움" : " · 너무 밝음"), meta.lightOk],
        ["거리", meta.distanceOk ? "좋아요" : "발끝 잘림", meta.distanceOk],
        ["길이", meta.seconds + "초" + (meta.seconds >= MIN_SEC ? "" : " · 10초 미만"), meta.seconds >= MIN_SEC],
        ["기울기", meta.tiltOk == null ? "기기 미지원(기준선만)" : meta.tilt + "° " + (meta.tiltOk ? "수평" : "기울어짐"), meta.tiltOk !== false]
      ];
      list.innerHTML = rows.map(function (r) {
        return '<li class="' + (r[2] ? "ok" : "bad") + '"><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></li>';
      }).join("");
    }

    var vd = $("lcVerdict");
    if (vd) {
      vd.className = "lc-verdict " + (meta.passed ? "ok" : "bad");
      vd.innerHTML = meta.passed
        ? "✅ 촬영 조건 통과 · 촬영 신뢰도 <b>" + esc(meta.confidence) + "</b> — " + esc(meta.confidenceReason) +
          "<br><span class=\"tiny\">저장하면 기존 분석 흐름으로 이 영상만 분석합니다.</span>"
        : "⚠️ 분석하지 않습니다 — " + meta.failReasons.map(esc).join(" · ") +
          "<br><span class=\"tiny\">통과하지 못한 촬영은 정상 결과처럼 분석하지 않습니다.</span>";
    }

    var foot = $("lcRvFoot");
    if (foot) {
      if (meta.passed) {
        foot.innerHTML = '<button type="button" class="lc-primary" id="lcSave">이 영상 저장하고 분석</button>' +
          '<button type="button" class="lc-ghost" id="lcAgain">다시 찍기</button>' +
          '<button type="button" class="lc-ghost" id="lcDel">삭제</button>';
        $("lcSave").addEventListener("click", saveAndAnalyze);
      } else {
        foot.innerHTML = '<button type="button" class="lc-primary" id="lcAgain">다시 찍기</button>' +
          '<button type="button" class="lc-ghost" id="lcPhotos4">사진 3장으로</button>' +
          '<button type="button" class="lc-ghost" id="lcDel">삭제</button>';
        $("lcPhotos4").addEventListener("click", photosFlow);
      }
      $("lcAgain").addEventListener("click", function () {
        discard();
        resetStages();
        phase = "camera";
        closeReview();
        startStream();
      });
      var dl = $("lcDel");
      if (dl) dl.addEventListener("click", function () { discard(); resetStages(); phase = "camera"; closeReview(); startStream(); });
    }
    paintStage();
  }

  function closeReview() {
    var rv = $("lcReview");
    if (rv) rv.classList.remove("on");
    var play = $("lcPlay");
    if (play) { try { play.pause(); } catch (e) { /* 무시 */ } }
  }

  function discard() {
    if (kept && kept.url) { try { URL.revokeObjectURL(kept.url); } catch (e) { /* 무시 */ } }
    kept = null;
    meta = null;
    chunks = [];
    recStopReason = "";
    var play = $("lcPlay");
    if (play) { try { play.pause(); play.removeAttribute("src"); play.load(); } catch (e) { /* 무시 */ } play.hidden = true; }
    var list = $("lcMetaList"); if (list) list.innerHTML = "";
    var vd = $("lcVerdict"); if (vd) vd.innerHTML = "";
    var foot = $("lcRvFoot"); if (foot) foot.innerHTML = "";
  }

  function saveAndAnalyze() {
    if (!kept || !kept.blob || !meta || !meta.passed) {
      var vd = $("lcVerdict");
      if (vd) vd.innerHTML = "미달 촬영은 분석하지 않습니다. 다시 찍거나 사진 3장으로 진행해 주세요.";
      return;
    }
    var m = meta;
    m.saved = true;
    var ext = /mp4/.test(m.mime) ? "mp4" : "webm";
    var file = null;
    try {
      file = new File([kept.blob], "livecoach." + ext, { type: m.mime || kept.blob.type || "video/webm" });
    } catch (e) {
      console.warn("[livecam] File 생성 실패", e && e.message);
      vdFallback();
      return;
    }
    var ok = false;
    if (window.BS && window.BS.runLiveCapture) {
      try { ok = window.BS.runLiveCapture(file, m); } catch (e) { console.warn("[livecam] 분석 전달 실패", e && e.message); ok = false; }
    }
    if (!ok) { vdFallback(); return; }
    close();
  }

  function vdFallback() {
    var vd = $("lcVerdict");
    if (vd) vd.innerHTML = "분석 화면으로 넘기지 못했습니다. [다시 찍기] 또는 [사진 3장으로]로 진행해 주세요.";
    var foot = $("lcRvFoot");
    if (foot) {
      foot.innerHTML = '<button type="button" class="lc-ghost" id="lcPhotos5">사진 3장으로</button>';
      var p = $("lcPhotos5"); if (p) p.addEventListener("click", photosFlow);
    }
  }

  /* ============================================================
     화면 갱신
     ============================================================ */
  function paint(st) {
    if (engineFailed) {
      st.frame = { t: "전신 — 수동 확인", c: "warn" };
      st.angle = { t: "각도 — 사진 3장으로", c: "" };
      st.dist = { t: "거리 — 1.8~2.2m", c: "" };
    }
    setChip("lcFrame", st.frame.t, st.frame.c);
    setChip("lcAngle", st.angle.t, st.angle.c);
    var lc = light < 55 ? "bad" : light > 215 ? "warn" : "ok";
    var lt = light < 55 ? "밝기 — 어두움" : light > 215 ? "밝기 — 너무 밝음" : "밝기 — 좋아요";
    setChip("lcLight", lt, lc);
    setChip("lcDist", st.dist.t, st.dist.c);
    if (tiltOk == null) setChip("lcTilt", "수평 — 기준선만", "");
    else setChip("lcTilt", "수평 — " + (tiltOk ? "좋아요" : "기울기 " + tiltDeg + "°"), tiltOk ? "ok" : "warn");
    if (box) box.className = "lc-guidebox" + (st._inFrame && st.dist.c === "ok" ? " ok" : (!st._inFrame ? " bad" : ""));

    var guide = $("lcGuide");
    if (!guide) return;
    var msg;
    if (phase === "review") msg = "촬영 결과를 확인해 주세요.";
    else if (engineFailed) msg = "포즈 인식을 쓰지 못합니다. [사진 3장으로] 진행해 주세요.";
    else if (!st._hasPose) msg = "사람을 찾는 중입니다. 한 걸음 뒤로 서서 전신이 보이게 해 주세요.";
    else if (!portraitOk()) msg = "폰을 세로로 세워 주세요. 가로 화면은 인물이 작게 잡혀 비율 오차가 커집니다.";
    else if (st._edge) msg = "머리나 발끝이 화면 경계에 닿았습니다. 0.5~1m 뒤로 가서 여백을 두고 다시 서 주세요.";
    else if (!st._inFrame) msg = "전신이 화면에 다 들어오게 0.5~1m 뒤로 가 주세요. 머리 위 여백 10~15%, 발끝까지 보이게.";
    else if (light < 55) msg = "조명이 어두워요. 창가나 밝은 벽 앞으로 이동해 주세요.";
    else if (light > 215) msg = "빛이 너무 강해 실루엣이 날아갑니다. 역광을 피해 주세요.";
    else if (st.dist.c === "bad") msg = "발끝이 잘렸어요. 조금 뒤로 가거나 카메라 각도를 낮춰 주세요.";
    else if (st.dist.c === "warn") msg = "조금 더 가까이 — 인물이 화면 세로의 70~90%를 채우게 해 주세요.";
    else if (recWarn) msg = recWarn;
    else if (stage > 3) msg = "4단계를 모두 통과했습니다. 결과를 확인해 주세요.";
    else msg = STAGES[stage].hint;
    guide.textContent = msg;
  }

  function loop(t) {
    if (!running || !root || root.hidden) return;
    raf = requestAnimationFrame(loop);
    if (t - lastTick < 120) return;
    lastTick = t;
    if (t - lastLight > 320) { lastLight = t; measureLight(); }

    if (testPose) {
      pose = testPose;
      maskEdge = null;
    } else if (engine && video && video.readyState >= 2) {
      try {
        var res = engine.detectForVideo(video, t);
        pose = res && res.landmarks && res.landmarks.length ? res.landmarks[0] : null;
        /* #1 실루엣 마스크 경계는 3틱(약 0.36초)마다만 검사합니다 */
        if (++maskTick % 3 === 1 && res && res.segmentationMasks && res.segmentationMasks[0]) {
          var me = maskEdgeOf(res.segmentationMasks[0]);
          if (me) maskEdge = me;
        }
      } catch (e) {
        pose = null;
      }
    } else if (!engine && engineFailed) {
      pose = null;
    }
    var st = statusOf(pose);
    lastSt = st;
    /* 표본 누적 — 전신·발끝 비율을 게이트의 근거로 남깁니다. */
    if (phase === "camera" || phase === "recording") {
      tickTotal++;
      if (st._inFrame) tickInFrame++;
      if (st._edge) tickEdge++;
      if (st.dist.c === "bad") tickFeetCut++;
    }
    evalStage(st);
    checkNarrow(st);
    drawPose(pose);
    paint(st);
    if (phase === "recording") paintRec();
  }

  function checkNarrow(st) {
    var n = $("lcNarrow");
    if (!n || narrowShown || engineFailed) return;
    var bad = st._hasPose && !st._inFrame;
    if (!bad) { narrowSince = 0; if (!n.hidden && !narrowShown) n.hidden = true; return; }
    if (!narrowSince) narrowSince = now();
    if (now() - narrowSince > 6000) { n.hidden = false; }
  }

  /* ============================================================
     열기 / 닫기
     ============================================================ */
  function open(opts) {
    build();
    root.hidden = false;
    document.body.style.overflow = "hidden";
    discard();
    resetStages();
    phase = "camera";
    recWarn = "";
    var mode = $("lcMode");
    if (mode) mode.textContent = engine ? "포즈 인식" : engineFailed ? "기본 모드" : "준비";
    setChip("lcFrame", "전신 — 확인 중", "");
    setChip("lcAngle", "각도 — 확인 중", "");
    setChip("lcLight", "밝기 — 확인 중", "");
    setChip("lcDist", "거리 — 확인 중", "");
    setChip("lcTilt", "수평 — 확인 중", "");
    var g = $("lcGuide");
    if (g) g.textContent = "카메라를 준비하는 중입니다.";
    unlockAudio();
    requestTilt();
    speak("코치를 시작합니다. 정면을 봐 주세요.");
    startStream();
  }

  function close() {
    running = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (recTimer) { clearInterval(recTimer); recTimer = 0; }
    if (rec && rec.state !== "inactive") { try { rec.onstop = null; rec.stop(); } catch (e) { console.warn("[livecam] 녹화 정리 실패", e && e.message); } }
    rec = null; chunks = [];
    stopStream();
    /* #6 코치를 닫으면 포즈 엔진(GPU 컨텍스트)을 놓습니다 — 다시 열면 새로 만듭니다. */
    try { if (engine && engine.close) engine.close(); } catch (e) { console.warn("[livecam] 엔진 정리 실패", e && e.message); }
    engine = null;
    enginePromise = null;
    maskEdge = null;
    if (video) video.srcObject = null;
    discard();
    closeReview();
    phase = "idle";
    if (root) root.hidden = true;
    document.body.style.overflow = "";
    if (ctx && canvas) { try { ctx.clearRect(0, 0, canvas.width, canvas.height); } catch (e) { console.warn("[livecam] 캔버스 정리 실패", e && e.message); } }
  }

  /* ============================================================
     테스트 훅 — 합성 landmark로 실제 분류기·상태머신을 그대로 검증합니다.
     ============================================================ */
  function synth(yawDeg, opts) {
    opts = opts || {};
    var vw = (video && video.videoWidth) || 720, vh = (video && video.videoHeight) || 1280;
    var torso = 0.26;                                        /* 어깨→골반 세로 비율 */
    var base = opts.ratio != null ? opts.ratio : 0.9 * Math.abs(Math.cos((yawDeg || 0) * Math.PI / 180));
    var dx = clamp(base * torso * vh / vw, 0.02, 0.9);        /* 어깨 좌우 벌림(정규화 x) */
    var feetCut = !!opts.feetCut;
    var faceVisible = opts.faceVisible != null ? opts.faceVisible : Math.abs((yawDeg || 0)) < 100;
    var inFrame = opts.inFrame != null ? opts.inFrame : !feetCut;
    var lms = [];
    for (var i = 0; i < 33; i++) lms.push({ x: 0.5, y: 0.5, z: 0, visibility: inFrame ? 0.9 : 0.3 });
    function put(i, x, y, v) { lms[i] = { x: clamp(x, 0, 1), y: clamp(y, 0, 1), z: 0, visibility: v }; }
    var shY = 0.36, hipY = shY + torso, kneeY = 0.80, ankY = feetCut ? 0.995 : 0.94;
    put(11, 0.5 - dx / 2, shY, 0.95); put(12, 0.5 + dx / 2, shY, 0.95);
    put(23, 0.40, hipY, 0.95); put(24, 0.60, hipY, 0.95);
    put(25, 0.41, kneeY, 0.9); put(26, 0.59, kneeY, 0.9);
    put(27, 0.41, ankY, feetCut ? 0.35 : 0.9); put(28, 0.59, ankY, feetCut ? 0.35 : 0.9);
    put(29, 0.41, ankY + 0.005, feetCut ? 0.3 : 0.85); put(30, 0.59, ankY + 0.005, feetCut ? 0.3 : 0.85);
    put(31, 0.43, ankY + 0.01, feetCut ? 0.3 : 0.85); put(32, 0.61, ankY + 0.01, feetCut ? 0.3 : 0.85);
    put(13, 0.5 - dx / 2 - 0.02, 0.47, 0.9); put(14, 0.5 + dx / 2 + 0.02, 0.47, 0.9);
    put(15, 0.5 - dx / 2 - 0.03, 0.57, 0.85); put(16, 0.5 + dx / 2 + 0.03, 0.57, 0.85);
    var noseX = 0.5 + 0.06 * Math.sin((yawDeg || 0) * Math.PI / 180);
    put(0, noseX, 0.30, faceVisible ? 0.95 : 0.15);
    put(7, 0.5 - 0.05, 0.30, faceVisible ? 0.8 : 0.15);
    put(8, 0.5 + 0.05, 0.30, faceVisible ? 0.8 : 0.15);
    return lms;
  }

  window.LiveCoach = {
    open: open,
    close: close,
    isOpen: function () { return !!(root && !root.hidden); },
    state: function () {
      return {
        phase: phase, stage: stage, stageLabel: stage > 3 ? "완료" : STAGES[stage].label,
        passed: passed.slice(), stagesPassed: countPassed(), ratio: lastSt ? Math.round((lastSt._ratio || 0) * 100) / 100 : 0,
        light: Math.round(light), refRatio: Math.round(refRatio * 100) / 100,
        engine: !!engine, failed: engineFailed,
        recorder: { supported: recSupported, mime: recMime, recording: phase === "recording", seconds: recStart ? r1((now() - recStart) / 1000) : 0 },
        kept: !!(kept && kept.blob), meta: meta, spoken: spoken.slice(), beeps: beepCount, tilt: tiltDeg, tiltOk: tiltOk
      };
    },
    gate: function () { return meta ? { passed: meta.passed, failReasons: meta.failReasons.slice(), confidence: meta.confidence, reason: meta.confidenceReason, portrait: meta.portrait, edgeTouchRatio: meta.edgeTouchRatio } : null; },
    _test: {
      feedYaw: function (deg, opts) { testPose = synth(deg, opts); return true; },
      clearPose: function () { testPose = null; },
      setLight: function (v) { testLight = v == null ? null : Number(v); },
      setTilt: function (g) { applyTilt(g == null ? null : Number(g)); },
      setPortrait: function (v) { testPortrait = v == null ? null : !!v; return portraitOk(); },
      setMaskEdge: function (v) { testEdge = !!v; return testEdge; },
      holdMs: function (ms) { testHold = ms ? Number(ms) : 0; },
      recordMs: function (ms) { testRec = ms ? Number(ms) : 0; },
      stopRec: function (why) { stopRec(why || "manual"); },
      forceEngine: function (v) {
        if (v === "fail") { testForceEngineFail = true; if (!engineFailed) onEngineFail("test"); return "fail"; }
        testForceEngineFail = false; return "ok";
      },
      meta: function () { return meta; },
      synth: synth,
      reset: function () { testPose = null; testLight = null; testHold = 0; testRec = 0; testForceEngineFail = false; testPortrait = null; testEdge = false; }
    }
  };
})();
