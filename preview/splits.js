/* ============================================================
   분할 루틴 엔진 (v0.3.0)
   · 무분할(전신) / 2분할(상·하) / 3분할(PPL) / 4분할 / 5분할.
   · 주 횟수·수준으로 추천하고, 사용자가 직접 고르면 그 선택을 존중합니다.
   · 오늘의 Day 순환 · 다음 날 미리보기 · 같은 부위 48시간 간격 체크.
   · 결석한 날은 따라잡기 없이 다음 순서로 진행합니다.
   ============================================================ */
(function () {
  "use strict";

  var LABEL = {
    full: "전신",
    upper: "상체", lower: "하체",
    push: "밀기", pull: "당기기", legs: "하체",
    fb_chest: "가슴·삼두", fb_back: "등·이두", fb_shoulder: "어깨", fb_legs: "하체",
    f_chest: "가슴", f_back: "등", f_shoulder: "어깨", f_arms: "팔", f_legs: "하체"
  };

  /* 퀘스트가 쓰는 부위(site) 키로의 매핑 — 오늘 루틴을 이 부위 중심으로 짭니다. */
  var SITES = {
    full: ["thigh", "glute", "chest", "lat", "core"],
    upper: ["chest", "lat", "shoulder", "lowTrap", "core"],
    lower: ["thigh", "glute", "ham", "midGlute", "core"],
    push: ["chest", "shoulder", "lowTrap"],
    pull: ["lat", "lowTrap", "waist"],
    legs: ["thigh", "glute", "ham", "midGlute"],
    fb_chest: ["chest", "shoulder"],
    fb_back: ["lat", "lowTrap"],
    fb_shoulder: ["shoulder", "lowTrap"],
    fb_legs: ["thigh", "glute", "ham"],
    f_chest: ["chest"],
    f_back: ["lat", "lowTrap"],
    f_shoulder: ["shoulder", "lowTrap"],
    f_arms: ["shoulder", "lat"],
    f_legs: ["thigh", "glute", "ham"]
  };

  /* 48시간 규칙에 쓰는 큰 부위 */
  var PARTS = {
    full: ["chest", "back", "shoulder", "legs", "core"],
    upper: ["chest", "back", "shoulder", "arms"],
    lower: ["legs", "core"],
    push: ["chest", "shoulder", "arms"],
    pull: ["back", "arms"],
    legs: ["legs"],
    fb_chest: ["chest", "arms"],
    fb_back: ["back", "arms"],
    fb_shoulder: ["shoulder"],
    fb_legs: ["legs"],
    f_chest: ["chest"],
    f_back: ["back"],
    f_shoulder: ["shoulder"],
    f_arms: ["arms"],
    f_legs: ["legs"]
  };

  var DEFS = {
    full: { key: "full", name: "무분할(전신)", short: "전신", seq: ["full"], target: "입문~초보 · 주 2~3회 · 30~50분" },
    upper_lower: { key: "upper_lower", name: "2분할(상·하)", short: "상·하", seq: ["upper", "lower"], target: "초보~중급 · 주 3~4회 · 40~60분" },
    ppl: { key: "ppl", name: "3분할(밀기·당기기·하체)", short: "PPL", seq: ["push", "pull", "legs"], target: "중급 · 주 3~6회 · 45~60분" },
    four: { key: "four", name: "4분할(가슴·등·어깨·하체)", short: "4분할", seq: ["fb_chest", "fb_back", "fb_shoulder", "fb_legs"], target: "중급~상급 · 주 4~5회 · 45~60분" },
    five: { key: "five", name: "5분할(가슴·등·어깨·팔·하체)", short: "5분할", seq: ["f_chest", "f_back", "f_shoulder", "f_arms", "f_legs"], target: "상급 · 주 5~6회 · 40~55분" }
  };

  var ORDER = ["full", "upper_lower", "ppl", "four", "five"];

  /* 주 N회일 때 훈련하는 요일 (월=0) */
  var SLOTS = {
    1: [0],
    2: [0, 3],
    3: [0, 2, 4],
    4: [0, 1, 3, 4],
    5: [0, 1, 2, 3, 4],
    6: [0, 1, 2, 3, 4, 5]
  };

  function clampSessions(n) {
    n = Math.round(Number(n) || 3);
    return Math.max(1, Math.min(6, n));
  }

  /* 주 횟수에 맞춘 순환 순서 — PPL은 4일 이상이면 상·하를 섞은 하이브리드로 균형을 맞춥니다. */
  function seqFor(key, days) {
    var d = clampSessions(days);
    if (key === "ppl") {
      if (d <= 3) return ["push", "pull", "legs"];
      if (d === 4) return ["upper", "lower", "push", "pull"];
      if (d === 5) return ["upper", "lower", "push", "pull", "legs"];
      return ["push", "pull", "legs", "push", "pull", "legs"];
    }
    if (key === "upper_lower") {
      var ul = ["upper", "lower"];
      var out = [];
      for (var i = 0; i < d; i++) out.push(ul[i % 2]);
      return out;
    }
    if (key === "four") {
      if (d <= 4) return ["fb_chest", "fb_back", "fb_shoulder", "fb_legs"];
      if (d === 5) return ["fb_chest", "fb_back", "fb_shoulder", "fb_legs", "upper"];
      return ["fb_chest", "fb_back", "fb_shoulder", "fb_legs", "upper", "lower"];
    }
    if (key === "five") {
      if (d <= 5) return ["f_chest", "f_back", "f_shoulder", "f_arms", "f_legs"];
      return ["f_chest", "f_back", "f_shoulder", "f_arms", "f_legs", "full"];
    }
    var f = [];
    for (var j = 0; j < d; j++) f.push("full");
    return f;
  }

  /* 7일 템플릿 (월=0) */
  function cycle(key, days) {
    var d = clampSessions(days);
    var slots = SLOTS[d] || SLOTS[3];
    var seq = seqFor(key, d);
    var week = [];
    for (var i = 0; i < 7; i++) week.push("rest");
    var n = 0;
    slots.forEach(function (i) {
      week[i] = seq[n % seq.length];
      n++;
    });
    return week;
  }

  function recommend(o) {
    o = o || {};
    var sessions = clampSessions(o.sessions);
    var level = o.level || "starter";
    var sports = Array.isArray(o.sports) ? o.sports : [];
    var main = sports[0] || "none";
    var liftDays = sessions;
    var crossNote = "";
    /* 수영·러닝이 1순위면 리프팅 4일 → 3일로 줄입니다(볼륨·회복 균형). */
    if ((main === "swim" || main === "run") && sessions >= 4) {
      liftDays = sessions - 1;
      crossNote = " · " + (main === "swim" ? "수영" : "러닝") + " 1순위라 리프팅 " + liftDays + "일로 줄임";
    }
    var key, why;
    if (liftDays <= 2) { key = "full"; why = "부위당 주 2회 자극 · 회복이 우선"; }
    else if (liftDays === 3) {
      if (level === "inter" || level === "adv") { key = "ppl"; why = "중급 3일 — 밀기·당기기·하체로 나눠 볼륨 확보"; }
      else { key = "full"; why = "입문·초보 3일 — 전신으로 부위당 주 2~3회"; }
    }
    else if (liftDays === 4) { key = "upper_lower"; why = "4일 — 상·하 교대로 부위당 주 2회"; }
    else if (liftDays === 5) { key = level === "adv" ? "five" : "ppl"; why = level === "adv" ? "상급 5일 — 부위별 집중" : "5일 — PPL + 상·하 하이브리드로 균형"; }
    else { key = level === "adv" ? "five" : "ppl"; why = "6일 — 부위당 주 2회 · 회복 여유 확인"; }
    return { key: key, name: DEFS[key].name, reason: why + crossNote, liftDays: liftDays };
  }

  function toDate(d) {
    if (d && typeof d === "object" && d.getDay) return d;
    var p = String(d || "").split("-");
    if (p.length === 3) return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    return new Date();
  }

  function dowIndex(date) {
    var d = toDate(date);
    return (d.getDay() + 6) % 7;             // 월=0 … 일=6
  }

  function dayKey(date) {
    var d = toDate(date);
    function pad(n) { return n < 10 ? "0" + n : "" + n; }
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function daysBetween(a, b) {
    if (!a) return 999;
    var A = String(a).split("-"), B = String(b).split("-");
    var da = new Date(Number(A[0]), Number(A[1]) - 1, Number(A[2]));
    var db = new Date(Number(B[0]), Number(B[1]) - 1, Number(B[2]));
    return Math.round((db - da) / 86400000);
  }

  function conflict(type, lastTrained, date) {
    var parts = PARTS[type] || [];
    var k = dayKey(date);
    for (var i = 0; i < parts.length; i++) {
      var lt = lastTrained && lastTrained[parts[i]];
      if (!lt) continue;
      var gap = daysBetween(lt, k);
      if (gap >= 0 && gap < 2) return parts[i];
    }
    return null;
  }

  /*@v070:sched*/
  /* 7일 순환 맵 — 각 칸에 Day 번호·라벨·오늘 표시 */
  function weekMap(key, sessions, date, schedDays, curIdx) {
    var seq = seqFor(key, sessions);
    var today = dowIndex(date);
    var days = (schedDays && schedDays.length ? schedDays : (SLOTS[clampSessions(sessions)] || SLOTS[3])).slice(0);
    days.sort(function (a, b) { return a - b; });
    var idx = Math.max(0, Math.round(Number(curIdx) || 0)) % seq.length;
    var DOW = ["월", "화", "수", "목", "금", "토", "일"];
    var map = [];
    for (var i = 0; i < 7; i++) {
      map.push({ dow: DOW[i], key: "rest", label: "쉼", rest: true, dayNo: 0, today: i === today });
    }
    var paint = function (d, k) {
      map[d].rest = false;
      map[d].key = seq[k];
      map[d].label = LABEL[seq[k]];
      map[d].dayNo = k + 1;
    };
    /* 오늘 = 진행 중인 Day. 오늘부터 앞으로 이어 세고, 지난 날은 거꾸로 셉니다. */
    var k = idx;
    for (var f = 0; f < 7; f++) {
      var d = (today + f) % 7;
      if (days.indexOf(d) < 0) continue;
      if (f > 0) k = (k + 1) % seq.length;
      paint(d, k);
    }
    k = idx;
    for (var b = 1; b < 7; b++) {
      var db = (today - b + 7) % 7;
      if (days.indexOf(db) < 0) continue;
      k = (k - 1 + seq.length) % seq.length;
      paint(db, k);
    }
    return map;
  }

  /* 사용자의 운동 요일 — 없으면 주 N회 기본 슬롯을 씁니다. */
  function schedDaysOf(sched, sessions) {
    var src = sched && Array.isArray(sched.days) ? sched.days : [];
    var out = [];
    src.forEach(function (v) {
      var n = Number(v);
      if (isFinite(n) && n >= 0 && n <= 6 && out.indexOf(n) < 0) out.push(n);
    });
    if (!out.length) out = (SLOTS[clampSessions(sessions)] || SLOTS[3]).slice();
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  /* 오늘의 Day */
  function today(st, date, sched) {
    st = st || {};
    var key = DEFS[st.key] ? st.key : "full";
    var sessions = clampSessions(st.sessions || 3);
    var seq = seqFor(key, sessions);
    var dow = dowIndex(date);
    /*@v070:sched*/ /* 고정 SLOTS 대신 사용자가 실제로 운동하는 요일을 봅니다. */
    var schedDays = schedDaysOf(sched, sessions);
    var force = !!(sched && sched.force);
    var dayNoOf = function (i) { return (i % seq.length) + 1; };
    var idx0 = Math.max(0, Math.round(Number(st.dayIndex) || 0)) % seq.length;
    var nextInfo = function (i) {
      var j = (i + 1) % seq.length;
      return { key: seq[j], label: LABEL[seq[j]], dayNo: dayNoOf(j) };
    };
    var map = weekMap(key, sessions, date, schedDays, idx0);

    /* 오늘 이미 세션을 마쳤으면, 오늘 한 Day를 그대로 보여 주고
       다음 훈련일만 다음 순서로 넘깁니다(하루에 표가 바뀌지 않게). */
    var tk = dayKey(date);
    if (st.lastDone && st.lastDone.date === tk && !st.lastDone.rest && DEFS[key]) {
      var ld = st.lastDone;
      return {
        rest: false, key: ld.key, label: ld.label || LABEL[ld.key], dayNo: ld.dayNo || 0,
        idx: Number(ld.idx || 0), next: nextInfo(idx0), recovery: false, doneToday: true,
        note: "오늘 세션을 마쳤습니다. 다음 훈련일은 Day " + nextInfo(idx0).dayNo + " · " + nextInfo(idx0).label + "입니다.",
        week: map, split: key, splitName: DEFS[key].name,
        sites: (SITES[ld.key] || []).slice(), parts: (PARTS[ld.key] || []).slice()
      };
    }

    if (schedDays.indexOf(dow) < 0 && !force) {
      var nextDow = dow;
      for (var q = 1; q <= 7; q++) {
        var dd = (dow + q) % 7;
        if (schedDays.indexOf(dd) >= 0) { nextDow = dd; break; }
      }
      var DOWL = ["월", "화", "수", "목", "금", "토", "일"];
      return {
        rest: true, key: "", label: "회복일", dayNo: 0, pullable: true,
        next: nextInfo(idx0), recovery: false,
        note: "오늘은 계획상 쉼 — 10분 걷기·가동성으로 회복합니다. 다음 훈련일(" + DOWL[nextDow] + "요일)은 Day " +
          (idx0 + 1) + " · " + LABEL[seq[idx0]] + "입니다. 오늘 하고 싶으면 [오늘 당기기]를 누르세요.",
        week: map, split: key, splitName: DEFS[key].name
      };
    }

    var type = seq[idx0];
    var chosen = idx0;
    var note = "";
    var alt = null;
    var bad = conflict(type, st.lastTrained, date);
    if (bad) {
      for (var k = 1; k < seq.length; k++) {
        var t2 = seq[(idx0 + k) % seq.length];
        if (!conflict(t2, st.lastTrained, date)) { alt = t2; chosen = (idx0 + k) % seq.length; break; }
      }
      if (alt) {
        note = "48시간 회복 — 같은 부위(" + bad + ")를 이틀 연속 하지 않도록 " + LABEL[type] + " 대신 " + LABEL[alt] + "로 진행합니다.";
        type = alt;
      } else {
        note = "48시간 회복 — 같은 부위를 이틀 연속 하지 않습니다. 오늘은 볼륨 30% 낮춰 가볍게 하세요.";
      }
    }
    return {
      rest: false, key: type, label: LABEL[type], dayNo: dayNoOf(chosen), idx: chosen,
      next: nextInfo(chosen), recovery: !!bad,
      note: note, week: map, split: key, splitName: DEFS[key].name,
      sites: (SITES[type] || []).slice(), parts: (PARTS[type] || []).slice()
    };
  }

  /* 세션 완료 → 그 부위 마지막 훈련일 기록 + 다음 Day로 */
  /*@v070:sched 완료 처리도 오늘과 같은 스케줄을 봐야 Day가 어긋나지 않습니다. */
  function complete(st, date, sched) {
    st = st || {};
    var t = today(st, date, sched);
    var k = dayKey(date);
    var out = {
      key: DEFS[st.key] ? st.key : "full",
      choice: st.choice || "auto",
      dayIndex: Number(st.dayIndex || 0),
      lastTrained: {}
    };
    Object.keys(st.lastTrained || {}).forEach(function (p) { out.lastTrained[p] = st.lastTrained[p]; });
    if (!t.rest) {
      var seq = seqFor(out.key, clampSessions(st.sessions || 3));
      var idx = Number(t.idx || 0) % seq.length;
      out.lastDone = { date: k, key: t.key, label: t.label, dayNo: t.dayNo, idx: idx, rest: false };
      (t.parts || []).forEach(function (p) { out.lastTrained[p] = k; });
      out.dayIndex = (idx + 1) % seq.length;
    }
    return out;
  }

  function sitesOf(key) { return (SITES[key] || []).slice(); }
  function nameOf(key) { return DEFS[key] ? DEFS[key].name : ""; }

  /* 분할별 권장 볼륨(부위 주 세트) — 퀘스트 Stage 문구용 */
  function volumeTarget(key, level) {
    var base = { full: [6, 10, 14], upper_lower: [8, 12, 16], ppl: [8, 12, 18], four: [10, 14, 18], five: [10, 16, 20] }[key] || [6, 10, 14];
    var i = level === "starter" ? 0 : level === "adv" ? 2 : 1;
    return base[i];
  }

  window.Splits = {
    DEFS: DEFS,
    ORDER: ORDER,
    LABEL: LABEL,
    SITES: SITES,
    PARTS: PARTS,
    recommend: recommend,
    seqFor: seqFor,
    cycle: cycle,
    weekMap: weekMap,
    today: today,
    complete: complete,
    sitesOf: sitesOf,
    nameOf: nameOf,
    volumeTarget: volumeTarget,
    dayKey: dayKey,
    daysBetween: daysBetween
  };
})();
