/* ============================================================
   점진 과부하 엔진 (v0.3.0)
   · 초보/입문 3단 사다리: 시간(1~3→5→10→15→20→30분) · 세트 · 중량.
   · 근거: ACSM position stand(목표 RM에서 1~2회 더 가능하면 부하 2~10% 증량),
     2-for-2 규칙(마지막 세트 목표 +2회를 2세션 연속 달성 시 증량),
     RIR(세트 종료 시 남은 여유 횟수).
   · 자동 변경은 '제안'까지만 — 적용은 사용자가 1탭으로 합니다.
   · 통증이 있으면 그 부위 운동은 증량·시간 승급을 동결하고 20~30% 낮춥니다.
   ============================================================ */
(function () {
  "use strict";

  /* ① 시간 사다리 */
  var TIME = [
    { step: 1, min: 3, label: "1~3분", sessions: 3, rir: 0, weeks: 0, note: "시작 · 1동작 마이크로" },
    { step: 2, min: 5, label: "5분", sessions: 3, rir: 0, weeks: 0, note: "가동성 1분 + 맨몸 2세트" },
    { step: 3, min: 10, label: "10분", sessions: 3, rir: 2, weeks: 0, note: "웜업·본·쿨다운 3단계" },
    { step: 4, min: 15, label: "15분", sessions: 3, rir: 2, weeks: 0, note: "5단계 루틴" },
    { step: 5, min: 20, label: "20분", sessions: 0, rir: 2, weeks: 2, note: "볼륨 +2세트" },
    { step: 6, min: 30, label: "30분", sessions: 0, rir: 2, weeks: 2, note: "상급 진입" }
  ];

  /* ② 세트 사다리 */
  var SETS = [
    { sets: 1, streak: 2, rir: 3, weeks: 0, note: "1세트 적응" },
    { sets: 2, streak: 2, rir: 2, weeks: 0, note: "2세트" },
    { sets: 3, streak: 3, rir: 2, weeks: 0, note: "3세트 · 통증 0" },
    { sets: 4, streak: 4, rir: 2, weeks: 4, note: "4세트(상급) · 회복 양호" }
  ];

  var LOWER_RE = /스쿼트|데드|힌지|레그프레스|레그 익스텐션|레그컬|런지|스플릿|힙쓰러스트|힙 브리지|브리지|스텝업|카프|고블릿|굿모닝|풀스루/;

  function idx(v, list) {
    v = Math.round(Number(v) || 0);
    return Math.max(0, Math.min(list.length - 1, v));
  }

  function isLower(name, group) {
    return LOWER_RE.test(String(name || "")) || ["squat", "hinge", "legPress", "legExt", "legCurl", "hip", "dbLunge", "dbGoblet", "dbHinge", "abduct"].indexOf(group) >= 0;
  }

  /* 기구별 1회 증량 단위(kg) */
  function stepOf(kind, lower) {
    if (kind === "barbell") return lower ? 5 : 2.5;
    if (kind === "dumbbell") return 2;
    if (kind === "machine") return 2.5;
    return 0;
  }

  function half(v) { return Math.round(Number(v) * 2) / 2; }
  function pct(v) { return Math.round(Number(v) * 10) / 10; }

  /* 시간 사다리 — 현재 단계와 다음 제안 */
  function timeNext(s) {
    s = s || {};
    var i = idx(s.step, TIME);
    var cur = TIME[i];
    var nxt = TIME[i + 1] || null;
    if (!nxt) {
      return { step: i, current: cur, next: null, ready: false, remain: 0, reason: "최상위 단계입니다. 볼륨·강도를 기록으로 조절하세요." };
    }
    var ses = Number(s.sessionsAtStep || 0);
    var painFree = s.painFree !== false;
    var weeks = Number(s.weeksAtTarget || 0);
    var rirOk = s.rirMin == null ? true : Number(s.rirMin) >= nxt.rir;
    var need = cur.sessions;
    var ready;
    if (need > 0) ready = ses >= need && painFree && (nxt.rir === 0 || rirOk);
    else ready = weeks >= 2 && painFree;
    var remain = need > 0 ? Math.max(0, need - ses) : Math.max(0, 2 - weeks);
    var why = [];
    if (need > 0 && ses < need) why.push("세션 " + ses + "/" + need);
    if (need === 0 && weeks < 2) why.push("주 목표 " + weeks + "/2주");
    if (!painFree) why.push("통증 0 필요");
    if (need > 0 && nxt.rir > 0 && !rirOk) why.push("RIR " + nxt.rir + " 이상");
    return {
      step: i, current: cur, next: nxt, ready: ready, remain: remain,
      reason: ready
        ? "다음 단계 " + nxt.label + " 단계로 올릴 수 있습니다 (" + (nxt.note || "") + ")"
        : "다음 단계 " + nxt.label + " · " + why.join(" · ")
    };
  }

  /* 세트 사다리 — 운동별 */
  function setNext(s) {
    s = s || {};
    var curSets = Math.max(1, Math.min(4, Number(s.sets || 1)));
    var i = Math.max(0, curSets - 1);
    var cur = SETS[i];
    var nxt = SETS[i + 1] || null;
    if (!nxt) return { sets: curSets, current: cur, next: null, ready: false, reason: "최대 세트입니다." };
    var streak = Number(s.okStreak || 0);
    var rir = s.rir == null ? null : Number(s.rir);
    var painFree = s.painFree !== false;
    var ready = streak >= nxt.streak && (rir == null || rir >= nxt.rir) && painFree;
    return {
      sets: curSets, current: cur, next: nxt, ready: ready,
      reason: ready ? "세트 " + nxt.sets + "개로 올릴 수 있습니다" : "세트 " + nxt.sets + "개 · " + streak + "/" + nxt.streak + "세션" + (nxt.rir > 2 ? " · RIR " + nxt.rir : "")
    };
  }

  /* ③ 중량 사다리 — 제안 */
  function suggest(o) {
    o = o || {};
    var kind = o.kind || "machine";
    var kg = Number(o.kg) || 0;
    var lower = isLower(o.name, o.group);
    var step = stepOf(kind, lower);
    var target = Math.max(1, Number(o.targetReps || 8));
    var last = Array.isArray(o.lastSets) ? o.lastSets.filter(function (s) { return s && Number(s.reps) > 0; }) : [];
    var lastReps = last.length ? Number(last[last.length - 1].reps) : 0;
    var allDone = last.length && last.every(function (s) { return Number(s.reps) >= target; });
    var rir = o.rir == null ? (last.length ? last[last.length - 1].rir : null) : o.rir;
    var pain = !!o.pain;
    var fb = o.feedback || "";
    var out = { action: "hold", kg: half(kg), delta: 0, setDelta: 0, step: step, cap: 0, reason: "", line: "" };

    if (kg <= 0) {
      out.reason = "맨몸·시간 종목은 무게 대신 횟수·시간으로 올립니다.";
      return out;
    }
    /* 통증 → 즉시 20~30% 하향(동결) */
    if (pain) {
      var painKg = Math.max(Number(o.min || 0), half(kg * 0.75));
      out.action = "pain_hold";
      out.kg = painKg;
      out.delta = half(painKg - kg);
      out.setDelta = last.length >= 3 ? -1 : 0;
      out.reason = "통증 — 무게 25% 낮추고 회복 동작으로 전환";
      out.line = "통증 동결 · " + fmt(kg) + " → " + fmt(painKg) + "kg";
      return out;
    }
    /* 무리됨(🔴) → 10% 감량 + 세트 1개↓ */
    if (fb === "max") {
      var maxKg = Math.max(Number(o.min || 0), half(kg * 0.9));
      out.action = "calibrate_down";
      out.kg = maxKg;
      out.delta = half(maxKg - kg);
      out.setDelta = -1;
      out.reason = "지난번 '무리됨' — 10% 낮춰 자세부터";
      out.line = "체감 보정 · " + fmt(kg) + " → " + fmt(maxKg) + "kg (-10%)";
      return out;
    }
    /* 3세션 연속 미달 → 10% 감량 */
    if (Number(o.failStreak || 0) >= 2) {
      var deload = Math.max(Number(o.min || 0), half(kg * 0.9));
      out.action = "deload";
      out.kg = deload;
      out.delta = half(deload - kg);
      out.reason = "2세션 연속 목표 미달 — 10% 낮춰 반복 회복";
      out.line = "감량 · " + fmt(kg) + " → " + fmt(deload) + "kg";
      return out;
    }
    /* 2-for-2: 마지막 세트 목표+2회, 2세션 연속 → 증량 */
    var twoForTwo = lastReps >= target + 2 && Number(o.extra2Streak || 0) >= 1;
    if (twoForTwo || fb === "easy") {
      var capPct = twoForTwo ? 0.10 : 0.05;      // ACSM 2~10% 캡
      var cap = kg * capPct;
      var jump = step > 0 ? Math.min(step, cap) : 0;
      jump = Math.max(0.5, half(jump));
      var up = half(kg + jump);
      out.action = twoForTwo ? "increase" : "calibrate_up";
      out.kg = up;
      out.delta = half(up - kg);
      out.cap = pct(cap);
      out.reason = twoForTwo
        ? "2세션 연속 목표 +2회 — " + fmt(jump) + "kg 증량 (10% 캡 " + pct(cap) + "kg)"
        : "지난번 '너무 쉬움' — " + fmt(jump) + "kg 올려 반복은 범위 하단으로";
      out.line = (twoForTwo ? "증량" : "체감 보정") + " · " + fmt(kg) + " → " + fmt(up) + "kg";
      return out;
    }
    /* 전 세트 목표 달성 + 여유 2 이상 → 세트 +1 제안 */
    if (allDone && rir != null && Number(rir) >= 2) {
      out.action = "add_set";
      out.setDelta = 1;
      out.reason = "전 세트 목표 달성·여유 " + rir + " — 세트 1개 추가";
      out.line = "세트 +1 제안 · " + fmt(kg) + "kg 유지";
      return out;
    }
    if (fb === "hard") {
      out.reason = "지난번 '좀 빡셈' — 무게는 유지하고 여유를 1 더 둡니다(RIR +1).";
      out.line = "유지 · " + fmt(kg) + "kg · RIR +1";
      return out;
    }
    out.reason = last.length ? "지난 기록 유지 — 같은 무게로 반복을 채웁니다." : "앱 추천 무게로 시작 — 세트를 기록하면 다음 방문에 그대로 프리필됩니다.";
    out.line = "유지 · " + fmt(kg) + "kg";
    return out;
  }

  function fmt(v) {
    var n = Number(v);
    if (!isFinite(n)) return "0";
    return (Math.round(n * 2) / 2) % 1 === 0 ? String(Math.round(n)) : n.toFixed(1);
  }

  /* 체감 난이도 1탭 → 다음 세션 보정 */
  function calibrate(fb) {
    var map = {
      easy: { key: "easy", icon: "🟢", label: "너무 쉬움", rir: -1, weightPct: 0.05, setDelta: 1, note: "다음 세션 무게 +5%(1단계) · 세트 1개 추가 제안" },
      ok: { key: "ok", icon: "🟡", label: "딱 적당", rir: 0, weightPct: 0, setDelta: 0, note: "그대로 유지 — 2-for-2 규칙으로만 증량" },
      hard: { key: "hard", icon: "🟠", label: "좀 빡셈", rir: 1, weightPct: 0, setDelta: 0, note: "무게 유지 · RIR 목표 +1 (여유를 더 둠)" },
      max: { key: "max", icon: "🔴", label: "무리됨", rir: 2, weightPct: -0.10, setDelta: -1, note: "다음 세션 무게 −10% · 세트 1개↓ · RIR +2" }
    };
    return map[fb] || map.ok;
  }

  /* 무게 제안을 적용했을 때의 새 무게 */
  function applyKg(kg, kind, lower) {
    var st = stepOf(kind, lower);
    return half(Number(kg) + st);
  }

  window.Progression = {
    TIME: TIME,
    SETS: SETS,
    timeNext: timeNext,
    setNext: setNext,
    suggest: suggest,
    calibrate: calibrate,
    stepOf: stepOf,
    isLower: isLower,
    fmt: fmt
  };
})();
