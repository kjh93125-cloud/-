/* ============================================================
   다중 종목 병행 — 시너지 · 주의점 · 주간 최적 배분 · 안전 증량
   · 2개 이상 종목을 고르면 1순위를 중심으로 주간 세션을 나눕니다.
   · 과부하 브레이크(회복·부하 겹침)를 함께 계산합니다.
   ============================================================ */
(function () {
  "use strict";

  var LABEL = { swim: "수영", run: "러닝", golf: "골프·라켓", weight: "웨이트" };
  var COLOR = { swim: "#0ea5e9", run: "#f59e0b", golf: "#10b981", weight: "#8b5cf6" };
  var LOAD = { swim: 0.50, run: 0.85, golf: 0.60, weight: 0.75 };
  var JOINT = { swim: "어깨·흉추", run: "무릎·발목", golf: "허리·회전", weight: "허리·전신" };
  // 스탯 4칸용 — 종목별 성격(심폐·상체·하체·피로도, 0~3)
  var TRAIT = {
    swim: { cardio: 3, upper: 2, lower: 1, fatigue: 1.4 },
    weight: { cardio: 1, upper: 2, lower: 2, fatigue: 2.0 },
    run: { cardio: 3, upper: 0, lower: 2, fatigue: 2.0 },
    golf: { cardio: 1, upper: 1, lower: 1, fatigue: 1.3 }
  };

  var PAIR = {
    "swim|weight": {
      good: "수영의 당기기와 웨이트의 로우·풀다운이 같은 방향이라 상체 안정성이 빨리 올라갑니다. 어깨 가동성은 수영이, 힘 전달은 웨이트가 채워 줍니다.",
      bad: "어깨 부하가 겹칩니다. 같은 주에 무거운 프레스와 고볼륨 풀을 몰아넣지 마세요."
    },
    "run|swim": {
      good: "심폐 기반을 공유하면서 상·하체 부하가 갈립니다. 러닝 다음 날 수영을 회복 세션으로 쓰기 좋습니다.",
      bad: "주 총량이 쉽게 늘어납니다. 수면·식사가 부족하면 두 종목이 같이 무너집니다."
    },
    "run|weight": {
      good: "러닝의 둔근·햄스트링·코어를 웨이트가 받쳐 줘 후반 자세 유지와 부상 예방에 직접 도움이 됩니다.",
      bad: "하체 중량과 러닝 충격이 같은 날 겹치면 회복이 밀립니다. 하체 무게는 러닝 다음 날로 미루세요."
    },
    "golf|weight": {
      good: "안티로테이션 코어와 둔근·흉추 가동성이 스윙 파워와 일관성에 직결됩니다.",
      bad: "허리 회전 부하가 겹칩니다. 스윙 연습이 많은 날은 데드리프트·굿모닝을 가볍게 두세요."
    },
    "golf|swim": {
      good: "흉추 회전·어깨 가동성은 두 종목의 공통 과제라 함께 올라갑니다.",
      bad: "어깨와 허리 회전을 같이 많이 쓰는 주에는 상체 볼륨을 줄이세요."
    },
    "golf|run": {
      good: "유산소 기반이 라운드 후반 집중력을 받쳐 줍니다.",
      bad: "무릎·발목 충격과 회전 부하가 겹칩니다. 라운드 전날 러닝은 짧게 줄이세요."
    }
  };

  function label(k) { return LABEL[k] || k; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function key2(a, b) { return [a, b].sort().join("|"); }

  function order(sports, main) {
    var out = (sports || []).slice();
    if (main && out.indexOf(main) >= 0) {
      out.splice(out.indexOf(main), 1);
      out.unshift(main);
    }
    return out;
  }

  /* 주간 세션을 1순위 중심으로 나눕니다. 2종목 65:35, 3종목 55:30:15 기준을
     실제 세션 수에 맞춰 정수로 맞춥니다. 세션이 종목 수보다 적으면 1순위부터 채웁니다.
     equal=true면 1순위 없이 모두 같은 비중으로 나눕니다. */
  function split(sessions, sports, main, equal) {
    var list = order(sports, main);
    if (!list.length) return [];
    var n = clamp(Math.round(sessions) || 3, 1, 5);
    var k = list.length;
    if (k === 1) return [{ key: list[0], label: label(list[0]), sessions: n, pct: 100 }];

    var ratios = equal
      ? list.map(function () { return 1 / k; })
      : (k === 2 ? [0.65, 0.35] : k === 3 ? [0.55, 0.30, 0.15] : [0.45, 0.25, 0.20, 0.10]);
    var alloc;
    if (n >= k) {
      var rest = n - k;
      alloc = ratios.map(function (r) { return 1 + Math.floor(rest * r); });
    } else {
      alloc = ratios.map(function (r) { return Math.floor(n * r); });
    }
    var used = alloc.reduce(function (a, b) { return a + b; }, 0);
    var left = n - used;
    var fracs = ratios.map(function (r, i) { return { i: i, f: (n >= k ? rest * r : n * r) - Math.floor(n >= k ? rest * r : n * r) }; });
    fracs.sort(function (a, b) { return b.f - a.f; });
    var p = 0, guard = 0;
    while (left > 0 && guard++ < 20) { alloc[fracs[p % k].i]++; left--; p++; }
    while (left < 0 && guard++ < 40) {
      for (var i = k - 1; i >= 0 && left < 0; i--) {
        if (alloc[i] > (n >= k ? 1 : 0)) { alloc[i]--; left++; }
      }
    }

    var out = list.map(function (key, i) {
      return { key: key, label: label(key), color: COLOR[key] || "#94a3b8", sessions: alloc[i], pct: Math.round(alloc[i] / n * 100) };
    });
    // 퍼센트 합을 100으로 맞춥니다(반올림 오차는 가장 큰 몫에 붙입니다).
    var sum = out.reduce(function (a, s) { return a + s.pct; }, 0);
    if (out.length && sum !== 100) {
      var big = 0;
      out.forEach(function (s, i) { if (s.sessions > out[big].sessions) big = i; });
      out[big].pct += 100 - sum;
    }
    return out;
  }

  /* 스탯 4칸 — 심폐·상체·하체·피로(0~3) */
  function stats(o) {
    o = o || {};
    var list = order(o.sports || [], o.main);
    var n = clamp(Math.round(o.sessions) || 3, 1, 5);
    var sp = split(n, list, o.main, o.equal);
    var w = 0, c = 0, u = 0, l = 0, f = 0;
    if (!list.length) { w = 1; c = 1; u = 1; l = 1; f = 1; }
    sp.forEach(function (s) {
      var t = TRAIT[s.key] || TRAIT.golf;
      var share = (s.sessions || 0) / Math.max(1, n);
      w += share; c += t.cardio * share; u += t.upper * share; l += t.lower * share; f += t.fatigue * share;
    });
    if (w > 0) { c /= w; u /= w; l /= w; f /= w; }
    var pri = (o.goal && o.goal.priority) || [];
    var hit = function (arr) { return arr.some(function (k) { return pri.indexOf(k) >= 0; }); };
    if (hit(["thigh", "glute", "ham", "midGlute"])) l = Math.min(3, l + 0.6);
    if (hit(["shoulder", "lat", "lowTrap", "chest"])) u = Math.min(3, u + 0.6);
    if (hit(["cardio"])) c = Math.min(3, c + 0.6);
    var out = {
      cardio: clamp(Math.round(c), 0, 3), upper: clamp(Math.round(u), 0, 3),
      lower: clamp(Math.round(l), 0, 3), fatigue: clamp(Math.round(f), 0, 3)
    };
    out.fatigueWarn = (f >= 1.8) || (n >= 5 && list.length >= 2);
    return out;
  }

  /* 요일 배정 — 넣은 요일 수에 맞춰 종목을 돌아가며 붙입니다. */
  function dayAssign(days, sports, main, equal, rotate) {
    var list = order(sports || [], main);
    var active = (days || []).filter(function (d) { return Number(d.min) > 0; });
    if (!active.length || !list.length) return [];
    var sp = split(active.length, list, main, equal);
    var pool = sp.map(function (s) { return { key: s.key, left: s.sessions }; });
    var r = ((rotate || 0) % pool.length + pool.length) % pool.length;
    if (r) pool = pool.slice(r).concat(pool.slice(0, r));
    var seq = [];
    while (seq.length < active.length) {
      var moved = false;
      for (var i = 0; i < pool.length && seq.length < active.length; i++) {
        if (pool[i].left > 0) { seq.push(pool[i].key); pool[i].left--; moved = true; }
      }
      if (!moved) break;
    }
    while (seq.length < active.length) seq.push(list[0]);
    return active.map(function (d, i) {
      var min = Number(d.min) || 0;
      return {
        dow: d.dow, key: seq[i], label: label(seq[i]), color: COLOR[seq[i]] || "#94a3b8", min: min,
        load: min >= 40 ? "강" : min >= 20 ? "중" : "가볍게"
      };
    });
  }

  function defaultDays(n) {
    var sets = { 1: ["수"], 2: ["화", "금"], 3: ["월", "수", "금"], 4: ["월", "화", "목", "금"], 5: ["월", "화", "수", "목", "금"] };
    var ks = sets[clamp(Math.round(n) || 3, 1, 5)] || sets[3];
    return ks.map(function (d) { return { dow: d, min: 40 }; });
  }

  /* ---------- 시간 부족 해법 3종 ----------
     시간이 모자라도 "불가"로 막지 않고, ① 격주 순환 ② 2종목 집중 ③ 하루 +10분 중
     하나를 골라 계획을 그 자리에서 다시 짜게 합니다. */
  var RUN_SAFETY = "하체 웨이트와 고강도 러닝이 겹칩니다. 하체 운동 다음 날은 존2 저강도 회복 조깅만 허용하고, 기록·인터벌 러닝은 하체 운동과 48시간 분리하세요. 하체 웨이트 당일에는 러닝을 넣지 않습니다.";

  function allocText(arr) {
    var on = arr.filter(function (s) { return s.sessions > 0; }).map(function (s) { return s.label + " " + s.sessions; });
    var off = arr.filter(function (s) { return s.sessions === 0; }).map(function (s) { return s.label; });
    return on.join(" · ") + (off.length ? " · " + off.join("·") + " 0" : "");
  }

  // 받침에 맞춰 '은/는'을 고릅니다.
  function josa(word) {
    var s = String(word || "");
    var c = s.charCodeAt(s.length - 1);
    if (c >= 0xac00 && c <= 0xd7a3) return ((c - 0xac00) % 28) ? "은" : "는";
    return "은";
  }

  function solutions(o) {
    o = o || {};
    var list = order(o.sports || [], o.main);
    if (list.length < 2) return [];
    var n = clamp(Math.round(o.sessions) || 3, 1, 5);
    var t = clamp(Math.round(Number(o.sessionMin) || 40), 1, 90);
    var out = [];

    // ① 격주 순환 (1·3주 vs 2·4주)
    var even = split(n, list, list[0]);
    var rotated = list.slice();
    if (rotated.length > 1) { var tmp = rotated[0]; rotated[0] = rotated[1]; rotated[1] = tmp; }
    var odd = split(n, rotated, rotated[0]);
    out.push({
      id: "biweekly",
      title: "1주차·2주차 번갈아",
      short: "두 주에 두 종목 모두 같은 횟수",
      detail: "주 " + n + "회는 그대로 두고, 1주차와 2주차에 우선 종목을 바꿔 둡니다. 한 주에 다 넣으려다 둘 다 어중간해지는 문제를 없앱니다.",
      weekly: ["1·3주 — " + allocText(even), "2·4주 — " + allocText(odd)],
      monthly: ["1주 " + allocText(even), "2주 " + allocText(odd), "3주 " + allocText(even), "4주 " + allocText(odd)],
      effect: "4주 동안 " + even.filter(function (s) { return s.sessions > 0; }).map(function (s) {
        return s.label + " 주 " + s.sessions + "회 × 2주 = " + (s.sessions * 2) + "회";
      }).join(" · ") + " — 주간 계획은 그대로라 달력에 옮기기 쉽습니다."
    });

    // ② 2종목 집중
    var two = list.slice(0, 2);
    var focus = split(n, two, two[0]);
    var parked = list.slice(2).map(label);
    out.push({
      id: "focus2",
      title: "2종목 집중",
      short: "지금은 1순위 + 1개만",
      detail: "이번 4주는 1순위와 보조 1종목에만 세션을 넣습니다." + (parked.length ? " 나머지(" + parked.join("·") + ")는 다음 블록으로 미룹니다." : " 세 번째 종목은 넣지 않습니다."),
      weekly: ["매주 — " + allocText(focus)],
      monthly: ["1~4주 동일 — " + allocText(focus)],
      effect: "종목당 세션이 확보돼 " + two.map(label).join("·") + " 모두 '유지' 이상이 됩니다." + (parked.length ? " 나머지 " + parked.join("·") + josa(parked[parked.length - 1]) + " 4주 뒤 블록에서 가져갑니다." : " 종목을 더 늘리려면 총 세션을 먼저 늘리세요.")
    });

    // ③ 하루 +10분 (1회가 10분 미만이면 +절반분으로 완만하게)
    var add = t <= 10 ? Math.max(2, Math.round(t / 2)) : 10;
    var pct = Math.round(add / t * 100);
    var weeks = Math.max(8, Math.round((12 / (1 + 0.35 * (add / t))) * 10) / 10);
    out.push({
      id: "time",
      title: "하루 +" + add + "분",
      short: "1회 " + t + "분 → " + (t + add) + "분",
      detail: "세션 수를 늘리는 대신 1회 길이를 " + add + "분 늘립니다. 시간을 새로 내기 어려우면 가장 현실적인 방법입니다.",
      weekly: ["1회 " + (t + add) + "분 × 주 " + n + "회 = 주 " + (t + add) * n + "분"],
      monthly: ["주간 총 " + (t + add) * n + "분 (지금 " + t * n + "분 대비 +" + add * n + "분)"],
      effect: "주간 운동량 +" + add * n + "분(+" + pct + "%) · 도달 기간 12주 → 약 " + weeks + "주로 앞당겨질 여지(볼륨 증가의 35%만 반영한 보수적 추정)."
    });
    return out;
  }

  function splitLine(sessions, sports, main) {
    var sp = split(sessions, sports, main);
    if (sp.length < 2) return "";
    var active = sp.filter(function (s) { return s.sessions > 0; });
    var zero = sp.filter(function (s) { return s.sessions === 0; }).map(function (s) { return s.label; });
    var line = active.map(function (s, i) {
      return (i === 0 ? "1순위 " : i === 1 ? "보조 " : "서브 ") + s.label + " " + s.pct + "%";
    }).join(" · ");
    if (zero.length) line += " · " + zero.join("·") + "는 격주 회복";
    return line;
  }

  function build(o) {
    o = o || {};
    var list = order(o.sports || [], o.main);
    if (list.length < 2) return null;

    var n = clamp(Math.round(o.sessions) || 3, 1, 5);
    var level = o.level || "novice";
    var solId = o.solution || "auto";
    var listed = order(o.sports || [], o.main);
    var solList = solutions(o);
    var sp = split(n, listed, o.main);
    // 고른 해법에 맞춰 주간 배분을 다시 짭니다.
    if (solId === "focus2" && listed.length > 2) sp = split(n, listed.slice(0, 2), o.main);
    var mainKey = listed[0];
    var runSafety = (listed.indexOf("run") >= 0 && listed.indexOf("weight") >= 0) ? RUN_SAFETY : null;

    var synergy = [];
    var risks = [];
    var seenJoint = {};

    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var p = PAIR[key2(list[i], list[j])];
        if (p) {
          if (synergy.length < 4) synergy.push(label(list[i]) + " + " + label(list[j]) + " — " + p.good);
          if (risks.length < 4) risks.push(label(list[i]) + " + " + label(list[j]) + " — " + p.bad);
        } else {
          synergy.push(label(list[i]) + " + " + label(list[j]) + " — 부하가 다른 부위라 상호 회복에 도움이 됩니다.");
        }
      }
    }

    // 같은 관절을 쓰는 종목이 겹치는지
    list.forEach(function (k) {
      var jn = JOINT[k];
      if (seenJoint[jn]) {
        risks.push(jn + " 부하가 " + seenJoint[jn] + "·" + label(k) + "에서 겹칩니다. 같은 주에 두 종목을 연속으로 두지 마세요.");
      } else {
        seenJoint[jn] = label(k);
      }
    });

    // 볼륨 분산 · 회복
    if (n < list.length) {
      risks.push("주 " + n + "회로 " + list.length + "종목은 종목당 1회도 채워지지 않습니다. 지금은 1순위만 정식 세션으로 두고 보조는 격주로 돌리세요.");
    } else if (n === list.length) {
      risks.push("주 " + n + "회면 종목마다 1회씩이라 보조 종목은 '유지' 수준입니다. 늘리려면 총 세션을 먼저 늘리세요.");
    }
    var loadSum = list.reduce(function (a, k) { return a + (LOAD[k] || 0.6); }, 0);
    if (n >= 5 && loadSum >= 1.7) {
      risks.push("주 5회 + 부하 합 " + loadSum.toFixed(2) + "는 회복일이 사라지기 쉬운 조합입니다. 1일은 완전 휴식으로 두세요.");
    }    if (level === "starter" || level === "novice") {
      risks.push("입문·초보 구간에서는 1순위 종목 위주로 하고, 보조 종목은 주 1회 20분 이내로만 넣는 편이 안전합니다.");
    }
    if (level === "adv") {
      risks.push("상급은 두 종목 모두 고볼륨이 되기 쉽습니다. 한 주에 한 종목만 고볼륨 주간으로 두고, 다른 종목은 유지 주간으로 돌리세요.");
    }
    if (runSafety) risks.push(runSafety);

    var allocLines = sp.map(function (s, idx) {
      var who = idx === 0 ? "1순위 " : idx === 1 ? "보조 " : "서브 ";
      return who + s.label + " — " + (s.sessions > 0 ? "주 " + s.sessions + "회 (" + s.pct + "%)" : "격주 회복(이번 주 0회)");
    });
    var t = Number(o.sessionMin) || 40;
    var secLen = t <= 25 ? Math.max(5, t - 5) : Math.max(20, t - 10);
    allocLines.push(t <= 10
      ? "세션 길이도 1순위에 더 줍니다. 1회 " + t + "분처럼 짧을 때는 보조 종목을 따로 넣기보다 1순위 종목의 세트를 조금 늘리세요."
      : "세션 길이도 1순위에 더 줍니다. 1회 " + t + "분 기준으로 1순위는 그대로, 보조는 약 " + secLen + "분으로 줄이면 총량이 안 터집니다.");
    // 고른 해법을 주간 배분 줄에 반영
    if (solId === "biweekly" && solList[0]) {
      allocLines.push("해법 · 격주 순환 — " + solList[0].weekly.join(" / "));
    } else if (solId === "focus2" && solList[1]) {
      allocLines.push("해법 · 2종목 집중 — " + solList[1].weekly[0]);
    } else if (solId === "time" && solList[2]) {
      allocLines.push("해법 · 하루 +10분 — " + solList[2].weekly[0] + " · " + solList[2].effect);
    }
    if (runSafety) allocLines.push("안전 · " + runSafety);

    var ramp = [
      "1~2주: 1순위 " + (sp[0] ? sp[0].sessions : 2) + "회 중심 + 보조 0~1회, 보조는 RPE 5~6(대화 가능)로만.",
      "3~4주: 보조 세션을 20~30분으로 늘리고, 주 총 볼륨 증가는 10% 이내로 제한.",
      "5~8주: 1순위 " + (sp[0] ? sp[0].pct : 65) + "% 배분 유지. 4주마다 1주는 −40% 디로드.",
      "9~12주: 12주 재측정 + 통증 0 확인 후에 종목 추가나 볼륨 인상 여부를 결정."
    ];

    var brake = null;
    var names = list.map(label).join("·");
    if (n >= 5 && list.length >= 2) {
      brake = "과부하 브레이크: 주 5회 이상 다종목은 회복일이 사라지기 쉽습니다. 최소 1일 완전 휴식 + 4주마다 디로드 1주를 넣으세요.";
    } else if (n >= 4 && loadSum >= 1.6) {
      brake = "과부하 브레이크: " + names + " 조합은 부하가 큽니다. 같은 날 겹쳐 하지 말고, 보조 종목 주간 볼륨을 20% 낮춰 시작하세요.";
    } else if (level === "starter") {
      brake = "과부하 브레이크: 입문 구간은 1순위 1종목으로 4주 적응 후 보조를 넣으세요.";
    }

    return {
      sports: list,
      mainKey: mainKey,
      split: sp,
      solutions: solList,
      solution: solId,
      runSafety: runSafety,
      splitLine: splitLine(n, list, mainKey),
      blocks: [
        { icon: "🤝", title: "병행 장점(시너지)", items: synergy },
        { icon: "⚠️", title: "주의할 단점", items: risks },
        { icon: "📊", title: "주간 최적 배분 (주 " + n + "회 기준)", items: allocLines },
        { icon: "🪜", title: "안전하게 늘리는 순서", items: ramp }
      ],
      brake: brake
    };
  }

  window.MultiSport = {
    LABEL: LABEL,
    COLOR: COLOR,
    build: build,
    split: split,
    stats: stats,
    dayAssign: dayAssign,
    defaultDays: defaultDays,
    solutions: solutions,
    RUN_SAFETY: RUN_SAFETY,
    splitLine: splitLine,
    label: label
  };
})();
