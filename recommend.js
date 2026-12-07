/* ============================================================
   추천 엔진 — 4축 점수(가시속도·골격적합·실행가능성·종목정합)
   6종 카탈로그(A~F) · 1순위 + 대안 2 · 5요소(관찰·이유·기대변화·기간·리스크)
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.APP_CONFIG;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function r1(v) { return Math.round(v * 10) / 10; }
  function pctStr(v) { return (v * 100).toFixed(1) + "%"; }
  function sat(x, k) { return 1 - Math.exp(-x / (k || 1)); }

  var SPORT_NAME = { none: "없음", swim: "수영", run: "러닝", golf: "골프·라켓", weight: "웨이트" };
  var LEVEL_NAME = { starter: "완전 처음(입문)", novice: "가끔 운동함(초보)", inter: "주 2회+ 꾸준히 함(중급)", adv: "숙련자 · 고강도 분할(상급)" };
  var LEVEL_SHORT = { starter: "입문", novice: "초보", inter: "중급", adv: "상급" };

  var SITE = {
    shoulder: "어깨 외측",
    lat: "광배(등 폭)",
    lowTrap: "하부 승모·전거근",
    waist: "허리(체간)",
    glute: "둔근",
    midGlute: "중둔근",
    thigh: "대퇴사두",
    ham: "햄스트링",
    core: "코어",
    antiRot: "체간 안티로테이션",
    mobility: "흉추·고관절 가동성",
    cardio: "존2 유산소",
    chest: "가슴"
  };

  function inputs(m, p) {
    m = m || {};
    var bmi = p.bmi || (p.weight / Math.pow((p.height || 175) / 100, 2));
    var swr = m.swr || 1.45;
    var shoulderHip = m.shoulderHip || 1.45;
    var legRatio = m.legRatio || 0.50;
    var shoulderFrac = m.shoulderFrac || 0.222;
    var waistFrac = m.waistFrac || shoulderFrac / swr;
    var hipFrac = m.hipFrac || waistFrac * 1.08;
    var waistRoom = clamp((bmi - 21.5) / 9, 0, 1);       // 감량 여지
    var waistCut = clamp(0.018 + 0.014 * waistRoom, 0.012, CFG.caps.waist);
    return {
      bmi: bmi, swr: swr, shoulderHip: shoulderHip, legRatio: legRatio,
      shoulderFrac: shoulderFrac, waistFrac: waistFrac, hipFrac: hipFrac,
      waistRoom: waistRoom, waistCut: waistCut,
      sessions: p.sessions || 3, sport: p.sport || "none",
      level: p.level || "novice", envs: p.envs && p.envs.length ? p.envs : ["home"],
      pref: p.selfState || "normal"
    };
  }

  // 촬영 없이 고른 자기 상태 1문항을 점수에 살짝 반영합니다(과하지 않게).
  function prefBonus(id, pref) {
    var t = {
      lean: { B: 0.07, C: 0.04, A: 0.02, E: -0.10, F: -0.02, D: 0.02 },
      fat: { E: 0.08, A: 0.04, F: 0.04, C: 0.01 },
      muscle: { B: 0.06, A: 0.03, C: 0.03, D: 0.03, E: -0.08 }
    }[pref];
    return (t && t[id]) || 0;
  }

  function sportAxis(id, sport, x) {
    var table = {
      A: { swim: 0.55, run: 0.85, golf: 0.80, weight: 0.95, none: 0.85 },
      B: { swim: 0.90, run: 0.90, golf: 0.90, weight: 0.90, none: 0.90 },
      C: { swim: 0.75, run: 0.50, golf: 0.70, weight: 0.95, none: 0.85 },
      D: { swim: 1.00, run: 1.00, golf: 1.00, weight: 1.00, none: 0.85 },
      E: { swim: 0.80, run: 0.85, golf: 0.80, weight: 0.85, none: 0.80 },
      F: { swim: 0.86, run: 0.82, golf: 0.80, weight: 0.90, none: 0.84 }
    };
    return (table[id] && table[id][sport]) || 0.85;
  }

  function feasibleAxis(id, x) {
    var base = clamp((x.sessions - 1) / 3, 0, 1);
    var f = {
      A: base * 0.85 + 0.12,
      B: base * 0.65 + 0.32,
      C: base * 0.8 + 0.15,
      D: base * 0.85 + 0.12,
      E: base * 0.85 + 0.12,
      F: base * 0.8 + 0.15
    }[id] || base;

    // 환경 보정: 집은 맨몸 패턴이 쉬운 쪽(B·D-4), 헬스장은 볼륨(A·C)에 유리
    if (x.envs.indexOf("gym") >= 0) { if (id === "A" || id === "C") f += 0.08; }
    if (x.envs.indexOf("home") >= 0) { if (id === "B" || id === "D") f += 0.06; }
    if (x.envs.length === 1 && x.envs[0] === "pool") { if (id === "D") f += 0.10; else f -= 0.05; }
    if (x.envs.length === 1 && x.envs[0] === "outdoor") { if (id === "C" || id === "E") f += 0.05; }

    // 운동 수준 보정
    if (x.level === "starter") {
      if (id === "B" || id === "E") f += 0.10;
      if (id === "A" || id === "C") f -= 0.08;
      if (id === "F") f -= 0.04;
    } else if (x.level === "inter" || x.level === "adv") {
      if (id === "A" || id === "C" || id === "D") f += x.level === "adv" ? 0.09 : 0.06;
    }
    return clamp(f, 0.05, 1);
  }

  function fitAxis(id, x) {
    switch (id) {
      case "A":
        return clamp(0.35 + ((x.shoulderHip - 1.15) / 0.55) * 0.6 + (x.swr < 1.5 ? 0.05 : 0), 0, 1);
      case "B":
        return 0.85;
      case "C":
        return clamp(0.35 + ((x.legRatio - 0.455) / 0.10) * 0.35 + (x.shoulderHip < 1.55 ? 0.25 : 0.05), 0, 1);
      case "D":
        return 0.82;
      case "E":
        return clamp(0.45 + x.waistRoom * 0.45, 0, 1);
      case "F":
        return clamp(0.55 + (x.hipFrac < x.waistFrac * 1.18 ? 0.25 : 0.08) + (x.waistRoom > 0.2 ? 0.15 : 0), 0, 1);
      default:
        return 0.6;
    }
  }

  function speedAxis(id, x) {
    var lsc = 0.018; // 허리 폭 최소 유의변화 ≈ 0.5cm / 28cm
    switch (id) {
      case "A": return clamp(sat((x.waistCut / lsc) + 0.30, 2.2), 0, 1);
      case "B": return clamp(sat(0.55 + (x.level === "starter" ? 0.35 : 0), 1.6), 0, 1);
      case "C": return clamp(sat(0.75 + (x.legRatio > 0.51 ? 0.25 : 0), 1.8), 0, 1);
      case "D": return clamp(sat(1.05, 1.8), 0, 1);
      case "E": return clamp(sat((x.waistCut * 1.12) / lsc, 2.2), 0, 1);
      case "F": return clamp(sat((x.waistCut / lsc) + 0.65, 2.2), 0, 1);
      default: return 0.5;
    }
  }

  function riskOf(id, x) {
    var risk = 0.02;
    if (id === "A") risk += (1 - x.waistRoom) * 0.04;
    if (id === "C" && x.sport === "run") risk += 0.06;
    if (id === "E") risk += 0.07;
    if (id === "F") risk += 0.06;
    if (id === "D" && x.sport === "swim") risk += 0.04;
    if (x.level === "starter" && (id === "A" || id === "C")) risk += 0.02;
    return risk;
  }

  function dSub(sport) {
    if (sport === "swim") return { key: "swim", name: "수영 특화", pri: ["lat", "lowTrap", "core"] };
    if (sport === "run") return { key: "run", name: "러닝 특화", pri: ["midGlute", "ham", "core"] };
    if (sport === "golf") return { key: "golf", name: "골프·라켓 특화", pri: ["antiRot", "mobility", "glute"] };
    return { key: "general", name: "일반 체력", pri: ["shoulder", "lat", "thigh"] };
  }

  function targetOf(id, x, sub) {
    switch (id) {
      case "A": return { waist: -x.waistCut, shoulder: 0.005, hip: 0, metric: "waist" };
      case "B": return { waist: -0.008, shoulder: 0.004, hip: 0.004, metric: "waist" };
      case "C": return { waist: -0.004, shoulder: 0.002, hip: 0.013, metric: "hip" };
      case "E": return { waist: -Math.min(0.034, x.waistCut * 1.12), shoulder: 0, hip: 0, metric: "waist" };
      case "F": return { waist: -x.waistCut, shoulder: 0.001, hip: 0.013, metric: "waist" };
      case "D":
        if (sub && sub.key === "swim") return { waist: -0.004, shoulder: 0.006, hip: 0, metric: "shoulder" };
        if (sub && sub.key === "run") return { waist: -0.006, shoulder: 0, hip: 0.007, metric: "hip" };
        if (sub && sub.key === "golf") return { waist: -0.008, shoulder: 0.002, hip: 0.004, metric: "waist" };
        return { waist: -0.008, shoulder: 0.005, hip: 0.004, metric: "waist" };
      default: return { waist: -0.01, shoulder: 0.003, hip: 0.003, metric: "waist" };
    }
  }

  function periodText(x) {
    var s = x.sessions;
    if (s <= 2) return "약 16~20주 (주 " + s + "회 기준)";
    if (s === 3) return "약 12주 (주 3회 기준)";
    return "약 9~11주 (주 " + s + "회 기준)";
  }

  function build(m, p) {
    var x = inputs(m, p);
    var weights = x.sport !== "none"
      ? { speed: 0.30, fit: 0.20, feas: 0.20, sport: 0.30 }
      : { speed: 0.40, fit: 0.25, feas: 0.25, sport: 0.10 };

    var female = p.gender === "female";
    var sub = dSub(x.sport);

    var defs = [
      {
        id: "A", code: "A", name: "V-테이퍼", tag: "상체 우선",
        desc: "어깨·등 폭을 조금 키우고 허리 폭을 줄여 상체 실루엣의 기울기를 만드는 방향.",
        pri: ["shoulder", "lat", "waist"],
        why: function () {
          var newSwr = x.swr / (1 - x.waistCut);
          var shSwr = (x.shoulderFrac * 1.005) / x.waistFrac;
          return {
            obs: "SWR " + x.swr.toFixed(2) + " · 어깨/골반 폭비 " + x.shoulderHip.toFixed(2) + " · 하체 비율 " + x.legRatio.toFixed(2),
            why: "허리 폭을 " + pctStr(x.waistCut) + " 줄이면 SWR이 " + x.swr.toFixed(2) + " → " + newSwr.toFixed(2) + "로 바뀝니다. 같은 기간 어깨 폭 +0.5%로 얻는 변화는 SWR +" + (shSwr - x.swr).toFixed(3) + "라, 허리 쪽이 약 " + Math.max(2, Math.round((newSwr - x.swr) / Math.max(0.001, shSwr - x.swr))) + "배입니다.",
            period: periodText(x),
            risk: (x.waistRoom < 0.25 ? "허리 쪽 여지가 크지 않습니다. " : "") + "감량이 멈추면 변화가 잘 보이지 않습니다. " + (x.sport === "swim" ? "수영 주 3회 이상이면 어깨 볼륨은 주 6~8세트로 제한합니다." : "주 3회 이상 볼륨이 필요합니다.")
          };
        }
      },
      {
        id: "B", code: "B", name: "균형 발달", tag: "전신",
        desc: "상·하체를 고르게 키우는 방향. 처음 시작해 한 곳에 몰아붙이기 부담스러울 때.",
        pri: ["core", "thigh", "shoulder"],
        why: function () {
          return {
            obs: "SWR " + x.swr.toFixed(2) + " · 하체 비율 " + x.legRatio.toFixed(2) + " · 주 " + x.sessions + "회 · " + LEVEL_SHORT[x.level],
            why: "비율이 한쪽으로 치우치지 않아 어느 부위를 먼저 키워도 성립합니다. 대신 변화가 여러 곳에 흩어져 12주 안에는 \"크게 달라졌다\"는 느낌이 약합니다.",
            period: periodText(x),
            risk: "부위별 변화가 작아 동기 유지가 어렵습니다. 기록(세트·반복)을 남겨 변화를 수치로 확인하는 편이 좋습니다."
          };
        }
      },
      {
        id: "C", code: "C", name: "하체·둔근 강조", tag: "하체",
        desc: "엉덩이·허벅지 쪽 볼륨을 키우는 방향. 다리가 길고 상체 폭이 좁은 골격에 잘 맞습니다.",
        pri: ["glute", "midGlute", "thigh"],
        why: function () {
          return {
            obs: "하체 비율 " + x.legRatio.toFixed(2) + " · 어깨/골반 폭비 " + x.shoulderHip.toFixed(2) + " · SWR " + x.swr.toFixed(2),
            why: "하체 비율이 " + x.legRatio.toFixed(2) + "로 긴 편이라 다리·둔근 볼륨이 실루엣에서 크게 보입니다. 12주에 엉덩이 폭 +1.3%(둘레 +1~1.5cm 상당)가 현실적인 상한입니다.",
            period: periodText(x),
            risk: (x.sport === "run" ? "러닝과 같은 날 하체 고볼륨을 겹치면 회복이 밀립니다. " : "") + "무릎 부하가 커지지 않게 통증 신호를 먼저 확인합니다."
          };
        }
      },
      {
        id: "D", code: "D", name: "종목 특화 · " + sub.name, tag: SPORT_NAME[x.sport] || "종목",
        desc: "고른 주종목의 수행력과 그 종목이 요구하는 실루엣을 함께 보는 방향.",
        pri: sub.pri,
        why: function () {
          var map = {
            swim: "수영은 등·어깨 지구력과 견갑 안정이 먼저입니다. 어깨 볼륨은 12주에 +0.5% 수준으로 작게 잡고, 지구력(세트·반복)으로 성과를 봅니다.",
            run: "러닝은 후면사슬·중둔근·몸통 안정이 핵심입니다. 하체 근비대는 간섭을 피하는 범위(주 2회 이하)로 제한합니다.",
            golf: "골프·라켓은 회전 파워와 좌우 균형이 먼저입니다. 스윙 방향만 쓰는 편측 과부하를 피해 약한 쪽을 함께 씁니다.",
            weight: "웨이트를 주종목으로 두면 6패턴 균형과 부위별 주 10~20세트가 기본입니다.",
            none: "주종목이 없어 일반 체력(6패턴 + 코어 + 존2)으로 설계합니다."
          };
          return {
            obs: "주종목 " + (SPORT_NAME[x.sport] || "없음") + " · SWR " + x.swr.toFixed(2) + " · 좌우 어깨 기울기 " + Math.abs((m && m.shoulderTilt) || 1.2).toFixed(1) + "°",
            why: map[x.sport] || map.none,
            period: periodText(x),
            risk: "종목 과사용 부위와 볼륨 계획이 겹치면 부상 위험이 커집니다. 종목일 다음날 같은 부위 세션을 두지 않습니다."
          };
        }
      },
      {
        id: "E", code: "E", name: "정리 우선(리컴포지션)", tag: "체지방 추세",
        desc: "체지방 추세를 먼저 정리하면서 근력을 함께 지키는 방향. 허리 쪽 여지가 클 때.",
        pri: ["waist", "core", "cardio"],
        why: function () {
          return {
            obs: "BMI " + x.bmi.toFixed(1) + " · 허리 여지 " + Math.round(x.waistRoom * 100) + "% · SWR " + x.swr.toFixed(2),
            why: "BMI " + x.bmi.toFixed(1) + "에서 12주 감량 상한은 4~5kg이고, 허리 폭은 " + pctStr(Math.min(0.034, x.waistCut * 1.12)) + " 줄어드는 계산입니다. 근육 증가 기대는 낮게 잡습니다.",
            period: periodText(x),
            risk: "근육량 증가 기대가 낮아 \"몸이 좋아졌다\"는 느낌이 늦게 옵니다. 감량 정체 구간이 오면 세션 수·식단을 먼저 점검합니다."
          };
        }
      },
      {
        id: "F", code: "F", name: "바디라인 특화", tag: "여성 프로필",
        desc: "허리 라인·둔근 볼륨·등 펴기를 묶은 방향. 여성 프로필에서만 열립니다.",
        pri: ["waist", "glute", "lowTrap"],
        femaleOnly: true,
        why: function () {
          return {
            obs: "SWR " + x.swr.toFixed(2) + " · 어깨/골반 폭비 " + x.shoulderHip.toFixed(2) + " · 하체 비율 " + x.legRatio.toFixed(2),
            why: "허리 폭을 " + pctStr(x.waistCut) + " 줄이면 SWR이 " + x.swr.toFixed(2) + " → " + (x.swr / (1 - x.waistCut)).toFixed(2) + "로 바뀌고, 엉덩이 폭 +1.3%(둘레 +1~1.5cm 상당)가 더해져 옆선이 채워집니다.",
            period: periodText(x),
            risk: "허리 라인은 그 부위 지방을 빼서 만들지 않습니다. 전체 지방 추세가 멈추면 허리 변화도 멈춥니다."
          };
        }
      }
    ];

    var all = [];
    defs.forEach(function (d) {
      if (d.femaleOnly && !female) return;
      if (d.id === "D" && x.sport === "none") return;
      var axes = {
        speed: speedAxis(d.id, x),
        fit: fitAxis(d.id, x),
        feas: feasibleAxis(d.id, x),
        sport: sportAxis(d.id, x.sport, x)
      };
      var score = weights.speed * axes.speed + weights.fit * axes.fit + weights.feas * axes.feas + weights.sport * axes.sport - riskOf(d.id, x) + prefBonus(d.id, x.pref);
      var w = d.why();
      all.push({
        id: d.id, code: d.code, name: d.name, tag: d.tag, desc: d.desc,
        priority: d.pri,
        score: clamp(score, 0, 1),
        axes: axes,
        why: w,
        target: targetOf(d.id, x, sub),
        sub: d.id === "D" ? sub : null
      });
    });

    all.sort(function (a, b) { return b.score - a.score; });
    all.forEach(function (a, i) { a.rank = i + 1; });

    return {
      input: x,
      weights: weights,
      primary: all[0],
      alts: all.slice(1, 3),
      all: all,
      levelName: LEVEL_NAME[x.level],
      sportName: SPORT_NAME[x.sport]
    };
  }

  window.Recommend = {
    build: build,
    siteName: function (k) { return SITE[k] || k; },
    LEVEL_NAME: LEVEL_NAME,
    SPORT_NAME: SPORT_NAME
  };
})();
