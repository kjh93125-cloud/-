// @ts-check
/* ============================================================
   기초체력 규준·등급 엔진 — v0.8.0 baseline.js
   ------------------------------------------------------------
   원자료는 20261208_v080_기초체력측정_기준_조사.md §4 의 표를 그대로 옮겼습니다.
     · 푸시업 60초  : ACSM 계열 1분 백분위표(표준=남성 열, 무릎=여성 열) — 표는 '동작'을 따릅니다.
     · 앉았다 일어나기 60초 : Strassmann 2013 (p25/p50/p75 → p20/p80 정규근사)
     · 플랭크 최대  : Strand 2014 (전 연령 동일, 20/50/80 직접)
     · 심폐         : 3분 스텝은 제외(일반 가정의 30cm 스텝·96bpm 준수 난점) — Talk Test 1탭으로 대체.
                      Talk Test 는 공인 백분위가 없으므로 **백분위를 만들지 않고** 시작 강도만 정합니다.
   등급 경계는 20/50/80 이고 경계값은 위 등급에 포함합니다(27회 = 중급).
   ============================================================ */
(function () {
  "use strict";

  /** @type {*} */
  var N = {
    version: "2026-12-08",
    cut: "pct20/50/80",
    sources: {
      pushup: "ACSM 1-minute push-up percentile (LAWA 재수록)",
      sts: "Strassmann 2013, Int J Public Health (n=6,926)",
      plank: "Strand 2014, J Hum Kinet (n=471)",
      talk: "Talk Test — US YMCA/ACSM 중강도 정의, 공인 백분위 없음"
    },
    pushup: {
      /* 표준(발끝) = 원표의 남성 열, 무릎 = 원표의 여성 열. 성별이 아니라 동작으로 고릅니다. */
      standard: {
        "20-29": { p20: 22, p50: 33, p80: 47, p90: 57 },
        "30-39": { p20: 17, p50: 27, p80: 39, p90: 46 },
        "40-49": { p20: 11, p50: 21, p80: 30, p90: 36 },
        "50-59": { p20: 7, p50: 15, p80: 25, p90: 30 }
      },
      knee: {
        "20-29": { p20: 10, p50: 18, p80: 28, p90: 37 },
        "30-39": { p20: 8, p50: 14, p80: 23, p90: 33 },
        "40-49": { p20: 6, p50: 11, p80: 15, p90: 18 },
        "50-59": { p20: 3, p50: 7, p80: 11, p90: 14, est: true }
      }
    },
    sts: {
      male: {
        "20-24": { p25: 41, p50: 50, p75: 57 }, "25-29": { p25: 40, p50: 48, p75: 56 },
        "30-34": { p25: 40, p50: 47, p75: 56 }, "35-39": { p25: 38, p50: 47, p75: 58 },
        "40-44": { p25: 37, p50: 45, p75: 53 }, "45-49": { p25: 35, p50: 44, p75: 52 },
        "50-54": { p25: 35, p50: 42, p75: 53 }, "55-59": { p25: 33, p50: 41, p75: 48 }
      },
      female: {
        "20-24": { p25: 39, p50: 47, p75: 55 }, "25-29": { p25: 40, p50: 47, p75: 54 },
        "30-34": { p25: 37, p50: 45, p75: 51 }, "35-39": { p25: 37, p50: 42, p75: 50 },
        "40-44": { p25: 35, p50: 41, p75: 48 }, "45-49": { p25: 35, p50: 41, p75: 50 },
        "50-54": { p25: 33, p50: 39, p75: 47 }, "55-59": { p25: 30, p50: 36, p75: 43 }
      }
    },
    plank: {
      male: { p20: 79, p50: 110, p80: 157, p90: 201 },
      female: { p20: 48, p50: 72, p80: 108, p90: 142 }
    },
    /* Talk Test — 백분위 없음. 시작 강도만 정합니다(존은 ACSM %HRmax). */
    talk: {
      sentence: { label: "문장으로 대화 가능", zone: "존2", intensity: "zone2", pctHr: "64~76%" },
      phrase: { label: "짧은 구절만 가능", zone: "존2 상단~존3", intensity: "zone3", pctHr: "76~85%" },
      word: { label: "단어만 나옴", zone: "존4", intensity: "zone4", pctHr: "85% 이상" }
    },
    weights: { upper: 0.25, lower: 0.30, core: 0.20, cardio: 0.25 },
    testOrder: ["pushup", "sts", "plank", "talk"],
    minDwellNote: "반복 1회당 1초 · 시간 블록은 계획의 25% — 연타 통과를 걸러냅니다."
  };

  window.BASELINE_NORMS = N;

  var LEVELS = ["starter", "novice", "inter", "adv"];
  var LEVEL_KO = { starter: "입문", novice: "초보", inter: "중급", adv: "상급" };

  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function round(v, d) { var p = Math.pow(10, d || 0); return Math.round(v * p) / p; }

  /** 생년 → 만 나이(생일 지나지 않았으면 -1) */
  function ageFromBirthYear(birthYear, now) {
    var y = num(birthYear, 0);
    if (!(y > 1900 && y < 2100)) return null;
    var d = now instanceof Date ? now : new Date();
    return Math.max(0, d.getFullYear() - y);
  }

  /** 원표 구간(10년): 20-29 … 50-59, 범위 밖은 가장 가까운 구간 */
  function band10(age) {
    var a = num(age, 30);
    if (a < 20) return "20-29";
    if (a >= 60) return "50-59";
    return (Math.floor(a / 10) * 10) + "-" + (Math.floor(a / 10) * 10 + 9);
  }

  /** 원표 구간(5년): 20-24 … 55-59 */
  function band5(age) {
    var a = num(age, 30);
    var lo = Math.floor(a / 5) * 5;
    if (lo < 20) lo = 20;
    if (lo > 55) lo = 55;
    return lo + "-" + (lo + 4);
  }

  /** 정규근사: p25/p75 → p20/p80.
      경계를 .5 에 둡니다 — 측정값이 정수라서 37.5 는 37/38 을 깔끔하게 가릅니다. */
  function fromQuartiles(q) {
    var sigma = (num(q.p75, 0) - num(q.p25, 0)) / 1.349;
    var lo = num(q.p50, 0) - 0.8416 * sigma;
    var hi = num(q.p50, 0) + 0.8416 * sigma;
    return {
      p20: Math.floor(lo) + 0.5,
      p50: num(q.p50, 0),
      p80: Math.ceil(hi) + 0.5,
      est: true
    };
  }

  /** 푸시업 표 — 동작(variant)으로 표를 고릅니다. */
  function pushTable(variant, age) {
    var t = (variant === "knee" || variant === "wall") ? N.pushup.knee : N.pushup.standard;
    return t[band10(age)] || t["30-39"];
  }

  function stsTable(sex, age) {
    var t = (sex === "female") ? N.sts.female : N.sts.male;
    return fromQuartiles(t[band5(age)] || t["30-34"]);
  }

  function plankTable(sex) {
    return (sex === "female") ? N.plank.female : N.plank.male;
  }

  /**
   * 측정값 → 백분위(선형 보간) + 등급. 경계는 위 등급 포함.
   * @param {*} t {p20,p50,p80,p90}
   * @param {number} v
   */
  function gradeValue(t, v) {
    var value = num(v, 0);
    var pcts = [[0, 0], [t.p20, 20], [t.p50, 50], [t.p80, 80], [t.p90 || t.p80 + (t.p80 - t.p50) / 2, 90]];
    var pct = 0;
    if (value >= pcts[4][0]) {
      pct = 90 + Math.min(9, (value - pcts[4][0]) / Math.max(1, pcts[4][0] - pcts[3][0]) * 10);
    } else {
      for (var i = 1; i < pcts.length; i++) {
        if (value <= pcts[i][0]) {
          var a = pcts[i - 1], b = pcts[i];
          pct = a[1] + (value - a[0]) / Math.max(0.001, b[0] - a[0]) * (b[1] - a[1]);
          break;
        }
      }
    }
    pct = Math.max(0, Math.min(99, Math.round(pct)));
    var level = value < t.p20 ? "starter" : value < t.p50 ? "novice" : value < t.p80 ? "inter" : "adv";
    return { pct: pct, level: level, levelKo: LEVEL_KO[level] };
  }

  /**
   * 부위별 등급. 측정하지 않았거나 백분위가 없는 부위는 pct=null 로 돌려줍니다.
   * @param {string} part upper|lower|core|cardio
   * @param {{sex?: string, age?: number, value?: number, variant?: string, talk?: string, hr?: number}} o
   */
  function grade(part, o) {
    o = o || {};
    var age = num(o.age, 30);
    var sex = o.sex === "female" ? "female" : "male";
    if (part === "upper") {
      var pt = pushTable(o.variant || "standard", age);
      var gu = gradeValue(pt, o.value);
      gu.table = o.variant === "knee" || o.variant === "wall" ? "무릎 동작 기준" : "표준 동작 기준";
      gu.est = !!pt.est;
      gu.raw = num(o.value, 0) + "회";
      return gu;
    }
    if (part === "lower") {
      var st = stsTable(sex, age);
      var gl = gradeValue(st, o.value);
      gl.table = "의자 46cm · " + band5(age) + "세";
      gl.est = !!st.est;
      gl.raw = num(o.value, 0) + "회";
      return gl;
    }
    if (part === "core") {
      var pl = plankTable(sex);
      var gc = gradeValue(pl, o.value);
      gc.table = "전 연령 동일 · Strand 2014";
      gc.raw = num(o.value, 0) + "초";
      return gc;
    }
    /* cardio — Talk Test: 백분위 없음. 강도 처방만. */
    var talk = N.talk[o.talk] || null;
    var out = { pct: null, level: null, levelKo: "미측정", raw: talk ? talk.label : "미측정" };
    if (talk) {
      out.talk = o.talk;
      out.zone = talk.zone;
      out.intensity = talk.intensity;
      out.pctHr = talk.pctHr;
      if (o.hr != null && isFinite(Number(o.hr))) {
        var hrmax = 208 - 0.7 * age;
        out.hr = Math.round(Number(o.hr));
        out.hrPct = Math.round(Number(o.hr) / hrmax * 100);
      }
    }
    return out;
  }

  /** 4부위 종합 — 측정된 부위만으로 가중치를 다시 정규화합니다(심폐는 규준이 없어 제외). */
  function overall(parts) {
    var w = N.weights, sum = 0, ws = 0, used = [];
    Object.keys(w).forEach(function (k) {
      var p = parts && parts[k];
      if (p && p.pct != null && isFinite(p.pct)) { sum += p.pct * w[k]; ws += w[k]; used.push(k); }
    });
    if (!ws) return { pct: null, level: null, levelKo: "미측정", used: [] };
    var pct = Math.round(sum / ws);
    return { pct: pct, level: cutLevel(pct), levelKo: LEVEL_KO[cutLevel(pct)], used: used };
  }

  function cutLevel(pct) {
    if (pct == null || !isFinite(pct)) return null;
    return pct < 20 ? "starter" : pct < 50 ? "novice" : pct < 80 ? "inter" : "adv";
  }

  /** 불균형 배지 — 측정된 부위의 최대−최소 ≥ 30 */
  function imbalance(parts) {
    var vals = [];
    Object.keys(parts || {}).forEach(function (k) { if (parts[k] && parts[k].pct != null) vals.push(parts[k].pct); });
    if (vals.length < 2) return null;
    var d = Math.max.apply(null, vals) - Math.min.apply(null, vals);
    return d >= 30 ? d : null;
  }

  /** 4주 재검 비교 — 절대 커트라인 통과로만 승급/유지/재도전, 강등 없음. */
  function compare(prev, next) {
    if (!prev || !next) return { state: "first", text: "첫 기록이에요. 다음에 비교해 드릴게요." };
    var order = { starter: 0, novice: 1, inter: 2, adv: 3 };
    var up = [];
    ["upper", "lower", "core"].forEach(function (k) {
      var a = prev.grades && prev.grades[k], b = next.grades && next.grades[k];
      if (!a || !b || !a.level || !b.level) return;
      if (order[b.level] > order[a.level]) up.push(k);
    });
    var sameDay = String(prev.at || "").slice(0, 10) === String(next.at || "").slice(0, 10);
    if (sameDay) return { state: "first", text: "같은 날 두 번째 측정이라 승급 판정은 다음 4주에 합니다." };
    if (up.length) return { state: "up", parts: up, text: "승급 — 커트라인을 넘은 부위 " + up.length + "개" };
    return { state: "keep", text: "유지 — 4주 뒤 같은 조건으로 다시 재면 됩니다." };
  }

  /** Talk Test → 시작 유산소 강도(나이 기반 심박 범위) */
  function cardioPlan(talk, age) {
    var a = num(age, 30);
    var hrmax = Math.round(208 - 0.7 * a);
    var zone = N.talk[talk] || N.talk.sentence;
    var lo, hi;
    if (zone.intensity === "zone2") { lo = 0.64; hi = 0.76; }
    else if (zone.intensity === "zone3") { lo = 0.76; hi = 0.85; }
    else { lo = 0.85; hi = 0.95; }
    return {
      zone: zone.zone, intensity: zone.intensity,
      hrmax: hrmax, lo: Math.round(hrmax * lo), hi: Math.round(hrmax * hi),
      text: zone.intensity === "zone2"
        ? "주 3회 20분 · " + Math.round(hrmax * lo) + "~" + Math.round(hrmax * hi) + "bpm(존2)"
        : "주 3회 20분 · " + Math.round(hrmax * lo) + "~" + Math.round(hrmax * hi) + "bpm"
    };
  }

  window.Baseline = {
    NORMS: N,
    LEVELS: LEVELS,
    LEVEL_KO: LEVEL_KO,
    ageFromBirthYear: ageFromBirthYear,
    band10: band10,
    band5: band5,
    pushTable: pushTable,
    stsTable: stsTable,
    plankTable: plankTable,
    grade: grade,
    gradeValue: gradeValue,
    overall: overall,
    cutLevel: cutLevel,
    imbalance: imbalance,
    compare: compare,
    cardioPlan: cardioPlan
  };
})();
