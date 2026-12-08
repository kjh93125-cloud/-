/* ============================================================
   진행 기록 저장소 (v0.1.9)
   · 이 기기(localStorage)에 하루 단위 운동 기록·출석·세트 진행을 남깁니다.
   · 서버로 보내지 않습니다. 백업/복원은 JSON 파일로 합니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var KEY = (window.Store ? window.Store.key("PROGRESS") : "fitplace.bodyscan.beta.v1");
  var KEEP_DAYS = 400;
  var SET_KEEP_DAYS = 21;
  var DOW = ["일", "월", "화", "수", "목", "금", "토"];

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

  function empty() {
    return { v: 1, app: "체형스캔 BETA", savedAt: null, history: [], sets: {}, profile: null };
  }

  /* 읽기는 Store 가 parse → migrate → validate 를 거쳐 돌려줍니다.
     손상된 기록은 Store 가 원본을 보존하고 기본값으로 복구합니다. */
  function read() {
    var d = window.Store ? window.Store.get("PROGRESS") : null;
    if (!d || typeof d !== "object") return empty();
    if (!Array.isArray(d.history)) d.history = [];
    if (!d.sets || typeof d.sets !== "object") d.sets = {};
    return d;
  }

  function write(d) {
    d.savedAt = new Date().toISOString();
    if (window.Store) return window.Store.set("PROGRESS", d);
    return false;
  }

  /* 오래된 세트 진행은 지웁니다(기록은 남기고 저장 용량만 줄입니다). */
  function prune(d) {
    var floor = shift(dayKey(), -SET_KEEP_DAYS);
    Object.keys(d.sets).forEach(function (k) { if (k < floor) delete d.sets[k]; });
    if (d.history.length > KEEP_DAYS) d.history = d.history.slice(-KEEP_DAYS);
    return d;
  }

  /* ---------- 기록 ---------- */
  function save(entry) {
    var d = read();
    var e = entry || {};
    e.date = e.date || dayKey();
    e.at = new Date().toISOString();
    var idx = -1;
    for (var i = 0; i < d.history.length; i++) if (d.history[i].date === e.date) { idx = i; break; }
    if (idx >= 0) d.history[idx] = e; else d.history.push(e);
    d.history.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    prune(d);
    write(d);
    return e;
  }

  function history() { return read().history.slice(); }

  function today() {
    var k = dayKey(), h = read().history;
    for (var i = 0; i < h.length; i++) if (h[i].date === k) return h[i];
    return null;
  }

  /* 오늘 이전의 가장 최근 기록 */
  function lastBefore(dateKeyUnder) {
    var k = dateKeyUnder || dayKey();
    var prev = null, h = read().history;
    for (var i = 0; i < h.length; i++) {
      if (h[i].date < k && (!prev || h[i].date > prev.date)) prev = h[i];
    }
    return prev;
  }

  /* ---------- 이번 주(월~일) 출석 · 연속 일수 ---------- */
  function week(ofDate) {
    var d = ofDate || new Date();
    var back = (d.getDay() + 6) % 7; // 월요일이 0
    var mon = new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);
    var byDate = {};
    read().history.forEach(function (h) { if (h.date) byDate[h.date] = h; });
    var todayK = dayKey(d);
    var days = [];
    for (var i = 0; i < 7; i++) {
      var x = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i);
      var k = dayKey(x);
      var rec = byDate[k];
      var sports = rec && Array.isArray(rec.sports) ? rec.sports.slice() : (rec && rec.sport && rec.sport !== "none" ? [rec.sport] : []);
      days.push({
        date: k,
        dow: DOW[x.getDay()],
        day: x.getDate(),
        done: !!byDate[k],
        sports: sports,
        today: k === todayK,
        future: k > todayK
      });
    }
    var count = days.filter(function (x) { return x.done; }).length;
    return { days: days, from: days[0].date, to: days[6].date, count: count, total: 7 };
  }

  function streak() {
    var has = {};
    read().history.forEach(function (h) { if (h.date) has[h.date] = true; });
    var k = dayKey();
    var n = 0;
    if (!has[k]) k = shift(k, -1);   // 오늘 아직 안 했으면 어제까지의 연속으로 셉니다.
    while (has[k] && n < 3660) { n++; k = shift(k, -1); }
    return n;
  }

  /* ---------- 세트 진행(오늘) ---------- */
  function setsToday() {
    var d = read();
    return d.sets[dayKey()] ? JSON.parse(JSON.stringify(d.sets[dayKey()])) : {};
  }

  function saveSets(map) {
    var d = read();
    var clean = {};
    Object.keys(map || {}).forEach(function (k) {
      var n = Math.max(0, Math.round(Number(map[k]) || 0));
      if (n > 0) clean[k] = n;
    });
    d.sets[dayKey()] = clean;
    prune(d);
    write(d);
    return clean;
  }

  /* ---------- 지난번 대비 한 줄 ---------- */
  function shortDate(k) {
    var p = String(k).split("-");
    return p.length === 3 ? Number(p[1]) + "/" + Number(p[2]) : k;
  }

  function compare(prev, cur) {
    if (!cur) return "오늘 기록을 저장하면 다음 기록부터 지난번과 비교해 드려요.";
    var a = Number(cur.actualMin || 0);
    if (!prev) {
      return "첫 기록이에요 (" + a + "분). 같은 시간대에 한 번 더 하면 다음엔 지난번과 비교해 드려요.";
    }
    var b = Number(prev.actualMin || 0);
    var label = shortDate(prev.date);
    var diff = a - b;
    var head = diff === 0
      ? "지난번(" + label + " " + b + "분)과 같은 시간이에요"
      : diff > 0
        ? "지난번(" + label + " " + b + "분)보다 " + diff + "분 늘었어요"
        : "지난번(" + label + " " + b + "분)보다 " + (-diff) + "분 짧았어요";

    var setPart = "";
    if (Number(cur.setsTotal) > 0 && Number(prev.setsTotal) > 0) {
      var cs = Number(cur.setsDone || 0), ps = Number(prev.setsDone || 0);
      var sd = cs - ps;
      setPart = " · 세트 " + cs + "/" + cur.setsTotal +
        (sd === 0 ? "로 지난번과 같아요" : "로 지난번(" + ps + "/" + prev.setsTotal + ")보다 " + Math.abs(sd) + "세트 " + (sd > 0 ? "더" : "덜") + " 했어요");
    } else if (Number(cur.setsTotal) > 0) {
      setPart = " · 세트 " + Number(cur.setsDone || 0) + "/" + cur.setsTotal + " 완료";
    }
    return head + setPart;
  }

  /* ---------- 백업 / 복원 ---------- */
  function backupText() {
    var d = read();
    d.exportedAt = new Date().toISOString();
    d.version = d.version || 1;
    return JSON.stringify(d, null, 2);
  }

  function importText(text) {
    var incoming;
    try { incoming = JSON.parse(String(text || "")); } catch (e) {
      return { ok: false, reason: "JSON 파일을 읽지 못했습니다." };
    }
    if (!incoming || !Array.isArray(incoming.history)) {
      return { ok: false, reason: "체형스캔 백업 파일이 아닙니다(history 목록이 없습니다)." };
    }
    var cur = read();
    var before = cur.history.length;
    var byDate = {};
    cur.history.forEach(function (h) { if (h && h.date) byDate[h.date] = h; });
    var kept = 0;
    incoming.history.forEach(function (h) {
      if (!h || !h.date) return;
      var old = byDate[h.date];
      if (!old || String(h.at || h.savedAt || "") > String(old.at || "")) byDate[h.date] = h;
      kept++;
    });
    cur.history = Object.keys(byDate).sort().map(function (k) { return byDate[k]; });
    if (incoming.sets && typeof incoming.sets === "object") {
      Object.keys(incoming.sets).forEach(function (k) {
        if (!cur.sets[k]) cur.sets[k] = incoming.sets[k];
      });
    }
    if (incoming.profile && !cur.profile) cur.profile = incoming.profile;
    prune(cur);
    var ok = write(cur);
    return {
      ok: ok,
      reason: ok ? "" : "이 브라우저에 저장하지 못했습니다(저장 공간 부족·시크릿 모드).",
      added: Math.max(0, cur.history.length - before),
      days: cur.history.length,
      read: Math.min(kept, incoming.history.length)
    };
  }

  function clearAll() {
    return window.Store ? window.Store.remove("PROGRESS") : false;
  }

  window.Progress = {
    KEY: KEY,
    todayKey: dayKey,
    shift: shift,
    save: save,
    history: history,
    today: today,
    lastBefore: lastBefore,
    week: week,
    streak: streak,
    setsToday: setsToday,
    saveSets: saveSets,
    compare: compare,
    backupText: backupText,
    importText: importText,
    clearAll: clearAll,
    shortDate: shortDate
  };
})();
