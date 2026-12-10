/* ============================================================
   체형스캔 BETA — 화면 흐름(Step 1~6)
   ============================================================ */
(function () {
  "use strict";

  /* ── 전역 오류 경계 (W5) ──────────────────────────────────────
     가장 먼저 실행되는 앱 스크립트(state.js)가 이미 설치했지만,
     app.js 부트에서도 한 번 더 확인합니다(중복 등록 없음).
     크래시가 나도 빈 화면 대신 "기록은 그대로 있습니다 + 새로고침" 배너가 뜹니다. */
  try { if (window.Store && window.Store.installErrorBoundary) window.Store.installErrorBoundary(); }
  catch (e) { console.warn("[app] 오류 경계 설치 실패", e && e.message); }

  var CFG = window.APP_CONFIG;
  var TIMES = [4, 12, 26, 52];
  var TIME_LABEL = ["4주", "12주", "6개월", "1년"];
  var CAP12 = { waist: CFG.caps.waist, shoulder: CFG.caps.shoulder, hip: CFG.caps.hip };
  var CAPABS = { waist: 0.10, shoulder: 0.018, hip: 0.040 };

  var DAYS = ["월", "화", "수", "목", "금", "토", "일"];

  /*@v070:app*/
  /* 키 이름·백업 목록은 state.js(KEYS) 한 곳에서만 나옵니다(W1).
     손으로 적은 목록이 없으므로 프로필이 백업에서 빠지는 일(#094)이 원천 차단됩니다. */
  function storeKey(name) {
    return window.Store ? window.Store.key(name) : "";
  }
  /* 통증 감량 '임시 동결' 저장소 — 해제하면 원래 무게로 돌아갑니다(#017). */
  var PAIN_HOLD_KEY = storeKey("PAINHOLD") || "fitplace.bodyscan.painhold.v1";
  var RESTORE_KEY = storeKey("RESTORED") || "fitplace.bodyscan.restored";
  function backupKeys() {
    return window.Store ? window.Store.keys().map(function (n) { return window.Store.key(n); }) : [];
  }
  var BACKUP_KEYS = backupKeys();

  var S = {
    step: 1,
    gender: "male", height: 175, weight: 72, sport: "none", sports: [], sportMain: "none", sessions: 3,
    level: "starter", envs: ["home"], sessionMin: 40,
    consent: false, faceOn: false, faceURL: null,
    files: [], source: null,
    scan: null, scanBusy: false, scanRun: false,
    rec: null, goal: null,
    timeIdx: 1, lastParams: null,
    effort: { freq: 3, diet: "80", sleep: "hi" },
    rating: 0, intent: null,
    selfState: "normal",
    record: { actualMin: null, touched: false, saved: false },
    setMap: {}, setTotals: {}, setSig: null,
    plan: null,
    dup: false, multiSolution: "auto",
    custom: { open: false, rows: [], review: null, started: false, done: false, perf: "same", cond: "ok", note: "" },
    profileDone: false, scanDone: false, questDone: false,
    scheduleMode: "fixed", schedule: { "월": 0, "화": 0, "수": 0, "목": 0, "금": 0, "토": 0, "일": 0 },
    equalSplit: false, sportsOrder: [], orderOpen: false,
    loads: {},
    setBonus: {},
    filterSport: "all", condition: "ok", boost: false, homeOnly: false, joints: [],
    splitChoice: "auto", splitKey: "", splitToday: null, splitState: null,
    painBrake: {}, painFinish: [], fb: "ok",
    baMode: "overlay",
    wizard: { stage: "now", nowId: null, goalId: null, rec: null, params: null },
    boundWizard: false, boundToday: false, boundSetLog: false
  };

  /* 저장된 사용자 무게(종목별) — 온보딩보다 오래 살아남습니다. */
  if (window.Weights && window.Weights.loadAll) S.loads = window.Weights.loadAll();
  /*@v070:painboot 어제 통증으로 동결한 무게도 화면에 그대로 보이게 복원합니다. */
  try {
    var _ph = loadPainHold();
    Object.keys(_ph).forEach(function (n) {
      var h = _ph[n];
      if (!h) return;
      S.painBrake[n] = { site: h.site, kg: h.kg, prev: h.prev, base: h.base };
    });
  } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
  if (window.Log) {
    try {
      var _sp = window.Log.getSplit();
      S.splitChoice = _sp.choice || "auto";
      S.fb = window.Log.feedbackOf() || "ok";
    } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
  }

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmt(v, d) { return (v == null || isNaN(v)) ? "—" : Number(v).toFixed(d == null ? 2 : d); }
  function bmi() { var h = S.height / 100; return S.weight / (h * h); }
  function profile() {
    return {
      gender: S.gender, height: S.height, weight: S.weight, bmi: bmi(),
      sport: S.sport, sports: S.sports.slice(), sportMain: S.sportMain, sessions: S.sessions, level: S.level,
      envs: S.envs.slice(), selfState: S.selfState, sessionMin: S.sessionMin,
      equalSplit: S.equalSplit, schedule: S.schedule, scheduleMode: S.scheduleMode
    };
  }

  function orderedSports() {
    var out = [];
    S.sportsOrder.forEach(function (k) { if (S.sports.indexOf(k) >= 0 && out.indexOf(k) < 0) out.push(k); });
    S.sports.forEach(function (k) { if (out.indexOf(k) < 0) out.push(k); });
    return out;
  }

  function syncOrder() {
    var ord = orderedSports();
    S.sportsOrder = ord;
    S.sports = ord.slice();
    if (!ord.length) S.sportMain = "none";
    else if (ord.indexOf(S.sportMain) < 0) S.sportMain = ord[0];
    S.sport = S.sportMain;
  }

  function activeSchedule() {
    return DAYS.map(function (d) { return { dow: d, min: Number(S.schedule[d] || 0) }; });
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  /* ================= 화면 이동 =================
     온보딩(1→2→2b→3)과 메인 앱(하단 탭 5개)을 나눠 보여 줍니다. */
  var ONB_KEY = "fitplace.bodyscan.onboard.v2";

  function goOnb(n) {
    var key = String(n);
    S.onb = key;
    $("onboarding").hidden = false;
    $("mainApp").hidden = true;
    $("onbBar").hidden = false;
    $("tabbar").hidden = true;
    $("stepCount").hidden = false;
    $("btnReset").hidden = false;
    document.body.classList.remove("app-mode");
    qsa(".onb-screen").forEach(function (el) {
      el.classList.toggle("active", el.dataset.onb === key);
    });
    var shown = key === "1" ? 1 : key === "3" ? 3 : 2;
    $("stepCount").textContent = shown + " / 3";
    $("progressFill").style.width = (shown / 3 * 100).toFixed(1) + "%";
    if (key === "2") onEnterStep2();
    if (key === "3") renderGoalPicker();
    refreshCTA();
    try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (e) { window.scrollTo(0, 0); }
  }

  function refreshCTA() {
    if ($("onbBar").hidden) return;
    var b = $("ctaMain"), back = $("ctaBack"), hint = $("ctaHint");
    var key = S.onb || "1";
    back.style.display = key === "1" ? "none" : "";
    b.disabled = false;
    var label = "", dis = false, h = "";
    if (key === "1") {
      label = "다음: 촬영 또는 내 체형";
      dis = !S.consent;
      h = S.consent ? "" : "개인정보 안내에 동의하면 다음으로 넘어갑니다.";
    } else if (key === "2") {
      var needScan = !S.scan && !S.shapeId && S.files.length > 0;
      label = needScan ? "분석 시작" : "다음: 목표 고르기";
      dis = !(S.scan || S.shapeId || S.files.length);
      h = dis ? "촬영하거나 '지금 내 체형' 그림을 고르면 넘어갑니다." : needScan ? "올린 파일을 이 기기 안에서 분석합니다." : "";
    } else if (key === "2b") {
      label = "목표 고르기";
      dis = S.scanBusy || !S.scan;
      h = S.scanBusy ? "분석 중입니다. 이 화면을 닫지 마세요." : "";
    } else {
      label = S.onbEdit ? "저장하고 돌아가기" : "앱 시작하기";
      dis = !S.goal;
      h = S.goal ? "" : "목표를 하나 골라 주세요.";
    }
    b.textContent = label;
    b.disabled = dis;
    hint.textContent = h;
  }

  function enterMain(tab) {
    if (!S.scan || !S.goal) { goOnb(3); return; }
    $("onboarding").hidden = true;
    $("mainApp").hidden = false;
    $("onbBar").hidden = true;
    $("tabbar").hidden = false;
    $("stepCount").hidden = true;
    $("btnReset").hidden = true;
    $("onbCancel").hidden = true;
    document.body.classList.add("app-mode");
    S.profileDone = true;
    S.appRendered = true;
    renderStep4();
    renderStep5();
    renderStep6();
    renderBodyStats();
    goTab(tab || (S.onbEdit ? "body" : "today"));
    S.onbEdit = false;
    /*@v060:enter*/ if (window.V060 && window.V060.onEnterMain) { try { window.V060.onEnterMain(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
    /*@v080:enter*/ if (window.V080 && window.V080.onEnterMain) { try { window.V080.onEnterMain(); } catch (e) { console.warn("[app] v0.8 진입 훅 실패", e && e.message); } }
    try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (e) { window.scrollTo(0, 0); }
  }

  function goTab(name) {
    if (["today", "quest", "body", "record", "review"].indexOf(name) < 0) name = "today";
    S.tab = name;
    qsa(".tabpane").forEach(function (el) { el.classList.toggle("active", el.dataset.tab === name); });
    qsa("#tabbar .tab").forEach(function (b) {
      var on = b.dataset.tab === name;
      b.classList.toggle("active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (e) { window.scrollTo(0, 0); }
    if (name === "today") { renderToday(); updateRecordUI(); if (window.V080) { try { window.V080.onToday(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } } }
    if (name === "quest") { renderTitles(); renderRank(); }
    if (name === "body") {
      renderBA(); renderBodyStats(); renderTimeline(false);
      /*@v040:mount*/
      if (window.Body3D) { try { window.Body3D.mount($("body3dStage")); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
    }
    if (name === "record") {
      renderAttendance(); renderVolumeCard();
      /*@v040:endurance*/
      if (window.Endurance) { try { window.Endurance.render(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
      /*@v050:charts*/
      if (window.Charts) { try { window.Charts.render(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
      if (window.DataAdmin) { try { window.DataAdmin.refresh(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
    }
    if (name === "review") { renderStep6(); }
  }

  /* ---------- 온보딩 저장/복원 ---------- */
  function saveOnboarding() {
    if (!window.Store) return false;
    return window.Store.set("ONBOARD", {
      v: (window.BS_CONST && window.BS_CONST.ONBOARD_VERSION) || 2,
      gender: S.gender, height: S.height, weight: S.weight, selfState: S.selfState,
      sports: orderedSports(), sportMain: S.sportMain, level: S.level, envs: S.envs.slice(),
      sessions: S.sessions, sessionMin: S.sessionMin, schedule: S.schedule,
      scheduleMode: S.scheduleMode, equalSplit: !!S.equalSplit, shapeId: S.shapeId,
      split: S.splitChoice || "auto",
      goalId: S.goal ? S.goal.id : null,
      age: S.age || null,
      metrics: S.scan ? S.scan.metrics : null, scanMode: S.scan ? S.scan.mode : "skip",
      reliability: S.scan ? S.scan.reliability : "자기 기록"
    });
  }

  function loadOnboarding() {
    return window.Store ? window.Store.get("ONBOARD") : null;
  }

  function clearOnboarding() { if (window.Store) window.Store.remove("ONBOARD"); }

  function applySaved(o) {
    if (!o || !o.goalId) return false;
    S.gender = o.gender || "male"; S.height = o.height || 175; S.weight = o.weight || 72;
    S.age = o.age || null;
    S.selfState = o.selfState || "normal";
    S.sports = (o.sports || []).slice(); S.sportsOrder = S.sports.slice();
    S.sportMain = o.sportMain && S.sports.indexOf(o.sportMain) >= 0 ? o.sportMain : (S.sports[0] || "none");
    S.sport = S.sportMain;
    S.level = o.level || "starter";
    S.envs = (o.envs && o.envs.length ? o.envs : ["home"]).slice();
    S.sessions = o.sessions || 3; S.sessionMin = o.sessionMin || 40;
    S.splitChoice = o.split || "auto";
    S.schedule = o.schedule || S.schedule; S.scheduleMode = o.scheduleMode || "fixed";
    S.equalSplit = !!o.equalSplit;
    S.shapeId = o.shapeId || null; S.consent = true; S.profileDone = true;
    if (o.metrics) {
      S.scan = {
        mode: o.scanMode || "skip", reliability: o.reliability || "자기 기록", metrics: o.metrics,
        picks: [], gate: { passed: 0, total: 5, maxErr: 0 }, notes: []
      };
    } else if (S.shapeId && shapeById(S.shapeId)) {
      S.scan = window.Analysis.selfReport(profile(), S.selfState);
      S.scan.metrics = shapeMetrics(shapeById(S.shapeId));
      S.scan.mode = "skip"; S.scan.reliability = "자기 기록";
    } else return false;
    S.scanDone = S.scan.mode === "mediapipe";
    S.rec = window.Recommend.build(S.scan.metrics, profile());
    S.goal = S.rec.all.filter(function (g) { return g.id === o.goalId; })[0] || S.rec.primary;
    syncBasicUI();
    return true;
  }

  function syncBasicUI() {
    if ($("height")) $("height").value = S.height;
    if ($("weight")) $("weight").value = S.weight;
    qsa("#genderSeg .seg").forEach(function (x) {
      var on = x.dataset.val === S.gender; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    qsa("#levelSeg .seg").forEach(function (x) {
      var on = x.dataset.val === S.level; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    qsa("#envChips .chip").forEach(function (x) {
      var on = S.envs.indexOf(x.dataset.val) >= 0; x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if ($("sessVal")) $("sessVal").textContent = "주 " + S.sessions + "회";
    if ($("splitChips")) {
      qsa("#splitChips .chip").forEach(function (x) {
        var on = (x.dataset.split || "auto") === (S.splitChoice || "auto");
        x.classList.toggle("active", on);
        x.setAttribute("aria-checked", on ? "true" : "false");
      });
      renderSplitHint();
    }
    qsa("#schedMode .seg").forEach(function (x) {
      var on = x.dataset.mode === S.scheduleMode; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    $("fixedSched").hidden = S.scheduleMode !== "fixed";
    $("flexSched").hidden = S.scheduleMode !== "flex";
    if (S.scheduleMode === "flex") renderWeekRows();
    if ($("consentMain")) $("consentMain").checked = true;
    renderSportChips();
    syncTimeUI();
    updateBmi();
    renderMiniPreview();
  }

  /* ================= 1회 운동 시간(자유 입력) ================= */
  function planInfo(m) {
    return window.Quests ? window.Quests.plan(m) : null;
  }

  function planBreakText(p) {
    if (!p) return "";
    if (window.Quests && window.Quests.planBreak) return window.Quests.planBreak(p);
    var parts = ["체온 " + p.warm, "가동성 " + p.mob];
    if (p.warmSet > 0) parts.push("웜업 " + p.warmSet);
    parts.push("본운동 " + p.main, "쿨다운 " + p.cool);
    return parts.join(" + ") + " = " + p.total + "분";
  }

  function actualMinutes() {
    return S.record.actualMin == null ? S.sessionMin : S.record.actualMin;
  }

  function applySessionMin(v, src, commit, light) {
    var n = Math.round(Number(v));
    if (isNaN(n)) return;
    if (!commit && (n < 1 || n > 90)) return;
    n = clamp(n, 1, 90);
    var changed = n !== S.sessionMin;
    S.sessionMin = n;
    S.plan = planInfo(n);
    syncTimeUI(src);
    if (!S.record.touched) S.record.actualMin = n;
    if (changed) S.record.saved = false;
    /*@v070:light*/ /* 타이핑 중(light)에는 목록을 다시 만들지 않아 체크·포커스가 살아 있습니다. */
    if (S.appRendered && S.goal && !light) {
      renderQuests();
      renderToday();
      renderTitles();
      saveOnboarding();
    }
    updateRecordUI();
    refreshCTA();
  }

  function syncTimeUI(src) {
    var m = S.sessionMin;
    var p = planInfo(m);
    var label = window.Quests ? window.Quests.planLabel(m) : (m + "분");

    if (src !== "range" && $("timeRange")) $("timeRange").value = String(m);
    if (src !== "num" && $("timeNum")) $("timeNum").value = String(m);
    if (src !== "range5" && $("timeRange5")) $("timeRange5").value = String(m);
    if (src !== "num5" && $("timeNum5")) $("timeNum5").value = String(m);

    if ($("timeBand")) $("timeBand").textContent = label;
    if ($("timePlanHint")) $("timePlanHint").textContent = p ? "단계 합계 " + p.total + "분" : "";
    if ($("timeBand5")) $("timeBand5").textContent = label;
    if ($("timeTotal5")) $("timeTotal5").textContent = p ? "단계 합계 " + p.total + "분" : "";
    if ($("planBreak5")) $("planBreak5").textContent = planBreakText(p);

    qsa("#timeSeg .seg").forEach(function (x) {
      var on = Number(x.dataset.val) === m;
      x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    qsa("#timeQuick1 .chip").forEach(function (x) {
      x.classList.toggle("active", Number(x.dataset.min) === m);
    });
    qsa("#timeQuick5 .chip").forEach(function (x) {
      x.classList.toggle("active", Number(x.dataset.min) === m);
    });
    renderRoadmap();
  }

  /* ================= 입문자 점진 증가 로드맵 ================= */
  function roadmapHTML(compact) {
    if (!window.Quests || !window.Quests.roadmap) return "";
    var steps = window.Quests.roadmap();
    if (compact) {
      return '<div class="notice ok roadmap-live"><span aria-hidden="true">🪜</span><span><b>입문자 점진 증가</b> · ' +
        steps.map(function (s) { return s.week + " " + s.min; }).join(" → ") +
        ' · 지금 <b>' + S.sessionMin + '분</b></span></div>';
    }
    return steps.map(function (s) {
      var on = S.sessionMin === s.target;
      return '<div class="rm-step' + (on ? " on" : "") + '">' +
        '<div class="rm-head"><b>' + s.week + '</b><span class="badge ' + (on ? "ok" : "gray") + '">' + s.min + '</span></div>' +
        '<p class="tiny">' + s.note + '</p>' +
        '<button type="button" class="btn btn-outline btn-sm" data-rm="' + s.target + '">' + s.min + '으로 시작</button></div>';
    }).join("");
  }

  function renderRoadmap() {
    var on = S.level === "starter";
    var card = $("roadmapCard");
    if (card) {
      card.hidden = !on;
      var steps = $("roadmapSteps");
      if (steps && on) steps.innerHTML = roadmapHTML(false);
    }
    var box = $("roadmapBanner5");
    if (box) {
      if (!on) { box.innerHTML = ""; return; }
      box.innerHTML = roadmapHTML(true);
    }
  }

  /* ================= 운동 자세 가이드 ================= */
  function openGuide(name) {
    var ex = window.Exercises ? window.Exercises.find(name) : null;
    $("guideTitle").textContent = ex ? ex.name : String(name || "자세");
    /*@v040:guide3d*/
    var pat = "squat";
    var html = "";
    if (!ex) {
      html = '<div class="guide-meta"><span class="badge gray">사전에 없는 동작</span></div>' +
        '<p class="small">이 동작의 사전 항목은 아직 없습니다. 아래 기본 원칙만 지켜 주세요.</p>' +
        '<ol class="guide-cues">' +
        '<li>가벼운 무게·범위로 10회 먼저 해 자세를 확인합니다.</li>' +
        '<li>내려가는 동작은 2초에 걸쳐 천천히, 튕기지 않습니다.</li>' +
        '<li>통증이 있는 범위는 줄이고, 통증이 계속되면 그 동작은 멈춥니다.</li>' +
        '</ol>' +
        '<div class="guide-line"><b>호흡</b><span>힘을 쓰며 내쉬고, 돌아오며 들이쉽니다. 숨을 참지 않습니다.</span></div>' +
        '<div class="guide-line warn"><b>주의</b><span>무게보다 자세가 먼저입니다. 마지막 1~2회를 남기고 세트를 끝내세요.</span></div>';
    } else {
      var fig = (window.ExerciseFigs) ? window.ExerciseFigs.forExercise(ex) : "";
      pat = (window.ExerciseFigs && window.ExerciseFigs.patternOf) ? window.ExerciseFigs.patternOf(ex) : "squat";
      var hinfo = (window.ExerciseFigs && window.ExerciseFigs.hit) ? window.ExerciseFigs.hit(ex) : null;
      var riskLine = (hinfo && hinfo.risk) ? '<div class="guide-line warn"><b>⚠ 흔한 실수</b><span>' + esc(hinfo.risk) + '</span></div>' : "";
      html = '<div class="guide-3d" id="guide3d"></div>' +
        (fig ? '<div class="guide-fig">' + fig + '</div>'
             : '<p class="small guide-nofig">이 동작은 그림 대신 아래 자세 포인트로 안내합니다.</p>') +
        '<div class="guide-meta"><span class="badge">' + esc(ex.cat) + '</span><span class="badge gray">' + esc(window.Exercises.envText(ex)) + '</span></div>' +
        '<p class="guide-label">자세 3포인트</p>' +
        '<ol class="guide-cues">' + ex.cues.map(function (c) { return "<li>" + esc(c) + "</li>"; }).join("") + '</ol>' +
        '<div class="guide-line"><b>호흡</b><span>' + esc(ex.breath) + '</span></div>' +
        riskLine +
        '<div class="guide-line warn"><b>주의</b><span>' + esc(ex.caution) + '</span></div>' +
        '<p class="guide-safe tiny">통증이 있으면 즉시 중단하세요. 이 가이드는 표준 자세 기준이며, 개인 가동성에 맞춰 범위를 줄이는 것이 안전합니다.</p>';
    }
    $("guideBody").innerHTML = html;
    /*@v040:guide3d-mount*/
    if (window.Anim3D && pat) { try { window.Anim3D.mount($("guide3d"), pat); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
    else if (window.Anim3D && window.Anim3D.dispose) { try { window.Anim3D.dispose(); } catch (e) { console.warn("[app] 3D 해제 실패", e && e.message); } }
    var add = $("guideAdd");
    add.hidden = !ex;
    add.dataset.add = ex ? ex.name : "";
    $("guide").hidden = false;
  }

  function closeGuide() { $("guide").hidden = true; }

  /* ================= 운동 검색 · 자동완성 ================= */
  function addExerciseToRows(name) {
    if (!name) return;
    S.custom.open = true;
    $("customPanel").hidden = false;
    if ($("btnCustomToggle")) $("btnCustomToggle").textContent = "패널 접기";
    ensureCustomRows();
    var empty = null;
    S.custom.rows.forEach(function (r) { if (!empty && !String(r.name || "").trim()) empty = r; });
    if (empty) empty.name = name;
    else S.custom.rows.push({ name: name, sets: "" });
    renderCustom();
  }

  function setActual(v, src) {
    var n = Math.round(Number(v));
    if (isNaN(n)) return;
    n = clamp(n, 0, 180);
    S.record.actualMin = n;
    S.record.touched = true;
    S.record.saved = false;
    var mainEl = $("actualMin"), cusEl = $("actualMinCustom");
    if (mainEl && mainEl !== src) mainEl.value = n;
    if (cusEl && cusEl !== src) cusEl.value = n;
    updateRecordUI();
  }

  /* ---------- 오늘 기록(로컬 저장) ---------- */
  function setsSummary() {
    var done = 0, total = 0;
    Object.keys(S.setTotals || {}).forEach(function (k) {
      var t = S.setTotals[k] || 0;
      total += t;
      done += Math.min(Number(S.setMap[k] || 0), t);
    });
    return { done: done, total: total };
  }

  function updateSetSummary() {
    var el = $("setSummary");
    if (!el) return;
    var s = setsSummary();
    el.textContent = s.total ? "세트 완료 " + s.done + "/" + s.total + " · 본운동 세트 번호를 누르면 1세트씩 저장됩니다." : "";
  }

  function buildEntry() {
    var sm = setsSummary();
    var ls = window.Log ? window.Log.summary() : null;
    return {
      date: window.Progress ? window.Progress.todayKey() : "",
      targetMin: S.sessionMin,
      actualMin: actualMinutes(),
      level: S.level,
      goalCode: S.goal ? S.goal.code : "",
      goalName: S.goal ? S.goal.name : "",
      sports: S.filterSport && S.filterSport !== "all" ? [S.filterSport] : orderedSports(),
      sport: S.filterSport && S.filterSport !== "all" ? S.filterSport : S.sportMain,
      mainCount: (S.customMain || []).length,
      setsDone: sm.done,
      setsTotal: sm.total,
      custom: !!S.custom.done,
      perf: S.custom.done ? S.custom.perf : "",
      cond: S.custom.done ? S.custom.cond : "",
      note: S.custom.done ? S.custom.note : "",
      volume: ls ? ls.todayVolume : 0,
      e1rm: ls ? ls.bestE1rm : 0,
      split: S.splitToday && !S.splitToday.rest ? S.splitToday.key : "",
      splitLabel: S.splitToday && !S.splitToday.rest ? "Day " + S.splitToday.dayNo + " · " + S.splitToday.label : "",
      feedback: S.fb || "",
      pain: (S.painFinish || []).slice(),
      profile: {
        gender: S.gender, height: S.height, weight: S.weight,
        sessions: S.sessions, level: S.level, envs: S.envs.slice()
      }
    };
  }

  function saveRecord() {
    /*@v070:zero*/
    var zeroMin = actualMinutes();
    var zeroSets = setsSummary().done + (window.Log ? Number(window.Log.summary().todaySets || 0) : 0);
    if (!(zeroMin > 0) && zeroSets <= 0) {
      updateRecordUI();
      toast("0분은 출석으로 기록하지 않습니다 — 실제 운동 시간이나 세트를 먼저 남겨 주세요.");
      return false;
    }
    S.record.actualMin = actualMinutes();
    S.record.saved = true;
    updateRecordUI();
    if (window.Progress) {
      window.Progress.save(buildEntry());
      window.Progress.saveSets(S.setMap);
      renderAttendance();
    }
    if (window.Log) {
      var t = S.splitToday || syncSplit();
      window.Log.finish({
        actualMin: S.record.actualMin, feedback: S.fb || "",
        pain: (S.painFinish || []).slice(),
        splitDay: t && !t.rest ? t.key : "",
        splitLabel: t && !t.rest ? "Day " + t.dayNo + " · " + t.label : ""
      });
      if (t && !t.rest && window.Splits && !t.doneToday) {
        var st = window.Log.getSplit();
        st.key = S.splitKey || st.key;
        st.choice = S.splitChoice || st.choice;
        st.sessions = S.sessions;
        var next = window.Splits.complete(st, new Date(), splitSchedule());
        window.Log.setSplit(next);
        S.splitState = next;
        S.splitToday = window.Splits.today(next, new Date(), splitSchedule());
      } else {
        syncSplit();
      }
      renderSplitCard();
      renderVolumeLine();
      renderVolumeCard();
      renderLadder();
      renderFbEffect();
      renderQuests(true);
      renderTitles();
      renderRank();
    }
    var t2 = S.sessionMin, a = S.record.actualMin, d = a - t2;
    toast("오늘 기록 저장 — 실제 " + a + "분" + (d === 0 ? " (계획대로)" : d > 0 ? " (계획 +" + d + "분)" : " (계획보다 " + (-d) + "분 짧게)") + " · 출석 도장을 찍었어요");
  }

  /* ---------- 이번 주 출석 · 지난번 비교 ---------- */
  function renderAttendance() {
    if (!window.Progress || !$("attCard")) return;
    var wk = window.Progress.week();
    var st = window.Progress.streak();
    if ($("attWeek")) $("attWeek").textContent = window.Progress.shortDate(wk.from) + "~" + window.Progress.shortDate(wk.to);
    if ($("attStreak")) {
      $("attStreak").textContent = "🔥 연속 " + st + "일";
      $("attStreak").className = "badge " + (st > 0 ? "ok" : "gray");
    }
    if ($("attWeekRow")) {
      var ICON = { swim: "🏊", run: "🏃", weight: "🏋️", golf: "⛳" };
      var LBL = { swim: "수영", run: "러닝", weight: "웨이트", golf: "골프·라켓" };
      $("attWeekRow").innerHTML = wk.days.map(function (d) {
        var sp = d.sports && d.sports.length ? d.sports[0] : "";
        var ic = sp ? (ICON[sp] || "✓") : "✓";
        var tip = d.date + (d.done ? " 출석" : "") + (sp ? " · " + (LBL[sp] || sp) : "");
        return '<span class="att-day' + (d.done ? " done" : "") + (d.today ? " today" : "") + (d.future ? " future" : "") + (sp ? " s-" + sp : "") + '" role="listitem" title="' + tip + '">' +
          '<b>' + d.dow + '</b><span class="dot" aria-hidden="true">' + ic + '</span><span>' + d.day + '</span></span>';
      }).join("");
    }
    var prev = window.Progress.lastBefore();
    var cur = buildEntry();
    var line = window.Progress.compare(prev, cur);
    var up = !!(prev && Number(cur.actualMin) > Number(prev.actualMin));
    if ($("attCompare")) {
      $("attCompare").textContent = (up ? "✅ " : prev ? "💡 " : "🌱 ") + line;
      $("attCompare").className = "att-line" + (up ? " up" : "");
    }
    var sm = setsSummary();
    if ($("attToday")) {
      $("attToday").textContent = "오늘 목표 " + S.sessionMin + "분 · 실제 " + actualMinutes() + "분" +
        (sm.total ? " · 세트 " + sm.done + "/" + sm.total : "") +
        " · 이번 주 " + wk.count + "/7일" + (window.Progress.today() ? " (오늘 저장됨)" : " (오늘 저장 전)");
    }
  }

  /*@v070:backup*/
  /*@v070:restore 복원 입력은 온보딩(새 기기)과 기록 탭에서 같은 함수를 씁니다. */
  function bindRestoreInput(input) {
    if (!input || input.dataset.v070bound === "1") return;
    input.dataset.v070bound = "1";
    input.addEventListener("change", function () { restoreFromFile(this.files && this.files[0], this); });
  }

  function restoreFromFile(f, input) {
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var r = window.Progress ? window.Progress.importText(reader.result) : { ok: false, reason: "저장소를 불러오지 못했습니다." };
      var lr = null;
      if (window.Log) {
        try { var o = JSON.parse(reader.result); if (o && o.log) lr = window.Log.importData(o.log); } catch (e) { lr = null; }
      }
      if (!r.ok) { toast(r.reason || "불러오지 못했습니다."); if (input) input.value = ""; return; }
      /*@v070:restore 프로필·체형·무게·교체 설정까지 되살리고 새 기기와 같은 상태로 다시 엽니다. */
      var os = null;
      try { os = JSON.parse(reader.result); } catch (e) { os = null; }
      var sr = restoreSettings(os);
      if (os && os.scans && window.V060) { try { window.V060.scans.importData(JSON.stringify(os.scans)); } catch (e2) { console.warn("[app] 선택 기능 실패", e2 && e2.message); } }
      var msg = "기록 " + r.days + "일" + (r.added ? " (+" + r.added + "일)" : "");
      if (lr && lr.ok) msg += " · 세트 기록";
      if (sr.restored) msg += " · 프로필·설정 " + sr.restored + "항목";
      if (window.Store) window.Store.set("RESTORED", { msg: msg });
      toast(msg + " — 화면을 새로 고칩니다.");
      if (input) input.value = "";
      setTimeout(function () { try { window.location.reload(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }, 800);
    };
    reader.onerror = function () { toast("파일을 읽지 못했습니다."); if (input) input.value = ""; };
    reader.readAsText(f);
  }

  /* 백업에 담는 기기 설정 — Store.KEYS 순회로 100% 왕복합니다. */
  function collectSettings() {
    return window.Store ? window.Store.exportAll() : {};
  }

  /* 새 기기 복원 — 비어 있는 설정 키만 채우고, 이미 있는 값은 덮어쓰지 않습니다.
     Store.importAll 이 "전부 성공 또는 전부 롤백" 1트랜잭션으로 처리합니다. */
  function restoreSettings(o) {
    var src = (o && o.settings && typeof o.settings === "object") ? o.settings : null;
    if (!src) {
      src = {};
      if (o && o.onboard) src[storeKey("ONBOARD")] = JSON.stringify(o.onboard);
    }
    if (!window.Store) return { restored: 0, kept: 0, ok: false };
    return window.Store.importAll(src, { onlyEmpty: true });
  }

  function downloadBackup() {
    if (!window.Progress) { toast("저장소를 불러오지 못했습니다."); return; }
    try {
      var txt = window.Progress.backupText();
      if (window.Log) {
        try {
          var o = JSON.parse(txt);
          o.log = window.Log.exportData();
          /*@v060:backup*/
          if (window.Endurance) { try { o.endurance = window.Endurance.exportData(); } catch (e2) { console.warn("[app] 선택 기능 실패", e2 && e2.message); } }
          if (window.V060) { try { o.scans = window.V060.scans.exportData(); } catch (e2) { console.warn("[app] 선택 기능 실패", e2 && e2.message); } }
          /*@v070:backup 프로필·목표·체형 비율·무게 override·교체·바·기구 설정까지 담습니다. */
          o.schema = (window.BS_CONST && window.BS_CONST.SCHEMA_VERSION) || 3;
          o.appVersion = CFG.version;
          o.exportedAt = new Date().toISOString();
          o.settings = collectSettings();
          o.settingKeys = BACKUP_KEYS.slice();
          txt = JSON.stringify(o, null, 2);
        } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
      }
      var blob = new Blob([txt], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "체형스캔-운동기록-" + window.Progress.todayKey() + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
      toast("백업 파일을 내려받았어요 — 다운로드 폴더를 확인해 주세요.");
      /* 실제로 파일을 만든 뒤에만 "마지막 백업" 시각을 남깁니다(#095 차단). */
      try { window.dispatchEvent(new CustomEvent("bs:backup-saved")); }
      catch (e2) { console.warn("[app] 백업 완료 알림 실패", e2 && e2.message); }
    } catch (e) {
      toast("백업 파일을 만들지 못했습니다.");
      try { window.dispatchEvent(new CustomEvent("bs:backup-failed")); }
      catch (e2) { console.warn("[app] 백업 실패 알림 실패", e2 && e2.message); }
    }
  }


  /* ================= v0.4.0 · 운동 교체(기구 점유 대응) ================= */
  /*@v040:swap*/
  var SWAP_KEY = "fitplace.bodyscan.swaps.v1";
  var swapSource = null;

  function loadSwaps() {
    var d = window.Store ? window.Store.get("SWAPS") : null;
    return (d && typeof d === "object") ? d : {};
  }
  function saveSwaps(map) {
    if (window.Store) window.Store.set("SWAPS", map || {});
  }

  /* 같은 동작 패턴 → 같은 부위 → 같은 환경 순으로 대체 후보를 고릅니다.
     (기구 점유 시 "지금 자리에서 바로 할 수 있는" 운동을 우선) */
  function swapAlternatives(name, env) {
    var E = window.Exercises;
    if (!E) return [];
    var F = window.ExerciseFigs;
    var ex = E.find(name);
    var pat = (F && ex) ? F.patternOf(ex) : "";
    var pool = E.list().filter(function (x) {
      if (!x || x.name === name) return false;
      if (/웜업|쿨다운|정리|메인 리프트/.test(x.name)) return false;
      if (env && x.env && x.env.length && x.env.indexOf(env) < 0) return false;
      return true;
    });
    var byPat = (F && pat) ? pool.filter(function (x) { return F.patternOf(x) === pat; }) : [];
    var byCat = ex ? pool.filter(function (x) { return x.cat === ex.cat; }) : [];
    var out = byPat.length >= 2 ? byPat : (byCat.length >= 2 ? byCat : pool);
    var rank = { dumbbell: 0, machine: 1, bodyweight: 2, barbell: 3 };
    out.sort(function (a, b) {
      var ka = window.Weights ? window.Weights.classify(a.name, env).kind : "";
      var kb = window.Weights ? window.Weights.classify(b.name, env).kind : "";
      return (rank[ka] == null ? 4 : rank[ka]) - (rank[kb] == null ? 4 : rank[kb]);
    });
    return out.slice(0, 8);
  }

  /* 퀘스트 생성 결과에 저장된 교체를 적용 — 오늘·이후 같은 자리에서 유지 */
  function applySwaps(q) {
    var map = loadSwaps();
    if (!map || !q || !q.daily) return q;
    var used = false;
    q.daily.forEach(function (g) {
      (g.items || []).forEach(function (d) {
        var alt = map[d.name];
        if (!alt || alt === d.name) return;
        d.swappedFrom = d.name;
        d.name = alt;
        used = true;
        if (window.Weights) {
          try {
            var ld = window.Weights.plan(alt, d.env || "gym", profile(), S.level, (S.loads || {})[alt]);
            d.load = (ld && ld.kind && ld.kind !== "bodyweight") ? ld : null;
          } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
        }
      });
    });
    return used ? q : q;
  }

  function openSwap(name) {
    swapSource = name;
    var li = null;
    qsa("#dailyList [data-item]").forEach(function (x) { if (!li && x.dataset.wtName === name) li = x; });
    var env = li ? (li.dataset.wtEnv || "gym") : "gym";
    var alts = swapAlternatives(name, env);
    var map = loadSwaps();
    if (!alts.length) { toast("같은 부위에서 바꿀 운동을 찾지 못했어요. 운동 사전에서 다른 부위로 골라 보세요."); return; }
    var KIND = { barbell: "바벨", dumbbell: "덤벨", machine: "머신·케이블", bodyweight: "맨몸" };
    var html = '<p class="small">기구가 사용 중이거나 자리가 불편할 때 같은 부위를 자극하는 운동으로 바꿉니다. 오늘부터 이 자리에서 계속 이 운동으로 기록됩니다.</p>' +
      '<div class="swap-list">' + alts.map(function (x) {
        var ld = null;
        try { ld = window.Weights.plan(x.name, env, profile(), S.level, (S.loads || {})[x.name]); } catch (e) { ld = null; }
        var kind = (ld && ld.kind) ? ld.kind : "bodyweight";
        return '<button type="button" class="swap-item" data-swap-to="' + esc(x.name) + '">' +
          '<b>' + esc(x.name) + '</b>' +
          '<span class="swap-meta"><span>' + esc(x.cat) + '</span><span>' + (KIND[kind] || "맨몸") + '</span>' +
          ((ld && ld.kg) ? '<span>' + esc(window.Weights.kgText(ld, ld.kg)) + '</span>' : '') + '</span>' +
          '<small>' + esc((x.cues || []).slice(0, 2).join(" · ")) + '</small></button>';
      }).join("") + '</div>';
    if (map[name]) {
      html += '<button type="button" class="btn btn-outline btn-sm" data-swap-reset="' + esc(name) + '" style="margin-top:12px">원래 운동으로 되돌리기 (지금: ' + esc(map[name]) + ')</button>';
    }
    openSheet("다른 운동으로 교체", html);
  }

  function bindSwapUI() {
    if (S.boundSwap) return;
    S.boundSwap = true;
    document.addEventListener("click", function (e) {
      var b = e.target.closest("[data-swap]");
      if (b) { e.preventDefault(); e.stopPropagation(); openSwap(b.dataset.swap); return; }
      var to = e.target.closest("[data-swap-to]");
      if (to) {
        var map = loadSwaps();
        map[swapSource] = to.dataset.swapTo;
        saveSwaps(map);
        closeSheet();
        renderQuests(true);
        if (S.tab === "today") renderToday();
        toast(swapSource + " → " + to.dataset.swapTo + " 로 교체했습니다.");
        return;
      }
      var rs = e.target.closest("[data-swap-reset]");
      if (rs) {
        var m2 = loadSwaps();
        delete m2[rs.dataset.swapReset];
        saveSwaps(m2);
        closeSheet();
        renderQuests(true);
        if (S.tab === "today") renderToday();
        toast("원래 운동으로 되돌렸습니다.");
      }
    });
  }

  /* ---------- 휴식 타이머 ---------- */
  var rest = { endAt: 0, total: 0, left: 0, timer: null, paused: false };

  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec));
    return Math.floor(sec / 60) + ":" + (sec % 60 < 10 ? "0" : "") + (sec % 60);
  }

  function restRemaining() {
    return rest.paused ? rest.left : Math.max(0, (rest.endAt - Date.now()) / 1000);
  }

  function paintRest() {
    var left = restRemaining();
    if ($("restTime")) $("restTime").textContent = fmtClock(left);
    if ($("restFill")) $("restFill").style.width = (rest.total ? Math.max(0, Math.min(100, left / rest.total * 100)) : 0) + "%";
  }

  function tickRest() {
    paintRest();
    if (!rest.paused && Date.now() >= rest.endAt) endRest();
  }

  function startRest(sec) {
    sec = clamp(Number(sec) || 60, 10, 600);
    rest.total = sec;
    rest.left = sec;
    rest.endAt = Date.now() + sec * 1000;
    rest.paused = false;
    if ($("restBar")) $("restBar").hidden = false;
    if ($("restPause")) $("restPause").textContent = "일시정지";
    document.body.classList.add("resting");
    clearInterval(rest.timer);
    rest.timer = setInterval(tickRest, 250);
    paintRest();
    toast("휴식 " + sec + "초 시작 — 끝나면 알려 드려요.");
  }

  function toggleRestPause() {
    if (!rest.timer && !rest.paused) return;
    if (rest.paused) {
      rest.endAt = Date.now() + rest.left * 1000;
      rest.paused = false;
      rest.timer = setInterval(tickRest, 250);
      if ($("restPause")) $("restPause").textContent = "일시정지";
    } else {
      rest.left = restRemaining();
      rest.paused = true;
      clearInterval(rest.timer);
      rest.timer = null;
      if ($("restPause")) $("restPause").textContent = "계속";
    }
    paintRest();
  }

  function stopRest(silent) {
    clearInterval(rest.timer);
    rest.timer = null;
    rest.paused = false;
    rest.left = 0;
    if ($("restBar")) $("restBar").hidden = true;
    document.body.classList.remove("resting");
    if (!silent) toast("휴식을 끝냈어요.");
  }

  function beep(times) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var n = times || 1;
      for (var i = 0; i < n; i++) {
        (function (i) {
          var o = ctx.createOscillator(), g = ctx.createGain();
          o.type = "sine";
          o.frequency.value = i ? 1046 : 880;
          g.gain.value = 0.05;
          o.connect(g); g.connect(ctx.destination);
          var t0 = ctx.currentTime + i * 0.28;
          o.start(t0); o.stop(t0 + 0.2);
        })(i);
      }
      setTimeout(function () { try { ctx.close(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }, 900);
    } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
  }

  /* 휴식 종료를 화면으로도 알립니다(iOS 진동 대체 — W4). */
  function flashRestEnd() {
    var b = $("restBar");
    if (!b) return;
    b.classList.add("rest-end");
    setTimeout(function () { b.classList.remove("rest-end"); }, 900);
  }

  function endRest() {
    clearInterval(rest.timer);
    rest.timer = null;
    stopRest(true);
    beep(2);
    /*@v080:novibrate iOS 는 navigator.vibrate 를 구현하지 않아 호출하지 않습니다 — 비프·화면 플래시로 대신합니다. */
    flashRestEnd();
    toast("휴식 끝 — 다음 세트 시작!");
  }

  function updateRecordUI() {
    var t = S.sessionMin, a = actualMinutes(), d = a - t;
    var mainEl = $("actualMin"), cusEl = $("actualMinCustom");
    if (mainEl && document.activeElement !== mainEl) mainEl.value = a;
    if (cusEl && document.activeElement !== cusEl) cusEl.value = a;
    if ($("targetMinView")) $("targetMinView").textContent = t + "분";

    var words = d === 0
      ? "계획 " + t + "분 그대로 했습니다."
      : d > 0
        ? "계획 " + t + "분보다 " + d + "분 더 했습니다."
        : "계획 " + t + "분보다 " + (-d) + "분 짧게 했습니다. 짧아도 기록하면 다음 조정에 쓰입니다.";
    var box = $("recordCompare");
    if (box) {
      box.className = "notice " + (d < 0 ? "warn" : "ok");
      box.innerHTML = "<span aria-hidden=\"true\">" + (d < 0 ? "💡" : "✅") + "</span><span>" + words +
        (S.record.saved ? " · <b>저장됨</b>" : " · 아직 저장 전") + "</span>";
    }
    var b = $("recordBadge");
    if (b) {
      b.textContent = S.record.saved ? "저장됨 · " + a + "분" : "미기록";
      b.className = "badge " + (S.record.saved ? "ok" : "gray");
    }
    var btn = $("btnSaveRecord");
    /*@v070:zero 0분·0세트는 출석이 아닙니다 — 버튼을 잠그고 이유를 보여 줍니다. */
    var zeroBlock = !(a > 0) && !setsSummary().done && !(window.Log ? Number(window.Log.summary().todaySets || 0) : 0);
    if (btn) {
      btn.textContent = S.record.saved ? "저장됨 ✓ 다시 저장" : "오늘 기록 저장";
      btn.disabled = zeroBlock;
      btn.title = zeroBlock ? "실제 0분·세트 0개는 출석으로 기록되지 않습니다" : "";
    }
    if (zeroBlock && box) {
      box.className = "notice warn";
      box.innerHTML = '<span aria-hidden="true">🛑</span><span>실제 <b>0분</b>·세트 0개는 출석으로 기록되지 않습니다 — 실제 시간을 넣거나 세트를 1개 이상 체크해 주세요.</span>';
    }
    updateSetSummary();
    renderAttendance();
    renderFbEffect();
  }

  /* ================= STEP 1 ================= */
  function bindStep1() {
    $("genderSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.gender = b.dataset.val;
      qsa(".seg", $("genderSeg")).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      updateBmi();
      renderMiniPreview();
    });

    ["height", "weight"].forEach(function (k) {
      $(k).addEventListener("input", function () {
        var v = parseFloat(this.value);
        if (isNaN(v)) return;
        if (k === "height") S.height = clamp(v, 130, 210);
        else S.weight = clamp(v, 35, 160);
        updateBmi();
      });
    });

    $("sportChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      var v = b.dataset.val;
      if (v === "none") {
        S.sports = []; S.sportsOrder = []; S.sportMain = "none";
      } else {
        var i = S.sports.indexOf(v);
        if (i >= 0) {
          S.sports.splice(i, 1);
          S.sportsOrder = S.sportsOrder.filter(function (k) { return k !== v; });
        } else {
          S.sports.push(v);
          if (S.sportsOrder.indexOf(v) < 0) S.sportsOrder.push(v);
        }
        syncOrder();
      }
      S.sport = S.sportMain === "none" ? "none" : S.sportMain;
      renderSportChips();
      S.rec = null; S.goal = null;
    });

    $("sportPriChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-pri]"); if (!b) return;
      S.sportMain = b.dataset.pri;
      S.sport = S.sportMain;
      renderSportChips();
      S.rec = null; S.goal = null;
    });

    $("levelSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.level = b.dataset.val;
      qsa(".seg", this).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      S.rec = null; S.goal = null;
      renderRoadmap();
      renderSplitHint();
    });

    if ($("splitChips")) {
      $("splitChips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-split]");
        if (!b) return;
        S.splitChoice = b.dataset.split;
        qsa("#splitChips .chip").forEach(function (x) {
          var on = x === b;
          x.classList.toggle("active", on);
          x.setAttribute("aria-checked", on ? "true" : "false");
        });
        S.splitToday = null;
        syncSplit();
        renderSplitHint();
        renderToday();
      });
    }

    $("envChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      var v = b.dataset.val, i = S.envs.indexOf(v);
      if (i >= 0) {
        if (S.envs.length === 1) { toast("운동 환경은 최소 한 곳이 필요합니다."); return; }
        S.envs.splice(i, 1);
      } else {
        S.envs.push(v);
      }
      qsa(".chip", this).forEach(function (x) {
        var on = S.envs.indexOf(x.dataset.val) >= 0;
        x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      S.rec = null; S.goal = null;
    });

    $("sessStep").addEventListener("click", function (e) {
      var b = e.target.closest("[data-d]"); if (!b) return;
      S.sessions = clamp(S.sessions + Number(b.dataset.d), 1, 6);
      $("sessVal").textContent = "주 " + S.sessions + "회";
      S.rec = null; S.goal = null;
      renderSplitHint();
    });

    /* 스케줄 유동 — 요일별 가능 시간 */
    $("schedMode").addEventListener("click", function (e) {
      var b = e.target.closest("[data-mode]"); if (!b) return;
      S.scheduleMode = b.dataset.mode;
      qsa("#schedMode .seg").forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      $("fixedSched").hidden = S.scheduleMode !== "fixed";
      $("flexSched").hidden = S.scheduleMode !== "flex";
      if (S.scheduleMode === "flex") renderWeekRows();
      S.rec = null; S.goal = null;
    });

    $("weekRows").addEventListener("click", function (e) {
      var b = e.target.closest("[data-wd]"); if (!b) return;
      var day = b.dataset.wd, min = Number(b.dataset.min) || 0;
      S.schedule[day] = min;
      renderWeekRows();
      S.rec = null; S.goal = null;
    });
    $("weekRows").addEventListener("input", function (e) {
      var t = e.target.closest("[data-wi]"); if (!t) return;
      var v = Number(t.value);
      S.schedule[t.dataset.wi] = isNaN(v) ? 0 : clamp(Math.round(v), 0, 180);
      applyFlexSummary();
      S.rec = null; S.goal = null;
    });
    $("weekRows").addEventListener("change", function (e) {
      var t = e.target.closest("[data-wi]"); if (!t) return;
      var v = Number(t.value);
      S.schedule[t.dataset.wi] = isNaN(v) ? 0 : clamp(Math.round(v), 0, 180);
      renderWeekRows();
    });

    /* 다중 종목 — 균등 / 1·2·3순위 */
    $("equalToggle").addEventListener("change", function () {
      S.equalSplit = !!this.checked;
      renderSportChips();
      S.rec = null; S.goal = null;
      toast(S.equalSplit ? "모두 동일(균등) — 1순위 없이 같은 비중으로 나눕니다." : "1·2·3순위 배분으로 돌아왔습니다.");
    });

    $("btnOrder").addEventListener("click", function () {
      S.orderOpen = !S.orderOpen;
      renderSportChips();
      if (S.orderOpen) $("sportOrderBox").scrollIntoView({ block: "nearest" });
    });

    $("sportOrderBox").addEventListener("click", function (e) {
      var b = e.target.closest("[data-mv]"); if (!b) return;
      var i = Number(b.dataset.i), d = Number(b.dataset.mv);
      var arr = orderedSports();
      var j = i + d;
      if (j < 0 || j >= arr.length) return;
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      S.sportsOrder = arr; S.sports = arr.slice(); S.sportMain = arr[0]; S.sport = arr[0];
      renderSportChips();
      S.rec = null; S.goal = null;
    });

    $("timeSeg").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      applySessionMin(Number(b.dataset.val), "seg");
    });

    $("timeQuick1").addEventListener("click", function (e) {
      var b = e.target.closest("[data-min]"); if (!b) return;
      applySessionMin(Number(b.dataset.min), "quick1");
    });

    $("roadmapCard").addEventListener("click", function (e) {
      var b = e.target.closest("[data-rm]"); if (!b) return;
      applySessionMin(Number(b.dataset.rm), "roadmap");
      toast("입문 로드맵 " + Number(b.dataset.rm) + "분으로 맞췄습니다.");
    });

    [["timeRange", "range"], ["timeNum", "num"]].forEach(function (pair) {
      var id = pair[0], src = pair[1];
      $(id).addEventListener("input", function () { applySessionMin(this.value, src, false, true); });
      $(id).addEventListener("change", function () { applySessionMin(this.value, src, true); });
      $(id).addEventListener("blur", function () { applySessionMin(this.value, src, true); });
    });

    $("consentMain").addEventListener("change", function () {
      S.consent = this.checked;
      refreshCTA();
    });

    $("faceToggle").addEventListener("change", function () {
      S.faceOn = this.checked;
      $("faceBox").hidden = !this.checked;
      if (!this.checked) clearFace();
    });

    $("faceFile").addEventListener("change", function () {
      var f = this.files && this.files[0]; if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        S.faceURL = String(r.result);
        $("facePreview").src = S.faceURL;
        $("facePreviewRow").hidden = false;
        toast("얼굴은 이 기기 메모리에만 있습니다.");
      };
      r.readAsDataURL(f);
    });

    $("faceClear").addEventListener("click", clearFace);
    updateBmi();
    syncTimeUI();
    renderSportChips();
    S.plan = planInfo(S.sessionMin);
  }

  function renderSportChips() {
    syncOrder();
    qsa("#sportChips .chip").forEach(function (x) {
      var on = x.dataset.val === "none" ? S.sports.length === 0 : S.sports.indexOf(x.dataset.val) >= 0;
      x.classList.toggle("active", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var field = $("sportPriField");
    if (!field) return;
    field.hidden = S.sports.length < 2;
    if (S.sports.length < 2) {
      $("sportPriChips").innerHTML = "";
    } else {
      $("sportPriChips").innerHTML = orderedSports().map(function (k) {
        var on = k === S.sportMain;
        var nm = window.MultiSport ? window.MultiSport.label(k) : k;
        return '<button type="button" class="chip' + (on ? " active" : "") + '" data-pri="' + k + '" role="radio" aria-checked="' + (on ? "true" : "false") + '">' + nm + '</button>';
      }).join("");
    }

    var multi = $("multiModeField");
    if (multi) {
      multi.hidden = S.sports.length < 2;
      $("equalToggle").checked = !!S.equalSplit;
      var box = $("sportOrderBox");
      var btn = $("btnOrder");
      if (S.equalSplit) {
        S.orderOpen = false;
        if (box) box.hidden = true;
        if (btn) btn.hidden = true;
      } else {
        if (btn) btn.hidden = false;
        if (box) {
          box.hidden = !S.orderOpen;
          box.innerHTML = S.orderOpen ? orderedSports().map(function (k, i) {
            var nm = window.MultiSport ? window.MultiSport.label(k) : k;
            return '<div class="order-row"><span class="order-n">' + (i + 1) + '순위</span><b>' + nm + '</b>' +
              '<span class="order-btns"><button type="button" data-mv="-1" data-i="' + i + '" aria-label="' + nm + ' 위로"' + (i === 0 ? " disabled" : "") + '>↑</button>' +
              '<button type="button" data-mv="1" data-i="' + i + '" aria-label="' + nm + ' 아래로"' + (i === orderedSports().length - 1 ? " disabled" : "") + '>↓</button></span></div>';
          }).join("") : "";
          if (btn) btn.textContent = S.orderOpen ? "순서 접기" : "1·2·3순위 순서 지정";
        }
      }
    }

    var hint = $("sportHint");
    if (hint) {
      hint.textContent = S.sports.length >= 2
        ? (S.equalSplit
          ? S.sports.length + "종목 병행 · 모두 동일(균등)로 나눕니다. 순서 없이 같은 비중입니다."
          : S.sports.length + "종목 병행 · " + orderedSports().map(function (k, i) { return (i + 1) + "순위 " + (window.MultiSport ? window.MultiSport.label(k) : k); }).join(" · ") + " 배분으로 계산합니다.")
        : "2개 이상 고르면 병행 장단점과 주간 최적 배분을 STEP 4·5에서 보여 드립니다.";
    }
  }

  /* ---------- 스케줄 유동 ---------- */
  function applyFlexSummary() {
    var act = activeSchedule().filter(function (d) { return d.min > 0; });
    var total = act.reduce(function (a, d) { return a + d.min; }, 0);
    if (act.length) {
      S.sessions = clamp(act.length, 1, 6);
      S.sessionMin = clamp(Math.round(total / act.length), 1, 90);
    }
    if ($("weekSummary")) {
      $("weekSummary").textContent = act.length
        ? (act.length > 6 ? "주 " + act.length + "회 · 대표 " + S.sessionMin + "분 · 총 " + total + "분 (계획은 주 6회 기준)" : "주 " + act.length + "회 · 대표 " + S.sessionMin + "분 · 총 " + total + "분")
        : "모든 요일이 0분입니다. 한 곳 이상 시간을 넣어 주세요.";
    }
    renderWeekPlan();
    syncTimeUI();
    S.plan = planInfo(S.sessionMin);
  }

  function renderWeekPlan() {
    var box = $("weekPlan");
    if (!box || !window.MultiSport) return;
    var act = activeSchedule().filter(function (d) { return d.min > 0; });
    if (!act.length) { box.innerHTML = ""; return; }
    var plan = window.MultiSport.dayAssign(activeSchedule(), S.sports.length ? orderedSports() : [], S.sportMain, S.equalSplit, 0);
    box.innerHTML = '<div class="wk-row">' + plan.map(function (d) {
      return '<span class="wk-chip" style="--c:' + (d.color || "#94a3b8") + '"><b>' + d.dow + '</b>' + (S.sports.length ? esc(d.label) : "운동") + '<i>' + d.load + '</i><small>' + d.min + '분</small></span>';
    }).join("") + '</div>';
  }

  function renderWeekRows() {
    var box = $("weekRows");
    if (!box) return;
    var presets = [0, 20, 40, 60];
    box.innerHTML = DAYS.map(function (d) {
      var v = Number(S.schedule[d] || 0);
      var chips = presets.map(function (m) {
        var on = m === v;
        return '<button type="button" class="chip mini' + (on ? " active" : "") + '" data-wd="' + d + '" data-min="' + m + '">' + (m === 0 ? "휴식" : m + "분") + '</button>';
      }).join("");
      return '<div class="week-row"><b>' + d + '</b><div class="chips">' + chips + '</div>' +
        '<input type="number" data-wi="' + d + '" min="0" max="180" step="5" value="' + v + '" inputmode="numeric" aria-label="' + d + '요일 운동 시간(분)"></div>';
    }).join("");
    applyFlexSummary();
  }

  function clearFace() {
    S.faceURL = null;
    $("facePreviewRow").hidden = true;
    $("facePreview").removeAttribute("src");
    if ($("faceFile")) $("faceFile").value = "";
  }

  /* ---------- STEP 1 미니 프리뷰(완료 예시) ---------- */
  function renderMiniPreview() {
    if (!window.Avatar) return;
    var sh = shapeById("standard");
    if (!sh) return;
    var nowP = shapeParams(sh);
    var t = { shoulder: 0.004, waist: -0.012, hip: 0.004 };
    var nextP = {
      shoulderFrac: nowP.shoulderFrac * (1 + t.shoulder),
      waistFrac: nowP.waistFrac * (1 + t.waist),
      hipFrac: nowP.hipFrac * (1 + t.hip),
      legRatio: nowP.legRatio, cva: nowP.cva
    };
    window.Avatar.render($("mpNow"), nowP, null);
    window.Avatar.render($("mpNext"), nextP, null);
    var swr0 = nowP.shoulderFrac / nowP.waistFrac;
    var swr1 = nextP.shoulderFrac / nextP.waistFrac;
    if ($("mpStats")) {
      $("mpStats").innerHTML = '<div><span>어깨/허리</span><b class="num">' + swr0.toFixed(2) + ' → ' + swr1.toFixed(2) + '</b></div>' +
        '<div><span>허리 폭</span><b class="num down">−1.2%</b></div>' +
        '<div><span>어깨 폭</span><b class="num up">+0.4%</b></div>';
    }
  }

  function updateBmi() {
    var b = bmi();
    var word = b < 18.5 ? "낮은 편" : b < 23 ? "정상 범위" : b < 25 ? "과체중 경계" : "높은 편";
    $("bmiHint").textContent = "BMI " + b.toFixed(1) + " · " + word + " (기록용 참고값, 체지방률은 계산하지 않습니다)";
  }

  /* ================= STEP 2 ================= */
  /*@v090:entry 실시간 촬영 코치 진입 — 촬영 단계 카드에 버튼을 주입합니다(HTML 무수정). */
  function injectLiveCoachEntry() {
    var input = $("mediaInput");
    if (!input || $("btnLiveCoach")) return;
    var card = input.closest ? input.closest(".card") : null;
    if (!card) return;
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "btnLiveCoach";
    btn.className = "lc-entry";
    btn.innerHTML = '<span class="lc-entry-ic" aria-hidden="true">📸</span><span>코치와 함께 찍기' +
      '<small>정면 → 45° → 측면 → 후면, 실시간으로 알려 드려요</small></span>';
    btn.addEventListener("click", function () {
      if (window.LiveCoach && window.LiveCoach.open) { window.LiveCoach.open(); return; }
      toast("코치를 불러오지 못했습니다. 사진으로 진행해 주세요.");
    });
    var hint = card.querySelector(".hint");
    var title = card.querySelector(".card-title");
    if (hint && hint.parentNode === card) card.insertBefore(btn, hint.nextSibling);
    else if (title && title.parentNode === card) card.insertBefore(btn, title.nextSibling);
    else card.insertBefore(btn, card.firstChild);
  }

  /*@v090:live 코치 녹화본을 기존 영상 분석 파이프라인으로 넘깁니다. */
  function runLiveCapture(file, meta) {
    if (!file) return false;
    S.files = [file];
    S.source = "video";
    S.scan = null; S.scanRun = false; S.rec = null; S.goal = null;
    S.scanCapture = meta || null;
    if ($("fileStatus")) {
      $("fileStatus").textContent = meta && meta.seconds
        ? "코치 촬영본: " + meta.seconds + "초 · " + (meta.stagesPassed || 0) + "/4 각도"
        : "코치 촬영본을 분석합니다.";
    }
    if ($("btnAnalyze")) $("btnAnalyze").disabled = false;
    goOnb("2b");
    runScan("video");
    return true;
  }

  function bindStep2() {
    injectLiveCoachEntry();
    $("mediaInput").addEventListener("change", function () {
      S.files = Array.prototype.slice.call(this.files || []);
      S.scan = null; S.scanRun = false; S.rec = null; S.goal = null;
      S.scanCapture = null;
      if (!S.files.length) {
        $("fileStatus").textContent = "아직 선택한 파일이 없습니다.";
        S.source = null;
      } else {
        var v = S.files.filter(function (f) { return f.type.indexOf("video") === 0; });
        var im = S.files.filter(function (f) { return f.type.indexOf("image") === 0; });
        S.source = v.length ? "video" : "photos";
        $("fileStatus").textContent = v.length
          ? "선택됨: " + v[0].name + " · " + (v[0].size / 1048576).toFixed(1) + "MB"
          : "선택됨: 사진 " + Math.min(im.length, 5) + "장" + (im.length > 5 ? " (앞 5장만 사용)" : "");
      }
      if ($("btnAnalyze")) $("btnAnalyze").disabled = !S.files.length;
      refreshCTA();
    });

    $("btnAnalyze").addEventListener("click", function () {
      if (!S.files.length) { toast("영상이나 사진을 먼저 선택해 주세요."); return; }
      S.scanRun = false;
      goOnb("2b");
      runScan(S.source);
    });

    $("btnDemo").addEventListener("click", function () {
      S.files = []; S.source = "demo"; S.scanRun = false; S.rec = null; S.goal = null;
      goOnb("2b");
      runScan("demo");
    });

    $("selfChips").addEventListener("click", function (e) {
      var b = e.target.closest("[data-val]"); if (!b) return;
      S.selfState = b.dataset.val;
      qsa(".chip", this).forEach(function (x) {
        var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
      });
      if (S.shapeId) pickNow(S.shapeId);
    });

    $("btnSkipScan").addEventListener("click", function () {
      S.source = "skip";
      if (!S.scan) S.scan = window.Analysis.selfReport(profile(), S.selfState);
      S.rec = null;
      $("shapePick").hidden = false;
      renderNowPicker();
      try { $("shapePick").scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
      toast("먼저 지금 내 모습과 비슷한 그림을 하나 골라 주세요.");
    });

    /*@v070:cancel 분석 중 언제든 취소할 수 있게 합니다(무한 대기 방지). */
    if ($("btnScanCancel")) $("btnScanCancel").addEventListener("click", function () { cancelScan(""); });
  }

  function onEnterStep2() {
    var home = S.envs[0] === "home";
    $("splitHomeNote").hidden = !home;
    $("splitCard").style.borderColor = home ? "#bfe6df" : "";
    $("splitCard").style.background = home ? "linear-gradient(180deg,#f7fdfc,#fff)" : "";
    $("fileStatus").textContent = S.files.length ? $("fileStatus").textContent : "아직 선택한 파일이 없습니다.";
  }

  /* ================= STEP 3 ================= */
  function setScanProgress(pct, title, sub) {
    $("scanRing").style.setProperty("--p", Math.round(pct) + "%");
    $("scanPct").textContent = Math.round(pct) + "%";
    if (title) $("scanTitle").textContent = title;
    if (sub != null) $("scanSub").textContent = sub;
    var marks = [["load", 22], ["frames", 52], ["pose", 78], ["select", 94], ["measure", 100]];
    qsa("#scanList li").forEach(function (li) {
      var need = 0;
      marks.forEach(function (m) { if (m[0] === li.dataset.k) need = m[1]; });
      li.classList.toggle("done", pct >= need);
      li.classList.remove("active");
    });
    var next = null;
    for (var i = 0; i < marks.length; i++) { if (pct < marks[i][1]) { next = marks[i][0]; break; } }
    if (next) { var el = qsa('#scanList li[data-k="' + next + '"]')[0]; if (el) el.classList.add("active"); }
  }

  function resetScanUI() {
    S.scanBusy = true;
    $("frameGrid").innerHTML = "";
    $("frameNote").textContent = "";
    $("gateCard").innerHTML = "";
    $("engineNotice").hidden = true;
    setScanProgress(2, "준비 중", "포즈 엔진을 불러옵니다.");
    refreshCTA();
  }

  /*@v070:scan*/
  /* 진행 표시가 stallMs 동안 멈추면 안내하고, timeoutMs를 넘으면 자동으로 멈춥니다. */
  function scanTouch() { S.scanTouchedAt = Date.now(); }

  function stopScanWatch() {
    if (S.scanWatch) { clearInterval(S.scanWatch); S.scanWatch = null; }
  }

  function startScanWatch(token) {
    stopScanWatch();
    scanTouch();
    S.scanStartedAt = Date.now();
    var stallMs = Number(CFG.analysis && CFG.analysis.stallMs) || 20000;
    var limitMs = Number(CFG.analysis && CFG.analysis.timeoutMs) || 120000;
    S.scanWatch = setInterval(function () {
      if (token !== S.scanToken || !S.scanBusy) { stopScanWatch(); return; }
      var now = Date.now();
      if (!S.scanStalled && now - (S.scanTouchedAt || now) >= stallMs) {
        S.scanStalled = true;
        if ($("scanStall")) $("scanStall").hidden = false;
        if ($("scanStallText")) $("scanStallText").textContent = "응답이 " + Math.round(stallMs / 1000) + "초 넘게 없습니다. 분석이 멈춘 상태일 수 있습니다 — [분석 취소]로 멈추고 다시 시도해 주세요.";
      }
      if (now - S.scanStartedAt >= limitMs) cancelScan("분석이 " + Math.round(limitMs / 1000) + "초를 넘어 자동으로 멈췄습니다. 다시 시도해 주세요.");
    }, 800);
  }

  function cancelScan(reason) {
    S.scanCancelled = true;
    S.scanToken = (S.scanToken || 0) + 1;
    S.scanBusy = false;
    S.scanRun = false;
    S.scanStalled = false;
    stopScanWatch();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = true;
    if ($("scanStall")) $("scanStall").hidden = true;
    setScanProgress(0, "분석을 취소했습니다", "다시 시도하거나 '지금 내 체형' 그림으로 진행할 수 있습니다.");
    goOnb(2);
    toast(reason || "분석을 취소했습니다. 다시 시작할 수 있습니다.");
  }

  function runScan(mode) {
    S.scanRun = true;
    S.scanCancelled = false;
    S.scanStalled = false;
    S.scanToken = (S.scanToken || 0) + 1;
    var token = S.scanToken;
    resetScanUI();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = false;
    if ($("scanStall")) $("scanStall").hidden = true;
    startScanWatch(token);
    var p = profile();

    if (mode === "demo") {
      var t0 = Date.now();
      var iv = setInterval(function () {
        if (token !== S.scanToken) { clearInterval(iv); return; }
        scanTouch();
        var k = clamp((Date.now() - t0) / 1100, 0, 1);
        var pct = 8 + k * 88;
        var title = pct < 30 ? "샘플 프레임 준비" : pct < 60 ? "포즈·각도 예시 계산" : pct < 90 ? "5각도 선별" : "비율 정리";
        setScanProgress(pct, title, "샘플 데모로 화면 흐름을 재생합니다.");
      }, 90);
      setTimeout(function () {
        clearInterval(iv);
        if (token !== S.scanToken) return;
        setScanProgress(100, "분석 완료", "샘플 결과입니다.");
        finishScan(window.Analysis.demo(p));
      }, 1200);
      return;
    }

    var isVideo = mode === "video";
    var hooks = {
      onStage: function (name) { scanTouch(); setScanProgress(12, "포즈 엔진 준비", name + " 중…"); },
      onFrame: function (frac, count) {
        scanTouch();
        var pct = 26 + frac * 58;
        setScanProgress(pct, count ? "프레임 " + count + "개 분석" : "프레임 분석",
          isVideo ? "영상에서 5각도를 찾는 중입니다." : "사진에서 각도를 찾는 중입니다.");
      },
      /*@v070:abort 취소를 누르면 분석 루프가 다음 프레임에서 멈춥니다. */
      cancelled: function () { return !!S.scanCancelled || token !== S.scanToken; }
    };

    var runner = isVideo
      ? window.Analysis.analyzeVideo(S.files[0], hooks)
      : window.Analysis.analyzeImages(S.files, hooks);

    runner.then(function (res) {
      if (token !== S.scanToken) return;
      setScanProgress(100, "5각도 선별 완료", "비율과 신뢰도를 정리했습니다.");
      finishScan(res);
    }).catch(function (err) {
      if (token !== S.scanToken || (err && err.message === "aborted")) return;
      var fb = window.Analysis.fallback(p, (err && err.message) || "unknown");
      $("engineNotice").hidden = false;
      $("engineNoticeText").textContent = "엔진을 불러오지 못했습니다(" + ((err && err.message) || "unknown") + "). 화면 체험용 간이 추정으로 진행합니다.";
      setScanProgress(100, "간이 모드", "엔진 없이 화면을 이어갑니다.");
      finishScan(fb, true);
      toast("엔진을 불러오지 못해 간이 모드로 진행합니다.");
    });
  }

  function finishScan(res, failed) {
    if (S.scanCancelled) return;
    stopScanWatch();
    if ($("btnScanCancel")) $("btnScanCancel").hidden = true;
    if ($("scanStall")) $("scanStall").hidden = true;
    S.scan = res;
    /*@v090:capture 코치 촬영 메타를 결과·스캔 기록에 함께 남깁니다. */
    if (S.scanCapture) res.capture = S.scanCapture;
    S.scanBusy = false;
    S.rec = null; S.goal = null;
    S.scanDone = res.engine === "mediapipe" && res.gate && res.gate.passed >= 4;
    renderFrames(res);
    renderGate(res, failed);
    refreshCTA();
    /*@v060:scan*/ if (window.V060 && window.V060.onScan) { try { window.V060.onScan(S.scan, failed); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
  }

  function renderFrames(res) {
    var box = $("frameGrid");
    box.innerHTML = "";
    res.picks.forEach(function (pk) {
      var d = document.createElement("div");
      d.className = "frame";
      d.innerHTML =
        (pk.thumb ? '<img src="' + pk.thumb + '" alt="' + pk.label + ' 프레임">' : '<div style="display:grid;place-items:center;height:100%;font-size:11px;color:#8b98a8">' + (pk.ok ? "샘플" : "없음") + '</div>') +
        '<span class="cap">' + pk.label + '</span>' +
        (pk.thumb || pk.ok ? '<span class="q ' + (pk.ok ? "ok" : "fail") + '"></span>' : "");
      box.appendChild(d);
    });
    $("frameNote").textContent = res.mode === "demo"
      ? "샘플 프레임입니다. 실제 스캔에서는 내 영상에서 뽑은 5장이 표시됩니다."
      : "선별된 5장입니다. 초록 점은 품질 확인 통과, 주황 점은 다시 찍으면 좋은 각도입니다.";
  }

  function renderGate(res, failed) {
    var box = $("gateCard");
    var html = "";
    if (res.mode === "demo") {
      html = '<div class="notice"><span>🎬</span><span><b>샘플 데모</b>로 계산했습니다. 촬영 없이 UI·추천·아바타·퀘스트 흐름을 끝까지 보는 용도이며, 내 몸의 측정값이 아닙니다.</span></div>';
    } else if (res.mode === "skip") {
      html = '<div class="notice warn"><span>⏭</span><span><b>촬영 없이 진행 중</b> · 원할 때 언제든 스캔을 추가할 수 있습니다. 아래 비율은 입력 1문항으로 계산한 <b>예시 값</b>입니다.</span></div>';
    } else if (res.mode === "fallback") {
      html = '<div class="notice warn"><span>⚠️</span><span>포즈 엔진을 불러오지 못해 <b>간이 모드</b>로 진행합니다. 측정값이 아니며, 다시 시도하면 정상 분석으로 바뀝니다.</span></div>';
    } else if (!res.metrics && (res.mode === "video" || res.mode === "photos")) {
      html = '<div class="notice warn"><span>📐</span><span><b>비율을 표시하지 않았습니다</b> — 정면·후면 실루엣을 읽지 못했습니다(예시값으로 채우지 않음). ' +
        (res.notes && res.notes.length ? esc(res.notes[0]) : '전신이 들어오게 다시 찍어 주세요.') + '</span></div>';
    } else if (res.gate.passed === 5) {
      html = '<div class="notice ok"><span>✅</span><span><b>5각도 확보</b> · 품질 확인 통과 (최대 각도 오차 ' + res.gate.maxErr + '°, 허용 12°) · 이번 스캔 신뢰도 <b>' + res.reliability + '</b></span></div>';
    } else {
      var miss = res.picks.filter(function (p) { return !p.ok; });
      var photoMode = res.mode === "photos";
      html = '<div class="notice warn"><span>📷</span><span><b>' + res.gate.passed + '/5 각도 확보</b> — ' +
        miss.map(function (m) { return m.label + "(" + m.why + ")"; }).join(", ") +
        (photoMode
          ? '. 사진을 더 올리면 각도가 채워집니다. 지금도 1장으로 추천·미리보기를 볼 수 있습니다.'
          : '. 회전을 더 천천히 하거나 정면·측면에서 2초 정지해 다시 찍으면 채워집니다. 이 기록으로도 계속 볼 수 있습니다.') +
        '</span></div>';
    }
    if (res.notes && res.notes.length) {
      html += '<div class="card tight"><p class="tiny" style="margin:0">' + res.notes.map(function (n) { return "· " + n; }).join("<br>") + '</p></div>';
    }
    /*@v090:확신도 코치 촬영이면 신뢰도와 사유 1줄을 결과 맨 위에 붙입니다. */
    if (res.capture) {
      var cf = res.capture.confidence || "보통";
      var why = res.capture.confidenceReason || "";
      /* 5각도 게이트는 실제 분석이 돈 경우에만 뜻이 있습니다(간이 모드는 0/5). */
      var realScan = res.mode === "video" || res.mode === "photos" || res.mode === "mediapipe";
      if (realScan && res.gate && res.gate.passed < 4) { cf = "낮음"; why = res.gate.passed + "/5 각도만 확보"; }
      if (!realScan) why = "포즈 엔진을 못 써서 5각도 확인은 건너뜁니다 · " + why;
      html = '<p class="cap-line ' + (cf === "높음" ? "hi" : cf === "낮음" ? "lo" : "") + '">🎯 촬영 신뢰도 <b>' + cf + '</b> · ' +
        esc(why) + ' <span class="tiny">(코치 촬영 ' + (res.capture.seconds || 0) + '초 · ' + (res.capture.stagesPassed || 0) + '/4 각도)</span></p>' + html;
    }
    if (res.mode === "video" || res.mode === "photos" || res.mode === "fallback") {
      html += '<div class="btn-row" style="margin-bottom:14px">' +
        '<button type="button" class="btn btn-outline btn-sm" id="btnRetake">다시 찍기</button>' +
        (res.gate.passed < 5 ? '<button type="button" class="btn btn-outline btn-sm" id="btnAddScan">스캔 추가</button>' : '') +
        '</div>';
    }
    box.innerHTML = html;

    var rt = $("btnRetake");
    if (rt) rt.addEventListener("click", function () { goOnb(2); });
    var as = $("btnAddScan");
    if (as) as.addEventListener("click", function () { goOnb(2); });
  }

  /* ================= 다중 종목 병행 분석 ================= */
  function multiModel() {
    if (!window.MultiSport || S.sports.length < 2) return null;
    return window.MultiSport.build({
      sports: orderedSports(), main: S.sportMain, sessions: S.sessions,
      level: S.level, sessionMin: S.sessionMin, envs: S.envs,
      solution: S.multiSolution || "auto", equal: S.equalSplit, goal: S.goal
    });
  }

  /* ---------- 오늘 할 일 · 비중 바 · 스탯 4칸 ---------- */
  function todayPreview() {
    if (!S.goal || !window.Quests) return "";
    try {
      var q = window.Quests.build(questState(), S.goal, { condition: S.condition, boost: S.boost, joints: S.joints });
      var g = q.daily.filter(function (x) { return x.key === "main"; })[0];
      if (!g) return "";
      return g.items.slice(0, 3).map(function (it) { return it.name; }).join(" · ");
    } catch (e) { return ""; }
  }

  function mixBarHTML(sp) {
    if (!sp || !sp.length) return "";
    return '<div class="mix-bar" role="img" aria-label="주간 비중">' +
      sp.map(function (s) { return '<span style="width:' + s.pct + '%;background:' + (s.color || "#94a3b8") + '"></span>'; }).join("") +
      '</div><div class="mix-legend">' +
      sp.map(function (s) {
        return '<span><i style="background:' + (s.color || "#94a3b8") + '"></i>' + esc(s.label) + ' <b>' + s.pct + '%</b>' +
          (s.sessions > 0 ? ' <em>주 ' + s.sessions + '회</em>' : ' <em>격주</em>') + '</span>';
      }).join("") + '</div>';
  }

  function arrows(n) {
    if (!n) return '<span class="dim">—</span>';
    return '<span class="up">' + new Array(n + 1).join("▲") + '</span>';
  }

  function statCellsHTML(st) {
    if (!st) return "";
    return '<div class="stat4">' +
      '<div class="stat"><span class="k">심폐</span><span class="v">' + arrows(st.cardio) + '</span></div>' +
      '<div class="stat"><span class="k">상체</span><span class="v">' + arrows(st.upper) + '</span></div>' +
      '<div class="stat"><span class="k">하체</span><span class="v">' + arrows(st.lower) + '</span></div>' +
      '<div class="stat' + (st.fatigueWarn ? " warn" : "") + '"><span class="k">피로주의</span><span class="v">' + (st.fatigueWarn ? "⚠️" : '<span class="dim">—</span>') + '</span></div>' +
      '</div>';
  }

  function accHTML(summary, body, open) {
    return '<details class="acc"' + (open ? " open" : "") + '><summary>' + summary +
      ' <span class="acc-ic" aria-hidden="true">▾</span></summary><div class="acc-body">' + body + '</div></details>';
  }

  function weekChipsHTML() {
    if (!window.MultiSport) return "";
    var sports = S.sports.length ? orderedSports() : [];
    var days = activeSchedule().some(function (d) { return d.min > 0; })
      ? activeSchedule()
      : window.MultiSport.defaultDays(S.sessions);
    var a = window.MultiSport.dayAssign(days, sports, S.sportMain, S.equalSplit, 0);
    var b = window.MultiSport.dayAssign(days, sports, S.sportMain, S.equalSplit, 1);
    function row(label, arr) {
      return '<div class="wk-row"><span class="wk-k">' + label + '</span>' + arr.map(function (d) {
        return '<span class="wk-chip" style="--c:' + (d.color || "#94a3b8") + '"><b>' + d.dow + '</b>' + (sports.length ? esc(d.label) : "운동") + '<small>' + d.min + '분</small></span>';
      }).join("") + '</div>';
    }
    return '<div class="week-chips">' + row("1주차", a) + row("2주차", b) + '</div>';
  }

  function renderMulti() {
    var m = multiModel();
    var full = $("multiCard"), comp = $("multiCard5");
    var names = S.sports.map(function (k) { return window.MultiSport ? window.MultiSport.label(k) : k; }).join(" + ");
    var st = window.MultiSport && S.sports.length ? window.MultiSport.stats({ sports: orderedSports(), main: S.sportMain, sessions: S.sessions, equal: S.equalSplit, goal: S.goal }) : null;

    if (full) {
      if (!m) {
        full.innerHTML = S.sports.length === 1
          ? '<div class="card tight"><p class="tiny" style="margin:0">주종목 <b>' + esc(names) + '</b> 단일 종목입니다. 2개 이상 고르면 병행 장단점·주간 배분 카드가 여기에 생깁니다.</p></div>'
          : "";
      } else {
        var detail = (m.brake ? '<p class="notice warn" style="margin:0 0 12px"><span aria-hidden="true">🛑</span><span>' + esc(m.brake) + '</span></p>' : "") +
          m.blocks.map(function (b) {
            return '<div class="multi-block"><div class="mb-title"><span aria-hidden="true">' + b.icon + '</span>' + esc(b.title) + '</div>' +
              '<ul class="multi-list">' + b.items.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + '</ul></div>';
          }).join("");
        full.innerHTML = '<div class="card multi-card">' +
          '<div class="row between" style="margin-bottom:2px">' +
          '<h3 class="card-title" style="margin:0">다중 종목 병행 분석</h3>' +
          '<span class="badge">' + esc(names) + '</span></div>' +
          '<p class="mix-title">주간 비중</p>' + mixBarHTML(m.split) +
          statCellsHTML(st) +
          '<div class="today-do"><b>오늘 할 일</b><span>' + esc(todayPreview() || "오늘 세션을 계산합니다.") + '</span></div>' +
          accHTML("자세히 — 장점·주의점·주간 배분·늘리는 순서", detail) +
          '</div>';
      }
    }

    if (comp) {
      var box = $("multiCard5");
      if (!m) { if (box) { box.innerHTML = ""; } renderMultiSolve(); return; }
      var sol = (m.solutions || []).filter(function (s) { return s.id === m.solution; })[0];
      var alloc = (m.blocks[2] && m.blocks[2].items) || [];
      var allocHTML = '<ul class="multi-list">' + alloc.map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("") + '</ul>' +
        (m.brake ? '<p class="notice warn" style="margin-top:10px"><span aria-hidden="true">🛑</span><span>' + esc(m.brake) + '</span></p>' : "");
      comp.innerHTML = '<div class="card">' +
        '<div class="row between"><h3 class="card-title" style="margin:0">종목 배분 · ' + esc(names) + '</h3>' +
        '<span class="badge">' + (S.equalSplit ? "균등" : "1순위 " + esc(window.MultiSport.label(m.mainKey))) + '</span></div>' +
        mixBarHTML(m.split) + statCellsHTML(st) +
        (sol && sol.id === "biweekly" ? weekChipsHTML() : "") +
        '<div class="today-do"><b>오늘 할 일</b><span>' + esc(todayPreview() || "오늘 세션을 계산합니다.") + '</span></div>' +
        accHTML("주간 배분·세션 길이 자세히", allocHTML) +
        '</div>';
      renderMultiSolve();
    }
  }

  /* ---------- 시간 부족 해법 3종 선택 ---------- */
  function renderMultiSolve() {
    var box = $("multiSolve5");
    if (!box) return;
    if (!window.MultiSport || S.sports.length < 2) { box.innerHTML = ""; return; }
    var sols = window.MultiSport.solutions({
      sports: S.sports, main: S.sportMain, sessions: S.sessions,
      sessionMin: S.sessionMin, level: S.level
    });
    if (!sols.length) { box.innerHTML = ""; return; }
    var body = '<p class="hint" style="margin:0 0 10px">"불가"로 막지 않습니다. 고르면 주간·월간 배분이 그 자리에서 다시 짜입니다.</p>' +
      sols.map(function (s) {
        var on = (S.multiSolution || "auto") === s.id;
        return '<button type="button" class="sol-card' + (on ? " on" : "") + '" data-sol="' + s.id + '">' +
          '<span class="t"><span>' + esc(s.title) + '</span><span class="badge ' + (on ? "ok" : "gray") + '">' + (on ? "선택됨" : "선택") + '</span></span>' +
          '<span class="d">' + esc(s.detail) + '</span>' +
          (s.id === "biweekly" && weekChipsHTML() ? weekChipsHTML() : '<span class="w">' + s.weekly.map(function (w) { return esc(w); }).join("<br>") + '</span>') +
          '<span class="e">' + esc(s.effect) + '</span></button>';
      }).join("");
    box.innerHTML = '<div class="card">' +
      '<div class="row between"><h3 class="card-title" style="margin:0">시간이 모자랄 때 · 해법 3</h3><span class="badge">하나 선택</span></div>' +
      accHTML("해법 3종 펼쳐 보기", body) + '</div>';
  }

  /* ---------- 하체 · 러닝 안전선 ---------- */
  function renderRunSafety() {
    var box = $("runSafety5");
    if (!box) return;
    var hasRun = S.sports.indexOf("run") >= 0;
    var lower = S.sports.indexOf("weight") >= 0 || (S.goal && S.goal.priority && S.goal.priority.some(function (p) {
      return p === "thigh" || p === "ham" || p === "glute" || p === "midGlute";
    }));
    if (!hasRun || !lower) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="card tight" style="margin-bottom:14px">' +
      accHTML('하체·러닝 안전선 (읽어 두세요)', '<p class="small" style="margin:0">' + esc(window.MultiSport.RUN_SAFETY) + '</p>') +
      '</div>';
  }

  /* ---------- DUP: 고중량 · 저중량 교차 ---------- */
  function renderDup() {
    var card = $("dupCard");
    if (!card) return;
    var allowed = S.level === "adv" || (S.goal && S.goal.id === "B");
    card.hidden = !allowed;
    var toggle = $("dupToggle");
    if (!allowed) {
      S.dup = false;
      if (toggle) toggle.checked = false;
      return;
    }
    if (toggle) toggle.checked = !!S.dup;
    var body = $("dupBody");
    if (!body) return;
    if (!S.dup) {
      body.innerHTML = '<p class="hint" style="margin-top:8px">켜면 이번 주 루틴을 <b>고중량일 · 저중량 고반복일</b>로 번갈아 다시 짜 보여 드립니다. 주 동작은 그대로 두고 중량·반복만 바뀝니다.</p>';
      return;
    }
    var q = window.Quests.build(S, S.goal, { dup: true });
    var d = q.dup;
    if (!d) { body.innerHTML = ""; return; }
    body.innerHTML = '<div class="dup-table">' + d.rows.map(function (r) {
      return '<div class="dup-row ' + (r.heavy ? "h" : "l") + '"><span class="dd">' + r.day + '</span><span class="dl">' + r.label +
        '</span><span class="dr">' + r.rep + '</span><span class="drt">' + r.rest + '</span></div>';
    }).join("") + '</div>' +
      '<p class="tiny" style="margin-top:8px">' + d.note + '</p>' +
      '<p class="notice warn" style="margin-top:8px"><span aria-hidden="true">⚠️</span><span>' + d.caution + '</span></p>';
  }

  /* ================= 촬영 건너뛰기 — 지금 체형을 그림으로 고르기 ================= */
  var SHAPES = {
    male: [
      { id: "slim", name: "마른 슬림형", desc: "폭이 좁고 선이 곧음", swr: 1.85, shMul: 0.92, hipMul: 1.02, leg: 0.004, cva: 0 },
      { id: "standard", name: "표준 균형형", desc: "상·하체 고르게", swr: 1.62, shMul: 1.00, hipMul: 1.10, leg: 0, cva: 0 },
      { id: "waist", name: "복부·허리 중심", desc: "허리 폭이 상대적으로 큼", swr: 1.28, shMul: 0.98, hipMul: 1.06, leg: -0.002, cva: -1 },
      { id: "upper", name: "넓은 상체형", desc: "어깨·등이 발달", swr: 1.95, shMul: 1.14, hipMul: 1.00, leg: 0, cva: 1 },
      { id: "hip", name: "하체·골반 중심", desc: "골반·엉덩이가 넓음", swr: 1.55, shMul: 0.94, hipMul: 1.30, leg: 0.004, cva: 0 }
    ],
    female: [
      { id: "slim", name: "마른 슬림형", desc: "폭이 좁고 선이 곧음", swr: 1.68, shMul: 0.92, hipMul: 1.04, leg: 0.004, cva: 0 },
      { id: "standard", name: "표준 균형형", desc: "상·하체 고르게", swr: 1.48, shMul: 1.00, hipMul: 1.18, leg: 0, cva: 0 },
      { id: "waist", name: "복부·허리 중심", desc: "허리 폭이 상대적으로 큼", swr: 1.18, shMul: 0.97, hipMul: 1.10, leg: -0.002, cva: -1 },
      { id: "upper", name: "넓은 상체형", desc: "어깨·등이 발달", swr: 1.78, shMul: 1.12, hipMul: 1.02, leg: 0, cva: 1 },
      { id: "hip", name: "하체·골반 중심", desc: "골반·엉덩이가 넓음", swr: 1.36, shMul: 0.93, hipMul: 1.34, leg: 0.004, cva: 0 }
    ]
  };

  function shapeList() { return SHAPES[S.gender] || SHAPES.male; }

  function shapeById(id) {
    var l = shapeList();
    for (var i = 0; i < l.length; i++) if (l[i].id === id) return l[i];
    return null;
  }

  function round3(v) { return Math.round(v * 1000) / 1000; }
  function round2(v) { return Math.round(v * 100) / 100; }

  function shapeBase() {
    return window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
  }

  /* 고른 예시 체형을 비율(fraction)로 바꿉니다 — 아바타·추천·타임라인 공통 출발선. */
  function shapeMetrics(sh) {
    var m = shapeBase();
    var out = {};
    Object.keys(m).forEach(function (k) { out[k] = m[k]; });
    var shF = m.shoulderFrac * sh.shMul;
    var waF = shF / sh.swr;
    var hipF = waF * sh.hipMul;
    out.shoulderFrac = round3(shF);
    out.waistFrac = round3(waF);
    out.hipFrac = round3(hipF);
    out.swr = round2(out.shoulderFrac / out.waistFrac);
    out.shoulderHip = round2(out.shoulderFrac / out.hipFrac);
    out.legRatio = Math.round((m.legRatio + (sh.leg || 0)) * 1000) / 1000;
    out.cva = Math.round(m.cva + (sh.cva || 0));
    return out;
  }

  function shapeParams(sh) {
    var m = shapeMetrics(sh);
    return {
      shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac,
      legRatio: m.legRatio, cva: m.cva
    };
  }

  function shapeName() {
    var sh = S.shapeId ? shapeById(S.shapeId) : null;
    return sh ? sh.name : "";
  }

  function shapeCardsHTML(compact) {
    var grid = '<div class="shape-grid">' + shapeList().map(function (sh) {
      var sel = S.shapeId === sh.id ? " sel" : "";
      return '<button type="button" class="shape-card' + sel + '" data-shape="' + sh.id + '">' +
        '<span class="fig-box"><svg viewBox="0 0 100 100" data-shape-fig="' + sh.id + '"></svg></span>' +
        '<b>' + sh.name + '</b><small>' + sh.desc + '</small></button>';
    }).join("") + '</div>';
    var note = '<p class="tiny" style="margin:4px 0 0">예시 비율입니다(측정값 아님). 나중에 영상·사진을 올리면 실제 비율로 다시 계산합니다.</p>';

    if (compact) {
      var open = S.shapeId ? " hidden" : "";
      return '<div class="card">' +
        '<div class="row between">' +
        '<h3 class="card-title" style="margin:0">출발선 체형 <span class="badge ' + (S.shapeId ? "ok" : "gray") + '">' + (shapeName() || "아직 안 고름") + '</span></h3>' +
        '<button type="button" class="btn btn-outline btn-sm" data-shape-toggle>' + (S.shapeId ? "바꾸기" : "고르기") + '</button></div>' +
        '<p class="hint" style="margin:6px 0 0">지금 체형과 가장 비슷한 그림을 고르면, 그 비율에서 목표까지의 변화를 계산합니다.</p>' +
        '<div class="shape-more" data-shape-grid' + open + ' style="margin-top:10px">' + grid + note + '</div>' +
        '</div>';
    }
    return '<div class="card">' +
      '<h3 class="card-title" style="margin:0">지금 내 체형과 가장 비슷한 그림은?</h3>' +
      '<p class="hint" style="margin:6px 0 10px">숫자 대신 그림으로 출발선을 고릅니다. 고른 체형에서 목표 체형까지의 변화를 계산해 드려요.</p>' +
      grid + note + '</div>';
  }

  function paintShapeFigs(scope) {
    if (!window.Avatar) return;
    qsa("[data-shape-fig]", scope).forEach(function (svg) {
      var sh = shapeById(svg.getAttribute("data-shape-fig"));
      if (sh) window.Avatar.render(svg, shapeParams(sh), null);
    });
  }

  function bindShapePick(el) {
    if (!el || el.dataset.boundShape) return;
    el.dataset.boundShape = "1";
    el.addEventListener("click", function (e) {
      var tg = e.target.closest("[data-shape-toggle]");
      if (tg) {
        var box = el.querySelector("[data-shape-grid]");
        if (box) {
          box.hidden = !box.hidden;
          tg.textContent = box.hidden ? (S.shapeId ? "바꾸기" : "고르기") : "접기";
        }
        return;
      }
      var b = e.target.closest("[data-shape]");
      if (!b) return;
      applyShape(b.dataset.shape);
    });
  }

  function renderShapePick(el, compact) {
    if (!el) return;
    el.innerHTML = shapeCardsHTML(compact);
    paintShapeFigs(el);
    bindShapePick(el);
  }

  /* ---------- 온보딩 2: [지금 내 모습 고르기] ---------- */
  function renderNowPicker() {
    var el = $("shapePick");
    if (!el) return;
    el.innerHTML = nowPickerHTML();
    paintShapeFigs(el);
    if (!S.boundNowPicker) {
      S.boundNowPicker = true;
      el.addEventListener("click", function (e) {
        var n = e.target.closest("[data-now]");
        if (n) { pickNow(n.dataset.now); return; }
        if (e.target.closest("#btnShapeNext")) {
          if (!S.scan && !S.shapeId) { toast("지금 체형과 비슷한 그림을 먼저 골라 주세요."); return; }
          goOnb(3);
        }
      });
    }
  }

  function nowPickerHTML() {
    var sel = S.shapeId;
    var grid = shapeList().map(function (sh) {
      var on = sel === sh.id ? " sel" : "";
      return '<button type="button" class="shape-card' + on + '" data-now="' + sh.id + '">' +
        '<span class="fig-box"><svg viewBox="0 0 100 100" data-shape-fig="' + sh.id + '"></svg></span>' +
        '<b>' + sh.name + '</b><small>' + sh.desc + '</small>' +
        (on ? '<span class="shape-check" aria-hidden="true">✓</span>' : "") + '</button>';
    }).join("");
    var sh = sel ? shapeById(sel) : null;
    return '<div class="card wizard-card">' +
      '<div class="wiz-step"><span class="wiz-n">1</span><span class="wiz-k">지금 내 모습 고르기</span><span class="wiz-of">2단계 중 1</span></div>' +
      '<h3 class="card-title" style="margin:8px 0 0">[지금 내 모습 고르기]</h3>' +
      '<p class="hint" style="margin:6px 0 10px">숫자 대신 그림으로 출발선을 고릅니다. 가장 비슷한 그림 하나를 탭하세요.</p>' +
      '<div class="shape-grid">' + grid + '</div>' +
      '<p class="tiny">예시 비율입니다(측정값 아님). 나중에 영상·사진을 올리면 실제 비율로 다시 계산합니다.</p>' +
      '<div class="wiz-foot">' +
      '<span class="wiz-pick">' + (sh ? "고른 체형 · <b>" + sh.name + "</b>" : "아직 안 골랐습니다") + '</span>' +
      '<button type="button" class="btn btn-primary" id="btnShapeNext"' + (sh ? "" : " disabled") + '>다음: 목표 고르기 →</button>' +
      '</div></div>';
  }

  function pickNow(id) {
    var sh = shapeById(id);
    if (!sh) return;
    S.shapeId = id;
    if (!S.scan || S.scan.mode !== "mediapipe") S.scan = window.Analysis.selfReport(profile(), S.selfState || "normal");
    S.scan.metrics = shapeMetrics(sh);
    S.scan.mode = "skip";
    S.scan.reliability = "자기 기록";
    S.scan.notes = [
      "촬영 없이 고른 체형 예시 '" + sh.name + "'의 비율을 출발선으로 썼습니다. 측정값이 아닙니다.",
      "원할 때 언제든 촬영을 추가하면 실제 비율로 바꿔 다시 볼 수 있습니다."
    ];
    S.scanDone = false;
    S.wizard.rec = null;
    renderNowPicker();
    refreshCTA();
    toast("출발선을 '" + sh.name + "'(으)로 잡았습니다. 다음은 목표입니다.");
  }

  /* ---------- 온보딩 3: [되고 싶은 목표 고르기] ---------- */
  function renderGoalPicker() {
    var el = $("onbGoal");
    if (!el) return;
    if (!S.scan) {
      S.scan = window.Analysis.selfReport(profile(), S.selfState || "normal");
    }
    /* #5 계측 실패 스캔을 자가 기록으로 바꿔치기하지 않습니다 — 목표 계산만 예시를 씁니다. */
    var goalBase = (S.scan && S.scan.metrics) ? S.scan.metrics : window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    if (!S.rec) S.rec = window.Recommend.build(goalBase, profile());
    var rec = S.rec;
    var goals = rec.all.map(function (g) {
      var on = S.goal && S.goal.id === g.id ? " sel" : "";
      var t = g.target || {};
      var parts = [];
      if (t.shoulder) parts.push("어깨 " + (t.shoulder > 0 ? "+" : "") + (t.shoulder * 100).toFixed(1) + "%");
      if (t.waist) parts.push("허리 " + (t.waist > 0 ? "+" : "") + (t.waist * 100).toFixed(1) + "%");
      if (t.hip) parts.push("하체 " + (t.hip > 0 ? "+" : "") + (t.hip * 100).toFixed(1) + "%");
      return '<button type="button" class="wiz-goal' + on + '" data-wizgoal="' + g.id + '">' +
        '<span class="wiz-pair"><span class="wf"><svg viewBox="0 0 100 100" data-pair-now="' + g.id + '"></svg></span>' +
        '<span class="wiz-arrow" aria-hidden="true">→</span>' +
        '<span class="wf next"><svg viewBox="0 0 100 100" data-pair-next="' + g.id + '"></svg></span></span>' +
        '<span class="wiz-body"><b>' + g.code + ". " + esc(g.name) + '</b><em>' + esc(g.tag) + '</em>' +
        '<span class="wiz-delta">' + parts.join(" · ") + '</span></span>' +
        (g.id === rec.primary.id ? '<span class="badge" style="position:absolute;top:8px;right:8px">추천</span>' : "") +
        (on ? '<span class="shape-check" aria-hidden="true">✓</span>' : "") + '</button>';
    }).join("");
    el.innerHTML = '<div class="wiz-goals" style="margin-top:0">' + goals + '</div>' +
      '<p class="tiny" style="margin-top:10px">' + (S.goal ? "고른 목표 · <b>" + esc(S.goal.name) + "</b>" : "목표를 하나 골라 주세요") + '</p>';
    paintWizardPairs(el);
    if (!S.boundGoalPicker) {
      S.boundGoalPicker = true;
      el.addEventListener("click", function (e) {
        var g = e.target.closest("[data-wizgoal]");
        if (!g) return;
        var found = S.rec.all.filter(function (x) { return x.id === g.dataset.wizgoal; })[0];
        if (!found) return;
        S.goal = found;
        renderGoalPicker();
        refreshCTA();
      });
    }
  }

  function paintWizardPairs(scope) {
    if (!window.Avatar) return;
    var m = S.scan && S.scan.metrics ? S.scan.metrics : null;
    if (!m) return;
    var nowP = { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, cva: m.cva };
    qsa("[data-pair-now]", scope).forEach(function (svg) { window.Avatar.render(svg, nowP, null, { ghost: true }); });
    qsa("[data-pair-next]", scope).forEach(function (svg) {
      var id = svg.getAttribute("data-pair-next");
      var g = S.rec ? S.rec.all.filter(function (x) { return x.id === id; })[0] : null;
      if (!g) return;
      var t = g.target || {};
      window.Avatar.render(svg, {
        shoulderFrac: nowP.shoulderFrac * (1 + (t.shoulder || 0)),
        waistFrac: nowP.waistFrac * (1 + (t.waist || 0)),
        hipFrac: nowP.hipFrac * (1 + (t.hip || 0)),
        legRatio: nowP.legRatio, cva: nowP.cva
      }, null);
    });
  }

  function finishOnb() {
    if (!S.goal) { toast("목표를 하나 골라 주세요."); return; }
    saveOnboarding();
    enterMain(S.onbEdit ? "body" : "today");
  }

  function applyShape(id) {
    var sh = shapeById(id);
    if (!sh) return;
    S.shapeId = id;
    if (!S.scan) S.scan = window.Analysis.selfReport(profile(), S.selfState || "normal");
    S.scan.metrics = shapeMetrics(sh);
    S.scan.mode = "skip";
    S.scan.reliability = "자기 기록";
    S.scan.notes = [
      "촬영 없이 고른 체형 예시 '" + sh.name + "'의 비율을 출발선으로 썼습니다. 측정값이 아닙니다.",
      "원할 때 언제든 촬영을 추가하면 실제 비율로 바꿔 다시 볼 수 있습니다."
    ];
    S.rec = null; S.goal = null; S.lastParams = null;
    if (S.appRendered) {
      renderStep4();
      toast("출발선을 '" + sh.name + "'(으)로 바꿨습니다. 같은 화면에서 목표를 다시 골라 주세요.");
    } else {
      $("shapePick").hidden = true;
      goOnb(3);
    }
  }

  /* ================= STEP 4 ================= */
  function renderStep4() {
    if (!S.scan) { S.scan = window.Analysis.demo(profile()); }
    /* #5 계측 실패한 실제 스캔은 예시값으로 채우지 않습니다(숫자 대신 재촬영 안내). */
    var noMeasure = !S.scan.metrics && (S.scan.mode === "video" || S.scan.mode === "photos");
    if (!S.scan.metrics && !noMeasure) S.scan.metrics = window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    /* 추천 계산만은 자가 상태 예시를 씩니다 — 화면에는 측정값으로 표시하지 않습니다. */
    var recBase = S.scan.metrics || window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    if (!S.rec) S.rec = window.Recommend.build(recBase, profile());

    renderBanner();
    renderMetrics();
    prepFigures();

    var pick4 = $("shapePick4");
    if (pick4) {
      var skipMode = S.scan.mode === "skip";
      pick4.hidden = !skipMode;
      if (!pick4.hidden) renderShapePick(pick4, true);
    }

    if (noMeasure) {
      /* 비율 숫자가 있는 추천·카탈로그는 감춥니다(비교·추천은 재촬영 뒤에). */
      recSections(true);
      return;
    }
    recSections(false);

    var p = S.rec.primary;
    $("recPrimary").innerHTML =
      '<div class="rec-head">' +
      figHTML(p, "lg") +
      '<div class="rec-copy"><span class="rec-rank">1순위 추천</span>' +
      '<h3 class="rec-title">' + p.code + ". " + p.name + '</h3>' +
      '<p class="rec-sub">' + p.tag + " · " + p.desc + '</p></div>' +
      '<span class="badge">AI 제안</span></div>' +
      '<ul class="rec-why">' +
      '<li><span class="lbl">관찰</span><span>' + p.why.obs + '</span></li>' +
      '<li><span class="lbl">이유</span><span>' + p.why.why + '</span></li>' +
      '<li><span class="lbl">기간</span><span>' + p.why.period + '</span></li>' +
      '<li><span class="lbl">리스크</span><span>' + p.why.risk + '</span></li>' +
      '</ul>' +
      '<div class="scores">' + scoreBars(p) + '</div>' +
      '<button type="button" class="btn btn-dark btn-sm" data-pick="' + p.id + '" style="margin-top:14px">이 방향으로 할게요</button>';

    $("recAlts").innerHTML = S.rec.alts.map(function (a) {
      return '<button type="button" class="alt-card" data-pick="' + a.id + '">' +
        figHTML(a, "sm") +
        '<span class="alt-body"><span class="t"><span>' + a.code + ". " + a.name + '</span><span class="badge gray">' + a.tag + '</span></span>' +
        '<span class="d">' + a.why.why + '</span></span></button>';
    }).join("");

    renderCatalog();
    paintFigures($("recPrimary"));
    paintFigures($("recAlts"));
    renderMulti();

    if (!S.bound4) {
      S.bound4 = true;
      $("recPrimary").addEventListener("click", pickHandler);
      $("recAlts").addEventListener("click", pickHandler);
      $("catalog").addEventListener("click", pickHandler);
    }
  }

  function scoreBars(p) {
    var rows = [
      ["가시속도", p.axes.speed], ["골격적합", p.axes.fit],
      ["실행가능성", p.axes.feas], ["종목정합", p.axes.sport]
    ];
    return rows.map(function (r) {
      return '<div class="score"><span>' + r[0] + '</span><span class="bar"><i style="width:' + Math.round(r[1] * 100) + '%"></i></span><span class="pct">' + Math.round(r[1] * 100) + '</span></div>';
    }).join("");
  }

  /* #5 계측 실패 스캔에서는 추천·카탈로그 블록 전체(제목 포함)를 접습니다. */
  function recSections(hide) {
    var anchor = null;
    Array.prototype.forEach.call(document.querySelectorAll(".acc-body h3.sec"), function (h) {
      if ((h.textContent || "").indexOf("1순위 추천") >= 0) anchor = h;
    });
    if (!anchor) return;
    var el = anchor;
    while (el) {
      if (el.nodeType === 1) {
        el.hidden = !!hide;
        if (el.id === "catalog") {
          var nx = el.nextElementSibling;
          if (nx && nx.tagName === "P") { nx.hidden = !!hide; break; }
        }
      }
      el = el.nextElementSibling;
    }
  }

  function renderBanner() {
    var b = $("modeBanner"), m = S.scan.mode;
    if (!S.scan.metrics && (m === "video" || m === "photos")) {
      b.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span>📐</span><span><b>이번 스캔은 측정값이 없습니다</b> — 정면·후면 실루엣을 읽지 못해 비율을 표시하지 않았습니다(예시값으로 채우지 않음). ' +
        '<button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">다시 찍기 →</button>' +
        ' 또는 체형 그림으로 출발선을 고를 수 있습니다.</span></div>';
    } else if (m === "skip") {
      b.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span>⏭</span><span><b>촬영 없이 진행 중</b>' + (shapeName() ? " · 출발선 '" + shapeName() + "'" : "") + ' · 예시 비율입니다. 바꾸고 싶으면 체형 탭의 추천 근거에서 다시 고르고, 실제 비율을 원하면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">스캔 추가하기 →</button></span></div>';
    } else if (m === "demo") {
      b.innerHTML = '<div class="notice" style="margin-bottom:14px"><span>🎬</span><span>샘플 데모로 보고 있습니다. 실제 내 기록으로 바꾸려면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">영상·사진 올리기 →</button></span></div>';
    } else if (m === "fallback") {
      b.innerHTML = '<div class="notice warn" style="margin-bottom:14px"><span>⚠️</span><span>간이 모드로 보고 있습니다(엔진 미연결). 다시 시도하려면 <button type="button" class="ghost" id="bannerScan" style="padding:2px 4px;font-size:12px;font-weight:800;color:#0f766e">스캔 추가하기 →</button></span></div>';
    } else {
      b.innerHTML = "";
    }
    var btn = $("bannerScan");
    if (btn) btn.addEventListener("click", function () { S.onbEdit = true; $("onbCancel").hidden = false; goOnb(2); });

    $("modeNote").textContent = m === "skip"
      ? "촬영 없이 진행 중 · 예시 비율 기준 · 원할 때 언제든 스캔 추가 가능"
      : "";
  }

  function renderMetrics() {
    var m = S.scan.metrics || {};
    /* #5 정면 미검출이면 비율을 채우지 않습니다 — 예시값으로 메우지 않고 재촬영으로 보냅니다. */
    if (!S.scan.metrics && (S.scan.mode === "video" || S.scan.mode === "photos")) {
      $("metricGrid").innerHTML = '<div class="notice warn" style="grid-column:1/-1"><span>📐</span><span>' +
        '<b>이번 스캔은 비율을 표시하지 않습니다</b><br>' +
        '<span class="tiny">정면·후면 실루엣을 읽지 못했습니다. 예시값으로 채우지 않고, 다시 찍으면 같은 화면에서 바로 계산합니다.</span>' +
        '<div class="btn-row" style="margin:8px 0 0">' +
          '<button type="button" class="btn btn-primary btn-sm" id="metricRetake">다시 찍기</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="metricLive">코치와 함께 찍기</button>' +
        '</div></span></div>';
      var mr = $("metricRetake");
      if (mr) mr.addEventListener("click", function () { goOnb(2); });
      var ml = $("metricLive");
      if (ml) ml.addEventListener("click", function () {
        goOnb(2);
        setTimeout(function () { if (window.LiveCoach) { try { window.LiveCoach.open(); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } } }, 120);
      });
      var badge0 = $("reliabilityBadge");
      badge0.textContent = "신뢰도 낮음 · 미검출";
      badge0.className = "badge warn";
      $("reliabilityLine").textContent = "측정값이 없어 비율·체형 그림은 비어 있습니다. 다시 찍으면 바로 계산합니다.";
      $("reliabilityNote").textContent = "폰을 세로로 세우고 2m 거리에서 머리 위 여백 10~15%, 발끝까지 보이게 찍어 주세요.";
      return;
    }
    var items = [
      ["어깨/허리 폭 (SWR)", fmt(m.swr, 2), ""],
      ["어깨/골반 폭비", fmt(m.shoulderHip, 2), ""],
      ["하체 비율", fmt(m.legRatio, 2), ""],
      ["몸통/허리 폭비", fmt(m.torsoRatio, 2), ""],
      ["어깨 기울기", fmt(m.shoulderTilt, 1), "°"],
      ["목 위치(귀–어깨)", fmt(m.cva, 0), "°"]
    ];
    $("metricGrid").innerHTML = items.map(function (it) {
      return '<div class="metric"><span class="k">' + it[0] + '</span><span class="v num">' + it[1] + (it[2] ? "<small>" + it[2] + "</small>" : "") + '</span></div>';
    }).join("");

    var rel = S.scan.reliability || "—";
    var badge = $("reliabilityBadge");
    badge.textContent = "신뢰도 " + rel;
    badge.className = "badge " + (rel === "보통" ? "gray" : rel === "자기 기록" ? "warn" : "warn");

    if (S.scan.mode === "skip") {
      $("reliabilityLine").textContent = "사진 없이 고른 체형 예시" + (shapeName() ? "('" + shapeName() + "')" : "") + " 기준입니다. 측정값이 아닙니다.";
      $("reliabilityNote").textContent = "실제 비율은 영상을 올리면 같은 화면에서 바로 다시 계산됩니다.";
    } else if (S.scan.mode === "demo") {
      $("reliabilityLine").textContent = "샘플 데모 값입니다. 내 몸의 측정값이 아닙니다.";
      $("reliabilityNote").textContent = "";
    } else {
      $("reliabilityLine").textContent = "이번 스캔 신뢰도: " + rel + " · 절대 cm는 쓰지 않고 비율·추세만 봅니다.";
      var land = S.scan.frame && S.scan.frame.portrait === false;
      $("reliabilityNote").textContent = (land ? "가로로 찍힌 영상입니다. 폰을 세로로 세우면 인물이 화면을 크게 채워 정확도가 올라갑니다. " : "") +
        "같은 조건(같은 거리·조명·복장)에서 다시 찍은 값과 비교할 때 의미가 생깁니다.";
    }
  }

  /* ---------- STEP 4 · 체형을 그림으로 (현재 흐린 회색 + 12주 후 색) ---------- */
  function figBase() {
    var m = S.scan && S.scan.metrics ? S.scan.metrics : null;
    if (!m) return null;
    return {
      shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac,
      legRatio: m.legRatio, cva: m.cva
    };
  }

  function figTarget(goal) {
    var base = figBase();
    if (!base || !goal || !goal.target) return base;
    var t = goal.target;
    return {
      shoulderFrac: base.shoulderFrac * (1 + (Number(t.shoulder) || 0)),
      waistFrac: base.waistFrac * (1 + (Number(t.waist) || 0)),
      hipFrac: base.hipFrac * (1 + (Number(t.hip) || 0)),
      legRatio: base.legRatio, cva: base.cva
    };
  }

  var FIG = { now: null, goals: {} };

  function prepFigures() {
    FIG.now = figBase();
    FIG.goals = {};
    if (!S.rec) return;
    S.rec.all.forEach(function (g) { FIG.goals[g.id] = figTarget(g); });
  }

  function figHTML(goal, size) {
    var cls = "fig-box" + (size ? " " + size : "");
    if (!goal || !goal.id || !FIG.goals[goal.id]) return '<span class="' + cls + ' empty" aria-hidden="true">🔒</span>';
    return '<span class="' + cls + '" aria-hidden="true">' +
      '<svg class="fig-now" viewBox="0 0 100 100" data-fig="' + goal.id + '" data-var="now"></svg>' +
      '<svg class="fig-next" viewBox="0 0 100 100" data-fig="' + goal.id + '" data-var="next"></svg>' +
      '</span>';
  }

  function paintFigures(scope) {
    if (!window.Avatar || !scope) return;
    qsa("[data-fig]", scope).forEach(function (svg) {
      var id = svg.getAttribute("data-fig");
      var p = svg.getAttribute("data-var") === "now" ? FIG.now : FIG.goals[id];
      if (p) window.Avatar.render(svg, p, null);
    });
  }

  function renderCatalog() {
    var items = [];
    var byId = {};
    S.rec.all.forEach(function (a) { byId[a.id] = a; });

    ["A", "B", "C", "D", "E"].forEach(function (id) {
      var a = byId[id];
      if (id === "D" && !a) {
        items.push({ id: "D", name: "종목 특화 · 수영/러닝/골프·라켓/웨이트", desc: "주종목을 고르면 열립니다. STEP 1에서 주종목을 선택하세요.", disabled: true, goal: null });
        return;
      }
      if (!a) return;
      items.push({ id: a.id, code: a.code, name: a.name, desc: a.why.why, tag: a.tag, rank: a.rank, goal: a });
    });
    if (S.gender === "female" && byId.F) {
      var f = byId.F;
      items.push({ id: f.id, code: f.code, name: f.name, desc: f.why.why, tag: f.tag, rank: f.rank, goal: f });
    }

    $("catalog").innerHTML = items.map(function (it) {
      var sel = S.goal && S.goal.id === it.id;
      return '<button type="button" class="cat-item' + (sel ? " selected" : "") + '"' + (it.disabled ? " disabled" : "") + ' data-pick="' + it.id + '">' +
        figHTML(it.goal, "md") +
        '<span class="radio"></span>' +
        '<span class="cat-body"><span class="t">' + (it.code ? it.code + ". " : "") + it.name +
        (it.rank === 1 ? '<span class="tagline">추천 1순위</span>' : "") + '</span>' +
        '<span class="d">' + it.desc + '</span></span></button>';
    }).join("");
    paintFigures($("catalog"));
  }

  function pickHandler(e) {
    var b = e.target.closest("[data-pick]");
    if (!b || b.disabled) return;
    var id = b.dataset.pick;
    var found = S.rec.all.filter(function (a) { return a.id === id; })[0];
    if (!found) { toast("이 방향은 STEP 1의 주종목을 고르면 열립니다."); return; }
    S.goal = found;
    qsa(".cat-item").forEach(function (x) { x.classList.toggle("selected", x.dataset.pick === id); });
    if (S.appRendered) { renderStep5(); renderBodyStats(); }
    refreshCTA();
    toast(found.code + ". " + found.name + " 방향을 골랐습니다.");
  }

  /* ================= STEP 5 ================= */
  function K() {
    var f = { 1: 0.55, 2: 0.80, 3: 1.00, 4: 1.12, 5: 1.20 }[S.effort.freq] || 1;
    var d = { "0": 0.70, "50": 0.85, "80": 1.00, "100": 1.08 }[S.effort.diet] || 1;
    var s = { hi: 1.00, mid: 0.95, lo: 0.88 }[S.effort.sleep] || 1;
    return clamp(f * d * s, 0.60, 1.25);
  }

  function deltaAt(metric, t) {
    if (!S.goal) return 0;
    var target = Math.abs(S.goal.target[metric] || 0);
    if (!target || t <= 0) return 0;
    var rate = target / 12;
    var capT = Math.min(CAPABS[metric], CAP12[metric] * (t / 12));
    return clamp(rate * K() * t, 0, capT);
  }

  function paramsAt(t) {
    var m = S.scan.metrics;
    return {
      shoulderFrac: m.shoulderFrac * (1 + deltaAt("shoulder", t)),
      waistFrac: m.waistFrac * (1 - deltaAt("waist", t)),
      hipFrac: m.hipFrac * (1 + deltaAt("hip", t)),
      legRatio: m.legRatio,
      cva: m.cva
    };
  }

  /* ---------- STEP 5 · 오늘 원터치 설정 ---------- */
  /* ================= v0.3.0 · 분할 · 세트 기록 ================= */
  var RECOVERY = {
    shoulder: { name: "월 슬라이드", detail: "10회 × 2세트 · 어깨 바깥돌림 밴드 15회" },
    knee: { name: "의자 스쿼트(절반 범위)", detail: "10회 × 2세트 · 앉아서 무릎 펴기 15회" },
    waist: { name: "버드독", detail: "8회/쪽 × 2세트 · 고양이-소 자세 10회" }
  };
  var SITE_LABEL = { shoulder: "어깨", knee: "무릎", waist: "허리" };

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function repTarget(detail) {
    var m = /(\d+)\s*[×xX]\s*(\d+)/.exec(String(detail || ""));
    if (m) return Math.max(1, Math.round(Number(m[2])));
    m = /(\d+)\s*회/.exec(String(detail || ""));
    if (m) return Math.max(1, Number(m[1]));
    return 8;
  }

  function splitConfig() {
    if (!window.Splits) return null;
    var rec = window.Splits.recommend({ sessions: S.sessions, level: S.level, sports: orderedSports() });
    var choice = S.splitChoice || "auto";
    return { key: choice === "auto" ? rec.key : choice, rec: rec, choice: choice };
  }

  /*@v070:sched 사용자가 실제로 운동하는 요일(분>0) — 고정/유동 모두 같은 저장 구조입니다. */
  function splitSchedule() {
    var days = [];
    DAYS.forEach(function (d, i) { if (Number(S.schedule[d] || 0) > 0) days.push(i); });
    return { days: days, mode: S.scheduleMode, force: !!S.pullToday };
  }

  function syncSplit(date) {
    var c = splitConfig();
    if (!c || !window.Log) return null;
    var st = window.Log.getSplit();
    var changed = false;
    if (st.key !== c.key) { st.key = c.key; st.dayIndex = 0; changed = true; }
    if ((st.choice || "auto") !== c.choice) { st.choice = c.choice; changed = true; }
    st.sessions = S.sessions;
    if (changed) window.Log.setSplit(st);
    S.splitKey = st.key;
    S.splitToday = window.Splits.today(st, date || new Date(), splitSchedule());
    S.splitState = st;
    return S.splitToday;
  }

  function renderSplitCard() {
    var card = $("splitCardToday");
    if (!card) return;
    var t = S.splitToday || syncSplit();
    if (!t || !window.Splits) { card.hidden = true; return; }
    card.hidden = false;
    if ($("splitDayTitle")) $("splitDayTitle").textContent = t.rest ? "오늘은 회복일" : "오늘은 Day " + t.dayNo + " · " + t.label + (t.doneToday ? " · 완료 ✓" : "");
    if ($("splitSelect")) {
      var opts = [["auto", "자동 추천"]].concat(window.Splits.ORDER.map(function (k) { return [k, window.Splits.DEFS[k].short]; }));
      $("splitSelect").innerHTML = opts.map(function (o) {
        return '<option value="' + o[0] + '"' + ((S.splitChoice || "auto") === o[0] ? " selected" : "") + '>' + o[1] + '</option>';
      }).join("");
    }
    if ($("splitWeek")) {
      $("splitWeek").innerHTML = (t.week || []).map(function (d) {
        return '<div class="split-cell' + (d.rest ? " rest" : " on") + (d.today ? " today" : "") + '" role="listitem" title="' + esc(d.label) + '">' +
          '<b>' + d.dow + '</b><i>' + (d.rest ? "쉼" : "D" + d.dayNo) + '</i></div>';
      }).join("");
    }
    if ($("splitNext")) $("splitNext").textContent = (t.rest ? "다음 훈련: Day " : t.doneToday ? "오늘 완료 · 다음 훈련: Day " : "다음: Day ") + t.next.dayNo + " · " + t.next.label;
    if ($("splitRecovery")) {
      $("splitRecovery").hidden = !t.note || !!t.doneToday;
      /*@v070:pull 계획상 쉼인 날에도 원하면 오늘 Day를 당겨서 할 수 있습니다. */
      $("splitRecovery").innerHTML = esc(t.note || "") +
        (t.rest && t.pullable ? ' <button type="button" class="pr-apply" data-split-pull="1">오늘 당기기</button>' : "");
    }
  }

  /* 입문 시간 사다리 — 사용자가 고른 시간을 존중하며 '다음 단계'만 제안합니다. */
  function stepFromMinutes(min) {
    var T = window.Progression ? window.Progression.TIME : [];
    var i = 0;
    for (var k = 0; k < T.length; k++) if (min >= T[k].min) i = k;
    return i;
  }

  function weekSessions() {
    if (!window.Log) return 0;
    var from = window.Log.shift(window.Log.todayKey(), -6);
    return window.Log.allSessions().filter(function (s) {
      return s.date >= from && (s.done || s.legacy || Number(s.volume) > 0);
    }).length;
  }

  function lastRirMin() {
    if (!window.Log) return null;
    var day = window.Log.sessionOf();
    if (!day || !day.exercises || !Object.keys(day.exercises).length) day = window.Log.lastSessionBefore();
    if (!day || !day.exercises) return null;
    var vals = [];
    Object.keys(day.exercises).forEach(function (n) {
      (day.exercises[n].sets || []).forEach(function (s) {
        if (s && s.done !== false && s.rir != null && Number(s.reps) > 0) vals.push(Number(s.rir));
      });
    });
    return vals.length ? Math.min.apply(null, vals) : null;
  }

  function renderLadder() {
    var el = $("ladderLine");
    if (!el || !window.Progression || !window.Log) return;
    var i = stepFromMinutes(S.sessionMin);
    var t = window.Progression.timeNext({
      step: i, sessionsAtStep: weekSessions(), painFree: (window.Log.summary().painDays7 || 0) === 0,
      rirMin: lastRirMin(), weeksAtTarget: 0
    });
    if (!t.next) {
      el.innerHTML = "입문 시간 사다리 · 지금 <b>" + S.sessionMin + "분</b> — 30분 상급 구간입니다. 통증 0이면 유지하세요.";
      return;
    }
    if (S.sessionMin > t.next.min) {
      el.innerHTML = "입문 시간 사다리 · 지금 <b>" + S.sessionMin + "분</b> — 사다리 상단(30분)보다 길게 잡았습니다. 통증 0이면 유지하세요.";
      return;
    }
    el.innerHTML = "입문 시간 사다리 · 지금 <b>" + t.current.label + "</b> · " + esc(t.reason) +
      (t.ready ? ' <button type="button" class="pr-apply" data-ladder-go="' + t.next.min + '">' + t.next.label + '로</button>' : "");
  }

  function renderVolumeLine() {
    var el = $("volumeLine");
    if (!el || !window.Log) return;
    var s = window.Log.summary();
    var prev = window.Log.lastSessionBefore();
    if (!s.todayVolume && !s.todaySets) {
      el.textContent = prev
        ? "지난 세션 " + window.Log.lastDoneLabel() + " · 오늘은 세트 번호를 누르면 볼륨이 쌓입니다."
        : "세트를 기록하면 총 볼륨(kg)과 추정 1RM이 여기 계산됩니다.";
      return;
    }
    var diff = prev ? s.todayVolume - Number(prev.volume || 0) : 0;
    el.innerHTML = "오늘 볼륨 <b>" + fmtNum(s.todayVolume) + "kg</b> · " + s.todaySets + "세트" +
      (prev ? " · 지난 세션 " + fmtNum(prev.volume) + "kg보다 " + (diff >= 0 ? "+" : "−") + fmtNum(Math.abs(diff)) + "kg" : "");
  }

  /* ---------- 오늘의 세트 기록 카드(본운동) ---------- */
  function loggedFor(name) {
    return (window.Log && name) ? window.Log.setsFor(name) : [];
  }

  function painSitesOf(name) {
    if (S.painBrake[name]) return [S.painBrake[name].site];
    if (window.Log && window.Log.painOf) return window.Log.painOf(name);
    return [];
  }

  function setLogHTML(d, total, load, prev) {
    var logged = loggedFor(d.name);
    var target = repTarget(d.detail);
    var rows = "";
    for (var i = 0; i < total; i++) {
      var lg = logged[i] || {};
      var pf = prev && prev.sets && prev.sets.length ? prev.sets[Math.min(i, prev.sets.length - 1)] : null;
      var kg = lg.kg != null && Number(lg.kg) > 0 ? Number(lg.kg)
        : (load && load.custom ? Number(load.kg)
          : (pf && Number(pf.kg) > 0 ? Number(pf.kg) : (load ? Number(load.kg) : 0)));
      var reps = lg.reps != null && Number(lg.reps) > 0 ? Number(lg.reps) : (pf && Number(pf.reps) > 0 ? Number(pf.reps) : target);
      var rir = lg.rir != null ? lg.rir : (pf && pf.rir != null ? pf.rir : "");
      var on = !!(lg.done && Number(lg.reps) > 0);
      rows += '<div class="sl-row' + (on ? " done" : "") + '" data-sl="' + i + '">' +
        '<button type="button" class="sl-n" data-sl-done="' + i + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + esc(d.name) + " " + (i + 1) + '세트 완료">' + (i + 1) + '</button>' +
        '<div class="sl-kg">' +
          '<button type="button" class="sl-step" data-sl-kg="' + i + '" data-d="-1" aria-label="1kg 줄이기">−1</button>' +
          '<button type="button" class="sl-step" data-sl-kg="' + i + '" data-d="-0.5" aria-label="0.5kg 줄이기">−.5</button>' +
          '<input class="sl-kgin" type="number" inputmode="decimal" min="0" step="0.5" value="' + kgNum(kg) + '" data-sl-kgin="' + i + '" aria-label="' + esc(d.name) + " " + (i + 1) + '세트 무게(kg)">' +
          '<button type="button" class="sl-step" data-sl-kg="' + i + '" data-d="0.5" aria-label="0.5kg 늘리기">+.5</button>' +
          '<button type="button" class="sl-step" data-sl-kg="' + i + '" data-d="1" aria-label="1kg 늘리기">+1</button>' +
        '</div>' +
        '<input class="sl-reps" type="number" inputmode="numeric" min="0" max="99" step="1" value="' + reps + '" data-sl-reps="' + i + '" aria-label="' + esc(d.name) + " " + (i + 1) + '세트 실제 횟수">' +
        '<select class="sl-rir" data-sl-rir="' + i + '" aria-label="' + esc(d.name) + " " + (i + 1) + '세트 여유(RIR)">' +
          '<option value=""' + (rir === "" ? " selected" : "") + '>RIR</option>' +
          [0, 1, 2, 3, 4, 5].map(function (n) { return '<option value="' + n + '"' + (String(rir) === String(n) ? " selected" : "") + '>' + n + '</option>'; }).join("") +
        '</select></div>';
    }
    return '<div class="set-log" role="group" aria-label="' + esc(d.name) + ' 세트별 기록">' +
      '<div class="sl-head"><span>세트</span><span>무게 kg</span><span>횟수</span><span>여유</span></div>' + rows + '</div>';
  }

  function progressionLine(d, load, prev) {
    if (!load || !window.Progression) return "";
    var st = window.Log ? window.Log.exState(d.name) : null;
    var pain = painSitesOf(d.name).length > 0;
    var prevKg = prev && prev.sets && prev.sets.length ? Number(prev.sets[prev.sets.length - 1].kg) : 0;
    var baseKg = prevKg > 0 ? prevKg : Number(load.kg);
    var sug = window.Progression.suggest({
      name: d.name, kind: load.kind, group: load.group, kg: baseKg,
      min: window.Weights.minOf(load.kind), targetReps: repTarget(d.detail),
      lastSets: prev ? prev.sets : [],
      extra2Streak: st ? st.extra2Streak : 0, failStreak: st ? st.failStreak : 0,
      rir: prev && prev.sets && prev.sets.length ? prev.sets[prev.sets.length - 1].rir : null,
      feedback: st ? st.lastFeedback : "", pain: pain
    });
    var cls = sug.action === "pain_hold" ? "pain" : (sug.action === "increase" || sug.action === "calibrate_up" || sug.action === "add_set") ? "up" : "hold";
    var before = prev
      ? "지난번 " + window.Weights.fmtNum(prev.sets[prev.sets.length - 1].kg) + "kg×" + prev.sets[prev.sets.length - 1].reps + " (" + window.Progress.shortDate(prev.date) + ")"
      : "처음 기록";
    var apply = (sug.action === "increase" || sug.action === "calibrate_up" || sug.action === "deload")
      ? ' <button type="button" class="pr-apply" data-pr-apply="1" data-pr-kg="' + sug.kg + '">1탭 적용</button>'
      : sug.action === "add_set" ? ' <button type="button" class="pr-apply" data-set-add="1">세트 1개 추가</button>' : "";
    return '<p class="pr-line ' + cls + '" data-pr="1">' + before + ' → <b>오늘 ' + window.Weights.fmtNum(sug.kg) + 'kg</b> · ' + esc(sug.reason) + apply + '</p>';
  }

  function painRowHTML(d) {
    var sites = painSitesOf(d.name);
    var p = S.painBrake[d.name] || (sites.length ? { site: sites[0], kg: 0, alt: RECOVERY[sites[0]] } : null);
    var html = '<div class="pain-row">' +
      '<button type="button" class="pain-btn" data-pain-open="1" aria-expanded="false">⚠ 통증이 왔어요</button>' +
      '<div class="pain-sites" hidden>' +
        ['shoulder', 'knee', 'waist'].map(function (s) { return '<button type="button" class="chip mini" data-pain-site="' + s + '">' + SITE_LABEL[s] + '</button>'; }).join("") +
      '</div></div>';
    if (p) {
      var alt = (p.alt || RECOVERY[p.site] || RECOVERY.shoulder);
      html += '<p class="pain-note">⚠ ' + SITE_LABEL[p.site || "shoulder"] + ' 통증 — 이 동작은 ' + (Number(p.kg) > 0 ? "무게 25% 낮춰 " + window.Weights.fmtNum(p.kg) + "kg로 동결" : "동결") +
        ' · 아프면 여기서 멈추고 회복 동작으로 바꾸세요: <b>' + alt.name + '</b> ' + alt.detail +
        ' <button type="button" class="pr-apply" data-pain-clear="1" style="background:#b42318">해제</button></p>';
    }
    return html;
  }

  function renderFbEffect() {
    var el = $("fbEffect");
    if (!el) return;
    var c = window.Progression ? window.Progression.calibrate(S.fb) : { icon: "🟡", label: "딱 적당", note: "그대로 유지" };
    el.textContent = c.icon + " " + c.label + " — " + c.note;
    qsa("#fbChips .chip").forEach(function (x) {
      var on = x.dataset.fb === S.fb;
      x.classList.toggle("active", on);
      x.setAttribute("aria-checked", on ? "true" : "false");
    });
    qsa("#painChipsFinish .chip").forEach(function (x) {
      var on = S.painFinish.indexOf(x.dataset.pain) >= 0;
      x.classList.toggle("active", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  function renderVolumeCard() {
    var grid = $("volGrid");
    if (!grid || !window.Log) return;
    var s = window.Log.summary();
    var cells = [
      ["이번 주 볼륨", fmtNum(s.weekVolume) + "kg"],
      ["누적 볼륨", fmtNum(s.totalVolume) + "kg"],
      ["최고 추정 1RM", s.bestE1rm ? window.Weights.fmtNum(s.bestE1rm) + "kg" : "—"],
      ["세션 · 연속", s.sessions + "회 · " + s.streak + "일"]
    ];
    grid.innerHTML = cells.map(function (c) {
      return '<div class="vol-cell"><span>' + c[0] + '</span><b>' + c[1] + '</b></div>';
    }).join("");
    if ($("volBadge")) $("volBadge").textContent = s.lastDate ? "최근 " + window.Progress.shortDate(s.lastDate) : "기록 없음";
    var list = $("lastSetsList");
    if (!list) return;
    var day = window.Log.sessionOf();
    if (!day || !day.exercises || !Object.keys(day.exercises).length) day = window.Log.lastSessionBefore();
    if (!day || !day.exercises || !Object.keys(day.exercises).length) {
      list.innerHTML = '<p class="ls-empty">아직 세트 기록이 없습니다. 오늘 본운동 카드에서 세트 번호를 누르면 kg·횟수·여유(RIR)가 저장되고, 다음 방문 때 그대로 프리필됩니다.</p>';
      return;
    }
    list.innerHTML = '<p class="tiny" style="margin:2px 0 0;font-weight:800">' + window.Progress.shortDate(day.date) + ' 세션 · 볼륨 ' + fmtNum(day.volume) + 'kg</p>' +
      Object.keys(day.exercises).map(function (n) {
        var e = day.exercises[n];
        var sets = (e.sets || []).filter(function (x) { return x && x.done !== false && Number(x.reps) > 0; });
        if (!sets.length) return "";
        return '<div class="ls-item"><div class="n">' + esc(n) + '</div><div class="s">' +
          sets.map(function (x) { return window.Weights.fmtNum(x.kg) + '×' + x.reps + (x.rir != null ? "(RIR " + x.rir + ")" : ""); }).join(" · ") +
          '</div><div class="v">볼륨 ' + fmtNum(window.Log.volume(sets)) + 'kg · 추정 1RM ' + window.Weights.fmtNum(window.Log.bestE1rm(sets)) + 'kg</div></div>';
      }).join("");
  }

  function renderSplitHint() {
    var el = $("splitHint");
    if (!el || !window.Splits) return;
    var c = splitConfig();
    if (!c) return;
    var lv = window.Quests ? window.Quests.LEVEL_LABEL[S.level] : S.level;
    el.innerHTML = "주 " + S.sessions + "회 · " + lv + " → <b>" + c.rec.name + "</b> 추천 (" + esc(c.rec.reason) + ")" +
      (S.splitChoice === "auto" ? "" : " · 직접 선택: <b>" + window.Splits.DEFS[S.splitChoice].name + "</b>");
  }

  function renderToday() {
    S.splitToday = syncSplit() || S.splitToday;
    renderSplitCard();
    var sports = orderedSports();
    var list = [["all", "전체"]].concat(sports.map(function (k) { return [k, (window.MultiSport ? window.MultiSport.label(k) : k) + "만"]; }));
    if (S.filterSport !== "all" && sports.indexOf(S.filterSport) < 0) S.filterSport = "all";
    if ($("filterChips")) {
      $("filterChips").innerHTML = list.map(function (p) {
        var on = S.filterSport === p[0];
        return '<button type="button" class="chip' + (on ? " active" : "") + '" data-filter="' + p[0] + '" aria-pressed="' + (on ? "true" : "false") + '">' + p[1] + '</button>';
      }).join("");
    }
    qsa("#condChips .chip").forEach(function (x) {
      var on = x.dataset.cond === S.condition;
      x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    if ($("btnHomeOnly")) {
      $("btnHomeOnly").classList.toggle("active", !!S.homeOnly);
      $("btnHomeOnly").setAttribute("aria-pressed", S.homeOnly ? "true" : "false");
    }
    qsa("#jointChips .chip").forEach(function (x) {
      var on = S.joints.indexOf(x.dataset.joint) >= 0;
      x.classList.toggle("active", on); x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if ($("btnBoost")) $("btnBoost").hidden = !(S.condition === "tired" || S.boost);
    if ($("todayBadge")) {
      var fl = S.filterSport === "all" ? "전체" : (window.MultiSport ? window.MultiSport.label(S.filterSport) : S.filterSport) + "만";
      var cd = { good: "😀 좋음", ok: "😐 보통", tired: "😫 피곤함" }[S.condition] || "보통";
      $("todayBadge").textContent = fl + " · " + cd + (S.homeOnly ? " · 집" : "") + (S.joints.length ? " · 조심 " + S.joints.length : "");
    }
    var g = S.todayQ ? S.todayQ.daily.filter(function (x) { return x.key === "main"; })[0] : null;
    if ($("todayLine")) {
      $("todayLine").innerHTML = g && g.items.length
        ? '<b>오늘 할 일</b> ' + g.items.slice(0, 3).map(function (it) {
          return esc(it.name) + (it.load ? ' ' + esc(window.Weights.kgText(it.load, it.load.kg)) : '') + ' <em>' + esc(String(it.detail || "").split(" · ")[0]) + '</em>';
        }).join(" · ") + (g.items.length > 3 ? ' <em>외 ' + (g.items.length - 3) + '개</em>' : "")
        : '<b>오늘 할 일</b> 잠시 후 계산합니다.';
    }
    var notes = [];
    if (S.splitToday && S.splitToday.rest) notes.push("오늘은 회복일 — 가볍게 걷기·가동성만 해도 좋습니다(아래는 회복용 축소 루틴).");
    if (S.condition === "tired") notes.push("피곤함 — 세트·항목을 줄인 회복 버전으로 바뀌었습니다.");
    if (S.boost) notes.push("몸 풀림 — 기본 세트에서 +1세트로 올렸습니다.");
    if (S.homeOnly) notes.push("오늘만 집(맨몸) 환경으로 계산합니다.");
    if (S.joints.length) {
      notes.push("부위 조심 — " + S.joints.map(function (j) { return { shoulder: "어깨", knee: "무릎", waist: "허리" }[j]; }).join("·") + " 부하 동작은 대체했습니다.");
    }
    if ($("todayNote")) $("todayNote").textContent = notes.join(" ");
    renderMuscle();
    renderVolumeLine();
    renderLadder();
  }

  /* ---------- STEP 5 · 지금 ↔ 목표(시점 선택) ---------- */
  function renderBA() {
    if (!S.scan || !S.scan.metrics || !S.goal || !window.Avatar) return;
    var m = S.scan.metrics;
    var idx = clamp(Number(S.timeIdx) || 0, 0, TIMES.length - 1);
    var weeks = TIMES[idx];
    var label = TIME_LABEL[idx];
    var now = { shoulderFrac: m.shoulderFrac, waistFrac: m.waistFrac, hipFrac: m.hipFrac, legRatio: m.legRatio, cva: m.cva };
    var goal = paramsAt(weeks);
    /*@v060:tune*/ if (window.V060 && window.V060.mergeParams) {
      try { window.V060.mergeParams(now); window.V060.mergeParams(goal); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
    }
    now.bmi = bmi(); goal.bmi = bmi();
    window.Avatar.render($("baGhost"), now, null, { ghost: true });
    window.Avatar.render($("baGoal"), goal, S.faceURL);
    window.Avatar.render($("baSideNow"), now, null, { ghost: true });
    window.Avatar.render($("baSideGoal"), goal, S.faceURL);
    if ($("baSideGoalLabel")) $("baSideGoalLabel").textContent = label + " 후";
    if ($("bodyTitle")) $("bodyTitle").textContent = "지금 ↔ " + label + " 후";

    var dS = deltaAt("shoulder", weeks) * 100, dW = deltaAt("waist", weeks) * 100, dH = deltaAt("hip", weeks) * 100;
    function badge(pos, name, v, invert, targetPct) {
      var abs = Math.abs(v), tgt = Math.abs(targetPct || 0);
      var reached = tgt > 0.05 && abs >= tgt * 0.95;
      var txt = abs < 0.05 ? "유지" : (invert ? "−" : "+") + abs.toFixed(1) + "%";
      var cls = abs < 0.05 ? "keep" : reached ? "done" : (invert ? "down" : "up");
      return '<span class="ba-badge ' + pos + ' ' + cls + '">' + name + ' <b>' + txt + '</b></span>';
    }
    var tg = (S.goal && S.goal.target) || {};
    var badgesHTML = badge("s", "어깨", dS, false, Math.abs(tg.shoulder || 0) * 100) +
      badge("w", "허리", dW, true, Math.abs(tg.waist || 0) * 100) +
      badge("h", "하체", dH, false, Math.abs(tg.hip || 0) * 100);
    if ($("baBadges")) $("baBadges").innerHTML = badgesHTML;
    if ($("baBadgesSide")) $("baBadgesSide").innerHTML = badgesHTML;

    /* 어꺠·허리·골반 보조선 + 차이 음영 + 방향 화살표 */
    if (window.Avatar.annotate) {
      window.Avatar.annotate($("baDiff"), now, goal, { shoulder: dS, waist: -dW, hip: dH });
    }

    var overlay = S.baMode !== "side";
    $("baOverlay").hidden = !overlay;
    $("baSide").hidden = overlay;
    if ($("baBadges")) $("baBadges").hidden = !overlay;
    if ($("baBadgesSide")) $("baBadgesSide").hidden = overlay;
    qsa("#baMode .seg").forEach(function (x) {
      var on = (x.dataset.val === "side") === !overlay;
      x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
    });
    if ($("baNote")) {
      $("baNote").innerHTML = (overlay
        ? "회색 점선이 지금, 진한 그림이 " + label + " 후입니다. 가로 점선·음영·화살표는 같은 높이에서 달라진 폭과 방향을 표시합니다."
        : "왼쪽이 지금, 오른쪽이 " + label + " 후입니다.") +
        ' <span class="ba-key"><i class="k-down"></i>감소 <i class="k-up"></i>증가 <i class="k-done"></i>목표 도달</span>';
    }

    /*@v040:body3d*/
    if (window.Body3D && S.tab === "body") {
      try {
        window.Body3D.setGender(S.gender);
        /*@v060:body3d*/ window.Body3D.setCompare(now, goal);
      } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); }
    }
  }

  /* ---------- 게임 스탯창 (내 체형 탭) ---------- */
  function renderBodyStats() {
    var box = $("bodyStatWindow");
    if (!box || !S.scan || !S.goal || !window.MultiSport) return;
    var st = window.MultiSport.stats({ sports: orderedSports(), main: S.sportMain, sessions: S.sessions, equal: S.equalSplit, goal: S.goal });
    var idx = clamp(Number(S.timeIdx) || 0, 0, TIMES.length - 1);
    var weeks = TIMES[idx];
    var m = S.scan.metrics, g = paramsAt(weeks);
    var swr0 = m.shoulderFrac / m.waistFrac, swr1 = g.shoulderFrac / g.waistFrac;
    var dS = deltaAt("shoulder", weeks) * 100, dW = deltaAt("waist", weeks) * 100, dH = deltaAt("hip", weeks) * 100;
    function seg(n) {
      return [0, 1, 2].map(function (i) { return '<i class="' + (i < n ? "on" : "") + '"></i>'; }).join("");
    }
    function arw(n) { return n ? "▲▲▲".slice(0, n) : "—"; }
    var rows = [["심폐", st.cardio], ["상체", st.upper], ["하체", st.lower]].map(function (r) {
      return '<div class="gw-row"><span class="gw-k">' + r[0] + '</span><span class="gw-bar">' + seg(r[1]) + '</span><span class="gw-v">' + arw(r[1]) + '</span></div>';
    }).join("");
    rows += '<div class="gw-row' + (st.fatigueWarn ? " warn" : "") + '"><span class="gw-k">피로주의</span><span class="gw-bar">' + seg(st.fatigue) + '</span><span class="gw-v">' + (st.fatigueWarn ? "⚠️" : "여유") + '</span></div>';
    rows += '<div class="gw-nums">' +
      '<div><span>어깨/허리</span><b class="num">' + swr0.toFixed(2) + ' → ' + swr1.toFixed(2) + '</b></div>' +
      '<div><span>허리 폭</span><b class="num ' + (dW > 0.05 ? "down" : "keep") + '">' + (dW > 0.05 ? "−" + dW.toFixed(1) + "%" : "유지") + '</b></div>' +
      '<div><span>어깨 폭</span><b class="num ' + (dS > 0.05 ? "up" : "keep") + '">' + (dS > 0.05 ? "+" + dS.toFixed(1) + "%" : "유지") + '</b></div>' +
      '<div><span>하체 폭</span><b class="num ' + (dH > 0.05 ? "up" : "keep") + '">' + (dH > 0.05 ? "+" + dH.toFixed(1) + "%" : "유지") + '</b></div>' +
      '</div>';
    box.innerHTML = rows;
    if ($("statLv")) $("statLv").textContent = S.goal.code + " · " + TIME_LABEL[idx] + " 목표";
  }

  /* ---------- 오늘 자극 부위 미니 실루엣 (Hevy식) ---------- */
  function todayParts() {
    var g = S.todayQ ? S.todayQ.daily.filter(function (x) { return x.key === "main"; })[0] : null;
    if (!g) return [];
    var upper = false, lower = false;
    g.items.forEach(function (it) {
      var site = it.site || "";
      if (["shoulder", "lat", "lowTrap", "chest"].indexOf(site) >= 0) upper = true;
      if (["thigh", "glute", "midGlute", "ham"].indexOf(site) >= 0) lower = true;
    });
    if (upper && lower) return ["full"];
    if (upper) return ["upper", "core"];
    if (lower) return ["lower", "core"];
    return ["core"];
  }

  function renderMuscle() {
    var svg = $("muscleMap");
    if (!svg) return;
    var parts = todayParts();
    function on(k) { return parts.indexOf(k) >= 0 || parts.indexOf("full") >= 0; }
    function c(k) { return "mm " + k + (on(k) ? " on" : ""); }
    svg.innerHTML =
      '<circle class="mm head" cx="30" cy="7" r="4.4"/>' +
      '<path class="' + c("upper") + '" d="M17 13 L43 13 L45 20 L33 22 L27 22 L15 20 Z"/>' +
      '<path class="' + c("upper") + '" d="M22 22 L38 22 L39 32 L21 32 Z"/>' +
      '<path class="' + c("upper") + '" d="M16 13 L11 36 L14.5 37 L20 22 Z"/>' +
      '<path class="' + c("upper") + '" d="M44 13 L49 36 L45.5 37 L40 22 Z"/>' +
      '<path class="' + c("core") + '" d="M21 32 L39 32 L37 44 L23 44 Z"/>' +
      '<path class="' + c("lower") + '" d="M21 44 L39 44 L38 50 L22 50 Z"/>' +
      '<path class="' + c("lower") + '" d="M23 50 L29 50 L28 70 L24 70 Z"/>' +
      '<path class="' + c("lower") + '" d="M31 50 L37 50 L36 70 L32 70 Z"/>' +
      '<path class="' + c("lower") + '" d="M24 71 L28 71 L27 90 L25 90 Z"/>' +
      '<path class="' + c("lower") + '" d="M32 71 L36 71 L35 90 L33 90 Z"/>';
    var legend = $("muscleLegend");
    if (!legend) return;
    var full = parts.indexOf("full") >= 0;
    legend.innerHTML = [["upper", "상체"], ["lower", "하체"], ["core", "코어"]].map(function (p) {
      var a = full || parts.indexOf(p[0]) >= 0;
      return '<span class="ml ' + p[0] + (a ? " on" : "") + '"><i></i>' + p[1] + '</span>';
    }).join("") + '<span class="ml full' + (full ? " on" : "") + '">전신</span>';
  }

  function renderStep5() {
    if (!S.scan.metrics) S.scan.metrics = window.Analysis.selfReport(profile(), S.selfState || "normal").metrics;
    if (!S.goal) {
      if (S.rec) { S.goal = S.rec.primary; } else { S.goal = null; }
    }
    if (!S.goal) { toast("먼저 목표를 선택해 주세요."); goOnb(3); return; }

    $("goalName").textContent = S.goal.name;
    renderRoadmap();
    renderRunSafety();
    syncTimeUI();
    renderMulti();
    renderTimeline(true);
    syncSplit();
    renderQuests();
    renderToday();
    renderBA();
    renderDup();
    renderCustom();
    renderTitles();
    renderRank();
    renderAttendance();
    updateRecordUI();

    if (!S.bound5) {
      S.bound5 = true;
      $("timeSlider").addEventListener("input", function () {
        S.timeIdx = Number(this.value); renderTimeline(); renderBA(); renderBodyStats();
      });
      if ($("baWhen")) {
        $("baWhen").addEventListener("click", function (e) {
          var b = e.target.closest("[data-when]"); if (!b) return;
          var idx = TIMES.indexOf(Number(b.dataset.when));
          if (idx < 0) return;
          S.timeIdx = idx;
          renderTimeline(); renderBA(); renderBodyStats();
        });
      }
      ["selFreq", "selDiet", "selSleep"].forEach(function (id) {
        $(id).addEventListener("change", function () {
          S.effort.freq = Number($("selFreq").value);
          S.effort.diet = $("selDiet").value;
          S.effort.sleep = $("selSleep").value;
          renderTimeline();
        });
      });
      $("timeQuick5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-min]"); if (!b) return;
        applySessionMin(Number(b.dataset.min), "quick");
      });
      if ($("ladderLine")) {
        $("ladderLine").addEventListener("click", function (e) {
          var b = e.target.closest("[data-ladder-go]");
          if (!b) return;
          applySessionMin(Number(b.dataset.ladderGo), "ladder", true);
          toast("시간 사다리 — " + b.textContent.replace("로", "") + "로 올렸습니다. 통증이 생기면 한 단계 내리세요.");
        });
      }
      $("roadmapBanner5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-rm]"); if (!b) return;
        applySessionMin(Number(b.dataset.rm), "roadmap5");
      });
      $("dupToggle").addEventListener("change", function () {
        S.dup = !!this.checked;
        renderDup();
        toast(S.dup ? "DUP 켜짐 — 고중량일과 저중량 고반복일을 번갈아 둡니다." : "DUP 꺼짐 — 기본 주간 루틴으로 돌아갑니다.");
      });
      $("multiSolve5").addEventListener("click", function (e) {
        var b = e.target.closest("[data-sol]"); if (!b) return;
        S.multiSolution = (S.multiSolution === b.dataset.sol) ? "auto" : b.dataset.sol;
        renderMulti();
        toast(S.multiSolution === "auto" ? "기본 배분으로 돌아왔습니다." : "선택한 해법으로 주간 배분을 다시 짰습니다.");
      });

      /* 오늘 원터치 — 종목 필터 · 컨디션 · 장소 · 부위 조심 */
      $("filterChips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-filter]"); if (!b) return;
        S.filterSport = b.dataset.filter;
        renderQuests(); renderToday(); renderMulti();
        toast(S.filterSport === "all" ? "전체 종목으로 돌아왔습니다." : (window.MultiSport ? window.MultiSport.label(S.filterSport) : S.filterSport) + "만 오늘 루틴으로 바꿨습니다.");
      });
      $("condChips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-cond]"); if (!b) return;
        S.condition = b.dataset.cond;
        if (S.condition !== "tired") S.boost = false;
        renderQuests(); renderToday(); renderMulti();
      });
      $("btnHomeOnly").addEventListener("click", function () {
        S.homeOnly = !S.homeOnly;
        renderQuests(); renderToday(); renderMulti();
        toast(S.homeOnly ? "오늘만 집(맨몸) 루틴으로 바꿨습니다." : "원래 환경으로 돌아왔습니다.");
      });
      $("jointChips").addEventListener("click", function (e) {
        var b = e.target.closest("[data-joint]"); if (!b) return;
        var j = b.dataset.joint, i = S.joints.indexOf(j);
        if (i >= 0) S.joints.splice(i, 1); else S.joints.push(j);
        renderQuests(); renderToday(); renderMulti();
      });
      $("btnBoost").addEventListener("click", function () {
        S.boost = true;
        S.condition = "good";
        renderQuests(); renderToday(); renderMulti();
        toast("몸이 풀렸군요 — 정상 강도로 올렸습니다(+1세트).");
      });
      $("baMode").addEventListener("click", function (e) {
        var b = e.target.closest("[data-val]"); if (!b) return;
        S.baMode = b.dataset.val;
        renderBA();
      });
      [["timeRange5", "range5"], ["timeNum5", "num5"]].forEach(function (pair) {
        var id = pair[0], src = pair[1];
        $(id).addEventListener("input", function () { applySessionMin(this.value, src, false, true); });
        $(id).addEventListener("change", function () { applySessionMin(this.value, src, true); });
        $(id).addEventListener("blur", function () { applySessionMin(this.value, src, true); });
      });
      ["actualMin", "actualMinCustom"].forEach(function (id) {
        $(id).addEventListener("input", function () {
          var v = parseFloat(this.value);
          if (isNaN(v)) return;
          setActual(v, this);
        });
        $(id).addEventListener("change", function () {
          var v = parseFloat(this.value);
          setActual(isNaN(v) ? S.sessionMin : v, this);
        });
      });
      $("btnActualTarget").addEventListener("click", function () {
        setActual(S.sessionMin, $("actualMin"));
        toast("목표 " + S.sessionMin + "분으로 채웠습니다. 다르면 숫자를 고쳐 주세요.");
      });
      $("btnSaveRecord").addEventListener("click", saveRecord);
      if ($("fbChips")) {
        $("fbChips").addEventListener("click", function (e) {
          var b = e.target.closest("[data-fb]");
          if (!b) return;
          S.fb = b.dataset.fb;
          if (window.Log) window.Log.setFeedback(S.fb);
          renderFbEffect();
          var c = window.Progression ? window.Progression.calibrate(S.fb) : null;
          toast(c ? c.icon + " " + c.label + " — 다음 세션에 " + c.note : "다음 세션에 반영합니다.");
        });
      }
      if ($("painChipsFinish")) {
        $("painChipsFinish").addEventListener("click", function (e) {
          var b = e.target.closest("[data-pain]");
          if (!b) return;
          var p = b.dataset.pain, i = S.painFinish.indexOf(p);
          if (i >= 0) S.painFinish.splice(i, 1); else S.painFinish.push(p);
          renderFbEffect();
        });
      }
      if ($("splitSelect")) {
        $("splitSelect").addEventListener("change", function () {
          S.splitChoice = this.value;
          if (window.Log) {
            var st = window.Log.getSplit();
            st.choice = S.splitChoice;
            st.dayIndex = 0;
            st.lastTrained = {};
            st.lastDone = null;
            window.Log.setSplit(st);
          }
          S.splitToday = null;
          syncSplit();
          renderSplitHint();
          renderQuests();
          renderToday();
          toast("분할 방식 — " + (S.splitToday ? S.splitToday.splitName + " · 오늘 Day " + S.splitToday.dayNo + " " + (S.splitToday.rest ? "회복일" : S.splitToday.label) : "변경했습니다"));
        });
      }
      /*@v070:pull 계획상 쉼인 날 '오늘 당기기' */
      if ($("splitCardToday")) $("splitCardToday").addEventListener("click", function (e) {
        if (!e.target.closest("[data-split-pull]")) return;
        e.preventDefault();
        e.stopPropagation();
        S.pullToday = true;
        S.splitToday = null;
        syncSplit();
        renderSplitCard();
        renderQuests();
        renderToday();
        toast("오늘 " + (S.splitToday && !S.splitToday.rest ? "Day " + S.splitToday.dayNo + " · " + S.splitToday.label : "훈련") + "을 당겨서 시작합니다.");
      });
      $("btnBackup").addEventListener("click", downloadBackup);
      $("btnRestore").addEventListener("click", function () { $("restoreFile").click(); });
      $("restoreFile").addEventListener("change", function () { restoreFromFile(this.files && this.files[0], this); });
    }
    $("selFreq").value = String(S.effort.freq);
    $("selDiet").value = String(S.effort.diet);
    $("selSleep").value = S.effort.sleep;
  }

  function renderTimeline() {
    var i = clamp(Number(S.timeIdx) || 0, 0, TIMES.length - 1);
    S.timeIdx = i;
    var t = TIMES[i];

    if ($("timeSlider")) $("timeSlider").value = String(i);
    qsa("#timeTicks span").forEach(function (s, k) { s.classList.toggle("on", k === i); });
    qsa("#baWhen .chip").forEach(function (c) {
      var on = Number(c.dataset.when) === t;
      c.classList.toggle("active", on);
      c.setAttribute("aria-checked", on ? "true" : "false");
    });

    if (!S.scan || !S.scan.metrics) return;
    var m = S.scan.metrics;
    var swrNow = m.swr || (m.shoulderFrac / m.waistFrac);
    var swrT = (m.shoulderFrac * (1 + deltaAt("shoulder", t))) / (m.waistFrac * (1 - deltaAt("waist", t)));
    var dW = deltaAt("waist", t) * 100, dS = deltaAt("shoulder", t) * 100, dH = deltaAt("hip", t) * 100;

    if ($("timeReadout")) {
      $("timeReadout").innerHTML =
        '<div><span class="k">SWR</span><span class="v num">' + swrT.toFixed(2) + '</span><span class="tiny">현재 ' + swrNow.toFixed(2) + '</span></div>' +
        '<div><span class="k">허리 폭</span><span class="v num">' + (dW > 0.05 ? "−" + dW.toFixed(1) + "%" : "0%") + '</span><span class="tiny">현재 대비</span></div>' +
        '<div><span class="k">엉덩이 폭</span><span class="v num">' + (dH > 0.05 ? "+" + dH.toFixed(1) + "%" : "0%") + '</span><span class="tiny">현재 대비</span></div>';
    }

    var note;
    if (t <= 4) note = "4주 변화는 측정 오차 안입니다. 눈에 잘 띄지 않는 것이 정상입니다.";
    else if (t <= 12) note = "허리 폭 −" + dW.toFixed(1) + "% — 옷핏으로 체감되는 크기입니다. 12주 상한을 넘지 않습니다.";
    else if (t <= 26) note = "SWR " + swrT.toFixed(2) + " — 6개월 지점입니다. 이후 값은 밴드(±30%)로만 봅니다.";
    else note = "1년 값은 체지방 여지에 따라 달라집니다. 단일 숫자가 아니라 밴드로만 보세요.";
    if ($("timeNote")) $("timeNote").textContent = note;

    var k = K();
    if ($("effortBadge")) $("effortBadge").textContent = "K " + k.toFixed(2);
    var weeks = 12 / k;
    var arr;
    if (weeks > 52) arr = "이 조합에서는 1년 이상 걸립니다. 기간을 늘리거나 목표를 낮추는 쪽을 권합니다.";
    else if (weeks > 16) arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주 목표보다 늦습니다. 빈도나 식단을 올리면 앞당겨집니다.";
    else if (weeks < 10) arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주보다 " + Math.round(12 - weeks) + "주 빠릅니다. 이 이상은 회복·부상 위험으로 더 빨라지지 않습니다.";
    else arr = "예상 도달 약 " + Math.round(weeks) + "주 — 12주 기준과 같습니다.";
    if ($("arrivalText")) $("arrivalText").textContent = arr + (S.goal ? " (목표: " + S.goal.name + ")" : "");
  }

  function questState() {
    var sports = S.filterSport && S.filterSport !== "all" ? [S.filterSport] : orderedSports();
    return {
      envs: S.homeOnly ? ["home"] : S.envs,
      level: S.level,
      gender: S.gender,
      weight: S.weight,
      loads: S.loads || {},
      sports: sports,
      sportMain: sports[0] || "none",
      sessions: S.sessions,
      sessionMin: S.sessionMin,
      multiSolution: S.equalSplit ? "auto" : S.multiSolution,
      scanDone: S.scanDone, profileDone: S.profileDone, questDone: S.questDone,
      log: window.Log ? window.Log.summary() : null,
      split: S.splitToday ? {
        key: S.splitToday.key, label: S.splitToday.label, dayNo: S.splitToday.dayNo,
        rest: !!S.splitToday.rest, split: S.splitToday.split, splitName: S.splitToday.splitName
      } : null
    };
  }

  /* ---------- 무게 조절 UI (kg 직접 입력 · ±0.5 · ±2.5/±2) ---------- */
  function kgNum(v) { return window.Weights ? window.Weights.fmtNum(v) : String(v); }

  function weightRow(d, load) {
    if (!load) return "";
    var db = load.kind === "dumbbell";
    var jump = db ? 2 : 2.5;
    return '<div class="wt-row" role="group" aria-label="' + esc(d.name) + ' 무게 조절">' +
      '<button type="button" class="wt-btn" data-wt-delta="-' + jump + '" aria-label="' + jump + 'kg 줄이기">−' + jump + '</button>' +
      '<button type="button" class="wt-btn" data-wt-delta="-0.5" aria-label="0.5kg 줄이기">−0.5</button>' +
      '<label class="wt-num"><input type="number" inputmode="decimal" min="0" max="' + load.max + '" step="0.5" value="' + kgNum(load.kg) + '" data-wt-num="1" aria-label="' + esc(d.name) + ' 본 세트 무게(kg)"><span>kg</span></label>' +
      '<button type="button" class="wt-btn" data-wt-delta="0.5" aria-label="0.5kg 늘리기">+0.5</button>' +
      '<button type="button" class="wt-btn" data-wt-delta="' + jump + '" aria-label="' + jump + 'kg 늘리기">+' + jump + '</button>' +
      '</div>' +
      '<p class="wt-note">' + (db ? "덤벨은 한 손 무게" : "바·원판 포함 총 무게") +
        ' · 앱 추천 ' + window.Weights.kgText(load, load.base) +
        (load.custom ? ' <button type="button" class="wt-reset" data-wt-reset="1">추천으로</button>' : "") + '</p>';
  }

  function applyWeight(li, kg) {
    var W = window.Weights;
    if (!W || !li || !li.dataset.wtName) return;
    var name = li.dataset.wtName;
    var kind = li.dataset.wtKind || "machine";
    var v = Math.round(Number(kg) * 2) / 2;
    if (!isFinite(v)) return;
    v = Math.max(W.minOf(kind), Math.min(W.maxOf(kind), v));
    W.setOverride(name, v);
    S.loads = W.loadAll();
    var per = li.dataset.wtPer === "1" ? "각 " : "";
    renderQuests(true);
    if (S.tab === "today") renderToday();
    toast(name + " " + per + W.fmtNum(v) + "kg — 웜업 세트도 다시 계산했습니다.");
  }

  function bindWeightUI() {
    if (S.boundWeight) return;
    S.boundWeight = true;
    $("dailyList").addEventListener("click", function (e) {
      var b = e.target.closest("[data-wt-delta]");
      if (b) {
        e.preventDefault(); e.stopPropagation();
        var li = b.closest("[data-item]");
        if (!li) return;
        applyWeight(li, Number(li.dataset.wtKg) + Number(b.dataset.wtDelta));
        return;
      }
      var r = e.target.closest("[data-wt-reset]");
      if (r) {
        e.preventDefault(); e.stopPropagation();
        var li2 = r.closest("[data-item]");
        if (!li2) return;
        window.Weights.clearOverride(li2.dataset.wtName);
        S.loads = window.Weights.loadAll();
        var nm = li2.dataset.wtName;
        renderQuests(true);
        if (S.tab === "today") renderToday();
        toast(nm + " — 앱 추천 무게로 되돌렸습니다.");
      }
    });
    $("dailyList").addEventListener("change", function (e) {
      var inp = e.target.closest("[data-wt-num]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      if (!li) return;
      if (String(inp.value).trim() === "") { renderQuests(true); return; }
      var v = Number(inp.value);
      if (!isFinite(v)) { renderQuests(true); return; }
      applyWeight(li, v);
    });
  }

  /* ---------- 세트별 기록(kg·횟수·RIR) UI ---------- */
  function readSetInputs(li, idx) {
    var kgI = li.querySelector('[data-sl-kgin="' + idx + '"]');
    var rpI = li.querySelector('[data-sl-reps="' + idx + '"]');
    var rirI = li.querySelector('[data-sl-rir="' + idx + '"]');
    return {
      kg: kgI ? Number(kgI.value) : 0,
      reps: rpI ? Number(rpI.value) : 0,
      rir: rirI && String(rirI.value) !== "" ? Number(rirI.value) : null
    };
  }

  function saveSetLog(li, idx, done) {
    if (!window.Log || !li || !li.dataset.ex) return;
    var v = readSetInputs(li, idx);
    window.Log.setSet(li.dataset.ex, idx, {
      kg: isFinite(v.kg) ? v.kg : 0,
      reps: isFinite(v.reps) ? v.reps : 0,
      rir: v.rir,
      done: done == null ? null : done,
      targetReps: Number(li.dataset.reps || 8),
      plannedSets: Number(li.dataset.sets || 0)
    });
  }

  function domSetStats(li) {
    var vol = 0, best = 0, n = 0;
    if (!li) return { vol: 0, best: 0, n: 0 };
    qsa(".sl-row", li).forEach(function (row) {
      var kgEl = row.querySelector(".sl-kgin"), rpEl = row.querySelector(".sl-reps");
      var kg = kgEl ? Number(kgEl.value) || 0 : 0;
      var reps = rpEl ? Number(rpEl.value) || 0 : 0;
      if (kg > 0 && reps > 0) {
        vol += kg * reps;
        best = Math.max(best, window.Log ? window.Log.e1rm(kg, reps) : 0);
        n++;
      }
    });
    return { vol: Math.round(vol), best: best, n: n };
  }

  function updateSetPreview(li) {
    if (!li) return;
    var st = domSetStats(li);
    var meta = li.querySelector("[data-vol]");
    if (!meta) return;
    meta.textContent = st.n
      ? "볼륨 " + fmtNum(st.vol) + "kg · 1RM " + window.Weights.fmtNum(st.best) + "kg (입력 기준)"
      : "세트 번호를 누르면 저장됩니다";
  }

  function refreshMainItem(li) {
    if (!window.Log || !li || !li.dataset.ex) return;
    var total = Number(li.dataset.sets || 0);
    if (!total) return;
    var logged = window.Log.setsFor(li.dataset.ex);
    var done = 0, sets = [];
    logged.forEach(function (s) {
      if (s && s.done && Number(s.reps) > 0) { done++; sets.push(s); }
    });
    qsa(".sl-row", li).forEach(function (row) {
      var i = Number(row.dataset.sl);
      var on = !!(logged[i] && logged[i].done && Number(logged[i].reps) > 0);
      row.classList.toggle("done", on);
      var b = row.querySelector("[data-sl-done]");
      if (b) b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var meta = li.querySelector("[data-vol]");
    if (meta) meta.textContent = sets.length
      ? "볼륨 " + fmtNum(window.Log.volume(sets)) + "kg · 1RM " + window.Weights.fmtNum(window.Log.bestE1rm(sets)) + "kg"
      : "세트 번호를 누르면 저장됩니다";
    var cnt = li.querySelector(".set-meta .set-count");
    if (cnt) cnt.textContent = done + "/" + total;
    li.classList.toggle("done", done >= total);
    var key = li.dataset.item;
    if (done > 0) S.setMap[key] = done; else delete S.setMap[key];
    if (window.Progress) window.Progress.saveSets(S.setMap);
    countDaily();
    renderVolumeLine();
    if (done >= total && total > 0) {
      toast("세트 완료 — " + li.dataset.ex + " 기록을 저장했습니다.");
      celebrateFirstQuest();
    }
  }

  /*@v070:pain 통증 동결 저장소 — 영구 무게 변경과 분리합니다. */
  function loadPainHold() {
    var d = window.Store ? window.Store.get("PAINHOLD") : null;
    return (d && typeof d === "object") ? d : {};
  }

  function savePainHold(map) {
    if (window.Store) window.Store.set("PAINHOLD", map || {});
  }

  function applyPainBrake(li, site) {
    if (!li || !li.dataset.ex) return;
    var name = li.dataset.ex;
    var base = Number(li.dataset.wtKg) || 0;
    var kind = li.dataset.wtKind || "machine";
    var alt = RECOVERY[site] || RECOVERY.shoulder;
    var newKg = base > 0 ? Math.max(window.Weights.minOf(kind), Math.round(base * 0.75 * 2) / 2) : 0;
    /*@v070:pain 감량 전 무게를 남겨 두었다가 해제할 때 그대로 되돌립니다. */
    var hold = loadPainHold();
    var prevKg = (hold[name] && hold[name].prev !== undefined) ? hold[name].prev : ((S.loads && S.loads[name] != null) ? S.loads[name] : null);
    if (base > 0) {
      window.Weights.setOverride(name, newKg);
      S.loads = window.Weights.loadAll();
    }
    hold[name] = { site: site, kg: newKg, prev: prevKg, base: base, at: new Date().toISOString() };
    savePainHold(hold);
    S.painBrake[name] = { site: site, kg: newKg, alt: alt, prev: prevKg, base: base };
    if (window.Log) window.Log.setPain(name, site);
    if (S.painFinish.indexOf(site) < 0) S.painFinish.push(site);
    renderQuests(true);
    renderToday();
    renderFbEffect();
    toast(SITE_LABEL[site] + " 통증 — " + name + (newKg > 0 ? " 무게를 25% 낮춰 " + window.Weights.fmtNum(newKg) + "kg로 동결" : " 동결") + " · 회복 동작 " + alt.name);
  }

  /*@v070:painrestore 통증 해제 — 동결 전 무게로 복구합니다(#017). */
  function clearPainBrake(li) {
    if (!li || !li.dataset.ex) return null;
    var name = li.dataset.ex;
    var hold = loadPainHold();
    var h = hold[name] || S.painBrake[name] || null;
    if (h && window.Weights) {
      if (h.prev == null || !isFinite(Number(h.prev))) window.Weights.clearOverride(name);
      else window.Weights.setOverride(name, Number(h.prev));
      S.loads = window.Weights.loadAll();
    }
    if (hold[name]) { delete hold[name]; savePainHold(hold); }
    delete S.painBrake[name];
    if (window.Log) window.Log.clearPain(name);
    return h;
  }

  function bindSetLogUI() {
    if (S.boundSetLog) return;
    S.boundSetLog = true;
    var list = $("dailyList");
    list.addEventListener("click", function (e) {
      var pr = e.target.closest("[data-pr-apply]");      if (pr) {
        e.preventDefault(); e.stopPropagation();
        var li0 = pr.closest("[data-item]");
        var name = li0 && li0.dataset.ex;
        var kgv = Number(pr.dataset.prKg);
        if (name && isFinite(kgv)) {
          window.Weights.setOverride(name, kgv);
          S.loads = window.Weights.loadAll();
          if (window.Log) window.Log.markIncrease(name, kgv);
          renderQuests(true);
          renderToday();
          toast(name + " — " + window.Weights.fmtNum(kgv) + "kg 적용. 다음 세트부터 이 무게로 시작합니다.");
        }
        return;
      }
      var setAdd = e.target.closest("[data-set-add]");
      if (setAdd) {
        e.preventDefault(); e.stopPropagation();
        var liS = setAdd.closest("[data-item]");
        var nmS = liS && liS.dataset.ex;
        if (nmS) {
          S.setBonus[nmS] = (S.setBonus[nmS] || 0) + 1;
          renderQuests(true);
          toast(nmS + " — 세트를 1개 더 넣었습니다. 이번 세션에만 적용됩니다.");
        }
        return;
      }
      var doneBtn = e.target.closest("[data-sl-done]");
      if (doneBtn) {
        e.preventDefault(); e.stopPropagation();
        var li = doneBtn.closest("[data-item]");
        var idx = Number(doneBtn.dataset.slDone);
        var cur = (window.Log && li && li.dataset.ex) ? (window.Log.setsFor(li.dataset.ex)[idx] || {}) : {};
        saveSetLog(li, idx, !(cur.done && Number(cur.reps) > 0));
        refreshMainItem(li);
        return;
      }
      var kgBtn = e.target.closest("[data-sl-kg]");
      if (kgBtn) {
        e.preventDefault(); e.stopPropagation();
        var li2 = kgBtn.closest("[data-item]");
        var i2 = Number(kgBtn.dataset.slKg);
        var inp = li2.querySelector('[data-sl-kgin="' + i2 + '"]');
        if (!inp) return;
        var v = Math.max(0, Math.round((Number(inp.value) + Number(kgBtn.dataset.d)) * 2) / 2);
        inp.value = window.Weights.fmtNum(v);
        saveSetLog(li2, i2, null);
        updateSetPreview(li2);
        return;
      }
      var open = e.target.closest("[data-pain-open]");
      if (open) {
        e.preventDefault(); e.stopPropagation();
        var box = open.parentNode.querySelector(".pain-sites");
        if (box) {
          box.hidden = !box.hidden;
          open.setAttribute("aria-expanded", box.hidden ? "false" : "true");
        }
        return;
      }
      var ps = e.target.closest("[data-pain-site]");
      if (ps) {
        e.preventDefault(); e.stopPropagation();
        applyPainBrake(ps.closest("[data-item]"), ps.dataset.painSite);
        return;
      }
      var pc = e.target.closest("[data-pain-clear]");
      if (pc) {
        e.preventDefault(); e.stopPropagation();
        var li3 = pc.closest("[data-item]");
        var h3 = clearPainBrake(li3);
        renderQuests(true);
        renderToday();
        renderFbEffect();
        toast(h3 && h3.prev != null
          ? "통증 표시를 해제하고 무게를 원래 " + window.Weights.fmtNum(h3.prev) + "kg로 되돌렸습니다."
          : "통증 표시를 해제했습니다. 통증이 계속되면 그 부위 운동은 멈추고 의료기관 상담을 권합니다.");
        return;
      }
    });
    list.addEventListener("input", function (e) {
      var inp = e.target.closest("[data-sl-kgin], [data-sl-reps]");
      if (!inp) return;
      updateSetPreview(inp.closest("[data-item]"));
    });
    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-sl-kgin], [data-sl-reps], [data-sl-rir]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      var row = inp.closest(".sl-row");
      saveSetLog(li, row ? Number(row.dataset.sl) : 0, null);
      updateSetPreview(li);
    });
    /*@v070:bwinput 맨몸 항목의 횟수·추가 무게를 바꾸면 이미 기록한 세트에도 반영합니다. */
    list.addEventListener("change", function (e) {
      var inp = e.target.closest("[data-bw-reps], [data-bw-kg]");
      if (!inp) return;
      var li = inp.closest("[data-item]");
      if (!li || li.dataset.bw !== "1") return;
      var n = Math.min(Number(S.setMap[li.dataset.item] || 0), Number(S.setTotals[li.dataset.item] || 0));
      for (var i = 0; i < n; i++) logBwSet(li, i, true);
      var ds = (window.Log ? window.Log.setsFor(li.dataset.ex) : []).filter(function (x) { return x && x.done && Number(x.reps) > 0; });
      var vol = li.querySelector("[data-vol]");
      if (vol) vol.textContent = ds.length ? "볼륨 " + fmtNum(window.Log.volume(ds)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
      renderVolumeLine();
      updateRecordUI();
    });
  }

  function renderQuests(keep) {
    if (!S.splitToday) syncSplit();
    var sp = S.splitToday;
    var restDay = !!(sp && sp.rest);
    var cand = S.goal;
    if (restDay) {
      cand = { priority: ["mobility", "waist", "core"] };
    } else if (sp && sp.sites && sp.sites.length) {
      cand = {};
      if (S.goal) Object.keys(S.goal).forEach(function (k) { cand[k] = S.goal[k]; });
      cand.priority = sp.sites.slice();
    }
    var q = window.Quests.build(questState(), cand, (function () {
      var o = { condition: restDay ? "tired" : S.condition, boost: restDay ? false : S.boost, joints: S.joints };
      if (sp && !sp.rest) {
        var hasLegs = (sp.sites || []).indexOf("thigh") >= 0 || (sp.sites || []).indexOf("glute") >= 0;
        if (!hasLegs) o.skipLeadSport = "weight";
      }
      return o;
    })());
    /*@v040:swapapply*/
    q = applySwaps(q);
    /*@v060:gear*/ if (window.V060 && window.V060.filterGear) { try { q = window.V060.filterGear(q); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }
    S.plan = q.plan;
    S.todayQ = q;
    var mainGroup = q.daily.filter(function (g) { return g.key === "main"; })[0];
    S.customMain = mainGroup ? mainGroup.items.slice() : [];
    if ($("questPlanBadge")) $("questPlanBadge").textContent = q.plan.target + "분 · " + q.daily.length + "단계";
    $("questStages").innerHTML = q.stages.map(function (st) {
      var badge = st.state === "active" ? '<span class="badge ok">진행 중</span>' : st.state === "done" ? '<span class="badge ok">완료 ✓</span>' : '<span class="badge gray">잠김</span>';
      return '<div class="quest-stage ' + (st.state === "active" ? "active" : st.state === "done" ? "done" : "locked") + '">' +
        '<div class="qs-head"><b>' + st.n + " · " + st.title + '</b>' + badge + '</div>' +
        '<p class="qs-main">' + st.main + '</p>' +
        '<div class="qs-meta"><span class="badge gray">' + st.period + '</span><span class="badge gray">' + st.volume + '</span>' + (st.progress ? '<span class="badge">' + st.progress + '</span>' : '') + '</div>' +
        (st.locked ? '<p class="qs-lock">🔒 ' + st.locked + '</p>' : '<p class="qs-lock" style="color:#067647">해금 조건 · ' + st.unlock + '</p>') +
        '</div>';
    }).join("") + '<p class="tiny" style="margin:2px 0 0">' + q.note + ' · 환경: <b>' + q.envLabel + '</b> · 수준: <b>' + q.levelLabel + '</b>' + (S.splitToday && !S.splitToday.rest ? ' · 오늘 <b>' + S.splitToday.splitName + ' Day ' + S.splitToday.dayNo + ' ' + S.splitToday.label + '</b>' : '') + '</p>';

    /* 본운동은 세트 버튼으로 1세트씩 체크하고, 옆 초 버튼으로 휴식을 시작합니다. */
    S.setTotals = {};
    var planSig = q.plan.target + "|" + (S.customMain || []).map(function (it) { return it.name; }).join(",") +
      "|" + S.filterSport + "|" + S.condition + "|" + (S.boost ? "b" : "") + "|" + S.joints.join(",") + "|" + (S.homeOnly ? "h" : "") +
      "|" + (S.splitToday && !S.splitToday.rest ? S.splitToday.key + S.splitToday.dayNo : "rest");
    /*@v070:keep*/ /* 계획이 바뀌어도 체크한 세트는 '종목 이름' 기준으로 옮겨 살립니다(#012). */
    var keyNames = {};
    (S.customMain || []).forEach(function (it, i) { keyNames["main" + i] = it.name; });
    S.prevKeyNames = S.keyNames || {};
    S.keyNames = keyNames;
    if (S.setSig && S.setSig !== planSig) {
      var keepByName = {};
      Object.keys(S.setMap).forEach(function (k) {
        if (k.indexOf("main") !== 0) return;
        var nm = S.prevKeyNames[k];
        if (nm && keepByName[nm] == null) keepByName[nm] = S.setMap[k];
        delete S.setMap[k];
      });
      S.keepByName = keepByName;
      if (window.Progress) window.Progress.saveSets(S.setMap);
    }
    S.setSig = planSig;
    var restSec = q.plan.micro ? [20, 30] : [60, 90];

    // 무게만 바꿔 다시 그릴 때는 체크한 항목을 유지합니다(웜업은 무게가 바뀌면 다시 봐야 하므로 제외).
    var keepChecks = {};
    if (keep) {
      qsa("#dailyList input[type=checkbox]").forEach(function (cb) {
        var li = cb.closest("[data-item]");
        if (cb.checked && li && String(li.dataset.item).indexOf("warmupSet") !== 0) keepChecks[li.dataset.item] = 1;
      });
    }

    $("dailyList").innerHTML = q.daily.map(function (g) {
      return '<div class="phase">' +
        '<div class="phase-head"><span class="phase-n">' + g.n + '</span><span>' + g.title + '</span><span class="badge gray" style="margin-left:auto;font-weight:700">' + g.time + '</span></div>' +
        (g.tip ? '<p class="phase-tip">' + g.tip + '</p>' : '') +
        '<ul class="daily">' + g.items.map(function (d, i) {
          var key = g.key + i;
          var guide = '<button type="button" class="ex-info" data-guide="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 자세 보기" title="자세 보기">?</button>';
          /*@v040:swapbtn*/
          var swapBtn = '<button type="button" class="ex-swap" data-swap="' + esc(d.name) + '" aria-label="' + esc(d.name) + ' 다른 운동으로 교체">교체</button>';
          var safeTag = d.safe ? ' <span class="badge warn" style="font-weight:700">교체</span>' : "";
          /* 웜업 체크리스트는 운동 ? 버튼 없이 무게 숫자만 또렷하게 보여 줍니다. */
          if (d.warm) {
            return '<li class="q-item warm" data-item="' + key + '"><input type="checkbox" id="q' + key + '" data-quest="1"><label for="q' + key + '"><b>' + d.name + '</b><small>' + d.detail + '</small></label></li>';
          }
          if (g.key !== "main") {
            var id = "q" + key;
            return '<li class="q-item" data-item="' + key + '"><input type="checkbox" id="' + id + '" data-quest="1"><label for="' + id + '"><b>' + d.name + safeTag + '</b><small>' + d.detail + '</small></label>' + guide + '</li>';
          }
          var total = clamp(setsOf(d.detail, q.plan.micro) + (S.setBonus[d.name] || 0), 1, 6);
          S.setTotals[key] = total;
          var done = Math.min(Number(S.setMap[key] || 0), total);
          var load = d.load;
          var wtAttrs = load
            ? ' data-wt-name="' + esc(d.name) + '" data-wt-env="' + esc(d.env || "gym") + '" data-wt-kind="' + load.kind + '" data-wt-kg="' + load.kg + '" data-wt-per="' + (load.perHand ? 1 : 0) + '"'
            : "";
          var restBtns = '<span class="set-rest"><button type="button" class="rest-mini" data-rest="' + restSec[0] + '">⏱ ' + restSec[0] + '초</button>' +
            '<button type="button" class="rest-mini" data-rest="' + restSec[1] + '">' + restSec[1] + '초</button></span>';
          var prev = (window.Log && load) ? window.Log.prevExercise(d.name) : null;
          var logged = window.Log ? loggedFor(d.name) : [];
          var doneSets = logged.filter(function (x) { return x && x.done && Number(x.reps) > 0; });
          if (!done && S.keepByName && S.keepByName[d.name]) done = Math.min(S.keepByName[d.name], total);
          if (doneSets.length) done = Math.max(done, Math.min(doneSets.length, total));
          S.setMap[key] = done;
          var bwReps = (doneSets[0] && Number(doneSets[0].reps) > 0) ? Number(doneSets[0].reps) : (repTarget(d.detail) || 10);
          var bwKg = doneSets.length ? Number(doneSets[0].kg || 0) : (Number(S.bwExtra && S.bwExtra[d.name]) || 0);
          var bwVol = (doneSets.length && window.Log) ? "볼륨 " + fmtNum(window.Log.volume(doneSets)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
          var pips = "";
          for (var si = 1; si <= total; si++) {
            pips += '<button type="button" class="set-pip' + (si <= done ? " on" : "") + '" data-item="' + key + '" data-set="' + si + '" aria-pressed="' + (si <= done ? "true" : "false") + '" aria-label="' + esc(d.name) + " " + si + '세트 완료">' + si + '</button>';
          }
          var pv = painSitesOf(d.name);
          var liCls = "q-item has-sets" + (total > 0 && done >= total ? " done" : "") + (pv.length ? " pain-on" : "");
          if (load) {
            /* 세트별 kg·횟수·RIR 기록 → 번호를 누르면 저장, 다음 방문에 그대로 프리필 */
            var volTxt = doneSets.length
              ? "볼륨 " + fmtNum(window.Log.volume(doneSets)) + "kg · 1RM " + window.Weights.fmtNum(window.Log.bestE1rm(doneSets)) + "kg"
              : "세트 번호를 누르면 저장됩니다";
            return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '" data-sets="' + total + '" data-reps="' + repTarget(d.detail) + '"' + wtAttrs + '>' +
              '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
              '<small>' + d.detail + '</small>' +
              progressionLine(d, load, prev) +
              weightRow(d, load) +
              setLogHTML(d, total, load, prev) +
              '<div class="set-meta"><span data-vol="1">' + volTxt + '</span><span class="set-count">' + done + "/" + total + '</span></div>' +
              painRowHTML(d) +
              '<div class="set-row">' + restBtns + '</div>' +
              '</li>';
          }
          /*@v070:bwitem 맨몸도 횟수·추가 무게를 남겨 볼륨·차트·증량 제안이 0이 되지 않게 합니다(#011). */
          if (!load) return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '" data-bw="1" data-sets="' + total + '" data-reps="' + bwReps + '">' +
            '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
            '<small>' + d.detail + '</small>' +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' + restBtns +
            '</div>' +
            '<div class="bw-row">' +
            '<label class="bw-cell">횟수 <input type="number" inputmode="numeric" min="1" max="99" step="1" value="' + bwReps + '" data-bw-reps="1" aria-label="' + esc(d.name) + ' 세트당 횟수"></label>' +
            '<label class="bw-cell">추가 무게 <input type="number" inputmode="decimal" min="0" max="60" step="0.5" value="' + kgNum(bwKg) + '" data-bw-kg="1" aria-label="' + esc(d.name) + ' 추가 무게(kg)"><span>kg</span></label>' +
            '</div>' +
            '<div class="set-meta"><span data-vol="1">' + bwVol + '</span></div>' +
            painRowHTML(d) + '</li>';
          /*@v060:site*/ return '<li class="' + liCls + '" data-item="' + key + '" data-main="1" data-site="' + esc(d.site || "") + '" data-ex="' + esc(d.name) + '"' + wtAttrs + '>' +
            '<div class="q-top"><b>' + d.name + safeTag + '</b>' + guide + swapBtn + '</div>' +
            '<small>' + d.detail + '</small>' +
            weightRow(d, load) +
            '<div class="set-row">' +
            '<div class="set-pips" role="group" aria-label="' + esc(d.name) + ' 세트 완료">' + pips + '</div>' +
            '<span class="set-count">' + done + "/" + total + '</span>' + restBtns +
            '</div>' + painRowHTML(d) + '</li>';
        }).join('') + '</ul></div>';
    }).join("");

    /*@v070:keep 한 번 옮겨 담은 값은 화면에 반영됐으니 비웁니다(해제한 체크가 되살아나지 않게). */
    S.keepByName = null;

    var boxes = qsa("#dailyList input[type=checkbox]");
    boxes.forEach(function (cb) {
      cb.addEventListener("change", function () {
        countDaily();
        celebrateFirstQuest();
      });
    });
    if (keep) {
      boxes.forEach(function (cb) {
        var li = cb.closest("[data-item]");
        if (li && keepChecks[li.dataset.item]) cb.checked = true;
      });
    }
    bindWeightUI();
    bindSetLogUI();

    if (!S.boundSets) {
      S.boundSets = true;
      $("dailyList").addEventListener("click", function (e) {
        var pip = e.target.closest("[data-set]");
        if (pip) { e.preventDefault(); e.stopPropagation(); setPip(pip.dataset.item, Number(pip.dataset.set)); return; }
        var rb = e.target.closest("[data-rest]");
        if (rb) { e.preventDefault(); e.stopPropagation(); startRest(Number(rb.dataset.rest)); }
      });
    }
    countDaily();

    if (!S.boundGuideList) {
      S.boundGuideList = true;
      $("dailyList").addEventListener("click", function (e) {
        var b = e.target.closest("[data-guide]");
        if (!b) return;
        e.preventDefault();
        e.stopPropagation();
        openGuide(b.dataset.guide);
      });
    }

    if ($("planSum")) {
      $("planSum").innerHTML = "단계 시간 합계 <b>" + q.plan.total + "분</b> · 입력하신 <b>" + q.plan.target + "분</b>에 맞춰 다시 계산했습니다." +
        (q.plan.micro
          ? " 마이크로 루틴 — " + planBreakText(q.plan) + ". 운동 이름을 누르면 자세가 열립니다."
          : q.plan.short
            ? " 초단축 모드 — 체온·가동성 2분 + 핵심 " + q.mainCount + "종목 + 쿨다운 1분. 운동 이름을 누르면 자세가 열립니다."
            : " 본운동 " + q.mainCount + "종목 · 단계 " + q.daily.length + "개. 운동 이름을 누르면 자세가 열립니다.") +
        (q.plan.micro
          ? " 본운동은 세트 번호를 누르면 완료, 옆 <b>20·30초</b> 버튼으로 짧은 휴식을 시작합니다."
          : " 본운동은 세트 번호를 누르면 완료, 옆 <b>60·90초</b> 버튼으로 휴식을 시작합니다.");
    }
    syncTimeUI();
    updateRecordUI();
  }

  /* ---------- 세트 체크 ---------- */
  function setsOf(detail, micro) {
    var s = String(detail || "");
    var m = /^(\d+)\s*[×xX]\s*/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    m = /^(\d+)\s*세트/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    m = /^(\d+)\s*분/.exec(s);
    if (m) return 1;            // 이어서 하는 유산소·수영 시간 블록은 1회로 봅니다.
    m = /^(\d+)\s*회/.exec(s);
    if (m) return clamp(Number(m[1]), 1, 8);
    if (micro) return 1;
    return 3;
  }

  /*@v070:bw*/
  /* 맨몸 항목의 횟수·추가 무게를 읽습니다. */
  function bwInputs(li) {
    var r = li ? li.querySelector("[data-bw-reps]") : null;
    var k = li ? li.querySelector("[data-bw-kg]") : null;
    return {
      reps: r ? clamp(Math.round(Number(r.value) || 0), 1, 99) : 10,
      kg: k ? Math.max(0, Number(k.value) || 0) : 0
    };
  }

  /* 맨몸 세트 1개를 Log에 남깁니다 — 볼륨은 (체중 + 추가 무게) × 횟수. */
  function logBwSet(li, idx, done) {
    if (!window.Log || !li || !li.dataset.ex) return;
    var v = bwInputs(li);
    window.Log.setSet(li.dataset.ex, idx, {
      kg: v.kg, reps: v.reps, bodyweight: true, bw: Number(S.weight) || 0,
      done: done !== false,
      targetReps: Number(li.dataset.reps || v.reps) || v.reps,
      plannedSets: Number(li.dataset.sets || S.setTotals[li.dataset.item] || 0)
    });
    if (v.kg > 0) {
      if (!S.bwExtra) S.bwExtra = {};
      S.bwExtra[li.dataset.ex] = v.kg;
    }
  }

  function setPip(key, k) {
    var total = S.setTotals[key] || 0;
    if (!total) return;
    var cur = Math.min(Number(S.setMap[key] || 0), total);
    var next = (k === cur) ? k - 1 : k;
    next = Math.max(0, Math.min(next, total));
    if (next > 0) S.setMap[key] = next; else delete S.setMap[key];
    if (window.Progress) window.Progress.saveSets(S.setMap);
    var li = $("dailyList").querySelector('[data-item="' + key + '"]');
    /*@v070:bwlog 맨몸 세트도 누른 만큼 Log에 저장합니다(성장 차트·히트맵·증량 제안). */
    if (li && li.dataset.bw === "1") {
      var b;
      if (next > cur) { for (b = cur; b < next; b++) logBwSet(li, b, true); }
      else if (next < cur) { for (b = next; b < cur; b++) logBwSet(li, b, false); }
      var vol = li.querySelector("[data-vol]");
      var ds = window.Log ? window.Log.setsFor(li.dataset.ex).filter(function (x) { return x && x.done && Number(x.reps) > 0; }) : [];
      if (vol) vol.textContent = ds.length ? "볼륨 " + fmtNum(window.Log.volume(ds)) + "kg (체중 포함)" : "세트 번호를 누르면 기록됩니다";
      if (ds.length) {
        if (li.querySelector("[data-bw-reps]")) li.querySelector("[data-bw-reps]").value = ds[0].reps;
        if (li.querySelector("[data-bw-kg]")) li.querySelector("[data-bw-kg]").value = kgNum(ds[0].kg || 0);
      }
    }
    if (li) {
      qsa(".set-pip", li).forEach(function (p) {
        var on = Number(p.dataset.set) <= next;
        p.classList.toggle("on", on);
        p.setAttribute("aria-pressed", on ? "true" : "false");
      });
      var c = li.querySelector(".set-count");
      if (c) c.textContent = next + "/" + total;
      li.classList.toggle("done", next >= total);
    }
    countDaily();
    if (next >= total) {
      toast("세트 완료 — 옆 초 버튼으로 휴식을 시작하세요.");
      celebrateFirstQuest();
    }
  }

  function countDaily() {
    var items = qsa("#dailyList .q-item");
    var n = 0;
    items.forEach(function (li) {
      if (li.dataset.main === "1") {
        var key = li.dataset.item, total = S.setTotals[key] || 0;
        if (total > 0 && Number(S.setMap[key] || 0) >= total) n++;
      } else {
        var cb = li.querySelector("input[type=checkbox]");
        if (cb && cb.checked) n++;
      }
    });
    var el = $("dailyCount");
    if (el) el.textContent = n + "/" + items.length;
    updateSetSummary();
    return n;
  }

  function celebrateFirstQuest() {
    if (S.questDone) return;
    var el = $("dailyCount");
    var n = Number(String(el ? el.textContent : "0/0").split("/")[0]) || 0;
    if (n < 1) return;
    S.questDone = true;
    toast("칭호 획득: 첫 퀘스트 클리어 🎉");
    renderTitles();
    renderRank();
  }

  /* ---------- 내 루틴 직접 수정 + 코치 검토 ---------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function ensureCustomRows() {
    if (S.custom.rows.length) return;
    S.custom.rows = (S.customMain || []).slice(0, 4).map(function (it) {
      return { name: it.name, sets: (it.detail.split(" · ")[0] || "3×10") };
    });
    if (!S.custom.rows.length) S.custom.rows = [{ name: "", sets: "" }];
  }

  function bindCustom() {
    S.boundCustom = true;
    $("btnCustomToggle").addEventListener("click", function () {
      S.custom.open = !S.custom.open;
      $("customPanel").hidden = !S.custom.open;
      this.textContent = S.custom.open ? "패널 접기" : "내 방식대로 루틴 직접 수정/입력하기";
      renderCustom();
      if (S.custom.open) $("customPanel").scrollIntoView({ block: "nearest" });
    });
    $("btnCustomAdd").addEventListener("click", function () {
      S.custom.rows.push({ name: "", sets: "" });
      renderCustom();
    });
    $("exSearch").addEventListener("input", function () { renderExSearch(this.value); });
    $("exSearch").addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      var first = $("exResults").querySelector("[data-ex]");
      if (first) { addExerciseToRows(first.dataset.ex); openGuide(first.dataset.ex); }
    });
    $("exResults").addEventListener("click", function (e) {
      var b = e.target.closest("[data-ex]"); if (!b) return;
      addExerciseToRows(b.dataset.ex);
      openGuide(b.dataset.ex);
      if ($("exSearch")) $("exSearch").value = "";
      this.hidden = true;
      this.innerHTML = "";
    });
    // 바깥을 누르면 자동완성 목록이 닫힙니다.
    document.addEventListener("click", function (e) {
      var t = e.target;
      if (t && t.closest && (t.closest(".ex-search") || t.closest(".ac-wrap"))) return;
      if ($("exResults")) $("exResults").hidden = true;
      qsa("#customRows .ac-list").forEach(function (l) { l.hidden = true; });
    });
    $("customRows").addEventListener("input", function (e) {
      var t = e.target.closest("[data-ri]"); if (!t) return;
      S.custom.rows[Number(t.dataset.ri)][t.dataset.k] = t.value;
      if (t.dataset.k === "name") showRowAC(t);
    });
    $("customRows").addEventListener("focusin", function (e) {
      var t = e.target.closest("[data-k=name]"); if (!t) return;
      if (String(t.value || "").trim()) showRowAC(t);
    });
    $("customRows").addEventListener("click", function (e) {
      var g = e.target.closest("[data-guide]");
      if (g) { e.preventDefault(); openGuide(g.dataset.guide); return; }
      var item = e.target.closest(".ac-item");
      if (item) {
        e.preventDefault();
        var ri = Number(item.dataset.ri);
        S.custom.rows[ri].name = item.dataset.ex;
        renderCustom();
        openGuide(item.dataset.ex);
        return;
      }
      var b = e.target.closest("[data-del]"); if (!b) return;
      if (S.custom.rows.length <= 1) return;
      S.custom.rows.splice(Number(b.dataset.del), 1);
      renderCustom();
    });
    $("btnReview").addEventListener("click", function () {
      S.custom.review = reviewRoutine();
      renderReview();
    });
    $("btnCustomGo").addEventListener("click", function () {
      S.custom.started = true;
      $("customResult").hidden = false;
      $("customResult").scrollIntoView({ block: "nearest" });
      toast("이 루틴으로 진행합니다. 끝나면 결과만 남겨 주세요.");
    });
    ["perfChips", "condChipsCustom"].forEach(function (id) {
      $(id).addEventListener("click", function (e) {
        var b = e.target.closest("[data-val]"); if (!b) return;
        qsa(".chip", this).forEach(function (x) {
          var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
        });
        if (id === "perfChips") S.custom.perf = b.dataset.val; else S.custom.cond = b.dataset.val;
      });
    });
    $("btnSaveCustom").addEventListener("click", function () {
      S.custom.done = true;
      S.custom.note = $("customNote").value || "";
      this.textContent = "저장됨 ✓";
      saveRecord();
      $("reviewBox").insertAdjacentHTML("afterbegin",
        '<div class="notice ok" style="margin-bottom:8px"><span>✅</span><span>내 루틴과 수행 기록(실제 ' + actualMinutes() + '분)을 담았습니다. 후기 리포트에 함께 들어갑니다.</span></div>');
      toast("기록 저장 — 후기 리포트에 함께 담깁니다.");
    });
  }

  function renderCustom() {
    if (!S.boundCustom) bindCustom();
    updateRecordUI();
    var hint = $("customHint");
    if (hint) {
      hint.innerHTML = S.level === "adv"
        ? "상급은 자기 루틴이 있습니다. 추천과 달라도 <b>수정을 요구하지 않고 그대로 둡니다</b>. 부상·과부하 신호만 부드럽게 짚고, 수행 결과를 학습 데이터로 저장합니다."
        : "추천 루틴을 그대로 써도 되고, 본인 방식으로 바꿔도 됩니다. 오늘 운동의 <b>체온·가동성·웜업 세트</b>는 그대로 두고 <b>본운동만</b> 바꿉니다. 바꾸면 코치 관점의 보완점만 알려 드리고, 결정은 본인이 합니다.";
    }
    var rev = $("btnReview");
    if (rev) rev.textContent = S.level === "adv" ? "부상·과부하만 점검" : "코치 검토받기";
    if (!S.custom.open) return;
    ensureCustomRows();
    $("customRows").innerHTML = S.custom.rows.map(function (r, i) {
      return '<div class="custom-row">' +
        '<div class="ac-wrap"><input type="text" data-ri="' + i + '" data-k="name" value="' + esc(r.name) + '" placeholder="종목 (예: 맨몸 스쿼트)" aria-label="종목" autocomplete="off">' +
        '<div class="ac-list" data-ac="' + i + '" hidden></div></div>' +
        '<input type="text" data-ri="' + i + '" data-k="sets" value="' + esc(r.sets) + '" placeholder="3×10" aria-label="세트·반복">' +
        '<button type="button" class="ex-info" data-guide="' + esc(r.name) + '" aria-label="자세 보기" title="자세 보기">?</button>' +
        '<button type="button" class="del" data-del="' + i + '" aria-label="이 동작 삭제">✕</button></div>';
    }).join("");
    renderReview();
    $("customResult").hidden = !S.custom.started;
  }

  function renderExSearch(q) {
    var box = $("exResults");
    if (!box) return;
    var raw = String(q || "").trim();
    if (!raw) { box.hidden = true; box.innerHTML = ""; return; }
    var hits = window.Exercises ? window.Exercises.search(raw, 8) : [];
    box.innerHTML = hits.length
      ? hits.map(function (r) {
        return '<button type="button" class="ac-item" data-ex="' + esc(r.ex.name) + '">' +
          '<span class="ac-name">' + esc(r.ex.name) + '</span>' +
          '<span class="ac-meta">' + esc(r.ex.cat) + ' · ' + esc(window.Exercises.envText(r.ex)) + '</span></button>';
      }).join("")
      : '<div class="ac-empty">찾지 못했습니다. "가슴 미는", "어깨 뒤", "ㅅㅋㅌ"처럼 적어 보세요.</div>';
    box.hidden = false;
  }

  function showRowAC(input) {
    var i = Number(input.dataset.ri);
    var list = $("customRows").querySelector('[data-ac="' + i + '"]');
    if (!list) return;
    var q = input.value;
    if (!String(q || "").trim()) { list.hidden = true; list.innerHTML = ""; return; }
    var hits = window.Exercises ? window.Exercises.search(q, 5) : [];
    list.innerHTML = hits.length
      ? hits.map(function (r) {
        return '<button type="button" class="ac-item" data-ri="' + i + '" data-ex="' + esc(r.ex.name) + '">' +
          '<span class="ac-name">' + esc(r.ex.name) + '</span>' +
          '<span class="ac-meta">' + esc(r.ex.cat) + ' · ' + esc(window.Exercises.envText(r.ex)) + '</span></button>';
      }).join("")
      : '<div class="ac-empty">일치하는 운동이 없습니다.</div>';
    list.hidden = false;
  }

  function renderReview() {
    var box = $("reviewBox");
    if (!S.custom.review) { box.innerHTML = ""; return; }
    box.innerHTML = S.custom.review.map(function (r) {
      var ico = r.lv === "warn" ? "⚠️" : r.lv === "ok" ? "✅" : "💡";
      return '<div class="review-item ' + r.lv + '"><span>' + ico + '</span><span>' + r.text + '</span></div>';
    }).join("") + '<p class="tiny">최종 결정은 본인 몫입니다. 이대로 진행해도 됩니다.</p>';
  }

  function reviewRoutine() {
    var items = S.custom.rows.filter(function (r) { return (r.name || "").trim(); });
    var text = items.map(function (r) { return r.name + " " + r.sets; }).join(" ");
    var out = [];
    var has = function (re) { return re.test(text); };
    if (!items.length) return [{ lv: "warn", text: "동작을 1개 이상 입력해 주세요." }];

    // 상급 자율 루틴: 추천과 달라도 수정을 요구하지 않고, 부상·과부하 신호만 부드럽게 짚습니다.
    if (S.level === "adv") {
      var setsSum = 0, manySets = false;
      items.forEach(function (r) {
        var m1 = /(\d+)\s*[×xX*]\s*\d+/.exec(r.sets || "");
        var s1 = /(\d+)\s*세트/.exec(r.sets || "");
        var v = m1 ? Number(m1[1]) : (s1 ? Number(s1[1]) : 0);
        setsSum += v;
        if (v >= 5) manySets = true;
      });
      var soft = [];
      if (setsSum > 24) soft.push({ lv: "warn", text: "총 " + setsSum + "세트는 이번 주 다른 날 볼륨과 겹칠 수 있습니다. 다음 날 회복을 보고 세트를 나눠 보세요." });
      if (manySets) soft.push({ lv: "info", text: "한 동작 5세트 이상은 회복이 밀릴 수 있습니다. 다음 주 컨디션을 보고 조정하세요." });
      soft.push({ lv: "info", text: "루틴은 그대로 저장합니다. 추천 루틴과 달라도 수정을 요구하지 않습니다." });
      soft.push({ lv: "warn", text: "다음 신호가 있으면 그날은 볼륨을 낮추세요 — 통증, 수면 부족, 같은 부위가 이틀 이상 아픔." });
      return soft;
    }

    if (has(/스쿼트|데드|프레스|로우|풀업|힙/)) {
      out.push({ lv: "info", text: "본운동 첫 동작은 위 웜업 세트의 마지막 kg보다 가볍게 1세트 먼저 하세요. 화면에 계산된 kg 순서를 그대로 따르면 됩니다." });
    }
    var push = has(/푸시업|프레스|딥스|숄더|벤치/);
    var pull = has(/로우|풀업|풀다운|수건|랫풀/);
    if (push && !pull) out.push({ lv: "warn", text: "미는 동작만 있고 당기는 동작이 없습니다. 수건 로우·랫풀다운·케이블 로우 중 1개를 넣어 어깨 균형을 맞추세요." });
    if (pull && !push) out.push({ lv: "warn", text: "당기는 동작만 있습니다. 푸시업·체스트 프레스 중 1개를 넣으면 균형이 맞습니다." });
    if (!has(/스쿼트|런지|레그|힙|브리지|데드|계단|스텝/)) out.push({ lv: "warn", text: "하체 동작이 없습니다. 스쿼트·힙 브리지·스텝업 중 1개를 권합니다." });
    if (!has(/플랭크|버드독|데드버그|크런치|코어/)) out.push({ lv: "info", text: "코어 1개(플랭크·버드독)를 넣으면 허리 부담이 줄어듭니다." });

    var total = 0, high = false;
    items.forEach(function (r) {
      var m = /(\d+)\s*[×xX*]\s*\d+/.exec(r.sets || "");
      if (m) { total += Number(m[1]); if (Number(m[1]) >= 5) high = true; return; }
      var s = /(\d+)\s*세트/.exec(r.sets || "");
      if (s) { total += Number(s[1]); if (Number(s[1]) >= 5) high = true; }
    });
    if (total > 20) out.push({ lv: "warn", text: "총 " + total + "세트로 많습니다. 처음·복귀 구간은 12~16세트부터 시작하세요." });
    if (high) out.push({ lv: "info", text: "한 동작 5세트 이상은 회복이 밀릴 수 있습니다. 4세트 이하를 권합니다." });

    if (S.envs.length === 1 && S.envs[0] === "home" && has(/바벨|머신|레그프레스|케이블|랫풀/)) {
      out.push({ lv: "warn", text: "집(맨몸) 환경에 없는 기구가 있습니다. 맨몸 스쿼트·수건 로우로 바꾸면 그대로 할 수 있습니다." });
    }
    var plan = S.plan || planInfo(S.sessionMin);
    if (plan && total > Math.max(6, Math.round(plan.main / 1.2))) {
      out.push({ lv: "info", text: plan.target + "분 계획의 본운동 시간은 " + plan.main + "분입니다. 지금 " + total + "세트는 빡빡하니 " + Math.max(4, Math.floor(plan.main / 2)) + "~" + Math.max(6, Math.round(plan.main / 1.5)) + "세트로 줄이거나 시간을 늘리세요." });
    }

    if (!out.length) out.push({ lv: "ok", text: "큰 보완점은 없습니다. 웜업 → 본운동 → 쿨다운 순서와 통증 0만 지키세요." });
    out.push({ lv: "info", text: "이 루틴은 평가가 아니라 계획입니다. 통증이 있으면 그 부위는 멈추고 대체 동작으로 바꾸세요." });
    return out;
  }

  function renderTitles() {
    var q = window.Quests.build(questState(), S.goal || { priority: ["core"] });
    if (!$("titleBox")) return;
    $("titleBox").innerHTML = q.titles.map(function (t) {
      return '<span class="title-chip ' + (t.earned ? "earned" : "") + '"><span class="ico">' + (t.earned ? "🏅" : "🔒") + '</span>' +
        t.name + (t.progress && !t.earned ? ' <span class="tiny">' + t.progress + '</span>' : '') + '</span>';
    }).join("");
  }

  function renderRank() {
    $("rankBadge").textContent = "잠김 · D+0/28";
    var bars = qsa(".track .bar > i");
    if (bars[0]) bars[0].style.width = (S.scanDone ? 50 : 8) + "%";
    if (bars[1]) bars[1].style.width = (S.questDone ? 12 : 4) + "%";
    var nums = qsa(".track .num");
    if (nums[0]) nums[0].textContent = (S.scanDone ? 1 : 0) + "/2회";
    if (nums[1]) nums[1].textContent = (S.questDone ? 12 : 0) + "%";
  }

  /* ================= STEP 6 ================= */
  function renderStep6() {
    updatePreview();
    if (!S.bound6) {
      S.bound6 = true;
      $("stars").addEventListener("click", function (e) {
        var b = e.target.closest("[data-v]"); if (!b) return;
        S.rating = Number(b.dataset.v);
        qsa(".star", this).forEach(function (s) { s.classList.toggle("on", Number(s.dataset.v) <= S.rating); });
        var words = ["", "많이 아쉬워요", "아쉬워요", "보통이에요", "좋아요", "아주 좋아요"];
        $("ratingText").textContent = words[S.rating];
        updatePreview();
      });
      $("useRow").addEventListener("click", function (e) {
        var b = e.target.closest("[data-val]"); if (!b) return;
        S.intent = b.dataset.val;
        qsa(".chip", this).forEach(function (x) {
          var on = x === b; x.classList.toggle("active", on); x.setAttribute("aria-checked", on ? "true" : "false");
        });
        updatePreview();
      });
      ["fbGood", "fbBad", "fbName", "fbContact"].forEach(function (id) {
        $(id).addEventListener("focus", function () {
          var el = $(id);
          setTimeout(function () { try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) { console.warn("[app] 선택 기능 실패", e && e.message); } }, 260);
        });
        $(id).addEventListener("input", function () {
          S.fbGood = $("fbGood").value; S.fbBad = $("fbBad").value;
          S.fbName = $("fbName").value; S.fbContact = $("fbContact").value;
          updatePreview();
        });
      });
      $("btnRefreshPreview").addEventListener("click", updatePreview);
      $("btnCopy").addEventListener("click", function () {
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.copy(text).then(function () {
          toast("복사했어요. 카톡에 붙여넣어 주세요.");
          $("fbSendState").textContent = "복사 완료 — 카톡에 붙여넣어 마스터님께 보내 주세요.";
        });
      });
      $("btnShare").addEventListener("click", function () {
        var text = window.Feedback.buildText(snapshot());
        window.Feedback.share(text).then(function (r) {
          if (r.shared) { toast("공유 창을 열었어요."); $("fbSendState").textContent = "공유 창에서 카톡을 골라 보내 주세요."; }
          else if (r.cancelled) { /* noop */ }
          else { toast("복사했어요. 카톡에 붙여넣어 주세요."); $("fbSendState").textContent = "복사 완료 — 카톡에 붙여넣어 주세요."; }
        });
      });
      if (window.Feedback.hasSink()) $("btnSend").hidden = false;
      /*@v070:consent 개인정보(키·체중·체형·운동 기록)는 동의 체크(기본 해제) 때만 함께 보냅니다. */
      if ($("fbMetaConsent")) $("fbMetaConsent").addEventListener("change", renderFbMeta);
      $("btnSend").addEventListener("click", function () {
        if (!S.rating) { toast("별점을 먼저 골라 주세요 — 보내는 양식의 첫 문항입니다."); return; }
        var consent = !!($("fbMetaConsent") && $("fbMetaConsent").checked);
        var text = window.Feedback.buildText(snapshot(), { core: !consent });
        window.Feedback.send(snapshot(), text, consent).then(function (r) {
          if (r && r.ok) toast(consent ? "전송했습니다 — 후기와 동의한 항목을 보냈습니다. 감사합니다!" : "전송했습니다 — 후기 글만 보냈습니다(개인정보 미동의). 감사합니다!");
          else toast("보낼 곳이 설정되지 않았습니다. 복사해서 보내 주세요.");
        }).catch(function () { toast("전송에 실패했습니다. 복사해서 보내 주세요."); });
      });
    }
  }

  function snapshot() {
    return {
      rating: S.rating, intent: S.intent,
      fbGood: ($("fbGood").value || "").trim(),
      fbBad: ($("fbBad").value || "").trim(),
      fbName: ($("fbName").value || "").trim(),
      fbContact: ($("fbContact").value || "").trim(),
      gender: S.gender, height: S.height, weight: S.weight, sport: S.sport,
      sports: S.sports.slice(), sportMain: S.sportMain,
      sessions: S.sessions, level: S.level, envs: S.envs, selfState: S.selfState, shapeName: shapeName(),
      sessionMin: S.sessionMin, dup: S.dup, multiSolution: S.multiSolution,
      custom: {
        rows: S.custom.rows, review: S.custom.review, started: S.custom.started,
        done: S.custom.done, perf: S.custom.perf, cond: S.custom.cond, note: S.custom.note,
        mode: S.level === "adv" ? "autonomous" : "guided"
      },
      record: {
        targetMin: S.sessionMin,
        actualMin: actualMinutes(),
        diff: actualMinutes() - S.sessionMin,
        saved: S.record.saved
      },
      plan: S.plan || planInfo(S.sessionMin),
      scan: S.scan, rec: S.rec, goal: S.goal
    };
  }

  function renderFbMeta() {
    if ($("fbMetaPreview") && window.Feedback && window.Feedback.metaText) {
      $("fbMetaPreview").textContent = window.Feedback.metaText(snapshot());
    }
  }

  function updatePreview() {
    if (!$("fbPreview")) return;
    $("fbPreview").textContent = window.Feedback.buildText(snapshot());
    /*@v070:meta*/ renderFbMeta();
  }

  /* ================= v0.6.0 모듈 훅 =================
     v060.js(수동 보정 · 스캔 이력 · 기구 · 슈퍼세트 · 히스토리)가
     앱 상태와 렌더 함수를 쓸 수 있도록 넘깁니다. 외부로 나가지 않습니다. */
  /*@v060:api*/
  window.BS = {
    S: S, toast: toast, goOnb: goOnb, goTab: goTab, startRest: startRest,
    enterMain: enterMain,
    renderBA: renderBA, renderTimeline: renderTimeline, renderBodyStats: renderBodyStats,
    renderQuests: renderQuests, renderToday: renderToday, renderStep5: renderStep5, renderCustom: renderCustom,
    saveOnboarding: saveOnboarding, profile: profile, bmi: bmi, paramsAt: paramsAt,
    runLiveCapture: runLiveCapture,
    TIMES: TIMES, TIME_LABEL: TIME_LABEL
  };

  /* ================= 초기화 ================= */
  function init() {
    /*@v040:initswap*/
    bindSwapUI();
    /*@v070:restore 새 기기에서도 온보딩에서 바로 복원할 수 있게 연결합니다. */
    bindRestoreInput($("restoreFile"));
    if ($("btnRestoreOnb")) $("btnRestoreOnb").addEventListener("click", function () { $("restoreFile").click(); });
    bindStep1();
    bindStep2();

    $("ctaMain").addEventListener("click", function () {
      if (this.disabled) return;
      if (S.onb === "1") {
        S.profileDone = true;
        goOnb(2);
      } else if (S.onb === "2") {
        if (!S.scan && !S.shapeId && S.files.length) {
          S.scanRun = false; goOnb("2b"); runScan(S.source); return;
        }
        if (!S.scan && !S.shapeId) { toast("촬영하거나 지금 체형 그림을 먼저 골라 주세요."); return; }
        goOnb(3);
      } else if (S.onb === "2b") {
        if (!S.scan) return;
        goOnb(3);
      } else {
        finishOnb();
      }
    });

    $("ctaBack").addEventListener("click", function () {
      if (S.onb === "2") goOnb(1);
      else if (S.onb === "2b") goOnb(2);
      else if (S.onb === "3") goOnb(2);
    });

    $("tabbar").addEventListener("click", function (e) {
      var b = e.target.closest("[data-tab]");
      if (!b) return;
      goTab(b.dataset.tab);
    });

    $("onbCancel").addEventListener("click", function () {
      S.onbEdit = false;
      if (S.appRendered) enterMain("body");
      else goOnb(1);
    });

    $("btnRetakeSurvey").addEventListener("click", function () {
      openSheet("설문 다시 설정?", "<p class='small'>체중·환경·종목을 다시 고릅니다. 저장한 운동 기록(출석 도장)은 그대로 남습니다.</p>", "다시 설정", function () {
        S.onbEdit = true;
        $("onbCancel").hidden = false;
        goOnb(1);
      });
    });

    $("btnReset").addEventListener("click", function () {
      openSheet("처음부터 다시?", "<p class='small'>입력한 프로필·분석 결과·후기 초안이 모두 사라집니다. 이 폰에 저장한 운동 기록(출석 도장)은 지워지지 않고 남습니다 — 기기에서 지우려면 [내 기록 백업]으로 먼저 백업한 뒤 브라우저 저장 데이터를 지워 주세요.</p>", "다시 시작", resetAll);
    });

    $("sheetClose").addEventListener("click", closeSheet);
    $("sheet").addEventListener("click", function (e) { if (e.target === this) closeSheet(); });
    $("guideClose").addEventListener("click", closeGuide);
    $("guide").addEventListener("click", function (e) { if (e.target === this) closeGuide(); });
    $("guideAdd").addEventListener("click", function () {
      var name = this.dataset.add;
      if (!name) return;
      addExerciseToRows(name);
      closeGuide();
      toast(name + " — 내 루틴에 추가했습니다. 자세는 ? 버튼으로 다시 볼 수 있어요.");
    });

    $("restPause").addEventListener("click", toggleRestPause);
    $("restAdd").addEventListener("click", function () {
      if (!rest.timer && !rest.paused) return;
      rest.total += 15;
      if (rest.paused) rest.left += 15; else rest.endAt += 15000;
      paintRest();
    });
    $("restStop").addEventListener("click", function () { stopRest(false); });

    if (window.Progress) S.setMap = window.Progress.setsToday();
    /*@v070:restore 복원 직후 새로고침했으면 결과를 한 번 알려 줍니다. */
    var _rst = window.Store ? window.Store.get("RESTORED") : null;
    if (_rst && _rst.msg) {
      window.Store.remove("RESTORED");
      toast("복원 완료 — " + _rst.msg);
    }

    renderMiniPreview();

    var saved = loadOnboarding();
    var restored = false;
    if (saved) {
      try { restored = applySaved(saved); } catch (e) { restored = false; }
    }
    if (restored) enterMain("today");
    else if (window.V080 && window.V080.showQuick && window.V080.showQuick()) {
      /*@v080:quick 30초 온보딩 — 저장된 프로필이 없을 때 장문 온보딩 대신 3입력 화면 */
    } else { $("onbCancel").hidden = true; goOnb(1); }
  }

  function resetAll() {
    clearFace();
    clearOnboarding();
    window.location.reload();
  }

  var sheetAction = null;
  function openSheet(title, body, actionLabel, action) {
    $("sheetTitle").textContent = title;
    $("sheetBody").innerHTML = body;
    $("sheetClose").textContent = actionLabel || "닫기";
    sheetAction = action || null;
    $("sheet").hidden = false;
  }
  function closeSheet() {
    var s = $("sheet");
    if (sheetAction) { var a = sheetAction; sheetAction = null; s.hidden = true; a(); return; }
    s.hidden = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
