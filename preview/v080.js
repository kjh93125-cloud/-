// @ts-check
/* ============================================================
   v0.8.0 화면 계층 — v080.js
   ------------------------------------------------------------
   1) 30초 온보딩(방식·시간·수준 + 출생연도) → 3단계 미리보기 → [시작]
   2) 오늘 카드: 오늘의 세션 1장 · 주간 과제 · 훈련점수(XP) · 기록 배지 · 회복 카드
   3) 급수별 3컷 스포트라이트 튜토리얼(24자 1문장, 건너뛰기)
   4) 완주 리포트(즉시 축하 → 3수치 → 지난 대비 → 추정 1RM → 능력치 → 다음 세션)
   5) 기초체력 검사 결과 카드 + 4주 승급전 비교
   6) 스포츠 톤 용어 · 상급자 '데이터 모드'
   저장은 모두 Store 경유. XP·연속·카드는 저장하지 않고 기록에서 파생합니다(W1-3).
   ============================================================ */
(function () {
  "use strict";

  var C = window.BS_CONST || {};
  var LEVEL_KO = { starter: "입문", novice: "초보", inter: "중급", adv: "상급" };
  var LEVEL_BADGE = { starter: "회색", novice: "파랑", inter: "초록", adv: "보라" };
  var TRACK_LABEL = { fatloss: "감량·체력", hypertrophy: "근비대", run: "러닝", tabata: "타바타(HIIT)", recovery: "회복" };

  function $(id) { return document.getElementById(id); }
  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function store() { return window.Store || null; }
  function kick() { return (window.BS && window.BS.S) || {}; }
  function todayKey(d) {
    var t = d instanceof Date ? d : new Date();
    function p(n) { return n < 10 ? "0" + n : "" + n; }
    return t.getFullYear() + "-" + p(t.getMonth() + 1) + "-" + p(t.getDate());
  }
  function shiftDay(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    return todayKey(d);
  }
  function weekKey(d) {
    var t = d instanceof Date ? d : new Date();
    var onejan = new Date(t.getFullYear(), 0, 1);
    var w = Math.ceil(((t - onejan) / 86400000 + onejan.getDay() + 1) / 7);
    return t.getFullYear() + "-W" + (w < 10 ? "0" + w : w);
  }
  function fmtNum(n) { return String(Math.round(num(n, 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

  /* ------------------------------------------------------------
     저장 읽기/쓰기 (전부 Store)
     ------------------------------------------------------------ */
  function quick() { return store() ? store().get("QUICK") : null; }
  function playerData() {
    var p = store() ? store().get("PLAYER") : null;
    if (!p) p = { sessions: [], protected: [], cards: { week: weekKey(), used: 0 } };
    if (!Array.isArray(p.sessions)) p.sessions = [];
    if (!Array.isArray(p.protected)) p.protected = [];
    if (!p.cards || typeof p.cards !== "object") p.cards = { week: weekKey(), used: 0 };
    if (p.cards.week !== weekKey()) { p.cards = { week: weekKey(), used: 0 }; }
    return p;
  }
  function savePlayer(p) {
    if (!store()) return false;
    return store().set("PLAYER", p);
  }
  function ui() {
    var u = store() ? store().get("UI") : null;
    return u || { dataMode: false, seenTutorial: {} };
  }
  function saveUi(u) { if (store()) store().set("UI", u); }
  function baselineData() {
    var b = store() ? store().get("BASELINE") : null;
    if (!b) b = { tests: [] };
    if (!Array.isArray(b.tests)) b.tests = [];
    return b;
  }

  /* ------------------------------------------------------------
     30초 온보딩
     ------------------------------------------------------------ */
  var QS = { mode: "home", minutes: 25, level: "novice", birthYear: null, weight: 70, gender: "male" };

  function showQuick() {
    if (!store()) return false;
    if (store().get("ONBOARD")) return false;
    var saved = quick();
    if (saved) {
      QS.mode = saved.mode || QS.mode;
      QS.minutes = num(saved.minutes, QS.minutes);
      QS.level = saved.level || QS.level;
      QS.birthYear = saved.birthYear || QS.birthYear;
      QS.weight = num(saved.weight, QS.weight);
    }
    var box = $("quickStart");
    if (!box) return false;
    box.hidden = false;
    var onb = $("onboarding"); if (onb) onb.hidden = true;
    var main = $("mainApp"); if (main) main.hidden = true;
    var bar = $("onbBar"); if (bar) bar.hidden = true;
    var tb = $("tabbar"); if (tb) tb.hidden = true;
    var sc = $("stepCount"); if (sc) sc.hidden = true;
    var rb = $("btnReset"); if (rb) rb.hidden = true;
    document.body.classList.remove("app-mode");
    syncQuick();
    bindQuick();
    return true;
  }

  function syncQuick() {
    Array.prototype.slice.call(document.querySelectorAll("#qsMode [data-mode]")).forEach(function (b) {
      var on = b.getAttribute("data-mode") === QS.mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    Array.prototype.slice.call(document.querySelectorAll("#qsMin [data-min]")).forEach(function (b) {
      var on = num(b.getAttribute("data-min"), 0) === QS.minutes;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    Array.prototype.slice.call(document.querySelectorAll("#qsLevel [data-level]")).forEach(function (b) {
      var on = b.getAttribute("data-level") === QS.level;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    var by = $("qsBirth");
    if (by && document.activeElement !== by) by.value = QS.birthYear || "";
    var wrow = $("qsWeightRow");
    if (wrow) wrow.hidden = QS.mode !== "gym";
    var w = $("qsWeight");
    if (w && document.activeElement !== w) w.value = QS.weight;
    var go = $("qsStart");
    if (go) go.textContent = "오늘 운동 시작  →";
  }

  function bindQuick() {
    var box = $("quickStart");
    if (!box || box.dataset.bound) return;
    box.dataset.bound = "1";
    box.addEventListener("click", function (e) {
      var m = e.target.closest("[data-mode]");
      if (m) {
        var mode = m.getAttribute("data-mode");
        if (m.getAttribute("aria-disabled") === "true") {
          if (window.BS && window.BS.toast) window.BS.toast("정식 오픈 준비 중 — 지금은 웨이트·러닝에 집중하고 있어요.");
          return;
        }
        QS.mode = mode; syncQuick(); return;
      }
      var mn = e.target.closest("[data-min]");
      if (mn) { QS.minutes = num(mn.getAttribute("data-min"), 25); syncQuick(); return; }
      var lv = e.target.closest("[data-level]");
      if (lv) { QS.level = lv.getAttribute("data-level"); syncQuick(); return; }
    });
    var by = $("qsBirth");
    if (by) by.addEventListener("change", function () { QS.birthYear = num(this.value, null) || null; });
    var w = $("qsWeight");
    if (w) w.addEventListener("change", function () { QS.weight = num(this.value, 70); });
    var go = $("qsStart");
    if (go) go.addEventListener("click", function () { previewQuick(); });
    var detail = $("qsDetail");
    if (detail) detail.addEventListener("click", function () {
      var box = $("quickStart"); if (box) box.hidden = true;
      if (window.BS && window.BS.goOnb) window.BS.goOnb(1);
    });
    var gen = $("qsGender");
    if (gen) {
      gen.addEventListener("click", function (e) {
        var b = e.target.closest("[data-gender]");
        if (!b) return;
        QS.gender = b.getAttribute("data-gender");
        Array.prototype.slice.call(gen.querySelectorAll("[data-gender]")).forEach(function (x) {
          x.classList.toggle("active", x === b);
        });
      });
    }
  }

  function trackOf(mode) {
    if (mode === "run") return "run";
    if (mode === "tabata") return "tabata";
    var g = quick() && quick().goal;
    return g === "hypertrophy" ? "hypertrophy" : "fatloss";
  }

  function previewQuick() {
    QS.birthYear = num($("qsBirth") && $("qsBirth").value, QS.birthYear) || null;
    QS.weight = num($("qsWeight") && $("qsWeight").value, 70);
    /* 출생연도는 '첫 운동'을 막지 않습니다 — 연령 규준이 필요한 기초체력 검사 때 한 번 묻습니다. */
    var track = trackOf(QS.mode);
    var sess = window.Player.buildWorkout(track, QS.minutes, { level: QS.level, mode: QS.mode });
    var sum = window.Player.summaryOf(sess);
    var box = $("quickStart");
    if (box) box.hidden = true;
    hideTutorial();
    var card = $("quickPreview");
    if (!card) {
      card = document.createElement("div");
      card.id = "quickPreview";
      card.className = "quick-preview";
      document.body.appendChild(card);
    }
    card.hidden = false;
    card.innerHTML =
      '<div class="qp-card">' +
      '  <p class="eyebrow">오늘의 세션 · ' + sum.minutes + '분</p>' +
      '  <h1 class="h1">' + esc(sum.trackLabel) + ' · ' + esc(sum.levelLabel) + ' · ' + esc(sum.modeLabel) + '</h1>' +
      '  <div class="qp-phases">' +
      '    <div class="qp-ph"><b>' + sum.warm + '</b><span>웜업</span></div>' +
      '    <div class="qp-ph"><b>' + sum.main + '</b><span>본운동</span></div>' +
      '    <div class="qp-ph"><b>' + sum.cool + '</b><span>쿨다운</span></div>' +
      '  </div>' +
      '  <p class="qp-list">' + sum.mainNames.map(function (n) { return esc(n); }).join(" · ") + '</p>' +
      '  <p class="tiny">음성 안내로 끝까지 함께 갑니다. 중간에 멈춰도 기록은 남습니다.</p>' +
      '  <button type="button" class="btn btn-primary" id="qpStart">시작</button>' +
      '  <button type="button" class="btn btn-outline" id="qpBack">방식 바꾸기</button>' +
      '</div>';
    $("qpStart").addEventListener("click", function () {
      hideTutorial();
      if (window.Player) window.Player.unlockAudio();
      beginQuick(track);
    });
    $("qpBack").addEventListener("click", function () {
      card.hidden = true;
      if (box) box.hidden = false;
      syncQuick();
    });
  }

  function beginQuick(track) {
    var age = window.Baseline.ageFromBirthYear(QS.birthYear);
    if (store()) {
      store().set("QUICK", {
        mode: QS.mode, minutes: QS.minutes, level: QS.level, birthYear: QS.birthYear,
        weight: QS.weight, gender: QS.gender, goal: quick() ? quick().goal : null,
        createdAt: new Date().toISOString(), seenReport: false
      });
    }
    seedProfile(track, age);
    var qp = $("quickPreview"); if (qp) qp.hidden = true;
    var sess = window.Player.buildWorkout(track, QS.minutes, { level: QS.level, mode: QS.mode });
    window.Player.start(sess, function (res) { afterSession(res); });
  }

  /** 빠른 시작 → 기존 온보딩 구조(스캔 없는 자기 기록)로 프로필을 만듭니다. */
  function seedProfile(track, age) {
    var S = kick();
    var mode = QS.mode;
    var sports = track === "run" ? ["run"] : ["weight"];
    S.gender = QS.gender || "male";
    S.height = num(S.height, 175) || 175;
    S.weight = num(QS.weight, 72) || 72;
    S.level = QS.level;
    S.envs = [mode === "gym" ? "gym" : mode === "run" ? "outdoor" : "home"];
    S.sports = sports; S.sportsOrder = sports.slice(); S.sportMain = sports[0]; S.sport = sports[0];
    S.sessions = 3;
    S.sessionMin = QS.minutes;
    S.schedule = { "월": QS.minutes, "화": 0, "수": QS.minutes, "목": 0, "금": QS.minutes, "토": 0, "일": 0 };
    S.age = age || null;
    S.shapeId = null;
    try {
      S.scan = window.Analysis.selfReport(window.BS.profile(), "normal");
      S.scan.mode = "skip";
      S.scan.reliability = "측정 전 기본값";
    } catch (e) { console.warn("[v080] 기본 체형 계산 실패", e && e.message); }
    if (S.scan && window.Recommend) {
      S.rec = window.Recommend.build(S.scan.metrics, window.BS.profile());
      S.goal = S.rec.primary;
    }
    S.consent = true;
    S.quickMode = true;
    if (window.BS.saveOnboarding) window.BS.saveOnboarding();
    if (window.BS.enterMain) window.BS.enterMain("today");
  }

  /* ------------------------------------------------------------
     XP · 연속 · 회복 카드 (저장하지 않고 기록에서 파생)
     ------------------------------------------------------------ */
  function baseXp(s) {
    if (!s) return 0;
    if (s.kind === "test") return 200;
    if (s.result === "full") return 100;
    if (s.result === "recovery") return 30;
    if (s.result === "partial") return Math.round(90 * clamp(num(s.ratio, 0.6), 0, 1));
    return 0;
  }

  function xpSummary(p) {
    var byDay = {};
    (p.sessions || []).forEach(function (s) {
      if (!s.date) return;
      byDay[s.date] = byDay[s.date] || [];
      byDay[s.date].push(s);
    });
    var total = 0, today = 0, tKey = todayKey();
    Object.keys(byDay).forEach(function (d) {
      var list = byDay[d].slice().sort(function (a, b) { return String(a.at || "").localeCompare(String(b.at || "")); });
      var used = {}, dayXp = 0;
      list.forEach(function (s) {
        var k = s.kind + "|" + (s.track || "");
        var idx = used[k] || 0;
        used[k] = idx + 1;
        var dec = idx === 0 ? 1 : idx === 1 ? 0.5 : idx === 2 ? 0.25 : 0;
        dayXp += Math.round(baseXp(s) * dec);
      });
      dayXp = Math.min(200, dayXp);
      total += dayXp;
      if (d === tKey) today = dayXp;
    });
    return { total: total, today: today, cap: 200 };
  }

  function activeDates(p) {
    var set = {};
    (p.sessions || []).forEach(function (s) {
      if (!s.date) return;
      if (s.result === "full" || s.result === "recovery" || s.kind === "test") set[s.date] = 1;
    });
    (p.protected || []).forEach(function (d) { set[d] = 1; });
    return set;
  }

  function streak(p) {
    var set = activeDates(p);
    var n = 0;
    var d = new Date();
    if (!set[todayKey(d)]) d.setDate(d.getDate() - 1);
    for (var i = 0; i < 400; i++) {
      if (!set[todayKey(d)]) break;
      n++;
      d.setDate(d.getDate() - 1);
    }
    return n;
  }

  function cardsLeft(p) {
    var p2 = playerData();
    return Math.max(0, 2 - num(p2.cards.used, 0));
  }

  function useRecoveryCard() {
    var p = playerData();
    if (num(p.cards.used, 0) >= 2) {
      if (window.BS && window.BS.toast) window.BS.toast("이번 주 회복 카드를 모두 썼습니다. 다음 주 월요일에 2장으로 다시 채워집니다.");
      return false;
    }
    var y = shiftDay(-1);
    var set = activeDates(p);
    if (set[y]) {
      if (window.BS && window.BS.toast) window.BS.toast("어제는 이미 기록이 있어 카드가 필요하지 않습니다.");
      return false;
    }
    p.protected = (p.protected || []).concat([y]);
    p.cards.used = num(p.cards.used, 0) + 1;
    savePlayer(p);
    if (window.BS && window.BS.toast) window.BS.toast("회복 카드 1장 사용 — 어제 연속이 지켜졌습니다.");
    renderToday();
    return true;
  }

  /* ------------------------------------------------------------
     오늘 카드
     ------------------------------------------------------------ */
  function currentQuick() {
    var q = quick();
    if (!q) return null;
    return q;
  }

  /** 빠른 설정이 없는 기존 사용자 — 환경·종목에서 방식을 유추합니다. */
  function defaultMode() {
    var S = kick();
    if (S.sportMain === "run" || (S.sports || []).indexOf("run") >= 0) return "run";
    if ((S.envs || []).indexOf("gym") >= 0) return "gym";
    return "home";
  }

  function trackFor(mode) {
    if (mode === "run") return "run";
    if (mode === "tabata") return "tabata";
    return mode === "gym" ? "hypertrophy" : "fatloss";
  }

  function renderToday() {
    var host = $("v080Today");
    if (!host) return;
    var q = currentQuick();
    var S = kick();
    if (!q && !S.level) { host.hidden = true; return; }
    host.hidden = false;
    var track = q ? trackOf(q.mode) : trackFor(defaultMode());
    var minutes = q ? num(q.minutes, 25) : num(S.sessionMin, 25);
    var sum;
    try {
      sum = window.Player.summaryOf(window.Player.buildWorkout(track, minutes, { level: S.level, mode: q ? q.mode : defaultMode() }));
    } catch (e) {
      console.warn("[v080] 오늘 세션 미리보기 실패", e && e.message);
      sum = { minutes: minutes, warm: 4, main: 18, cool: 3, mainNames: [], trackLabel: TRACK_LABEL[track] };
    }
    var p = playerData();
    var xp = xpSummary(p);
    var st = streak(p);
    var left = cardsLeft(p);
    var weeklyGoal = Math.max(2, num(S.sessions, 3));
    var weekSessions = (p.sessions || []).filter(function (s) {
      return s.result === "full" && s.date && s.date >= shiftDay(-6);
    }).length;
    var bossName = (S.level === "inter" || S.level === "adv") ? "주간 과제" : "주간 보스";
    var pend = window.Player.pending();

    host.innerHTML =
      '<div class="v8-card">' +
      '  <div class="v8-head">' +
      '    <div><p class="eyebrow" style="margin:0">오늘의 세션</p>' +
      '      <h2 class="v8-title">' + esc(sum.trackLabel) + ' · ' + sum.minutes + '분</h2></div>' +
      '    <span class="badge ' + (S.level === "adv" ? "" : "ok") + '">' + esc(LEVEL_KO[S.level] || "초보") + '</span>' +
      '  </div>' +
      '  <div class="v8-phases">' +
      '    <span><b>' + sum.warm + '</b> 웜업</span><i>→</i>' +
      '    <span><b>' + sum.main + '</b> 본운동</span><i>→</i>' +
      '    <span><b>' + sum.cool + '</b> 쿨다운</span>' +
      '  </div>' +
      '  <p class="v8-names">' + (sum.mainNames.length ? sum.mainNames.map(function (n) { return esc(n); }).join(" · ") : "동작을 계산하고 있어요") + '</p>' +
      (pend ? '<div class="v8-resume"><b>진행 중이던 세션</b><span>' + Math.round((Date.now() - num(pend.at, 0)) / 60000) + '분 전</span>' +
        '<button type="button" class="btn btn-outline btn-sm" id="v8Resume">처음부터</button></div>' : '') +
      '  <div class="v8-cta">' +
      '    <button type="button" class="btn btn-primary" id="v8Start">가이드로 시작</button>' +
      '    <button type="button" class="btn btn-outline" id="v8Test">기초체력 검사 · 6분</button>' +
      '  </div>' +
      '  <button type="button" class="btn btn-outline btn-sm v8-recovery" id="v8Recovery">회복도 훈련입니다 · 8분</button>' +
      '</div>' +
      '<div class="v8-card v8-game game-only">' +
      '  <div class="v8-row">' +
      '    <div class="v8-stat"><span>' + esc(bossName) + '</span><b>' + weekSessions + ' / ' + weeklyGoal + '</b>' +
      '      <i class="v8-bar"><em style="width:' + clamp(weekSessions / weeklyGoal * 100, 0, 100) + '%"></em></i></div>' +
      '    <div class="v8-stat"><span>훈련점수</span><b>' + fmtNum(xp.total) + ' XP</b><small>오늘 ' + xp.today + ' / ' + xp.cap + '</small></div>' +
      '  </div>' +
      '  <div class="v8-chips">' +
      '    <span class="v8-chip">🔥 연속 ' + st + '일</span>' +
      '    <span class="v8-chip">회복 카드 ' + left + '/2</span>' +
      '    <button type="button" class="v8-chip link" id="v8CardUse">회복 카드 쓰기</button>' +
      '  </div>' +
      '  <div class="v8-badges">' + badgesHtml(p) + '</div>' +
      '</div>' +
      '<div class="v8-card v8-focus">' +
      '  <p class="tiny" style="margin:0 0 8px"><b>지금은 웨이트·러닝에 집중</b>하고 있어요.</p>' +
      '  <div class="chips">' +
      '    <button type="button" class="chip" aria-disabled="true" data-soon="swim">수영 <span class="v8-soon">정식 오픈 준비 중</span></button>' +
      '    <button type="button" class="chip" aria-disabled="true" data-soon="golf">골프·라켓 <span class="v8-soon">정식 오픈 준비 중</span></button>' +
      '  </div>' +
      '  <label class="v8-datamode"><input type="checkbox" id="v8DataMode"' + (ui().dataMode ? " checked" : "") + '> 데이터 모드 (배지·연출 숨김)</label>' +
      '</div>';

    var go = $("v8Start");
    if (go) go.onclick = function () { startGuided(true); };
    var t = $("v8Test");
    if (t) t.onclick = function () { window.Player.openTest(); };
    var r = $("v8Recovery");
    if (r) r.onclick = function () { window.Player.openRecovery(8); };
    var res = $("v8Resume");
    if (res) res.onclick = function () { startGuided(true); };
    var cu = $("v8CardUse");
    if (cu) cu.onclick = useRecoveryCard;
    var dm = $("v8DataMode");
    if (dm) dm.onchange = function () { setDataMode(this.checked); };
    Array.prototype.slice.call(host.querySelectorAll("[data-soon]")).forEach(function (b) {
      b.addEventListener("click", function () {
        if (window.BS && window.BS.toast) window.BS.toast("정식 오픈 준비 중 — 지금은 웨이트·러닝에 집중하고 있어요.");
      });
    });
    applyDataMode();
  }

  function badgesHtml(p) {
    var list = [];
    var fulls = (p.sessions || []).filter(function (s) { return s.result === "full"; }).length;
    if (fulls >= 1) list.push("첫 완주");
    if (fulls >= 5) list.push("5세션");
    if (fulls >= 10) list.push("10세션");
    if (streak(p) >= 3) list.push("3일 연속");
    if (baselineData().tests.length) list.push("기초체력 측정");
    var tests = baselineData().tests;
    if (tests.length >= 2) {
      var cmp = window.Baseline.compare(tests[tests.length - 2], tests[tests.length - 1]);
      if (cmp.state === "up") list.push("4주 승급");
    }
    if (!list.length) return '<span class="tiny">아직 기록 배지가 없습니다 — 오늘 첫 세션이 첫 배지입니다.</span>';
    return list.map(function (n) { return '<span class="v8-badge">' + esc(n) + '</span>'; }).join("");
  }

  function startGuided(silent) {
    hideTutorial();
    var q = currentQuick();
    var S = kick();
    var track = q ? trackOf(q.mode) : trackFor(defaultMode());
    var minutes = q ? num(q.minutes, 25) : num(S.sessionMin, 25);
    var sess = window.Player.buildWorkout(track, minutes, { level: S.level, mode: q ? q.mode : defaultMode() });
    window.Player.dropTemp();
    window.Player.start(sess, function (res) { afterSession(res); });
    if (!silent) return;
  }

  /* ------------------------------------------------------------
     데이터 모드
     ------------------------------------------------------------ */
  function applyDataMode() {
    document.body.classList.toggle("data-mode", !!ui().dataMode);
  }
  function setDataMode(on) {
    var u = ui();
    u.dataMode = !!on;
    saveUi(u);
    applyDataMode();
    if (window.BS && window.BS.toast) window.BS.toast(on ? "데이터 모드 — 배지와 연출을 숨겼습니다." : "게임 모드 — 배지와 연출을 켰습니다.");
  }

  /* ------------------------------------------------------------
     세션 저장 · 완주 리포트
     ------------------------------------------------------------ */
  function afterSession(res) {
    if (!res || !res.session) return;
    var sess = res.session;
    var log = res.log || {};
    var verdict = res.verdict || { result: "aborted", ratio: 0 };
    var p = playerData();
    var date = todayKey();
    var dup = (p.sessions || []).filter(function (s) { return s.id === sess.id; })[0];
    var rec = {
      id: sess.id, at: new Date().toISOString(), date: date,
      kind: sess.kind, track: sess.track, level: sess.level, mode: sess.mode,
      result: verdict.result, ratio: Math.round(num(verdict.ratio, 0) * 100) / 100,
      plannedSec: sess.plannedSec, activeSec: num(log.activeSec, 0),
      sets: num(log.sets, 0), reps: num(log.reps, 0), volume: num(log.volume, 0),
      fast: (log.blocks || []).filter(function (b) { return b.fastPass; }).length,
      pain: (log.painSites || []).slice()
    };
    if (!dup) p.sessions.push(rec); else rec = dup;
    /* 같은 날 반복은 이미 계산된 파생값(연속)에 영향이 없도록 기록만 남깁니다. */
    savePlayer(p);
    writeToLog(sess, log, verdict, rec.date);
    var prev = previousOf(p, rec);
    var xp = baseXp(rec);
    showReport(rec, prev, xp);
    if (window.BS && window.BS.toast && verdict.result === "aborted") {
      window.BS.toast("중단으로 저장했습니다 — 다음에 이어서 하면 됩니다.");
    }
    if (verdict.result === "full") PEND_TUT = sess.level;
  }

  /** 기존 기록 탭과 같은 곳에 세트를 남깁니다(볼륨·차트 호환). */
  function writeToLog(sess, log, verdict, date) {
    if (!window.Log) return;
    try {
      var idx = {};
      sess.blocks.forEach(function (b, i) {
        if (b.kind !== "reps" || b.phase !== "main") return;
        var lb = (log.blocks || [])[i];
        if (!lb || lb.status !== "done") return;
        var name = b.name;
        var n = idx[name] || 0;
        window.Log.setSet(name, n, {
          kg: num(lb.kg, 0), reps: num(lb.reps, b.target ? b.target.reps : 0),
          rir: b.target ? b.target.rir : null, done: true,
          bodyweight: !(num(lb.kg, 0) > 0),
          bw: num(kick().weight, 72),
          targetReps: b.target ? b.target.reps : null,
          plannedSets: b.sets || null
        }, date || todayKey());
        idx[name] = n + 1;
      });
      if (verdict.result === "full" || verdict.result === "recovery") {
        window.Log.finish({
          actualMin: Math.max(1, Math.round(num(log.activeSec, 0) / 60)),
          feedback: "", pain: (log.painSites || []),
          splitDay: kick().splitToday && !kick().splitToday.rest ? kick().splitToday.key : "",
          splitLabel: kick().splitToday && !kick().splitToday.rest ? "Day " + kick().splitToday.dayNo + " · " + kick().splitToday.label : ""
        }, date || todayKey());
      }
    } catch (e) { console.warn("[v080] 기록 저장 실패", e && e.message); }
  }

  function previousOf(p, rec) {
    var list = (p.sessions || []).filter(function (s) { return s.id !== rec.id && s.track === rec.track && s.result !== "aborted"; });
    list.sort(function (a, b) { return String(b.at || "").localeCompare(String(a.at || "")); });
    var last = list[0];
    if (!last) return null;
    var days = Math.abs((Date.parse(rec.at) - Date.parse(last.at)) / 86400000);
    last.gapDays = Math.round(days);
    return last;
  }

  function e1rmOf(rec) {
    return 0;
  }

  var PEND_TUT = null;

  function showReport(rec, prev, xp) {
    var w = $("playerWrap");
    if (!w) return;
    w.hidden = false;
    document.body.classList.add("pv-open");
    var body = $("pvBody");
    var ph = $("pvPhase");
    var tot = $("pvTotal");
    var nx = $("pvNext");
    if (ph) ph.textContent = "완주 리포트";
    if (tot) tot.textContent = "";
    if (nx) nx.textContent = "";
    var kindLabel = rec.result === "full" ? "완주!" : rec.result === "partial" ? "부분 기록" : rec.result === "recovery" ? "회복 완료" : "중단";
    var badge = rec.result === "full" ? "ok" : "gray";
    var cmp = "";
    if (prev && num(prev.volume, 0) >= 500 && num(prev.sets, 0) >= 2 && prev.gapDays <= 21 && num(prev.volume, 0) > 0) {
      var diff = Math.round((num(rec.volume, 0) - num(prev.volume, 0)) / num(prev.volume, 0) * 100);
      cmp = '<div class="rp-row"><span>지난번 대비 볼륨</span><b class="' + (diff > 0 ? "up" : diff < 0 ? "down" : "") + '">' +
        (diff > 0 ? "+" : "") + diff + "%</b></div>" +
        '<p class="tiny">' + fmtNum(prev.volume) + ' → ' + fmtNum(rec.volume) + 'kg · ' + prev.gapDays + '일 전 같은 트랙</p>';
    } else if (prev && prev.gapDays > 21) {
      cmp = '<p class="tiny">' + prev.gapDays + '일 만이라 비교는 건너뜁니다. 오늘 기록만 남겼어요.</p>';
    } else {
      cmp = '<p class="tiny">첫 기록이에요. 다음에 비교해 드릴게요.</p>';
    }
    var strength = "";
    var S = kick();
    var nextDay = nextTrainingDay(S);
    body.innerHTML =
      '<div class="rp-wrap">' +
      '  <div class="rp-hero"><span class="badge ' + badge + '">' + esc(kindLabel) + '</span>' +
      '    <h2>' + (rec.result === "full" ? "수고했어요!" : rec.result === "recovery" ? "회복도 훈련입니다" : "여기까지 기록했습니다") + '</h2>' +
      '    <p>' + new Date().toLocaleDateString("ko-KR", { weekday: "long" }) + ' · ' + esc(TRACK_LABEL[rec.track] || rec.track) + ' · ' + esc(LEVEL_KO[rec.level] || rec.level) + '</p></div>' +
      '  <div class="rp-stats">' +
      '    <div><b>' + Math.max(1, Math.round(rec.activeSec / 60)) + '</b><span>분</span></div>' +
      '    <div><b>' + rec.sets + '</b><span>세트</span></div>' +
      '    <div><b>' + (rec.volume > 0 ? fmtNum(rec.volume) + "kg" : rec.reps + "회") + '</b><span>' + (rec.volume > 0 ? "볼륨" : "반복") + '</span></div>' +
      '  </div>' +
      '  <div class="rp-block">' + cmp + '</div>' +
      '  <div class="rp-block">' + e1rmHtml(rec) + '</div>' +
      '  <div class="rp-block"><div class="rp-row"><span>훈련점수</span><b>+' + xp + ' XP</b></div>' +
      '    <p class="tiny">오늘 상한 200 XP · 같은 세션을 반복하면 100→50→25로 줄어듭니다.</p></div>' +
      '  <div class="rp-block"><div class="rp-row"><span>다음 세션</span><b>' + esc(nextDay) + '</b></div>' +
      '    <p class="tiny">미달은 벌이 아니라 조정입니다. 2주 연속 미완료면 볼륨을 20% 줄여 다시 설계합니다.</p></div>' +
      '  <p class="rp-note">' + (rec.result === "partial" ? "부분 기록으로 저장했어요. 다음에 이어서 하면 됩니다." : rec.result === "aborted" ? "이어서 할까요? 기록은 남아 있습니다." : "통증이 있었다면 다음 세션에서 무게를 25% 낮춰 시작하세요.") + '</p>' +
      '</div>';
    var act = $("pvActions");
    if (act) {
      act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="rpClose">닫기</button>' +
        '<button type="button" class="btn btn-outline pv-sm" id="rpTest">기초체력 검사</button>';
      $("rpClose").onclick = function () {
        closePlayer(); renderToday();
        if (PEND_TUT && !ui().seenTutorial[PEND_TUT]) { var lv = PEND_TUT; PEND_TUT = null; setTimeout(function () { tutorial(lv); }, 260); }
      };
      $("rpTest").onclick = function () { window.Player.openTest(); };
    }
    void strength;
  }

  function e1rmHtml(rec) {
    if (!rec || !rec.id) return '<p class="tiny">추정 1RM — 무게를 쓴 세트가 없어 계산하지 않았습니다.</p>';
    try {
      var L = window.Log ? window.Log.read() : null;
      if (!L) return '<p class="tiny">추정 1RM — 기록을 읽지 못했습니다.</p>';
      var day = L.sessions && L.sessions[rec.date];
      if (!day || !day.exercises) return '<p class="tiny">추정 1RM — 맨몸 세션이라 무게 기록이 없습니다.</p>';
      var best = null;
      Object.keys(day.exercises).forEach(function (n) {
        (day.exercises[n].sets || []).forEach(function (s) {
          if (!s || s.done === false || !(Number(s.kg) > 0) || !(Number(s.reps) > 0)) return;
          if (Number(s.reps) > 10) return;
          var v = Number(s.kg) * (1 + Number(s.reps) / 30);
          if (!best || v > best.v) best = { name: n, v: v, kg: Number(s.kg), reps: Number(s.reps) };
        });
      });
      if (!best) return '<p class="tiny">추정 1RM — 1~10회 무게 세트가 없어 계산하지 않았습니다.</p>';
      return '<div class="rp-row"><span>추정 1RM · ' + esc(best.name) + '</span><b>' + (Math.round(best.v * 10) / 10) + 'kg (±3kg)</b></div>' +
        '<p class="tiny">' + best.kg + 'kg × ' + best.reps + '회에서 Epley로 계산한 추정값입니다. 실제 측정이 아닙니다.</p>';
    } catch (e) {
      console.warn("[v080] 1RM 계산 실패", e && e.message);
      return '<p class="tiny">추정 1RM — 계산하지 못했습니다.</p>';
    }
  }

  function nextTrainingDay(S) {
    var DAYS = ["일", "월", "화", "수", "목", "금", "토"];
    var sch = S.schedule || {};
    var d = new Date();
    for (var i = 1; i <= 7; i++) {
      d.setDate(d.getDate() + 1);
      var k = DAYS[d.getDay()];
      if (num(sch[k], 0) > 0) return (i === 1 ? "내일" : DAYS[d.getDay()] + "요일") + " · " + num(sch[k], 25) + "분";
    }
    return "다음 세션 · " + num(S.sessionMin, 25) + "분";
  }

  function closePlayer() {
    var w = $("playerWrap");
    if (w) w.hidden = true;
    document.body.classList.remove("pv-open");
  }

  /* ------------------------------------------------------------
     기초체력 검사 결과 · 4주 승급전
     ------------------------------------------------------------ */
  function afterTest(test) {
    var b = baselineData();
    var prev = b.tests.length ? b.tests[b.tests.length - 1] : null;
    b.tests.push(test);
    if (store()) store().set("BASELINE", b);
    var p = playerData();
    p.sessions.push({
      id: test.at, at: test.at, date: todayKey(), kind: "test", track: "test",
      level: kick().level || "novice", result: "full", ratio: 1, plannedSec: 360,
      activeSec: 360, sets: 0, reps: 0, volume: 0, pain: []
    });
    savePlayer(p);
    var cmp = window.Baseline.compare(prev, test);
    showTestCard(test, cmp);
    PEND_TUT = kick().level || "novice";
  }

  function showTestCard(test, cmp) {
    var w = $("playerWrap");
    if (!w) return;
    w.hidden = false;
    document.body.classList.add("pv-open");
    var body = $("pvBody");
    var ph = $("pvPhase"); if (ph) ph.textContent = "기초체력 리포트";
    var tot = $("pvTotal"); if (tot) tot.textContent = "";
    var nx = $("pvNext"); if (nx) nx.textContent = "";
    var g = test.grades || {};
    function bar(k, label) {
      var x = g[k] || {};
      var pct = x.pct == null ? null : num(x.pct, 0);
      return '<div class="bl-row"><span>' + label + '</span>' +
        '<i class="bl-bar"><em style="width:' + (pct == null ? 0 : clamp(pct, 0, 100)) + '%"></em></i>' +
        '<b>' + (pct == null ? (x.levelKo || "미측정") : pct) + '</b></div>' +
        '<p class="tiny">' + (x.raw ? esc(x.raw) : "미측정") + (x.table ? " · " + esc(x.table) : "") + (x.est ? " · 추정" : "") + '</p>';
    }
    var weakest = null;
    ["upper", "lower", "core"].forEach(function (k) {
      var x = g[k];
      if (x && x.pct != null && (!weakest || x.pct < weakest.pct)) weakest = { key: k, pct: x.pct };
    });
    var ko = { upper: "상체", lower: "하체", core: "코어" };
    var cardio = window.Baseline.cardioPlan(test.items.talk, test.age);
    body.innerHTML =
      '<div class="rp-wrap">' +
      '  <div class="rp-hero"><span class="badge ok">측정 완료</span><h2>기초체력 리포트</h2>' +
      '    <p>' + test.at.slice(0, 10) + ' · ' + esc(LEVEL_KO[test.sex === "female" ? "novice" : "novice"]) + ' 기준표 · 종합 ' +
      (test.overall.pct == null ? "미측정" : test.overall.pct + " (" + test.overall.levelKo + ")") + '</p></div>' +
      '  <div class="rp-block"><h3>부위별 위치</h3>' + bar("upper", "상체") + bar("lower", "하체") + bar("core", "코어") +
      '    <p class="tiny">심폐는 공인 백분위가 없어 대화 강도만 기록했습니다 · ' + esc(cardio.zone) + ' · ' + esc(cardio.text) + '</p></div>' +
      (weakest ? '  <div class="rp-block"><h3>가장 약한 고리 · ' + ko[weakest.key] + ' (백분위 ' + weakest.pct + ')</h3>' +
        '<p class="tiny">다음 4주는 ' + (weakest.key === "lower" ? "하체 근지구력" : weakest.key === "upper" ? "상체 근지구력" : "코어 지구력") + '을 우선합니다. 근력은 같은 급수로 함께 진행합니다.</p></div>' : "") +
      '  <div class="rp-block"><h3>4주 승급전</h3><p>' + esc(cmp.text) + '</p>' +
      '    <p class="tiny">같은 시간대·같은 의자·같은 동작으로 다시 재야 비교가 됩니다. 미달은 벌이 아니라 조정입니다.</p></div>' +
      '  <p class="rp-note">이 앱은 의료기기가 아닙니다. 통증·어지럼이 있으면 즉시 중단하세요.</p>' +
      '</div>';
    var act = $("pvActions");
    if (act) {
      act.innerHTML = '<button type="button" class="btn btn-primary pv-main" id="trClose">닫기</button>' +
        '<button type="button" class="btn btn-outline pv-sm" id="trTut">가이드 보기</button>';
      $("trClose").onclick = function () {
        closePlayer(); renderToday();
        if (PEND_TUT && !ui().seenTutorial[PEND_TUT]) { var lv = PEND_TUT; PEND_TUT = null; setTimeout(function () { tutorial(lv); }, 260); }
      };
      $("trTut").onclick = function () { closePlayer(); tutorial(kick().level || "novice"); };
    }
  }

  /* ------------------------------------------------------------
     급수별 3컷 스포트라이트
     ------------------------------------------------------------ */
  var TUT = {
    starter: [
      "의자 등받이에 손을 얹으세요",
      "숨이 차면 멈춰도 됩니다",
      "3회만 하고 화면을 보세요"
    ],
    novice: [
      "1분 최대, 자세는 그대로",
      "내려갈 때 숨을 내쉬세요",
      "여기서 끝. 기록을 저장합니다"
    ],
    inter: [
      "같은 시간대 같은 신발로",
      "세트 사이 90초, 다음 동작",
      "오늘 3종목, 심폐는 다음에"
    ],
    adv: [
      "지난 측정 대비만 비교합니다",
      "RPE 7, 폼 무너지면 종료",
      "4주 뒤 같은 방식으로 재측정"
    ]
  };

  function hideTutorial() {
    var h = $("spotWrap");
    if (h) h.hidden = true;
  }

  function tutorial(level) {
    var cards = TUT[level] || TUT.novice;
    var host = $("spotWrap");
    if (!host) {
      host = document.createElement("div");
      host.id = "spotWrap";
      host.className = "spot-wrap";
      host.innerHTML = '<div class="spot-card" role="dialog" aria-modal="true">' +
        '<p class="spot-step" id="spotStep">1 / 3</p>' +
        '<h3 id="spotText"></h3>' +
        '<div class="spot-art" id="spotArt" aria-hidden="true"></div>' +
        '<div class="spot-acts"><button type="button" class="btn btn-primary" id="spotNext">다음</button>' +
        '<button type="button" class="ghost" id="spotSkip">건너뛰기</button></div></div>';
      document.body.appendChild(host);
    }
    var i = 0;
    host.hidden = false;
    function paint() {
      $("spotStep").textContent = (i + 1) + " / 3 · " + (LEVEL_KO[level] || "초보") + " 가이드";
      $("spotText").textContent = cards[i];
      var art = $("spotArt");
      art.className = "spot-art art-" + i;
      $("spotNext").textContent = i === cards.length - 1 ? "시작하기" : "다음";
    }
    function done() {
      host.hidden = true;
      var u = ui(); u.seenTutorial[level] = true; saveUi(u);
    }
    $("spotNext").onclick = function () { i++; if (i >= cards.length) done(); else paint(); };
    $("spotSkip").onclick = done;
    paint();
  }

  /* ------------------------------------------------------------
     진입 훅
     ------------------------------------------------------------ */
  function onEnterMain() {
    applyDataMode();
    renderToday();
    /* 진입 시 튜토리얼은 띄우지 않습니다 — 첫 측정/첫 완주 뒤에만 1회(설계 §3-2).
       들어오자마자 모달이 뜨면 오늘 카드·탭 이동을 가립니다. */
    void kick();
  }

  function onToday() { renderToday(); }

  function boot() {
    bindQuick();
    if (window.Store) {
      var onb = window.Store.get("ONBOARD");
      if (onb && $("mainApp") && !$("mainApp").hidden) onEnterMain();
    }
  }

  window.V080 = {
    showQuick: showQuick,
    hasQuick: function () { return !!quick(); },
    trackOf: trackOf,
    afterSession: afterSession,
    afterTest: afterTest,
    report: showReport,
    tutorial: tutorial,
    renderToday: renderToday,
    onEnterMain: onEnterMain,
    onToday: onToday,
    xp: function () { return xpSummary(playerData()); },
    xpOf: function (p) { return xpSummary(p || playerData()); },
    streak: function () { return streak(playerData()); },
    cardsLeft: function () { return cardsLeft(playerData()); },
    useRecoveryCard: useRecoveryCard,
    setDataMode: setDataMode,
    hideTutorial: hideTutorial,
    setAge: function (y) {
      var age = window.Baseline.ageFromBirthYear(y);
      if (!age) return null;
      var S = kick();
      S.age = age;
      var q = quick() || {};
      q.birthYear = num(y, null);
      if (store()) store().set("QUICK", q);
      if (window.BS && window.BS.saveOnboarding) window.BS.saveOnboarding();
      return age;
    },
    age: function () { return num(kick().age, null); },
    baseline: baselineData,
    TUT: TUT
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
