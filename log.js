/* ============================================================
   세트 기록 엔진 (schema v2) — v0.3.0
   · 운동마다 세트별 kg · 실제 횟수(reps) · 여유(RIR)를 이 기기에 저장합니다.
   · Epley 추정 1RM과 총 볼륨(kg)을 계산합니다.
   · 기존 v1 기록(`fitplace.bodyscan.beta.v1` history)은 첫 실행 때
     '출석 기록'으로 옮겨 와 호환을 유지합니다(v1 키는 지우지 않음).
   · 서버로 보내지 않습니다. 백업/복원은 Progress(v1)와 같은 JSON에 담깁니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var KEY = (window.Store ? window.Store.key("LOG") : "fitplace.bodyscan.log.v2");
  var V1_KEY = (window.Store ? window.Store.key("PROGRESS") : "fitplace.bodyscan.beta.v1");
  var KEEP_DAYS = 400;
  var HISTORY_KEEP = 24;
  var PAIN_SITES = ["shoulder", "knee", "waist"];

  function pad(n) { return n < 10 ? "0" + n : "" + n; }

  function dayKey(d) {
    d = d || new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function shift(dateKey, days) {
    var p = String(dateKey).split("-");
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]) + days);
    return dayKey(d);
  }

  function daysBetween(a, b) {
    var A = String(a).split("-"), B = String(b).split("-");
    if (A.length !== 3 || B.length !== 3) return 999;
    var da = new Date(Number(A[0]), Number(A[1]) - 1, Number(A[2]));
    var db = new Date(Number(B[0]), Number(B[1]) - 1, Number(B[2]));
    return Math.round((db - da) / 86400000);
  }

  function half(v) { return Math.round(Number(v) * 2) / 2; }
  function round1(v) { return Math.round(Number(v) * 10) / 10; }

  function empty() {
    return {
      v: 2, app: "체형스캔 BETA", savedAt: null,
      sessions: {}, ex: {}, feedback: {},
      pain: { shoulder: [], knee: [], waist: [] },
      split: { key: "full", choice: "auto", dayIndex: 0, lastTrained: {} },
      stats: { increases: 0, painEvents: 0 },
      migrated: false, migratedDays: 0
    };
  }

  function normalize(d) {
    if (!d || typeof d !== "object") return empty();
    if (!d.sessions || typeof d.sessions !== "object") d.sessions = {};
    if (!d.ex || typeof d.ex !== "object") d.ex = {};
    if (!d.feedback || typeof d.feedback !== "object") d.feedback = {};
    if (!d.pain || typeof d.pain !== "object") d.pain = { shoulder: [], knee: [], waist: [] };
    PAIN_SITES.forEach(function (s) { if (!Array.isArray(d.pain[s])) d.pain[s] = []; });
    if (!d.split || typeof d.split !== "object") d.split = { key: "full", choice: "auto", dayIndex: 0, lastTrained: {} };
    if (!d.split.lastTrained || typeof d.split.lastTrained !== "object") d.split.lastTrained = {};
    if (!d.stats || typeof d.stats !== "object") d.stats = { increases: 0, painEvents: 0 };
    d.v = 2;
    return d;
  }

  /* ---------- v1 → v2 마이그레이션 (출석·시간만 옮김) ---------- */
  function migrate(d) {
    if (d.migrated) return d;
    d.migrated = true;
    var raw = window.Store ? window.Store.getRaw("PROGRESS") : null;
    if (!raw) return d;
    var old;
    try { old = JSON.parse(raw); } catch (e) { return d; }
    if (!old || !Array.isArray(old.history)) return d;
    var added = 0;
    old.history.forEach(function (h) {
      if (!h || !h.date || d.sessions[h.date]) return;
      d.sessions[h.date] = {
        date: h.date, legacy: true, done: true, exercises: {},
        volume: 0, e1rm: 0, setsDone: Number(h.setsDone || 0), setsTotal: Number(h.setsTotal || 0),
        actualMin: Number(h.actualMin || 0), feedback: "", pain: [],
        splitDay: "", splitLabel: "", at: h.at || null
      };
      added++;
    });
    d.migratedDays = added;
    return d;
  }

  /* Store 가 parse → migrate → validate 를 마친 값만 돌려줍니다(손상 시 기본값). */
  function read() {
    var d = window.Store ? window.Store.get("LOG") : null;
    return migrate(normalize(d || empty()));
  }

  function write(d) {
    d.savedAt = new Date().toISOString();
    return window.Store ? window.Store.set("LOG", d) : false;
  }

  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function prune(d) {
    var floor = shift(dayKey(), -KEEP_DAYS);
    Object.keys(d.sessions).forEach(function (k) {
      if (k < floor) delete d.sessions[k];
    });
    Object.keys(d.ex).forEach(function (name) {
      var st = d.ex[name];
      if (st && Array.isArray(st.history) && st.history.length > HISTORY_KEEP) {
        st.history = st.history.slice(-HISTORY_KEEP);
      }
    });
    PAIN_SITES.forEach(function (s) {
      d.pain[s] = (d.pain[s] || []).filter(function (k) { return k >= floor; });
    });
    return d;
  }

  /* ---------- 계산 ---------- */
  /* Epley: 1RM = 무게 × (1 + 반복/30). 1회는 그 무게 자체. */
  function e1rm(kg, reps) {
    var w = Number(kg), r = Number(reps);
    if (!(w > 0) || !(r > 0)) return 0;
    if (r === 1) return round1(w);
    return round1(w * (1 + r / 30));
  }

  function volumeOf(sets) {
    var v = 0;
    (sets || []).forEach(function (s) {
      if (!s) return;
      if (s.done === false) return;
      /*@v070:bw*/ /* 맨몸 세트는 (추가 무게 + 체중) × 횟수로 셉니다(홈 루틴 볼륨 0 방지). */
      var kg = (Number(s.kg) || 0) + (s.bodyweight ? (Number(s.bw) || 0) : 0);
      v += kg * (Number(s.reps) || 0);
    });
    return Math.round(v);
  }

  function bestE1rm(sets) {
    var b = 0;
    (sets || []).forEach(function (s) {
      if (!s || s.done === false) return;
      b = Math.max(b, e1rm(s.kg, s.reps));
    });
    return round1(b);
  }

  function maxKg(sets) {
    var b = 0;
    (sets || []).forEach(function (s) { if (s && s.done !== false) b = Math.max(b, Number(s.kg) || 0); });
    return half(b);
  }

  function doneSets(sets) {
    return (sets || []).filter(function (s) { return s && s.done !== false && Number(s.reps) > 0; });
  }

  /* ---------- 세션(날짜) ---------- */
  function ensureSession(d, date) {
    if (!d.sessions[date]) {
      d.sessions[date] = {
        date: date, legacy: false, done: false, exercises: {},
        volume: 0, e1rm: 0, setsDone: 0, setsTotal: 0,
        actualMin: 0, feedback: "", pain: [], splitDay: "", splitLabel: "", at: null
      };
    }
    return d.sessions[date];
  }

  function ensureExercise(day, name) {
    if (!day.exercises[name]) {
      day.exercises[name] = { name: name, sets: [], targetReps: 8, plannedSets: 0, volume: 0, e1rm: 0, pain: [], safe: "" };
    }
    return day.exercises[name];
  }

  function recalcExercise(e) {
    e.volume = volumeOf(e.sets);
    e.e1rm = bestE1rm(e.sets);
    e.setsDone = doneSets(e.sets).length;
    return e;
  }

  function recalcDay(day) {
    var v = 0, e = 0, done = 0, total = 0;
    Object.keys(day.exercises || {}).forEach(function (name) {
      var x = recalcExercise(day.exercises[name]);
      v += x.volume;
      e = Math.max(e, x.e1rm);
      done += x.setsDone;
      total += Number(x.plannedSets || x.sets.length || 0);
    });
    day.volume = Math.round(v);
    day.e1rm = round1(e);
    day.setsDone = done;
    day.setsTotal = total;
    return day;
  }

  /* 세트 1개 저장. idx는 0부터. done을 주면 완료 표시. */
  function setSet(name, idx, val, date) {
    if (!name) return null;
    var d = read();
    var key = date || dayKey();
    var day = ensureSession(d, key);
    var e = ensureExercise(day, name);
    var i = Math.max(0, Math.round(Number(idx) || 0));
    while (e.sets.length <= i) e.sets.push({ kg: 0, reps: 0, rir: null, done: false });
    var s = e.sets[i];
    val = val || {};
    if (val.kg != null && isFinite(Number(val.kg))) s.kg = Math.max(0, half(val.kg));
    if (val.reps != null && isFinite(Number(val.reps))) s.reps = Math.max(0, Math.round(Number(val.reps)));
    if (val.rir != null && val.rir !== "") s.rir = Math.max(0, Math.min(5, Math.round(Number(val.rir))));
    if (val.done != null) s.done = !!val.done;
    if (val.targetReps != null) e.targetReps = Math.max(1, Math.round(Number(val.targetReps)));
    if (val.plannedSets != null) e.plannedSets = Math.max(0, Math.round(Number(val.plannedSets)));
    if (val.safe) e.safe = val.safe;
    /*@v070:bwset*/ if (val.bodyweight != null) s.bodyweight = !!val.bodyweight;
    if (val.bw != null && isFinite(Number(val.bw))) s.bw = Math.max(0, Number(val.bw));
    if (s.reps > 0 && (s.kg > 0 || val.bodyweight)) s.done = s.done !== false;
    if (!(s.reps > 0)) s.done = false;
    recalcDay(day);
    prune(d);
    write(d);
    return copy(e);
  }

  function setsFor(name, date) {
    var d = read();
    var day = d.sessions[date || dayKey()];
    if (!day || !day.exercises || !day.exercises[name]) return [];
    return copy(day.exercises[name].sets || []);
  }

  function sessionOf(date) {
    var d = read();
    var day = d.sessions[date || dayKey()];
    return day ? copy(day) : null;
  }

  /* 오늘 이전의 가장 최근 세션(어떤 기록이든) */
  function lastSessionBefore(date) {
    var d = read();
    var k = date || dayKey();
    var prev = null;
    Object.keys(d.sessions).forEach(function (x) {
      if (x < k && (!prev || x > prev.date)) prev = d.sessions[x];
    });
    return prev ? copy(prev) : null;
  }

  /* 그 운동의 지난번 세트(오늘 제외) */
  function prevExercise(name, date) {
    var d = read();
    var k = date || dayKey();
    var out = null;
    Object.keys(d.sessions).forEach(function (x) {
      if (x >= k) return;
      var day = d.sessions[x];
      var e = day && day.exercises ? day.exercises[name] : null;
      if (!e || !doneSets(e.sets).length) return;
      if (!out || x > out.date) {
        out = {
          date: x, sets: copy(doneSets(e.sets)), volume: e.volume || volumeOf(e.sets),
          e1rm: e.e1rm || bestE1rm(e.sets), targetReps: e.targetReps || 0,
          plannedSets: e.plannedSets || e.sets.length, feedback: day.feedback || "",
          pain: (day.pain || []).slice()
        };
      }
    });
    return out;
  }

  /* ---------- 운동별 누적 상태 ---------- */
  function ensureEx(d, name) {
    if (!d.ex[name]) {
      d.ex[name] = {
        lastKg: 0, sets: 0, targetReps: 8, lastRir: null,
        extra2Streak: 0, failStreak: 0, e1rm: 0, prKg: 0,
        lastDate: "", lastFeedback: "", painHold: false, history: []
      };
    }
    return d.ex[name];
  }

  function exState(name) {
    var d = read();
    return d.ex[name] ? copy(d.ex[name]) : null;
  }

  function feedbackOf(date) {
    var d = read();
    return d.feedback[date || dayKey()] || "";
  }

  function setFeedback(value, date) {
    var d = read();
    var k = date || dayKey();
    var day = ensureSession(d, k);
    day.feedback = value || "";
    d.feedback[k] = value || "";
    write(d);
    return day.feedback;
  }

  function painOf(name, date) {
    var d = read();
    var day = d.sessions[date || dayKey()];
    if (!day || !day.exercises || !day.exercises[name]) return [];
    return (day.exercises[name].pain || []).slice();
  }

  function clearPain(name, date) {
    var d = read();
    var day = d.sessions[date || dayKey()];
    if (!day) return [];
    if (name && day.exercises && day.exercises[name]) day.exercises[name].pain = [];
    var still = [];
    Object.keys(day.exercises || {}).forEach(function (n) {
      (day.exercises[n].pain || []).forEach(function (p) { if (still.indexOf(p) < 0) still.push(p); });
    });
    day.pain = still;
    write(d);
    return still;
  }

  function setPain(name, site, date) {
    var d = read();
    var k = date || dayKey();
    var day = ensureSession(d, k);
    if (site && PAIN_SITES.indexOf(site) >= 0 && day.pain.indexOf(site) < 0) day.pain.push(site);
    if (site && d.pain[site] && d.pain[site].indexOf(k) < 0) d.pain[site].push(k);
    d.stats.painEvents = Number(d.stats.painEvents || 0) + 1;
    if (name) {
      var e = ensureExercise(day, name);
      if (site && e.pain.indexOf(site) < 0) e.pain.push(site);
    }
    write(d);
    return day.pain.slice();
  }

  /* 사용자가 증량 제안을 적용함 */
  function markIncrease(name, kg, date) {
    var d = read();
    var k = date || dayKey();
    d.stats.increases = Number(d.stats.increases || 0) + 1;
    var st = ensureEx(d, name);
    st.lastApplied = { date: k, kg: half(kg) };
    write(d);
    return d.stats.increases;
  }

  /* 세션 마무리 — 운동별 연속 성공/실패·1RM·PR·통증 동결을 갱신 */
  function finish(meta) {
    meta = meta || {};
    var d = read();
    var k = meta.date || dayKey();
    var day = ensureSession(d, k);
    day.done = true;
    day.at = new Date().toISOString();
    day.legacy = false;
    if (meta.actualMin != null) day.actualMin = Math.max(0, Math.round(Number(meta.actualMin) || 0));
    if (meta.feedback) { day.feedback = meta.feedback; d.feedback[k] = meta.feedback; }
    if (meta.pain) {
      meta.pain.forEach(function (p) {
        if (PAIN_SITES.indexOf(p) >= 0 && day.pain.indexOf(p) < 0) day.pain.push(p);
        if (d.pain[p] && d.pain[p].indexOf(k) < 0) d.pain[p].push(k);
      });
    }
    if (meta.splitDay) day.splitDay = meta.splitDay;
    if (meta.splitLabel) day.splitLabel = meta.splitLabel;

    Object.keys(day.exercises || {}).forEach(function (name) {
      var e = day.exercises[name];
      var done = doneSets(e.sets);
      if (!done.length) return;
      var st = ensureEx(d, name);
      var target = Number(e.targetReps || st.targetReps || 8);
      var last = done[done.length - 1];
      var allDone = done.every(function (s) { return Number(s.reps) >= target; });
      st.extra2Streak = Number(last.reps) >= target + 2 ? Number(st.extra2Streak || 0) + 1 : 0;
      st.failStreak = allDone ? 0 : Number(st.failStreak || 0) + 1;
      st.lastKg = half(last.kg || st.lastKg || 0);
      st.sets = done.length;
      st.targetReps = target;
      st.lastRir = last.rir == null ? st.lastRir : Number(last.rir);
      st.e1rm = Math.max(Number(st.e1rm || 0), Number(e.e1rm || 0));
      st.prKg = Math.max(Number(st.prKg || 0), maxKg(done));
      st.lastDate = k;
      st.lastFeedback = day.feedback || "";
      st.painHold = (day.pain || []).length > 0 || (e.pain || []).length > 0;
      st.history = (st.history || []).concat([{
        date: k, sets: copy(done), volume: e.volume || volumeOf(done), e1rm: e.e1rm || bestE1rm(done)
      }]).slice(-HISTORY_KEEP);
    });

    recalcDay(day);
    prune(d);
    write(d);
    return copy(day);
  }

  /* ---------- 집계 ---------- */
  function allSessions() {
    var d = read();
    return Object.keys(d.sessions).sort().map(function (k) { return d.sessions[k]; });
  }

  function streak(date) {
    var d = read();
    var k = date || dayKey();
    function has(x) {
      var s = d.sessions[x];
      if (!s) return false;
      if (s.done || s.legacy) return true;
      return Object.keys(s.exercises || {}).some(function (n) { return doneSets(s.exercises[n].sets).length > 0; });
    }
    var n = 0;
    if (!has(k)) k = shift(k, -1);
    while (has(k) && n < 3660) { n++; k = shift(k, -1); }
    return n;
  }

  function weekVolume(date) {
    var d = read();
    var k = date || dayKey();
    var p = String(k).split("-");
    var base = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    var back = (base.getDay() + 6) % 7;
    var from = shift(k, -back);
    var v = 0;
    Object.keys(d.sessions).forEach(function (x) {
      if (x >= from && x <= k) v += Number(d.sessions[x].volume || 0);
    });
    return Math.round(v);
  }

  function summary() {
    var d = read();
    var keys = Object.keys(d.sessions);
    var totalV = 0, best = 0, last = "";
    var sessionDays = 0, painDays7 = 0;
    var today = dayKey(), weekAgo = shift(today, -7);
    keys.forEach(function (k) {
      var s = d.sessions[k];
      totalV += Number(s.volume || 0);
      best = Math.max(best, Number(s.e1rm || 0));
      if (s.done || s.legacy || Number(s.volume) > 0) sessionDays++;
      if (k >= weekAgo && (s.pain || []).length) painDays7++;
      if (!last || k > last) last = k;
    });
    var todayS = d.sessions[today];
    return {
      sessions: sessionDays,
      totalDays: keys.length,
      streak: streak(today),
      totalVolume: Math.round(totalV),
      weekVolume: weekVolume(today),
      bestE1rm: round1(best),
      todayVolume: todayS ? Number(todayS.volume || 0) : 0,
      todaySets: todayS ? doneSets(allSetsOf(todayS)).length : 0,
      increases: Number(d.stats.increases || 0),
      painEvents: Number(d.stats.painEvents || 0),
      painDays7: painDays7,
      lastDate: last,
      migratedDays: Number(d.migratedDays || 0)
    };
  }

  function allSetsOf(day) {
    var out = [];
    Object.keys((day && day.exercises) || {}).forEach(function (n) {
      out = out.concat(day.exercises[n].sets || []);
    });
    return out;
  }

  function lastDoneLabel(date) {
    var s = lastSessionBefore(date);
    if (!s) return "";
    var v = Number(s.volume || 0);
    return (Number(String(s.date).split("-")[1]) + "/" + Number(String(s.date).split("-")[2])) +
      (v ? " · " + v.toLocaleString("ko-KR") + "kg" : "");
  }

  /* ---------- 분할 상태 ---------- */
  function getSplit() {
    var d = read();
    return copy(d.split);
  }

  function setSplit(st) {
    var d = read();
    st = st || {};
    d.split.key = st.key || d.split.key || "full";
    if (st.choice) d.split.choice = st.choice;
    if (st.dayIndex != null) d.split.dayIndex = Math.max(0, Math.round(Number(st.dayIndex) || 0));
    if (st.lastTrained && typeof st.lastTrained === "object") d.split.lastTrained = st.lastTrained;
    if (st.lastDone === null) delete d.split.lastDone;
    else if (st.lastDone !== undefined) d.split.lastDone = st.lastDone;
    write(d);
    return copy(d.split);
  }

  function clearAll() {
    return window.Store ? window.Store.remove("LOG") : false;
  }

  /* 백업/복원용 */
  function exportData() {
    return copy(read());
  }

  function importData(obj) {
    if (!obj || typeof obj !== "object" || !obj.sessions) return { ok: false, reason: "세트 기록 형식이 아닙니다." };
    var cur = read();
    Object.keys(obj.sessions).forEach(function (k) {
      var inc = obj.sessions[k];
      if (!inc || !inc.date) return;
      var old = cur.sessions[k];
      var incVol = Number(inc.volume || 0);
      var oldVol = old ? Number(old.volume || 0) : -1;
      if (!old || incVol > oldVol) cur.sessions[k] = inc;
    });
    if (obj.ex && typeof obj.ex === "object") {
      Object.keys(obj.ex).forEach(function (n) {
        if (!cur.ex[n]) cur.ex[n] = obj.ex[n];
      });
    }
    if (obj.split) cur.split = obj.split;
    if (obj.stats) cur.stats = obj.stats;
    prune(cur);
    var ok = write(cur);
    return { ok: ok, reason: ok ? "" : "저장하지 못했습니다." };
  }

  window.Log = {
    KEY: KEY,
    V1_KEY: V1_KEY,
    todayKey: dayKey,
    shift: shift,
    daysBetween: daysBetween,
    e1rm: e1rm,
    volume: volumeOf,
    bestE1rm: bestE1rm,
    maxKg: maxKg,
    doneSets: doneSets,
    setSet: setSet,
    setsFor: setsFor,
    sessionOf: sessionOf,
    lastSessionBefore: lastSessionBefore,
    prevExercise: prevExercise,
    exState: exState,
    feedbackOf: feedbackOf,
    setFeedback: setFeedback,
    setPain: setPain,
    painOf: painOf,
    clearPain: clearPain,
    markIncrease: markIncrease,
    finish: finish,
    allSessions: allSessions,
    streak: streak,
    weekVolume: weekVolume,
    summary: summary,
    lastDoneLabel: lastDoneLabel,
    getSplit: getSplit,
    setSplit: setSplit,
    exportData: exportData,
    importData: importData,
    clearAll: clearAll,
    read: function () { return copy(read()); }
  };
})();
