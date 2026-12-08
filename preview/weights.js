/* ============================================================
   무게 산정 엔진 — 온보딩(성별·체중·운동 수준)으로 종목별 "본 세트 kg"과
   웜업 세트의 실제 kg을 계산합니다.
   · 종목 이름을 기구(바벨·덤벨·머신/케이블·맨몸·유산소)로 분류합니다.
   · 추천 무게는 헬스장 원판 기준으로 반올림합니다(바벨·머신 2.5kg, 덤벨 2kg).
   · 사용자가 조절한 무게는 0.5kg 단위 그대로 저장하고, 웜업도 0.5kg 단위로 다시 계산합니다.
   ============================================================ */
(function () {
  "use strict";

  /* 키 이름은 constants.js/state.js 한 곳에서만 정합니다(W1). */
  var KEY = (window.Store ? window.Store.key("LOADS") : "fitplace.bodyscan.loads.v1");

  var MIN = { barbell: 10, dumbbell: 2, machine: 5 };
  var MAX = { barbell: 200, dumbbell: 60, machine: 250 };
  var STEP = { barbell: 2.5, dumbbell: 2, machine: 2.5 };

  /* 체중 대비 비율 [완전 처음, 가끔, 중급, 상급] — 남/여 */
  var TBL = {
    male: {
      squat: [0.35, 0.55, 0.85, 1.15],
      hinge: [0.45, 0.70, 1.05, 1.40],
      bench: [0.30, 0.45, 0.65, 0.85],
      ohp: [0.20, 0.30, 0.42, 0.55],
      row: [0.30, 0.40, 0.55, 0.70],
      hip: [0.50, 0.75, 1.10, 1.45],
      dbLat: [0.05, 0.07, 0.09, 0.12],
      dbPress: [0.18, 0.24, 0.32, 0.42],
      dbSh: [0.14, 0.19, 0.25, 0.32],
      dbRow: [0.20, 0.27, 0.36, 0.47],
      dbLunge: [0.14, 0.20, 0.28, 0.37],
      dbGoblet: [0.18, 0.25, 0.35, 0.48],
      dbHinge: [0.18, 0.25, 0.34, 0.45],
      dbCurl: [0.07, 0.09, 0.12, 0.16],
      dbFly: [0.06, 0.08, 0.10, 0.13],
      legPress: [0.70, 1.10, 1.70, 2.30],
      legExt: [0.25, 0.35, 0.48, 0.62],
      legCurl: [0.22, 0.30, 0.42, 0.55],
      abduct: [0.30, 0.40, 0.55, 0.70],
      mPress: [0.25, 0.35, 0.50, 0.65],
      pulldown: [0.35, 0.45, 0.60, 0.78],
      mRow: [0.35, 0.45, 0.60, 0.78],
      facepull: [0.10, 0.13, 0.17, 0.22],
      cabLat: [0.06, 0.08, 0.10, 0.13],
      cabCrunch: [0.20, 0.26, 0.34, 0.44],
      pallof: [0.10, 0.14, 0.18, 0.23],
      chop: [0.12, 0.16, 0.21, 0.27],
      pullthru: [0.10, 0.14, 0.20, 0.27],
      pushdown: [0.12, 0.16, 0.22, 0.28],
      /*@v070:equip 기구·케이블 전용 그룹 — 맨몸으로 새지 않게 별도 비율을 둡니다. */
      pecDeck: [0.10, 0.15, 0.22, 0.30],
      upright: [0.10, 0.15, 0.20, 0.26],
      backExt: [0.08, 0.12, 0.18, 0.25],
      legRaise: [0.02, 0.035, 0.05, 0.08]
    },
    female: {
      squat: [0.25, 0.40, 0.62, 0.85],
      hinge: [0.32, 0.50, 0.75, 1.00],
      bench: [0.18, 0.28, 0.42, 0.55],
      ohp: [0.12, 0.18, 0.28, 0.38],
      row: [0.20, 0.28, 0.38, 0.50],
      hip: [0.40, 0.60, 0.90, 1.20],
      dbLat: [0.04, 0.05, 0.07, 0.09],
      dbPress: [0.12, 0.17, 0.24, 0.32],
      dbSh: [0.10, 0.14, 0.19, 0.25],
      dbRow: [0.14, 0.19, 0.26, 0.34],
      dbLunge: [0.10, 0.14, 0.20, 0.27],
      dbGoblet: [0.14, 0.19, 0.27, 0.36],
      dbHinge: [0.12, 0.18, 0.25, 0.33],
      dbCurl: [0.05, 0.06, 0.08, 0.11],
      dbFly: [0.04, 0.055, 0.07, 0.09],
      legPress: [0.50, 0.80, 1.25, 1.70],
      legExt: [0.20, 0.28, 0.38, 0.50],
      legCurl: [0.18, 0.25, 0.34, 0.45],
      abduct: [0.30, 0.40, 0.52, 0.65],
      mPress: [0.16, 0.24, 0.35, 0.47],
      pulldown: [0.25, 0.34, 0.46, 0.60],
      mRow: [0.25, 0.34, 0.46, 0.60],
      facepull: [0.08, 0.10, 0.13, 0.17],
      cabLat: [0.05, 0.06, 0.08, 0.10],
      cabCrunch: [0.16, 0.21, 0.27, 0.35],
      pallof: [0.10, 0.12, 0.15, 0.19],
      chop: [0.10, 0.13, 0.17, 0.22],
      pullthru: [0.08, 0.12, 0.16, 0.22],
      pushdown: [0.10, 0.13, 0.17, 0.22],
      pecDeck: [0.07, 0.10, 0.15, 0.21],
      upright: [0.07, 0.10, 0.14, 0.19],
      backExt: [0.06, 0.09, 0.13, 0.18],
      legRaise: [0.015, 0.025, 0.04, 0.06]
    }
  };

  /*@v070:equip*/
  /* 이름만으로는 규칙이 잘못 잡히는 기구 — 정확한 이름표를 규칙보다 먼저 봅니다.
     (펙덱·T바 로우·업라이트 로우·케이블 챱·백 익스텐션·행잉 레그 레이즈·케이블/펙덱 플라이) */
  var EQUIP = {
    "펙덱": { kind: "machine", group: "pecDeck", f: 1.0 },
    "케이블 플라이": { kind: "machine", group: "pecDeck", f: 0.7 },
    "펙덱 플라이": { kind: "machine", group: "pecDeck", f: 0.8 },
    "T바 로우": { kind: "machine", group: "mRow", f: 1.0 },
    "업라이트 로우": { kind: "machine", group: "upright", f: 1.0 },
    "케이블 챱": { kind: "machine", group: "chop", f: 1.0 },
    "백 익스텐션": { kind: "machine", group: "backExt", f: 1.0 },
    "행잉 레그 레이즈": { kind: "machine", group: "legRaise", f: 1.0 },
    "인버티드 로우": { kind: "machine", group: "mRow", f: 0.5 },
    "스미스 머신 스쿼트": { kind: "machine", group: "squat", f: 1.0 }
  };

  /* 이름 → 기구·운동 패턴. 위에서부터 먼저 맞는 규칙이 이깁니다. */
  var RULES = [
    /* 유산소·수영: 무게 없이 시간·거리 */
    { re: /트레드밀|사이클|자전거|로잉머신|일립티컬|스텝밀|줄넘기|걷기|조깅|달리기|자유형|배영|평영|접영|발차기|풀부이|보드 밀|수영|언덕/, kind: "cardio" },
    /* 밴드·맨몸·소도구 */
    { re: /밴드|물병|폼롤러|맨몸|푸시업|플랭크|버드독|데드버그|브리지|굿모닝|니업|매달리기|풀업|딥스|스트레치|회전|가동성|월 슬라이드|클램셸|옆으로 다리|한발|한 발|싱글 레그|사이드 스텝|몬스터|카프 레이즈|월싯|점프|버피|수건|테이블 로우|계단|데크|의자|물속|수중/, kind: "bodyweight" },
    /* 케이블 (덤벨보다 먼저: 케이블 레터럴이 덤벨 레터럴로 잡히지 않게) */
    { re: /케이블 레터럴|케이블 사이드/, kind: "machine", group: "cabLat", f: 1.0 },
    { re: /페이스풀|케이블 Y 레이즈/, kind: "machine", group: "facepull", f: 1.0 },
    { re: /케이블 크런치/, kind: "machine", group: "cabCrunch", f: 1.0 },
    { re: /팔로프/, kind: "machine", group: "pallof", f: 1.0 },
    { re: /케이블 챕|케이블 챱|챕|챱/, kind: "machine", group: "chop", f: 1.0 },
    { re: /케이블 풀스루/, kind: "machine", group: "pullthru", f: 1.0 },
    { re: /푸시다운|케이블 익스텐션/, kind: "machine", group: "pushdown", f: 1.0 },
    { re: /케이블 로우|시티드 로우|T바 로우|인버티드 로우/, kind: "machine", group: "mRow", f: 1.0 },
    { re: /케이블 플라이|펙덱 플라이|펙덱/, kind: "machine", group: "pecDeck", f: 1.0 },
    { re: /업라이트 로우/, kind: "machine", group: "upright", f: 1.0 },
    { re: /백 익스텐션/, kind: "machine", group: "backExt", f: 1.0 },
    { re: /행잉 레그 레이즈/, kind: "machine", group: "legRaise", f: 1.0 },
    /* 덤벨 (덤벨 벤치프레스가 바벨 벤치로 잡히지 않게 바벨보다 먼저) */
    { re: /고블릿/, kind: "dumbbell", group: "dbGoblet", f: 1.0, perHand: false },
    { re: /덤벨 .*벤치|덤벨 프레스|덤벨 체스트/, kind: "dumbbell", group: "dbPress", f: 1.0 },
    { re: /덤벨 숄더|아놀드/, kind: "dumbbell", group: "dbSh", f: 1.0 },
    { re: /덤벨 로우|원암 로우/, kind: "dumbbell", group: "dbRow", f: 1.0 },
    { re: /덤벨 컬|바이셉스/, kind: "dumbbell", group: "dbCurl", f: 1.0 },
    { re: /덤벨 플라이|플라이/, kind: "dumbbell", group: "dbFly", f: 1.0 },
    { re: /덤벨 런지|덤벨 스플릿|불가리안|워킹 런지/, kind: "dumbbell", group: "dbLunge", f: 1.0 },
    { re: /덤벨 데드|덤벨 RDL|덤벨 힌지/i, kind: "dumbbell", group: "dbHinge", f: 1.0 },
    { re: /덤벨 스쿼트/, kind: "dumbbell", group: "squat", f: 0.8 },
    { re: /레터럴|사이드 레이즈/, kind: "dumbbell", group: "dbLat", f: 1.0 },
    /* 바벨 */
    { re: /프론트 스쿼트/, kind: "barbell", group: "squat", f: 0.85 },
    { re: /스모 데드/, kind: "barbell", group: "hinge", f: 0.95 },
    { re: /루마니안|RDL/i, kind: "barbell", group: "hinge", f: 0.80 },
    { re: /데드리프트/, kind: "barbell", group: "hinge", f: 1.0 },
    { re: /메인 리프트/, kind: "barbell", group: "squat", f: 1.0 },
    { re: /바벨 백스쿼트|백 스쿼트|바벨 스쿼트|바벨 런지/, kind: "barbell", group: "squat", f: 0.9 },
    { re: /인클라인.*벤치|벤치 ?프레스|벤치프레스/, kind: "barbell", group: "bench", f: 0.95 },
    { re: /오버헤드 프레스|밀리터리|바벨 숄더/, kind: "barbell", group: "ohp", f: 1.0 },
    { re: /바벨 로우/, kind: "barbell", group: "row", f: 1.0 },
    { re: /힙쓰러스트/, kind: "barbell", group: "hip", f: 1.0 },
    /* 머신 */
    { re: /스미스 머신 스쿼트|스미스 스쿼트/, kind: "machine", group: "squat", f: 1.0 },
    { re: /레그프레스/, kind: "machine", group: "legPress", f: 1.0 },
    { re: /레그 익스텐션/, kind: "machine", group: "legExt", f: 1.0 },
    { re: /레그컬/, kind: "machine", group: "legCurl", f: 1.0 },
    { re: /힙 어브덕션/, kind: "machine", group: "abduct", f: 1.0 },
    { re: /랫풀다운/, kind: "machine", group: "pulldown", f: 1.0 },
    { re: /체스트 프레스|인클라인 프레스|숄더 프레스|시티드 프레스/, kind: "machine", group: "mPress", f: 1.0 }
  ];

  var LEVEL_IDX = { starter: 0, novice: 1, inter: 2, adv: 3 };

  function idx(level) {
    return LEVEL_IDX[level] == null ? 1 : LEVEL_IDX[level];
  }

  function roundTo(v, step) {
    return Math.round(v / step) * step;
  }

  function half(v) { return Math.round(v * 2) / 2; }

  function fmtNum(v) {
    var n = Number(v);
    if (isNaN(n)) return "0";
    return (Math.round(n * 10) % 10 === 0) ? String(Math.round(n)) : n.toFixed(1);
  }

  function classify(name, env) {
    var s = String(name || "").trim();
    /*@v070:equipfirst 이름표가 있는 기구는 정규식 추측보다 먼저 확정합니다. */
    if (EQUIP[s]) return EQUIP[s];
    for (var i = 0; i < RULES.length; i++) {
      if (RULES[i].re.test(s)) return RULES[i];
    }
    return { kind: "bodyweight" };
  }

  function baseFor(rule, profile, level) {
    var g = (profile && profile.gender === "female") ? "female" : "male";
    var row = TBL[g][rule.group];
    if (!row) return null;
    var bw = Number(profile && profile.weight) || 70;
    var ratio = row[idx(level)] * (rule.f || 1);
    var raw = bw * ratio;
    return roundTo(raw, STEP[rule.kind] || 2.5);
  }

  /* 종목의 무게 계획 — 기구가 아니면 null */
  function plan(name, env, profile, level, override) {
    var rule = classify(name, env);
    var kind = rule.kind;
    if (kind !== "barbell" && kind !== "dumbbell" && kind !== "machine") return null;
    var base = baseFor(rule, profile, level);
    if (base == null) return null;
    var min = MIN[kind], max = MAX[kind], step = STEP[kind];
    base = Math.max(min, Math.min(max, base));
    var kg = base;
    var custom = false;
    if (override != null && isFinite(Number(override)) && Number(override) > 0) {
      kg = Math.max(min, Math.min(max, half(Number(override))));
      custom = Math.abs(kg - base) > 0.001;
    }
    return {
      kind: kind, kg: kg, base: base, min: min, max: max, step: step,
      perHand: kind === "dumbbell" && rule.perHand !== false,
      custom: custom, group: rule.group || ""
    };
  }

  function kgText(load, kg) {
    if (!load) return "";
    return (load.perHand ? "각 " : "") + fmtNum(kg) + "kg";
  }

  function firstReps(rep) {
    var m = /^\d+\s*[×x]\s*(\d+)/.exec(String(rep || "").replace(/\s/g, ""));
    if (m) return Number(m[1]);
    m = /^(\d+)\s*회/.exec(String(rep || ""));
    if (m) return Number(m[1]);
    return 8;
  }

  /* 본 세트 무게가 기구 단위(2.5·2kg)에 맞으면 웜업도 그 단위로,
     사용자가 0.5kg 단위로 직접 바꿨으면 웜업도 0.5kg 단위로 맞춥니다. */
  function warmStep(load) {
    var s = load.step || 2.5;
    var onGrid = Math.abs(load.kg / s - Math.round(load.kg / s)) < 0.001;
    return onGrid ? s : 0.5;
  }

  /* 웜업 사다리 — 실제 kg 숫자만 반환합니다. */
  function ladder(load, level) {
    var lvl = idx(level);
    var pcts, reps;
    if (lvl <= 1) { pcts = [0.50, 0.75]; reps = [8, 5]; }
    else if (lvl === 2) { pcts = [0.45, 0.62, 0.80]; reps = [8, 5, 3]; }
    else { pcts = [0.40, 0.55, 0.72, 0.85]; reps = [8, 5, 3, 1]; }
    if (!load) return [];
    var w = load.kg, out = [], last = 0, st = warmStep(load);
    if (load.kind === "barbell" && w > 20) {
      out.push({ kg: 20, reps: 8, note: "빈 봉으로 자세 확인" });
      last = 20;
    }
    for (var i = 0; i < pcts.length; i++) {
      var kg = Math.max(load.min, Math.round(w * pcts[i] / st) * st);
      if (kg >= w) continue;
      // 바로 앞 단계와 붙어 있으면(예: 빈 봉 20kg 다음 20.5kg) 건너뜁니다.
      if (last > 0 && kg - last < Math.max(2, st)) continue;
      out.push({ kg: kg, reps: reps[i] });
      last = kg;
    }
    return out;
  }

  /* 본운동 항목들 → 웜업 체크리스트(운동 이름 + 실제 kg) */
  function sessionWarmup(items, profile, level) {
    var list = (items || []).filter(function (it) { return it && it.load; });
    var out = [];
    list.slice(0, 2).forEach(function (it, i) {
      var lad = ladder(it.load, level);
      // 두 번째 종목은 2줄(시작·마지막 단계)로 줄여 웜업이 길어지지 않게 합니다.
      if (i === 1 && lad.length > 2) lad = [lad[0], lad[lad.length - 1]];
      lad.forEach(function (s, k) {
        out.push({
          name: it.name + " " + kgText(it.load, s.kg),
          detail: "× " + s.reps + "회" + (k === 0 && s.reps >= 8 ? " · " + (s.note || "자세 확인") : ""),
          warm: 1
        });
      });
      out.push({
        name: it.name + " 본 세트 " + kgText(it.load, it.load.kg),
        detail: "× " + firstReps(it.reps) + "회 · 첫 작업 세트",
        warm: 1
      });
    });
    return out;
  }

  /* ---------- 저장(localStorage) ---------- */
  function loadAll() {
    var d = window.Store ? window.Store.get("LOADS") : null;
    return (d && typeof d === "object") ? d : {};
  }

  function saveAll(map) {
    return window.Store ? window.Store.set("LOADS", map || {}) : false;
  }

  function setOverride(name, kg) {
    if (!name) return;
    var map = loadAll();
    var v = half(Number(kg));
    if (!isFinite(v) || v <= 0) delete map[name];
    else map[name] = v;
    saveAll(map);
  }

  function clearOverride(name) {
    var map = loadAll();
    delete map[name];
    saveAll(map);
  }

  window.Weights = {
    plan: plan,
    classify: classify,
    ladder: ladder,
    sessionWarmup: sessionWarmup,
    kgText: kgText,
    fmtNum: fmtNum,
    loadAll: loadAll,
    setOverride: setOverride,
    clearOverride: clearOverride,
    minOf: function (kind) { return MIN[kind] || 0; },
    maxOf: function (kind) { return MAX[kind] || 200; },
    storageKey: KEY
  };
})();
