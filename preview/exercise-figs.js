/* ============================================================
   운동 자세 그림 — 동작 패턴별 2컷 SVG (시작 → 끝)
   · 149종을 하나씩 그리지 않고, 카테고리·이름으로 12개 패턴에 매핑합니다.
   · 글 대신 '무엇이 어떻게 움직이는지'를 먼저 보여 주고, 자세 큐는 짧게 아래에 둡니다.
   ============================================================ */
(function () {
  "use strict";

  var INK = "#22485c";      // 몸
  var ACC = "#0f766e";      // 기구·바닥 접점
  var MOV = "#c2410c";      // 움직임 화살표
  var WATER = "#7cc7e8";
  var GY = 74;              // 바닥선

  function pts(arr) {
    return arr.map(function (p) { return p[0] + " " + p[1]; }).join(" L ");
  }
  function limb(arr, w, color) {
    return '<path d="M ' + pts(arr) + '" fill="none" stroke="' + (color || INK) +
      '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  function head(x, y, r) {
    return '<circle cx="' + x + '" cy="' + y + '" r="' + (r || 3.4) + '" fill="' + INK + '"/>';
  }
  function bar(x1, x2, y, w) {   // 바벨 · 덤벨 손잡이
    return '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y +
      '" stroke="' + ACC + '" stroke-width="' + (w || 2.2) + '" stroke-linecap="round"/>';
  }
  function plate(x, y) {
    return '<circle cx="' + x + '" cy="' + y + '" r="2.4" fill="' + ACC + '"/>';
  }
  function band(x1, y1, x2, y2) {
    return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
      '" stroke="' + ACC + '" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="3 1.6"/>';
  }
  function floorY(x1, x2, y) {
    return '<line x1="' + x1 + '" y1="' + (y || GY) + '" x2="' + x2 + '" y2="' + (y || GY) +
      '" stroke="' + ACC + '" stroke-width="2" stroke-linecap="round" opacity=".55"/>';
  }
  function water(x1, x2) {
    return '<line x1="' + x1 + '" y1="40" x2="' + x2 + '" y2="40" stroke="' + WATER +
      '" stroke-width="1.4" stroke-dasharray="3 2" opacity=".8"/>';
  }

  /* 한 프레임: 머리 · 몸통 · 팔 · 다리 · 발 (+ 기구) */
  function frame(o) {
    var s = "";
    if (o.x) {
      s += o.x;                       // 기구를 먼저(몸 뒤에 깔리게)
    }
    if (o.torso) s += limb(o.torso, o.tw || 5.6);
    (o.arms || []).forEach(function (a) { s += limb(a, 3.1); });
    (o.legs || []).forEach(function (l) { s += limb(l, 4.3); });
    (o.feet || []).forEach(function (f) { s += limb(f, 2.6); });
    if (o.h) s += head(o.h[0], o.h[1], o.hr);
    if (o.after) s += o.after;
    return s;
  }

  /* ---------- 패턴별 2컷 ---------- */
  var P = {
    /* 1. 스쿼트 · 앉았다 일어나기 (측면) */
    squat: {
      a: {
        h: [24, 15], torso: [[24, 22], [24, 44]],
        arms: [[[24, 26], [29, 34], [30, 41]]],
        legs: [[[24, 44], [26, 58], [24, 72]]],
        feet: [[[24, 72], [32, 73]]]
      },
      b: {
        h: [34, 30], torso: [[34, 37], [23, 49]],
        arms: [[[34, 40], [40, 47], [42, 52]]],
        legs: [[[23, 49], [34, 57], [25, 72]]],
        feet: [[[25, 72], [33, 73]]]
      }
    },
    /* 2. 런지 · 한 발 앞으로 (측면) */
    lunge: {
      a: {
        h: [24, 15], torso: [[24, 22], [24, 44]],
        arms: [[[24, 26], [28, 34], [29, 41]]],
        legs: [[[24, 44], [26, 58], [24, 72]]],
        feet: [[[24, 72], [32, 73]]]
      },
      b: {
        h: [28, 22], torso: [[28, 29], [24, 46]],
        arms: [[[28, 31], [34, 39], [35, 46]], [[28, 31], [21, 39], [20, 46]]],
        legs: [[[24, 46], [34, 54], [34, 72]], [[24, 46], [15, 61], [10, 69]]],
        feet: [[[34, 72], [42, 73]], [[10, 69], [4, 71]]]
      }
    },
    /* 3. 힙 힌지 · 데드리프트 (측면) */
    hinge: {
      a: {
        h: [25, 15], torso: [[25, 22], [25, 44]],
        arms: [[[25, 26], [26, 35], [28, 44]]],
        legs: [[[25, 44], [26, 58], [25, 72]]],
        feet: [[[25, 72], [33, 73]]],
        after: bar(22, 34, 45) + plate(21, 45) + plate(35, 45)
      },
      b: {
        h: [38, 32], torso: [[38, 38], [22, 50]],
        arms: [[[38, 41], [37, 50], [36, 57]]],
        legs: [[[22, 50], [26, 59], [25, 72]]],
        feet: [[[25, 72], [33, 73]]],
        after: bar(30, 42, 58) + plate(29, 58) + plate(43, 58)
      }
    },
    /* 4. 힙 브리지 · 엉덩이 들기 (측면) */
    bridge: {
      a: {
        h: [10, 64], hr: 3.2, torso: [[14, 66], [30, 66]],
        arms: [[[15, 66], [10, 71]]],
        legs: [[[30, 66], [38, 54], [44, 72]]],
        feet: [[[44, 72], [50, 72]]],
        x: floorY(6, 54)
      },
      b: {
        h: [10, 63], hr: 3.2, torso: [[14, 65], [30, 54]],
        arms: [[[15, 65], [11, 71]]],
        legs: [[[30, 54], [39, 52], [44, 72]]],
        feet: [[[44, 72], [50, 72]]],
        x: floorY(6, 54)
      }
    },
    /* 5. 밀기 — 푸시업 (측면) */
    push: {
      a: {
        h: [15, 46], torso: [[21, 49], [36, 53]],
        arms: [[[22, 50], [21, 61], [21, 72]]],
        legs: [[[36, 53], [43, 58], [49, 64]]],
        feet: [[[49, 64], [53, 72]]],
        x: floorY(12, 60)
      },
      b: {
        h: [16, 56], torso: [[22, 58], [36, 61]],
        arms: [[[23, 59], [15, 66], [22, 72]]],
        legs: [[[36, 61], [43, 64], [49, 68]]],
        feet: [[[49, 68], [53, 73]]],
        x: floorY(12, 60)
      }
    },
    /* 6. 당기기 — 풀업 (정면) */
    pull: {
      a: {
        h: [25, 32], torso: [[25, 36], [25, 52]],
        arms: [[[25, 37], [21, 30], [20, 24]], [[25, 37], [29, 30], [30, 24]]],
        legs: [[[25, 52], [23, 63], [23, 72]], [[25, 52], [27, 63], [27, 72]]],
        feet: [[[23, 72], [20, 73]], [[27, 72], [30, 73]]],
        x: bar(14, 36, 24, 2.6)
      },
      b: {
        h: [25, 19], torso: [[25, 26], [25, 44]],
        arms: [[[25, 27], [16, 27], [20, 24]], [[25, 27], [34, 27], [30, 24]]],
        legs: [[[25, 44], [27.5, 57], [26.5, 66]], [[25, 44], [22.5, 57], [23.5, 66]]],
        feet: [[[26.5, 66], [24.5, 70]], [[23.5, 66], [21.5, 70]]],
        x: bar(14, 36, 24, 2.6)
      }
    },
    /* 7. 어깨 — 프레스 · 레이즈 (정면) */
    shoulder: {
      a: {
        h: [25, 16], torso: [[25, 23], [25, 45]],
        arms: [[[18, 24], [15, 33], [14, 44]], [[32, 24], [35, 33], [36, 44]]],
        legs: [[[24, 45], [22, 59], [22, 72]], [[26, 45], [28, 59], [28, 72]]],
        feet: [[[22, 72], [19, 73]], [[28, 72], [31, 73]]],
        after: bar(11, 17, 46, 2.4) + bar(33, 39, 46, 2.4)
      },
      b: {
        h: [25, 15], torso: [[25, 22], [25, 44]],
        arms: [[[18, 24], [15, 26], [14, 16]], [[32, 24], [35, 26], [36, 16]]],
        legs: [[[24, 44], [22, 58], [22, 72]], [[26, 44], [28, 58], [28, 72]]],
        feet: [[[22, 72], [19, 73]], [[28, 72], [31, 73]]],
        after: bar(11, 17, 14, 2.4) + bar(33, 39, 14, 2.4)
      }
    },
    /* 8. 코어 — 플랭크 (측면) */
    core: {
      a: {
        h: [14, 42], torso: [[20, 45], [38, 50]],
        arms: [[[21, 46], [19, 58], [19, 70]]],
        legs: [[[38, 50], [44, 61], [47, 68]]],
        feet: [[[47, 68], [53, 69]]],
        x: floorY(11, 60)
      },
      b: {
        h: [14, 45], torso: [[20, 48], [38, 52]],
        arms: [[[21, 49], [19, 59], [19, 71]]],
        legs: [[[38, 52], [46, 58], [52, 64]]],
        feet: [[[52, 64], [55, 73]]],
        x: floorY(11, 60)
      }
    },
    /* 9. 걷기 · 러닝 (측면) */
    cardio: {
      a: {
        h: [26, 16], torso: [[26, 23], [26, 44]],
        arms: [[[26, 26], [33, 32], [35, 39]], [[26, 26], [19, 32], [17, 39]]],
        legs: [[[26, 44], [35, 55], [37, 72]], [[26, 44], [18, 57], [12, 67]]],
        feet: [[[37, 72], [43, 73]], [[12, 67], [7, 71]]]
      },
      b: {
        h: [26, 16], torso: [[26, 23], [26, 44]],
        arms: [[[26, 26], [19, 32], [17, 39]], [[26, 26], [33, 32], [35, 39]]],
        legs: [[[26, 44], [37, 50], [35, 62]], [[26, 44], [19, 57], [11, 66]]],
        feet: [[[35, 62], [38, 68]], [[11, 66], [6, 70]]]
      }
    },
    /* 10. 수영 — 자유형 (측면) */
    swim: {
      a: {
        h: [12, 47], torso: [[18, 48], [38, 51]],
        arms: [[[19, 49], [12, 45], [7, 45]]],
        legs: [[[38, 51], [48, 53], [55, 50]], [[38, 51], [48, 55], [55, 57]]],
        x: water(6, 62) + floorY(6, 62, 60)
      },
      b: {
        h: [13, 45], torso: [[19, 48], [38, 51]],
        arms: [[[19, 48], [21, 56], [26, 57]]],
        legs: [[[38, 51], [48, 49], [55, 47]], [[38, 51], [48, 55], [55, 57]]],
        x: water(6, 62) + floorY(6, 62, 60)
      }
    },
    /* 11. 가동성 — 고양이·소 (측면) */
    mobility: {
      a: {
        h: [17, 53], torso: [[25, 52], [37, 46], [46, 52]],
        arms: [[[26, 53], [25, 62], [25, 72]]],
        legs: [[[46, 52], [46, 64]]],
        feet: [[[46, 64], [54, 66]], [[46, 64], [54, 72]]],
        x: floorY(11, 60)
      },
      b: {
        h: [17, 47], torso: [[25, 53], [37, 59], [46, 53]],
        arms: [[[26, 54], [25, 62], [25, 72]]],
        legs: [[[46, 53], [46, 64]]],
        feet: [[[46, 64], [54, 66]], [[46, 64], [54, 72]]],
        x: floorY(11, 60)
      }
    },
    /* 12. 중둔근 — 사이드 스텝 (정면) */
    abduct: {
      a: {
        h: [25, 16], torso: [[25, 23], [25, 45]],
        arms: [[[18, 24], [14, 34], [14, 43]], [[32, 24], [36, 34], [36, 43]]],
        legs: [[[23, 45], [22, 59], [22, 72]], [[27, 45], [28, 59], [28, 72]]],
        feet: [[[22, 72], [19, 73]], [[28, 72], [31, 73]]],
        after: band(22, 60, 28, 60)
      },
      b: {
        h: [25, 16], torso: [[25, 23], [25, 45]],
        arms: [[[18, 24], [13, 34], [13, 43]], [[32, 24], [37, 34], [37, 43]]],
        legs: [[[23, 45], [15, 59], [13, 72]], [[27, 45], [35, 59], [37, 72]]],
        feet: [[[13, 72], [10, 73]], [[37, 72], [40, 73]]],
        after: band(15, 60, 35, 60)
      }
    }
  };

  var ORDER = ["squat", "lunge", "hinge", "bridge", "push", "pull", "shoulder", "core", "cardio", "swim", "mobility", "abduct"];

  /* ---------- 카테고리 · 이름 → 패턴 ---------- */
  var RULES = [
    [/물속 스쿼트/, "squat"],
    [/물속 한발|물속 런지/, "lunge"],
    [/물속 팔 벌리기/, "push"],
    [/물속 걷기|수중 걷기/, "cardio"],
    [/자유형|배영|평영|접영|풀부이|발차기|스컬링/, "swim"],
    [/런지|스플릿|스텝업/, "lunge"],
    [/카프/, "squat"],
    [/힙 브리지|힙쓰러스트|레그컬|발 앞쪽 힙/, "bridge"],
    [/데드리프트|굿모닝|힌지|풀스루/, "hinge"],
    [/플랭크|데드버그|버드독|팔로프|크런치|레그 레이즈|트위스트|사이드 벤드|백 익스텐션|슈퍼맨|마운틴|니업|보드 밀며/, "core"],
    [/스쿼트|레그프레스|월싯|레그 익스텐션/, "squat"],
    [/클램셸|옆으로 다리|옆으로 걷기|사이드 스텝|사이드 밴드|데크 사이드|몬스터|어브덕션|얕은 곳 옆으로/, "abduct"],
    [/레터럴|레이즈|페이스풀|월 슬라이드|업라이트|숄더 프레스|오버헤드 프레스|Y 레이즈|스카퓰라|패스스루/, "shoulder"],
    [/프레스|푸시업|플라이|펙덱|딥스|벌리기|체스트/, "push"],
    [/로우|풀업|친업|풀다운|매달리기/, "pull"],
    [/걷기|조깅|러닝|트레드밀|사이클|계단|인터벌|템포|LSD|존2|언덕/, "cardio"],
    [/스트레치|가동성|고양이|폼롤러|90\/90|흉추|정적|고관절|발목|호흡 정리|회전|벽 짚고/, "mobility"]
  ];
  var BY_CAT = {
    "가슴": "push", "삼두": "push", "등": "pull", "어깨 뒤": "pull", "어깨": "shoulder",
    "코어": "core", "유산소": "cardio", "수영": "swim", "유연성": "mobility",
    "중둔근": "abduct", "둔근": "bridge", "햄스트링": "hinge", "하체": "squat",
    "전신": "hinge", "웜업": "mobility", "쿨다운": "mobility", "종목": "mobility",
    "전력": "hinge", "보조": "push"
  };

  function patternOf(ex) {
    if (!ex) return "squat";
    var s = (ex.name || "") + " " + (ex.cat || "");
    for (var i = 0; i < RULES.length; i++) if (RULES[i][0].test(s)) return RULES[i][1];
    return BY_CAT[ex.cat] || "squat";
  }

  /* 두 컷 + 가운데 움직임 화살표 */
  function svg(pattern) {
    var p = P[pattern] || P.squat;
    var out = '<svg viewBox="0 0 120 84" class="exfig-svg" role="img" aria-label="동작 그림: 시작 자세와 끝 자세">';
    out += '<g transform="translate(0 0)">' + frame(p.a) + '</g>';
    out += '<g transform="translate(64 0)">' + frame(p.b) + '</g>';
    // 가운데 진행 화살표
    out += '<path d="M 55 40 L 61 40" stroke="' + MOV + '" stroke-width="1.6" stroke-linecap="round"/>';
    out += '<polygon points="63,40 58.6,37.4 58.6,42.6" fill="' + MOV + '"/>';
    // 컷 라벨
    out += '<text x="14" y="81" font-size="5" font-weight="700" fill="#64748b" text-anchor="middle">시작</text>';
    out += '<text x="106" y="81" font-size="5" font-weight="700" fill="#64748b" text-anchor="middle">끝</text>';
    out += '</svg>';
    return out;
  }

  /* ---------- 타격 부위(자극 근육) · 3D 포즈 매핑 — v0.8.1 ----------
     이름 하나로 「어떤 동작인가(pose)」와 「어디를 자극하나(hit)」를 함께 정합니다.
     앱 전체(플레이어·가이드)가 이 표 **하나만** 씁니다(W1 단일 원천).
       pose : anim3d.js POSES 키 (squat·hinge·lunge·bridge·push·pull·shoulder·
              core·cardio·walk·swim·mobility·abduct·armcircle·jack·breathe)
       hit  : anim3d.js 강조 그룹 (quads·hamstrings·glutes·chest·back·
              shoulders·biceps·triceps·core·calves)
       label: 화면에 그대로 쓰는 한국어 부위 이름 */
  var HIT = [
    [/자유형|배영|평영|접영|풀부이|발차기|스컬링|스트로크/, "swim", ["back", "shoulders"], "등 · 어깨"],
    [/팔 벌려 뛰기/, "jack", ["shoulders", "calves"], "어깨 · 종아리"],
    [/버피/, "squat", ["quads", "glutes", "chest"], "앞허벅지 · 엉덩이 · 가슴"],
    [/마운틴|하이 니|니업|무릎 들기/, "core", ["core", "quads"], "배(코어) · 앞허벅지"],
    [/어깨 회전|어깨 돌리기|어깨 스트레치|벽 짚고 어깨/, "armcircle", ["shoulders"], "어깨"],
    [/클램셸|옆으로 다리|옆으로 걷기|사이드 스텝|사이드 밴드|데크 사이드|몬스터|어브덕션|얕은 곳 옆으로|한발 서기/, "abduct", ["glutes"], "옆 엉덩이(중둔근)"],
    [/데드리프트|굿모닝|힌지|풀스루/, "hinge", ["hamstrings", "glutes", "back"], "뒷허벅지 · 엉덩이 · 등"],
    [/힙 ?브리지|힙쓰러스트|레그컬/, "bridge", ["glutes", "hamstrings"], "엉덩이 · 뒷허벅지"],
    [/플랭크/, "plank", ["core"], "배(코어)"],
    [/데드버그|버드독|팔로프|크런치|레그 레이즈|트위스트|사이드 벤드|백 익스텐션|슈퍼맨|챕|챱|보드 밀며/, "core", ["core"], "배(코어)"],
    [/런지|스플릿|스텝업|한발 뒤로/, "lunge", ["quads", "glutes"], "앞허벅지 · 엉덩이"],
    [/스쿼트|레그프레스|월싯|레그 익스텐션|앉았다 일어나기/, "squat", ["quads", "glutes"], "앞허벅지 · 엉덩이"],
    [/레터럴|레이즈|페이스풀|월 슬라이드|업라이트|숄더 프레스|Y 레이즈|스카퓰라|패스스루/, "shoulder", ["shoulders"], "어깨"],
    [/프레스|푸시업|플라이|펙덱|딥스|벌리기|체스트/, "push", ["chest", "triceps"], "가슴 · 삼두"],
    [/로우|풀업|친업|풀다운|매달리기/, "pull", ["back", "biceps"], "등 · 이두"],
    [/제자리 걷기|물속 걷기|수중 걷기|가벼운 걷기/, "walk", ["quads", "calves"], "앞허벅지 · 종아리"],
    [/조깅|걷기|러닝|트레드밀|사이클|계단 오르|인터벌|템포|존2|언덕|빠르게|유산소/, "cardio", ["quads", "calves", "core"], "앞허벅지 · 종아리 · 코어"],
    [/호흡 정리|정적 스트레칭|호흡/, "breathe", ["core", "back"], "몸통 · 호흡"],
    [/스트레치|가동성|고양이|폼롤러|90\/90|흉추|고관절|발목|회전/, "mobility", ["core", "back"], "몸통 · 등"]
  ];
  /* 카테고리만 있을 때(사전 항목·테스트)의 기본값 */
  var HIT_BY_CAT = {
    "가슴": ["push", ["chest", "triceps"], "가슴 · 삼두"],
    "삼두": ["push", ["chest", "triceps"], "가슴 · 삼두"],
    "등": ["pull", ["back", "biceps"], "등 · 이두"],
    "어깨 뒤": ["pull", ["back", "biceps"], "등 · 이두"],
    "어깨": ["shoulder", ["shoulders"], "어깨"],
    "코어": ["core", ["core"], "배(코어)"],
    "유산소": ["cardio", ["quads", "calves", "core"], "앞허벅지 · 종아리 · 코어"],
    "수영": ["swim", ["back", "shoulders"], "등 · 어깨"],
    "유연성": ["mobility", ["core", "back"], "몸통 · 등"],
    "중둔근": ["abduct", ["glutes"], "옆 엉덩이(중둔근)"],
    "둔근": ["bridge", ["glutes", "hamstrings"], "엉덩이 · 뒷허벅지"],
    "햄스트링": ["hinge", ["hamstrings", "glutes", "back"], "뒷허벅지 · 엉덩이 · 등"],
    "하체": ["squat", ["quads", "glutes"], "앞허벅지 · 엉덩이"],
    "전신": ["hinge", ["hamstrings", "glutes", "back"], "뒷허벅지 · 엉덩이 · 등"],
    "웜업": ["mobility", ["core", "back"], "몸통 · 등"],
    "쿨다운": ["breathe", ["core", "back"], "몸통 · 호흡"],
    "종목": ["mobility", ["core", "back"], "몸통 · 등"],
    "전력": ["hinge", ["hamstrings", "glutes", "back"], "뒷허벅지 · 엉덩이 · 등"],
    "보조": ["push", ["chest", "triceps"], "가슴 · 삼두"]
  };
  var HIT_DEFAULT = { pose: "squat", hit: ["quads", "glutes"], label: "앞허벅지 · 엉덩이" };

  /** 이름(또는 {name,cat}) → { pose, hit, label, src }
      src = rule(이름 규칙) | cat(카테고리) | default(둘 다 없음 — 검증에서 실패로 봅니다) */
  function hitOf(ex) {
    var name = typeof ex === "string" ? ex : (ex && ex.name) || "";
    var cat = (ex && ex.cat) || "";
    var s = name + " " + cat;
    for (var i = 0; i < HIT.length; i++) {
      if (HIT[i][0].test(s)) return { pose: HIT[i][1], hit: HIT[i][2].slice(), label: HIT[i][3], src: "rule" };
    }
    var byCat = HIT_BY_CAT[cat];
    if (byCat) return { pose: byCat[0], hit: byCat[1].slice(), label: byCat[2], src: "cat" };
    return { pose: HIT_DEFAULT.pose, hit: HIT_DEFAULT.hit.slice(), label: HIT_DEFAULT.label, src: "default" };
  }

  /* 한 자리에서 두 컷이 번갈아 나오는 애니메이션(3D를 못 쓸 때의 폴백). */
  function animSvg(pattern) {
    var p = P[pattern] || P.squat;
    /* 한 컷만 보여 주므로 인물이 있는 왼쪽 영역만 잘라 화면 가운데에 둡니다. */
    return '<svg viewBox="8 2 58 82" class="exfig-anim" role="img" aria-label="동작 애니메이션: 시작 자세와 끝 자세가 번갈아 나옵니다">' +
      '<g class="exfig-cut exfig-cut-a">' + frame(p.a) + '</g>' +
      '<g class="exfig-cut exfig-cut-b">' + frame(p.b) + '</g>' +
      '</svg>';
  }

  window.ExerciseFigs = {
    svg: svg,
    patternOf: patternOf,
    forExercise: function (ex) { return svg(patternOf(ex)); },
    hit: hitOf,
    animSvg: animSvg,
    patterns: ORDER.slice(),
    hitGroups: ["quads", "hamstrings", "glutes", "chest", "back", "shoulders", "biceps", "triceps", "core", "calves"]
  };
})();
