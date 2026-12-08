/* ============================================================
   퀘스트 엔진 — 운동 환경(집·헬스장·수영장·야외) × 수준(입문·초보·중급·상급)
   · 기구가 없어도 오늘 할 수 있는 동작만 나옵니다.
   · Stage 1~3 잠금은 숫자로 사유를 보여줍니다.
   ============================================================ */
(function () {
  "use strict";

  var ENV_LABEL = { home: "집(맨몸/홈트)", gym: "헬스장", pool: "수영장", outdoor: "야외(러닝·걷기)" };
  var LEVEL_LABEL = {
    starter: "완전 처음(입문)", novice: "가끔 운동함(초보)",
    inter: "주 2회+ 꾸준히 함(중급)", adv: "숙련자 · 고강도 분할(상급)"
  };
  var LEVEL_IDX = { starter: 0, novice: 1, inter: 2, adv: 3 };

  // 1회 세션 5단계 — 부상 방지용 워밍업·가동성·쿨다운을 본운동과 함께 보여줍니다.
  var WARMUP = {
    home: [{ n: "제자리 걷기", d: "3분 · 팔을 크게 흔들며" }, { n: "팔 벌려 뛰기", d: "1분 × 2세트 · 착지 가볍게" }],
    gym: [{ n: "사이클 또는 트레드밀", d: "5분 · 대화가 가능한 속도" }],
    pool: [{ n: "물속 걷기", d: "3분 · 물 저항으로" }, { n: "가벼운 발차기(보드)", d: "2분 · 무릎 펴고" }],
    outdoor: [{ n: "빠른 걷기", d: "5분 · 팔 크게 흔들기" }]
  };

  var MOBILITY = {
    home: [{ n: "어깨 회전", d: "앞·뒤 10회씩 · 천천히 크게" }, { n: "고관절 힌지", d: "10회 · 엉덩이만 뒤로" }, { n: "흉추 회전", d: "8회/쪽 · 팔로 크게 열기" }],
    gym: [{ n: "어깨 회전", d: "10회씩" }, { n: "흉추 회전", d: "8회/쪽" }, { n: "90/90 고관절", d: "8회/쪽" }],
    pool: [{ n: "어깨 스트레치(동적)", d: "팔을 크게 돌려 10회" }, { n: "흉추 회전", d: "8회/쪽 · 물속에서" }],
    outdoor: [{ n: "고관절 힌지", d: "10회" }, { n: "어깨 회전", d: "10회씩" }]
  };

  // 무게 기구가 없는 환경(집·수영장·야외)의 웜업 — 낮은 강도 1세트
  function bodyWarmupSet(env) {
    if (env === "pool") return [{ name: "가벼운 스트로크 25m", detail: "1회 · 호흡 편하게" }];
    return [{ name: "본운동 첫 동작을 가볍게", detail: "8~10회 1세트 · 자세 확인" }];
  }

  // r: [입문, 초보, 중급] 세트·반복
  var LIB = {
    home: {
      shoulder: [
        { n: "물병 사이드 레이즈", c: "1L 물병, 팔꿈치 살짝 굽혀 옆으로 천천히", r: ["2×10", "3×12", "3×15"] },
        { n: "무릎 푸시업", c: "무릎 대고, 가슴이 바닥에 가깝게", r: ["2×8", "3×10", "3×12"] }
      ],
      lat: [
        { n: "수건 로우", c: "문틀에 수건 걸고 몸을 뒤로 기울여 당기기", r: ["2×8", "3×10", "3×12"] },
        { n: "테이블 로우", c: "엎드려 가슴 들기, 팔꿈치를 몸통 쪽으로", r: ["2×10", "3×12", "3×15"] }
      ],
      lowTrap: [
        { n: "엎드려 Y 레이즈", c: "엎드려 팔을 Y자로, 어깨를 귀에서 멀리", r: ["2×10", "3×12", "3×12"] },
        { n: "월 슬라이드", c: "벽에 등 대고 팔을 위로 미끄러뜨리기", r: ["2×8", "2×10", "3×10"] }
      ],
      waist: [
        { n: "데드버그", c: "허리가 바닥에서 뜨지 않게, 반대 팔·다리만", r: ["2×6/쪽", "2×8/쪽", "3×8/쪽"] },
        { n: "무릎 대고 사이드 플랭크", c: "옆으로 누워 골반을 들어 유지", r: ["2×20초/쪽", "2×30초/쪽", "3×30초/쪽"] }
      ],
      glute: [
        { n: "힙 브리지", c: "발뒤꿈치로 바닥을 밀어 엉덩이 들어", r: ["2×12", "3×12", "3×15"] },
        { n: "의자 잡고 스플릿 스쿼트", c: "한 발 뒤로, 앞 무릎이 발끝을 넘지 않게", r: ["2×8/쪽", "2×10/쪽", "3×10/쪽"] }
      ],
      midGlute: [
        { n: "옆으로 다리 들기", c: "옆으로 누워 위쪽 다리만 들어", r: ["2×12/쪽", "3×15/쪽", "3×15/쪽"] },
        { n: "사이드 스텝", c: "무릎 살짝 굽히고 옆으로 두 발씩", r: ["2×10/쪽", "3×12/쪽", "3×12/쪽"] }
      ],
      thigh: [
        { n: "의자까지 맨몸 스쿼트", c: "의자에 앉았다 일어나기, 무릎은 발끝 방향", r: ["2×10", "3×12", "3×15"] },
        { n: "계단 스텝업", c: "한 칸 오르내리기, 발 전체를 딛고", r: ["2×8/쪽", "3×10/쪽", "3×10/쪽"] }
      ],
      ham: [
        { n: "발 앞쪽 힙 브리지", c: "발을 조금 앞에 두고 엉덩이 들어", r: ["2×10", "2×12", "3×12"] },
        { n: "맨몸 굿모닝", c: "등을 곧게, 엉덩이만 뒤로", r: ["2×10", "3×12", "3×12"] }
      ],
      core: [
        { n: "버드독", c: "반대 팔·다리 뻗고 3초 유지", r: ["2×6/쪽", "2×8/쪽", "3×8/쪽"] },
        { n: "플랭크", c: "엉덩이가 뜨거나 처지지 않게", r: ["2×20초", "2×30초", "3×40초"] }
      ],
      antiRot: [
        { n: "데드버그 리치", c: "한쪽 팔만 길게 뻗어 몸통 회전 막기", r: ["2×6/쪽", "2×8/쪽", "3×8/쪽"] },
        { n: "사이드 플랭크 리치", c: "옆으로 누워 위팔을 천장으로 뻗기", r: ["2×20초/쪽", "2×30초/쪽", "3×30초/쪽"] }
      ],
      mobility: [
        { n: "고양이-소", c: "숨에 맞춰 천천히 10회", r: ["1×10", "1×10", "2×10"] },
        { n: "흉추 회전", c: "옆으로 누워 위팔을 크게 열기", r: ["1×8/쪽", "2×8/쪽", "2×8/쪽"] }
      ],
      cardio: [
        { n: "제자리 걷기", c: "대화가 가능한 속도로", r: ["10분", "15분", "20분"] },
        { n: "계단 오르내리기", c: "한 칸씩, 뛰지 않고", r: ["8분", "10분", "12분"] }
      ],
      chest: [
        { n: "벽 푸시업", c: "벽을 밀어 몸을 세우기", r: ["2×10", "3×12", "3×15"] },
        { n: "무릎 푸시업", c: "가슴이 바닥에 가깝게", r: ["2×8", "3×10", "3×12"] }
      ]
    },

    gym: {
      shoulder: [
        { n: "사이드 레터럴(덤벨)", c: "팔꿈치 살짝 굽혀 어깨 높이까지만", r: ["2×12", "3×12", "3×15"] },
        { n: "케이블 레터럴", c: "몸 앞에서 케이블을 옆으로", r: ["2×12", "3×12", "3×15"] }
      ],
      lat: [
        { n: "랫풀다운", c: "가슴을 들고 팔꿈치를 아래로", r: ["2×10", "3×10", "3×12"] },
        { n: "케이블 로우", c: "등을 곧게, 팔꿈치를 몸통 쪽으로", r: ["2×10", "3×12", "3×12"] }
      ],
      lowTrap: [
        { n: "페이스풀", c: "로프를 얼굴 쪽으로 당기기", r: ["2×12", "3×12", "3×15"] },
        { n: "케이블 Y 레이즈", c: "팔을 위-바깥으로", r: ["2×10", "2×12", "3×12"] }
      ],
      waist: [
        { n: "케이블 크런치", c: "허리를 말아 내려오기", r: ["2×12", "3×12", "3×15"] },
        { n: "트레드밀 존2", c: "대화 가능한 속도 25분", r: ["15분", "20분", "25분"] }
      ],
      glute: [
        { n: "힙쓰러스트", c: "턱을 살짝 당기고 엉덩이로 밀기", r: ["2×10", "3×10", "3×12"] },
        { n: "레그프레스(발 높게)", c: "발을 판 위쪽에 두고", r: ["2×12", "3×12", "3×15"] }
      ],
      midGlute: [
        { n: "힙 어브덕션", c: "천천히 벌리고 1초 유지", r: ["2×15", "3×15", "3×20"] },
        { n: "사이드 밴드 워크", c: "무릎에 밴드, 옆으로 두 발씩", r: ["2×10/쪽", "3×12/쪽", "3×12/쪽"] }
      ],
      thigh: [
        { n: "고블릿 스쿼트", c: "가슴을 세우고 깊게", r: ["2×8", "3×10", "3×12"] },
        { n: "레그프레스", c: "무릎이 안쪽으로 모이지 않게", r: ["2×12", "3×12", "3×15"] }
      ],
      ham: [
        { n: "루마니안 데드리프트", c: "엉덩이를 뒤로, 등을 곧게", r: ["2×8", "3×10", "3×10"] },
        { n: "레그컬", c: "천천히 내리기 3초", r: ["2×12", "3×12", "3×15"] }
      ],
      core: [
        { n: "플랭크", c: "몸통을 일직선으로", r: ["2×30초", "3×40초", "3×45초"] },
        { n: "케이블 크런치", c: "허리를 말아 내려오기", r: ["2×12", "3×12", "3×15"] }
      ],
      antiRot: [
        { n: "팔로프 프레스", c: "몸통이 돌아가지 않게 앞으로 밀기", r: ["2×10/쪽", "3×10/쪽", "3×12/쪽"] },
        { n: "케이블 챱", c: "대각선으로 내리며 회전", r: ["2×10/쪽", "3×10/쪽", "3×12/쪽"] }
      ],
      mobility: [
        { n: "폼롤러 흉추 신전", c: "등 아래에 두고 팔을 열기", r: ["1×10", "2×10", "2×10"] },
        { n: "90/90 고관절", c: "앉아서 양쪽으로 전환", r: ["1×8", "2×8", "2×8"] }
      ],
      cardio: [
        { n: "트레드밀 존2", c: "대화 가능한 속도", r: ["15분", "20분", "25분"] },
        { n: "사이클", c: "숨이 차지 않는 강도", r: ["15분", "20분", "25분"] }
      ],
      chest: [
        { n: "체스트 프레스", c: "어깨가 으쓱하지 않게", r: ["2×10", "3×12", "3×12"] },
        { n: "인클라인 프레스", c: "가슴 위쪽으로 밀기", r: ["2×10", "3×10", "3×12"] }
      ]
    },

    pool: {
      shoulder: [
        { n: "풀사이드 밴드 풀다운", c: "밴드를 당겨 등-어깨 워밍업", r: ["2×12", "2×15", "3×15"] },
        { n: "벽 짚고 어깨 돌리기", c: "물속에서 천천히 큰 원", r: ["2×10", "2×12", "3×12"] }
      ],
      lat: [
        { n: "자유형 25m", c: "호흡은 3번에 한 번, 천천히", r: ["2회", "4회", "6회"] },
        { n: "풀부이 풀 25m", c: "다리 대신 팔로만", r: ["2회", "3회", "4회"] }
      ],
      lowTrap: [
        { n: "벽 짚고 스카퓰라 푸시업", c: "어깨뼈만 모았다 펴기", r: ["2×10", "2×12", "3×12"] },
        { n: "풀사이드 Y 레이즈", c: "엎드려 팔을 Y자로", r: ["2×10", "2×12", "3×12"] }
      ],
      waist: [
        { n: "벽 잡고 니업", c: "무릎을 가슴 쪽으로, 허리 붙이고", r: ["2×10", "3×12", "3×15"] },
        { n: "수중 걷기", c: "물 저항으로 걷기", r: ["8분", "10분", "12분"] }
      ],
      glute: [
        { n: "데크 힙 브리지", c: "매트에서 엉덩이 들어", r: ["2×12", "3×12", "3×15"] },
        { n: "물속 스쿼트", c: "가슴 높이 물에서 앉았다 일어나기", r: ["2×10", "3×12", "3×12"] }
      ],
      midGlute: [
        { n: "데크 사이드 스텝", c: "무릎 살짝 굽히고 옆으로", r: ["2×10/쪽", "3×12/쪽", "3×12/쪽"] },
        { n: "얕은 곳 옆으로 걷기", c: "물 저항으로 옆걸음", r: ["2×10/쪽", "2×12/쪽", "3×12/쪽"] }
      ],
      thigh: [
        { n: "물속 스쿼트", c: "무릎이 발끝 방향", r: ["2×10", "3×12", "3×12"] },
        { n: "데크 스텝업", c: "한 칸 오르내리기", r: ["2×8/쪽", "2×10/쪽", "3×10/쪽"] }
      ],
      ham: [
        { n: "데크 힙 브리지", c: "발을 앞쪽에 두고", r: ["2×10", "2×12", "3×12"] },
        { n: "물속 한발 뒤로", c: "균형 잡고 뒤로 내디디기", r: ["2×8/쪽", "2×10/쪽", "3×10/쪽"] }
      ],
      core: [
        { n: "벽 잡고 니업", c: "허리를 벽 쪽으로 붙이고", r: ["2×10", "3×12", "3×15"] },
        { n: "데크 플랭크", c: "몸통 일직선", r: ["2×20초", "2×30초", "3×30초"] }
      ],
      antiRot: [
        { n: "데크 팔로프(밴드)", c: "몸통이 돌아가지 않게", r: ["2×10/쪽", "2×10/쪽", "2×12/쪽"] },
        { n: "보드 밀며 걷기", c: "보드를 앞으로 밀고 회전 막기", r: ["2×10m", "3×10m", "3×15m"] }
      ],
      mobility: [
        { n: "풀사이드 어깨 스트레치", c: "팔을 벽에 대고 몸을 돌리기", r: ["1×20초/쪽", "2×20초/쪽", "2×30초/쪽"] },
        { n: "흉추 회전", c: "물속에서 천천히", r: ["1×8/쪽", "2×8/쪽", "2×8/쪽"] }
      ],
      cardio: [
        { n: "자유형 100m 편안하게", c: "속도보다 호흡", r: ["50m", "100m", "200m"] },
        { n: "수중 걷기", c: "물 저항으로 걷기", r: ["10분", "15분", "20분"] }
      ],
      chest: [
        { n: "데크 벽 푸시업", c: "벽을 밀어 몸을 세우기", r: ["2×10", "3×12", "3×12"] },
        { n: "물속 팔 벌리기", c: "가슴 앞에서 옆으로", r: ["2×12", "3×12", "3×15"] }
      ]
    },

    outdoor: {
      shoulder: [
        { n: "벤치 딥스(무릎 굽힘)", c: "벤치에 손 짚고 가볍게", r: ["2×8", "3×10", "3×12"] },
        { n: "물병 사이드 레이즈", c: "걷기 전 5분", r: ["2×12", "3×12", "3×15"] }
      ],
      lat: [
        { n: "철봉 매달리기", c: "어깨를 귀에서 멀리 두고 매달리기", r: ["2×15초", "3×20초", "3×30초"] },
        { n: "철봉 풀업(밴드 보조)", c: "가슴을 봉 쪽으로", r: ["2×3", "3×5", "3×8"] }
      ],
      lowTrap: [
        { n: "맨몸 Y 레이즈", c: "벤치에 엎드려 팔을 Y자로", r: ["2×10", "3×12", "3×12"] },
        { n: "월 슬라이드", c: "벽에 등 대고 팔을 위로", r: ["2×8", "2×10", "3×10"] }
      ],
      waist: [
        { n: "빠른 걷기(존2)", c: "대화가 가능한 속도", r: ["20분", "25분", "30분"] },
        { n: "계단 오르기", c: "한 칸씩, 뛰지 않고", r: ["8분", "10분", "12분"] }
      ],
      glute: [
        { n: "언덕 걷기", c: "경사로 10~15분", r: ["10분", "12분", "15분"] },
        { n: "스플릿 스쿼트", c: "벤치 잡고, 앞 무릎 발끝 방향", r: ["2×8/쪽", "2×10/쪽", "3×10/쪽"] }
      ],
      midGlute: [
        { n: "옆으로 걷기", c: "무릎 살짝 굽히고 두 발씩", r: ["2×10/쪽", "3×12/쪽", "3×12/쪽"] },
        { n: "한발 서기", c: "좌우 30초씩 균형", r: ["2×20초/쪽", "2×30초/쪽", "3×30초/쪽"] }
      ],
      thigh: [
        { n: "계단 오르내리기", c: "한 칸씩", r: ["2×10", "3×12", "3×15"] },
        { n: "맨몸 스쿼트", c: "무릎이 발끝 방향", r: ["2×12", "3×15", "3×15"] }
      ],
      ham: [
        { n: "바닥 힙 브리지", c: "발뒤꿈치로 밀기", r: ["2×12", "3×12", "3×15"] },
        { n: "맨몸 굿모닝", c: "등을 곧게, 엉덩이만 뒤로", r: ["2×10", "3×12", "3×12"] }
      ],
      core: [
        { n: "플랭크", c: "몸통 일직선", r: ["2×20초", "2×30초", "3×40초"] },
        { n: "버드독", c: "반대 팔·다리 뻗기", r: ["2×6/쪽", "2×8/쪽", "3×8/쪽"] }
      ],
      antiRot: [
        { n: "한발 서기 + 팔 뻗기", c: "몸통이 돌아가지 않게", r: ["2×6/쪽", "2×8/쪽", "3×8/쪽"] },
        { n: "걷기 중 팔로프(밴드)", c: "나무에 밴드 고정", r: ["2×10/쪽", "2×10/쪽", "2×12/쪽"] }
      ],
      mobility: [
        { n: "고관절 스트레치", c: "한 발 앞으로 내디뎌 유지", r: ["1×20초/쪽", "2×20초/쪽", "2×30초/쪽"] },
        { n: "흉추 회전", c: "서서 팔을 크게 열기", r: ["1×8/쪽", "2×8/쪽", "2×8/쪽"] }
      ],
      cardio: [
        { n: "걷기", c: "대화 가능한 속도", r: ["20분", "25분", "30분"] },
        { n: "걷기 5분 + 가벼운 조깅 1분 × 5", c: "숨이 차면 다시 걷기", r: ["3세트", "5세트", "6세트"] }
      ],
      chest: [
        { n: "벤치 푸시업", c: "벤치에 손 짚고", r: ["2×10", "3×12", "3×12"] },
        { n: "맨몸 푸시업", c: "몸통 일직선", r: ["2×6", "3×10", "3×12"] }
      ]
    }
  };

  // 상급은 같은 종목에서 세트를 한 단계 더 얹습니다(최대 5세트).
  function advRep(rep) {
    var r = String(rep || "");
    var m;
    if ((m = /^(\d+)\s*[×x]\s*(.+)$/.exec(r))) return Math.min(5, Number(m[1]) + 1) + "×" + m[2];
    if ((m = /^(\d+)\s*분$/.exec(r))) return (Number(m[1]) + 5) + "분";
    if ((m = /^(\d+)\s*회$/.exec(r))) return (Number(m[1]) + 2) + "회";
    return r;
  }

  function pick(env, site, lvl) {
    var e = LIB[env] && LIB[env][site];
    if (!e) return null;
    var ex = lvl >= 2 ? e[e.length - 1] : e[0];
    var rep = ex.r[Math.min(lvl, 2)];
    if (lvl === 3) rep = advRep(rep);
    return { name: ex.n, cue: ex.c, rep: rep };
  }

  /* ---------- 1~5분 마이크로 루틴 ----------
     "1분부터" 시작하는 입문자를 위해 5단계를 접고, 입력한 분에 정확히 맞춥니다.
     1분=핵심 2동작 · 3분=몸풀기 1분+핵심 2종목 · 5분=가동성 1분+맨몸 2세트+호흡 1분 */
  var MICRO = {
    home: [{ n: "맨몸 스쿼트", c: "무릎은 발끝 방향" }, { n: "벽 푸시업", c: "몸을 일직선으로" }],
    gym: [{ n: "맨몸 스쿼트", c: "무릎은 발끝 방향" }, { n: "벽 푸시업", c: "몸을 일직선으로" }],
    pool: [{ n: "물속 스쿼트", c: "물 저항으로 천천히" }, { n: "데크 벽 푸시업", c: "몸을 일직선으로" }],
    outdoor: [{ n: "맨몸 스쿼트", c: "무릎은 발끝 방향" }, { n: "벤치 푸시업", c: "벤치에 손 짚고" }]
  };
  var MICRO_WARM = {
    home: { n: "제자리 걷기", d: "1분 · 팔을 크게 흔들며" },
    gym: { n: "제자리 걷기", d: "1분 · 팔을 크게 흔들며" },
    pool: { n: "물속 걷기", d: "1분 · 물 저항으로" },
    outdoor: { n: "빠른 걷기", d: "1분 · 팔을 크게 흔들며" }
  };
  var MICRO_MOB = {
    home: { n: "어깨 회전", d: "1분 · 어깨 10회 + 고관절 힌지 10회" },
    gym: { n: "어깨 회전", d: "1분 · 어깨 10회 + 고관절 힌지 10회" },
    pool: { n: "어깨 스트레치(동적)", d: "1분 · 팔을 크게 돌려" },
    outdoor: { n: "고관절 힌지", d: "1분 · 어깨 회전 10회와 함께" }
  };

  function microGroups(m, env) {
    var pair = MICRO[env] || MICRO.home;
    var warm = MICRO_WARM[env] || MICRO_WARM.home;
    var mob = MICRO_MOB[env] || MICRO_MOB.home;
    var n = 0;
    function items(rep) {
      return pair.map(function (x) { return { name: x.n, detail: rep + " · " + x.c }; });
    }
    var g = [];
    if (m <= 1) {
      g.push({ key: "main", n: ++n, title: "1분 핵심 2동작", time: "1분",
        tip: "1분은 '오늘 시작했다'가 목적입니다. 자세를 외우기보다 끝까지 해보는 데 집중하세요.",
        items: items("10회") });
      return g;
    }
    if (m === 2) {
      g.push({ key: "warmup", n: ++n, title: "몸풀기", time: "1분", items: [{ name: warm.n, detail: warm.d }] });
      g.push({ key: "main", n: ++n, title: "핵심 2동작", time: "1분", items: items("8~10회") });
      return g;
    }
    if (m === 3) {
      g.push({ key: "warmup", n: ++n, title: "몸풀기", time: "1분", items: [{ name: warm.n, detail: warm.d }] });
      g.push({ key: "main", n: ++n, title: "핵심 2종목", time: "2분",
        tip: "2분은 두 동작을 10회씩 1~2세트. 세트 사이 20초만 쉬어도 충분합니다.", items: items("10회 · 1~2세트") });
      return g;
    }
    if (m === 4) {
      g.push({ key: "mobility", n: ++n, title: "가동성", time: "1분", items: [{ name: mob.n, detail: mob.d }] });
      g.push({ key: "main", n: ++n, title: "맨몸 2동작", time: "2분", items: items("8~10회") });
      g.push({ key: "cooldown", n: ++n, title: "호흡", time: "1분", items: [{ name: "호흡 정리", detail: "1분 · 4초 들이쉬고 6초 내쉬기" }] });
      return g;
    }
    g.push({ key: "mobility", n: ++n, title: "가동성", time: "1분", items: [{ name: mob.n, detail: mob.d }] });
    g.push({ key: "main", n: ++n, title: "맨몸 2세트", time: "3분",
      tip: "두 동작을 8~10회씩 2세트. 3분이면 충분하고, 남으면 10초 더 쉬어도 됩니다.", items: items("2세트 · 8~10회") });
    g.push({ key: "cooldown", n: ++n, title: "호흡", time: "1분", items: [{ name: "호흡 정리", detail: "1분 · 4초 들이쉬고 6초 내쉬기" }] });
    return g;
  }

  /* ---------- 시간 배분 ----------
     입력한 분(minute)을 5단계에 나눠, 단계 시간 합계가 입력 시간과 정확히 같도록 만듭니다.
     1~5분은 마이크로(핵심 2동작 중심), 6~15분은 초단축(체온+동적 2분 · 핵심 1~2종목 · 쿨다운 1분). */
  function clampInt(v, a, b) { return Math.max(a, Math.min(b, Math.round(v))); }

  /* v0.8.0 — 목적별 3단계(웜업 → 본운동 → 쿨다운) 시간 배분.
     표(15/25/40/60)는 20261208_v080_트레이너코칭_풀코스플레이어_조사.md §4-3 값을 그대로 쓰고,
     표에 없는 분은 같은 비율로 계산합니다. 합계는 항상 입력 분과 정확히 같습니다. */
  var TRACK_TABLE = {
    fatloss: {
      15: { warm: 3, main: 10, strength: 5, cardio: 5, cool: 2 },
      25: { warm: 4, main: 18, strength: 10, cardio: 8, cool: 3 },
      40: { warm: 6, main: 30, strength: 16, cardio: 14, cool: 4 },
      60: { warm: 8, main: 47, strength: 26, cardio: 21, cool: 5 }
    },
    hypertrophy: {
      15: { warm: 3, main: 10, strength: 10, cardio: 0, cool: 2 },
      25: { warm: 4, main: 18, strength: 18, cardio: 0, cool: 3 },
      40: { warm: 6, main: 30, strength: 30, cardio: 0, cool: 4 },
      60: { warm: 8, main: 47, strength: 47, cardio: 0, cool: 5 }
    },
    run: {
      15: { warm: 4, main: 9, strength: 0, cardio: 9, cool: 2 },
      25: { warm: 5, main: 15, strength: 0, cardio: 15, cool: 5 },
      40: { warm: 7, main: 28, strength: 0, cardio: 28, cool: 5 },
      60: { warm: 8, main: 45, strength: 0, cardio: 45, cool: 7 }
    },
    tabata: {
      15: { warm: 4, main: 9, strength: 0, cardio: 9, cool: 2 },
      25: { warm: 5, main: 17, strength: 0, cardio: 17, cool: 3 },
      40: { warm: 6, main: 30, strength: 0, cardio: 30, cool: 4 },
      60: { warm: 7, main: 48, strength: 0, cardio: 48, cool: 5 }
    }
  };
  var TRACK_KEYS = ["fatloss", "hypertrophy", "run", "tabata"];

  function trackPlan(m, track) {
    var t = TRACK_TABLE[track] || TRACK_TABLE.hypertrophy;
    var row = t[m];
    if (!row) {
      var warm = clampInt(m * 0.15, 3, 8);
      var cool = clampInt(m * 0.10, 2, 5);
      if (track === "run") { warm = clampInt(m * 0.18, 4, 8); cool = clampInt(m * 0.12, 2, 7); }
      if (track === "tabata") { warm = clampInt(m * 0.14, 4, 7); cool = clampInt(m * 0.10, 2, 5); }
      var main = Math.max(1, m - warm - cool);
      var cardio = (track === "hypertrophy") ? 0 : Math.round(main * (track === "fatloss" ? 0.45 : 1));
      row = { warm: warm, main: main, strength: main - cardio, cardio: cardio, cool: cool };
    }
    return {
      target: m, track: track,
      warm: row.warm, mob: 0, warmSet: 0,
      main: row.main, strength: row.strength, cardio: row.cardio, cool: row.cool,
      total: row.warm + row.main + row.cool,
      short: m <= 15, micro: false
    };
  }

  function allocPlan(minutes, track) {
    var m = clampInt(minutes, 1, 90);
    if (track && TRACK_KEYS.indexOf(track) >= 0) return trackPlan(m, track);
    if (m <= 5) {
      var warmM = (m === 2 || m === 3) ? 1 : 0;
      var mobM = (m === 4 || m === 5) ? 1 : 0;
      var coolM = (m >= 4) ? 1 : 0;
      return {
        target: m, warm: warmM, mob: mobM, warmSet: 0, main: m - warmM - mobM - coolM, cool: coolM,
        total: m, short: true, micro: true
      };
    }
    var warm, mob, warmSet, cool;
    if (m <= 15) { warm = 1; mob = 1; warmSet = 0; cool = 1; }
    else if (m <= 20) { warm = 2; mob = 2; warmSet = 1; cool = 1; }
    else {
      cool = m <= 40 ? 2 : m <= 60 ? 3 : 4;
      warm = clampInt(m * 0.10, 2, 6);
      mob = clampInt(m * 0.08, 2, 6);
      warmSet = clampInt(m * 0.07, 1, 5);
    }
    var main = m - warm - mob - warmSet - cool;
    return {
      target: m,
      warm: warm, mob: mob, warmSet: warmSet, main: main, cool: cool,
      total: warm + mob + warmSet + main + cool,
      short: m <= 15, micro: false
    };
  }

  function planLabel(m) {
    var n = clampInt(m, 1, 90);
    if (n <= 5) return "마이크로";
    if (n <= 15) return "초단축";
    if (n <= 24) return "압축";
    if (n <= 40) return "표준";
    if (n <= 59) return "집중";
    return "장시간";
  }

  /* 단계 시간을 한 줄로: 마이크로는 실제 단계 이름으로 표시합니다. */
  function planBreak(p) {
    if (!p) return "";
    if (p.micro) {
      var parts = [];
      if (p.warm) parts.push("몸풀기 " + p.warm);
      if (p.mob) parts.push("가동성 " + p.mob);
      parts.push("핵심 " + p.main);
      if (p.cool) parts.push("호흡 " + p.cool);
      return parts.join(" + ") + " = " + p.total + "분";
    }
    var out = ["체온 " + p.warm, "가동성 " + p.mob];
    if (p.warmSet > 0) out.push("웜업 " + p.warmSet);
    out.push("본운동 " + p.main, "쿨다운 " + p.cool);
    return out.join(" + ") + " = " + p.total + "분";
  }

  /* 입문자 점진 증가 로드맵 — 1주 차 1~3분 → 2주 차 5분 → 3~4주 차 10~15분 */
  function roadmap() {
    return [
      { week: "1주 차", min: "1~3분", target: 3, note: "주 3회. 스쿼트 10회 + 벽 푸시업 10회로 '시작'만 목표" },
      { week: "2주 차", min: "5분", target: 5, note: "가동성 1분 + 맨몸 2세트 + 호흡 1분" },
      { week: "3~4주 차", min: "10~15분", target: 10, note: "5단계 루틴(체온·가동성·본운동·쿨다운)로 확장" }
    ];
  }

  function splitMinutes(total, n) {
    var base = Math.floor(total / n), rem = total - base * n, out = [];
    for (var i = 0; i < n; i++) out.push(base + (i < rem ? 1 : 0));
    return out;
  }

  function mainItemCount(mainMin) {
    if (mainMin <= 8) return 1;
    if (mainMin <= 14) return 2;
    if (mainMin <= 20) return 3;
    if (mainMin <= 30) return 4;
    if (mainMin <= 42) return 5;
    return 6;
  }

  // 한 세트에 휴식까지 포함해 대략 1.3~2.2분으로 보고 세트 수를 정합니다.
  function setsForMinutes(itemMin, level) {
    var lvl = LEVEL_IDX[level] == null ? 1 : LEVEL_IDX[level];
    var per = lvl === 0 ? 2.2 : lvl === 1 ? 1.7 : lvl === 3 ? 1.35 : 1.5;
    return clampInt(itemMin / per, lvl === 0 ? 1 : 2, lvl === 3 ? 6 : lvl === 2 ? 5 : 4);
  }

  function scaleRep(rep, itemMin, level) {
    var r = String(rep == null ? "" : rep);
    var m;
    if ((m = /^(\d+)\s*[×x]\s*(.+)$/.exec(r))) return setsForMinutes(itemMin, level) + "×" + m[2];
    if ((m = /^(\d+)\s*분$/.exec(r))) return Math.max(2, Math.round(itemMin)) + "분";
    if ((m = /^(\d+)\s*회$/.exec(r))) return clampInt(itemMin / 2.5, 1, 6) + "회";
    return r;
  }

  // "3분 · 팔을 크게" 처럼 맨 앞이 시간인 문구만 그 단계에 배분된 분으로 바꿉니다.
  function retime(detail, minutes) {
    return String(detail || "").replace(/^(\d+)\s*분(?=\s*(?:·|$))/, minutes + "분");
  }

  function sportLead(envs, sport, secondary) {
    if (!sport || sport === "none") return null;
    var has = function (e) { return envs.indexOf(e) >= 0; };
    if (sport === "swim" && has("pool")) {
      return secondary
        ? { site: "보조종목", name: "자유형 200m 편안하게", rep: "200m", cue: "보조 · 호흡 위주", env: "pool" }
        : { site: "종목", name: "자유형 25m", rep: "4회", cue: "1순위 · 호흡 3번에 한 번", env: "pool" };
    }
    if (sport === "run" && has("outdoor")) {
      return secondary
        ? { site: "보조종목", name: "가벼운 조깅", rep: "8분", cue: "보조 · 대화 가능 속도", env: "outdoor" }
        : { site: "종목", name: "존2 러닝", rep: "12분", cue: "1순위 · 대화 가능 속도", env: "outdoor" };
    }
    if (sport === "golf" && has("outdoor")) {
      return secondary
        ? { site: "보조종목", name: "회전 가동성", rep: "6분", cue: "보조 · 흉추·고관절", env: "outdoor" }
        : { site: "종목", name: "스윙 드릴 + 회전 가동성", rep: "8분", cue: "1순위 · 코어 고정 후 회전", env: "outdoor" };
    }
    if (sport === "weight" && has("gym")) {
      return secondary
        ? { site: "보조종목", name: "보조 근력 2동작", rep: "2×12", cue: "보조 · 가벼운 중량", env: "gym" }
        : { site: "종목", name: "메인 리프트(스쿼트 · 데드)", rep: "3×5", cue: "1순위 · RIR 2, 자세 우선", env: "gym" };
    }
    return null;
  }

  /* ---------- 오늘 조정: 컨디션 · 부위 조심 ----------
     피곤함은 세트·항목을 줄인 회복 버전, 몸이 풀렸으면 +1세트.
     부위 조심은 해당 관절을 쓰는 동작을 같은 환경에서 할 수 있는 대체 동작으로 바꿉니다. */
  function adjustSets(detail, mode) {
    var s = String(detail || "");
    var m = /^(\d+)\s*([×xX])\s*(.+)$/.exec(s);
    if (m) {
      var n = Number(m[1]);
      var nn = mode === "down" ? Math.max(1, Math.round(n * 0.7)) : Math.min(8, n + 1);
      return nn + "×" + m[3];
    }
    if (/^(\d+)\s*분/.test(s)) {
      return s.replace(/^(\d+)\s*분/, function (all, d) {
        var v = Number(d);
        return (mode === "down" ? Math.max(3, Math.round(v * 0.7)) : Math.min(90, v + 5)) + "분";
      });
    }
    if (/^(\d+)\s*회/.test(s)) {
      return s.replace(/^(\d+)\s*회/, function (all, d) {
        var v = Number(d);
        return (mode === "down" ? Math.max(1, v - 1) : v + 1) + "회";
      });
    }
    return s;
  }

  var JOINT_PAT = {
    shoulder: /레터럴|사이드 레이즈|프레스|푸시업|딥스|풀업|매달리기|Y 레이즈|자유형|풀부이/,
    knee: /스쿼트|런지|레그프레스|레그컬|스텝업|계단 오르|조깅|달리기|스플릿/,
    waist: /데드리프트|굿모닝|챕|스윙|크런치|윗몸/,
    rot: /흉추 회전/
  };
  var SAFE_ALT = {
    shoulder: {
      home: { name: "월 슬라이드", detail: "2×10 · 어깨가 아픈 범위는 피해서" },
      gym: { name: "케이블 로우(가벼운)", detail: "2×12 · 어깨를 앞으로 밀지 않기" },
      pool: { name: "보드 발차기 25m", detail: "2회 · 팔은 보드에 가볍게" },
      outdoor: { name: "월 슬라이드", detail: "2×10 · 벽에 등 대고" }
    },
    knee: {
      home: { name: "힙 브리지", detail: "2×12 · 무릎 굽힘은 짧게" },
      gym: { name: "힙쓰러스트", detail: "2×10 · 무릎은 고정" },
      pool: { name: "데크 힙 브리지", detail: "2×12 · 매트에서" },
      outdoor: { name: "바닥 힙 브리지", detail: "2×12 · 발뒤꿈치로 밀기" }
    },
    waist: {
      home: { name: "버드독", detail: "2×8/쪽 · 허리 중립 유지" },
      gym: { name: "팔로프 프레스(가벼운)", detail: "2×10/쪽 · 몸통 고정" },
      pool: { name: "데크 플랭크", detail: "2×20초 · 몸통 일직선" },
      outdoor: { name: "버드독", detail: "2×8/쪽 · 허리 중립 유지" }
    }
  };

  function safeItem(it, joints, env) {
    if (!joints || !joints.length) return it;
    var name = it.name || "";
    for (var i = 0; i < joints.length; i++) {
      var j = joints[i];
      var re = JOINT_PAT[j];
      if (re && re.test(name)) {
        var alt = (SAFE_ALT[j] && (SAFE_ALT[j][env] || SAFE_ALT[j].home)) || null;
        if (!alt) continue;
        return { name: alt.name, detail: alt.detail, reps: alt.detail.split(" · ")[0], site: it.site, env: env, safe: j };
      }
    }
    return it;
  }

  function dailyItems(envs, level, candidate, sport, max, opts) {
    opts = opts || {};
    var lvl = LEVEL_IDX[level] == null ? 1 : LEVEL_IDX[level];
    var items = [];
    var seen = {};
    var sites = candidate.priority.slice();
    var sports = Array.isArray(sport) ? sport : (sport && sport !== "none" ? [sport] : []);
    var mainSport = sports[0] || "none";

    // 1순위 종목이 지금 환경에서 할 수 있으면 본운동 맨 앞에 종목 세션을 둡니다(종목 비중 우선).
    var lead = (opts.skipLeadSport && mainSport === opts.skipLeadSport) ? null : sportLead(envs, mainSport);
    if (lead) {
      items.push(lead);
      seen[lead.site] = 1;
      seen["sport"] = 1;
    }

    envs.forEach(function (env) {
      sites.forEach(function (site) {
        if (seen[site]) return;
        var it = pick(env, site, lvl);
        if (!it) return;
        seen[site] = 1;
        items.push({ site: site, name: it.name, rep: it.rep, cue: it.cue, detail: it.rep + " · " + it.cue, env: env });
      });
    });

    // 코어·모빌리티·유산소는 항상 1개씩
    ["core", "mobility", "cardio"].forEach(function (site) {
      if (seen[site]) return;
      for (var i = 0; i < envs.length; i++) {
        var it = pick(envs[i], site, lvl);
        if (it) {
          seen[site] = 1;
          items.push({ site: site, name: it.name, rep: it.rep, cue: it.cue, detail: it.rep + " · " + it.cue, env: envs[i] });
          return;
        }
      }
    });

    // 보조 종목은 저강도 크로스트레이닝 1칸으로만 살짝 넣습니다(볼륨 분산 방지).
    if (sports.length > 1) {
      var sec = sportLead(envs, sports[1], true);
      if (sec && !seen[sec.site]) {
        seen[sec.site] = 1;
        items.push(sec);
      }
    }

    return items.slice(0, max || 5);
  }

  function buildSession(envs, level, candidate, sport, minutes, opts) {
    opts = opts || {};
    var plan = allocPlan(minutes);
    var sports = Array.isArray(sport) ? sport : (sport && sport !== "none" ? [sport] : []);
    var mainSport = sports[0] || "none";
    var lead = (opts.skipLeadSport && mainSport === opts.skipLeadSport) ? null : sportLead(envs, mainSport);
    // 오늘 세션은 1순위 종목을 할 수 있는 환경에서 진행합니다(그곳 기준으로 웜업·쿨다운도 짠다).
    var first = (lead && lead.env) || envs[0] || "home";
    var prof = { gender: opts.gender || "male", weight: opts.weight || 72 };
    var loads = opts.loads || {};

    // 1~5분은 마이크로 루틴으로: 단계 수를 줄이고 입력한 분에 정확히 맞춥니다.
    if (plan.micro) {
      var mg = microGroups(plan.target, envs[0] || "home");
      return { groups: mg, plan: plan, mainCount: 2, env: envs[0] || "home", mainItems: [], warmGroup: null };
    }

    var groups = [];
    var n = 0;

    // 1) 체온 올리기
    var warmSrc = WARMUP[first] || WARMUP.home;
    var wN = plan.short ? 1 : (plan.warm <= 3 ? 1 : Math.min(2, warmSrc.length));
    var wSplit = splitMinutes(plan.warm, wN);
    groups.push({
      key: "warmup", n: ++n, title: "체온 올리기", time: plan.warm + "분",
      items: warmSrc.slice(0, wN).map(function (x, i) {
        return { name: x.n, detail: retime(x.d, wSplit[i]) };
      })
    });

    // 2) 동적 가동성
    var mobSrc = MOBILITY[first] || MOBILITY.home;
    var mN = plan.mob <= 2 ? 1 : (plan.mob <= 4 ? 2 : Math.min(3, mobSrc.length));
    groups.push({
      key: "mobility", n: ++n, title: "동적 가동성 스트레칭", time: plan.mob + "분",
      tip: "본운동 전 30초 이상 정적 스트레칭은 힘 출력이 떨어질 수 있어, 동작을 크게 반복하는 동적으로 풀어요.",
      items: mobSrc.slice(0, mN).map(function (x) { return { name: x.n, detail: x.d }; })
    });

    // 3) 웜업 세트 — 본운동 종목이 정해진 뒤 실제 kg으로 채웁니다.
    var warmGroup = null;
    if (plan.warmSet > 0) {
      warmGroup = {
        key: "warmupSet", n: ++n, title: "웜업 세트", time: plan.warmSet + "분",
        tip: "", items: []
      };
      groups.push(warmGroup);
    }

    // 4) 본운동 — 남은 시간을 종목 수로 나눠 항목별 세트를 맞춥니다.
    var count = mainItemCount(plan.main);
    if (opts.condition === "tired") count = Math.max(1, count - 1);
    var picked = dailyItems(envs, level, candidate, sport, count, opts).slice(0, count);
    if (!picked.length) {
      picked = [{ name: "맨몸 스쿼트", rep: "2×10", cue: "무릎이 발끝 방향", detail: "2×10 · 무릎이 발끝 방향", env: first }];
    }
    var budget = splitMinutes(plan.main, picked.length);
    var mainItems = picked.map(function (it, i) {
      var rep = scaleRep(it.rep || String(it.detail || "").split(" · ")[0], budget[i], level);
      var cue = it.cue || String(it.detail || "").split(" · ").slice(1).join(" · ");
      return { name: it.name, detail: rep + (cue ? " · " + cue : ""), reps: rep, site: it.site, env: it.env };
    });
    if (opts.condition === "tired") {
      mainItems = mainItems.map(function (it) {
        return { name: it.name, detail: adjustSets(it.detail, "down"), reps: adjustSets(it.reps || "", "down"), site: it.site, env: it.env };
      });
    }
    if (opts.boost) {
      mainItems = mainItems.map(function (it) {
        return { name: it.name, detail: adjustSets(it.detail, "up"), reps: adjustSets(it.reps || "", "up"), site: it.site, env: it.env };
      });
    }
    // 종목별 권장 본 세트 무게(kg) — 사용자가 저장한 무게가 있으면 그것을 씁니다.
    mainItems.forEach(function (it) {
      it.load = (window.Weights && window.Weights.plan)
        ? window.Weights.plan(it.name, it.env, prof, level, loads[it.name])
        : null;
    });
    if (warmGroup) {
      var wItems = (window.Weights && window.Weights.sessionWarmup)
        ? window.Weights.sessionWarmup(mainItems, prof, level)
        : [];
      if (wItems.length) {
        warmGroup.items = wItems;
        warmGroup.title = "웜업 세트(실제 무게)";
        warmGroup.tip = "아래 kg 숫자를 순서대로 올린 뒤 본 세트를 시작합니다. 본운동 무게를 바꾸면 이 숫자도 바로 다시 계산됩니다.";
      } else {
        warmGroup.items = bodyWarmupSet(first);
        warmGroup.tip = "집·야외·수영장은 낮은 강도 동작 1세트로 관절과 근육을 먼저 깨웁니다.";
      }
    }
    var mainTip = plan.short
      ? "10~15분은 핵심 동작만 남긴 컴팩트 세트입니다. 세트를 늘리기보다 자세와 호흡을 먼저 지키세요."
      : plan.target >= 60
        ? "시간이 길어 종목 수를 늘렸습니다. 종목 사이 휴식은 60~90초로 두고, 마지막 5분은 가벼운 유산소로 정리해도 됩니다."
        : "";
    if (opts.condition === "tired") mainTip = "피곤한 날 버전 — 세트와 항목을 줄인 회복 루틴입니다. 10분만 해도 기록으로 남습니다.";
    if (opts.boost) mainTip = "몸이 풀린 날 버전 — 기본 세트에서 +1세트로 올렸습니다. 자세가 무너지면 원래대로 낮추세요.";
    groups.push({
      key: "main", n: ++n, title: "본운동", time: plan.main + "분",
      tip: mainTip,
      items: mainItems
    });

    // 5) 쿨다운
    var coolItems = [
      { name: "호흡 정리", detail: (plan.cool >= 2 ? "1분" : plan.cool + "분") + " · 4초 들이쉬고 6초 내쉬기" },
      { name: "정적 스트레칭", detail: (plan.cool >= 3 ? (plan.cool - 1) + "분" : "1분") + " · 허리·둔근·어깨 30초씩" }
    ].slice(0, plan.cool >= 2 ? 2 : 1);
    groups.push({
      key: "cooldown", n: ++n, title: "쿨다운", time: plan.cool + "분",
      tip: "호흡을 정리한 뒤 정적 스트레칭은 여기서 합니다(본운동 전이 아니라 후).",
      items: coolItems
    });

    return { groups: groups, plan: plan, mainCount: mainItems.length, env: first, mainItems: mainItems, warmGroup: warmGroup, profile: prof };
  }

  function stage1Main(envs, level) {
    var lvl = LEVEL_IDX[level] == null ? 1 : LEVEL_IDX[level];
    var first = envs[0];
    if (lvl === 3) {
      if (first === "pool") return "종목 세션 1 + 물속 보조 4동작 각 3회 · 통증 0 · RIR 2";
      if (first === "outdoor") return "종목 세션 1 + 보조 6패턴 각 3회 · 통증 0";
      if (first === "gym") return "6패턴 각 3회(RIR 2~3) + 보조 2동작 · 통증 0";
      return "맨몸 6패턴 각 3회 · 상급 변형 · 통증 0";
    }
    if (lvl === 0) {
      if (first === "pool") return "물속 적응 3동작(호흡 10회 · 보드 발차기 15m · 벽 니업) 각 2회 · 통증 0";
      if (first === "outdoor") return "걷기 3회 + 맨몸 4동작(의자 스쿼트 · 벽 푸시업 · 버드독 · 힙 브리지) 각 2회";
      return "맨몸 4동작(의자 스쿼트 · 벽 푸시업 · 버드독 · 힙 브리지) 각 2회 · 통증 0";
    }
    if (first === "pool") return "물속 4동작(호흡 · 발차기 · 니업 · 스쿼트) 각 2회 · 통증 0";
    if (first === "outdoor") return "걷기 3회 + 맨몸 5동작 각 2회 · 통증 0";
    if (first === "gym") return "6패턴(스쿼트·힌지·풀·푸시·캐리·코어) 각 2회 · 통증 0";
    return "맨몸 6패턴(스쿼트·힌지·푸시·풀·코어·캐리) 각 2회 · 통증 0";
  }

  function build(state, candidate, opts) {
    opts = opts || {};
    var envs = state.envs && state.envs.length ? state.envs : ["home"];
    var level = state.level || "novice";
    var lvl = LEVEL_IDX[level] == null ? 1 : LEVEL_IDX[level];
    var sports = state.sports && state.sports.length ? state.sports.slice() : (state.sport && state.sport !== "none" ? [state.sport] : []);
    // 1순위 종목을 맨 앞으로 — 본운동과 주간 배분이 1순위를 먼저 봅니다.
    var mainSport = state.sportMain || sports[0];
    if (mainSport && sports.indexOf(mainSport) > 0) {
      sports.splice(sports.indexOf(mainSport), 1);
      sports.unshift(mainSport);
    }
    // 선택한 해법(2종목 집중)이 있으면 단계 문구의 주간 배분도 그 기준으로 맞춥니다.
    var lineSports = sports;
    if (state.multiSolution === "focus2" && sports.length > 2) lineSports = sports.slice(0, 2);
    var splitLine = window.MultiSport && lineSports.length > 1
      ? window.MultiSport.splitLine(state.sessions, lineSports, lineSports[0])
      : "";

    var vol = [
      { s1: "부위 주 4~6세트 · RIR 4~5", s2: "부위 주 8~10세트 · RIR 3~4", s3: "부위 주 10~14세트 · RIR 2~3" },
      { s1: "부위 주 6~8세트 · RIR 4~5", s2: "부위 주 10~12세트 · RIR 3", s3: "부위 주 14~18세트 · RIR 2" },
      { s1: "부위 주 8~10세트 · RIR 3~4", s2: "부위 주 10~12세트 · RIR 2~3", s3: "부위 주 14~20세트 · RIR 1~2" },
      { s1: "부위 주 10~12세트 · RIR 2~3", s2: "부위 주 12~16세트 · RIR 1~2", s3: "부위 주 16~24세트 · RIR 0~1" }
    ][lvl];

    var s1Period = lvl === 0 ? "1~3주" : lvl === 2 || lvl === 3 ? "1주" : "1~2주";

    // 세션 환경을 먼저 정하고, Stage 1 문구도 같은 환경 기준으로 씁니다.
    var session = buildSession(envs, level, candidate || { priority: ["core"] }, sports, state.sessionMin, {
      condition: opts.condition || "ok",
      boost: !!opts.boost,
      gender: state.gender || "male",
      weight: state.weight || 72,
      loads: state.loads || {},
      skipLeadSport: opts.skipLeadSport || ""
    });
    if (opts.joints && opts.joints.length) {
      session.groups.forEach(function (g) {
        g.items = g.items.map(function (it) { return safeItem(it, opts.joints, session.env); });
      });
      // 교체된 동작은 무게도 다시 계산해야 하므로 본운동·웜업을 같은 기준으로 맞춥니다.
      var mg = session.groups.filter(function (g) { return g.key === "main"; })[0];
      if (mg) session.mainItems = mg.items;
      var prof = { gender: state.gender || "male", weight: state.weight || 72 };
      var loadsMap = state.loads || {};
      session.mainItems.forEach(function (it) {
        it.load = (window.Weights && window.Weights.plan)
          ? window.Weights.plan(it.name, it.env, prof, level, loadsMap[it.name])
          : null;
      });
      if (session.warmGroup) {
        var rebuilt = (window.Weights && window.Weights.sessionWarmup)
          ? window.Weights.sessionWarmup(session.mainItems, prof, level) : [];
        session.warmGroup.items = rebuilt.length ? rebuilt : bodyWarmupSet(session.env);
      }
    }
    var stageEnvs = session.env ? [session.env].concat(envs.filter(function (e) { return e !== session.env; })) : envs;

    var stages = [
      {
        n: "Stage 1",
        period: s1Period,
        title: lvl === 0 ? "무통 적응 (가장 가볍게)" : "RBE 무통 적응",
        main: stage1Main(stageEnvs, level),
        volume: vol.s1,
        unlock: lvl === 0 ? "세션 5/6 + 통증 0 + 2주 유지" : "세션 5/6 + 통증 0",
        state: "active",
        progress: "오늘 1회차 · 세션 0/6",
        locked: null
      },
      {
        n: "Stage 2",
        period: "3~6주",
        title: "기본 볼륨 (80:20)",
        main: "주 " + Math.min(4, Math.max(2, state.sessions)) + "세션 + 걷기 3회" + (splitLine ? " · " + splitLine : ""),
        volume: vol.s2,
        unlock: "16세션 중 12회(75%) + 통증 없음",
        state: "locked",
        progress: "",
        locked: "Stage 1 세션 0/6 · 통증 0회"
      },
      {
        n: "Stage 3",
        period: "7~12주",
        title: "우선 부위 집중",
        main: "우선 부위 " + (candidate ? candidate.priority.map(function (s) {
          return ({ shoulder: "어깨", lat: "등", lowTrap: "상부 등", waist: "허리", glute: "둔근", midGlute: "중둔근", thigh: "허벅지", ham: "햄스트링", core: "코어", antiRot: "체간", mobility: "가동성", cardio: "유산소", chest: "가슴" })[s] || s;
        }).join("·") : "우선 부위") + " 집중",
        volume: vol.s3 + " · 4~6주마다 디로드",
        unlock: "12주 재측정 + 측정 오차를 넘는 변화 1개",
        state: "locked",
        progress: "",
        locked: ""
      }
    ];
    /* 실제 기록으로 Stage 진행도·칭호 계산 (하드코딩 제거) */
    var lg = state.log || {};
    var done = Math.max(0, Number(lg.sessions || 0));
    var pain7 = Math.max(0, Number(lg.painDays7 || 0));
    var s1done = done >= 6 && pain7 === 0;
    var s2done = Math.max(0, done - 6);
    var s2ok = s2done >= 12;
    stages[0].state = s1done ? "done" : "active";
    stages[0].progress = "세션 " + Math.min(done, 6) + "/6" + (pain7 ? " · 최근 7일 통증 " + pain7 + "일" : " · 통증 0회");
    stages[0].locked = null;
    stages[1].state = s1done ? "active" : "locked";
    stages[1].progress = s1done ? "Stage 2 완료 " + Math.min(s2done, 16) + "/16" : "";
    stages[1].locked = s1done ? null : "Stage 1 세션 " + Math.min(done, 6) + "/6 · 통증 0회";
    stages[2].state = s2ok ? "active" : "locked";
    stages[2].progress = s2ok ? "Stage 3 진행 중" : "";
    stages[2].locked = s2ok ? null : "Stage 2 완료 " + Math.min(s2done, 16) + "/16";

    var streak = Math.max(0, Number(lg.streak || 0));
    var totalV = Math.max(0, Number(lg.totalVolume || 0));
    var inc = Math.max(0, Number(lg.increases || 0));
    function kgTxt(v) { return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ","); }

    var envShort = envs.map(function (e) { return ENV_LABEL[e]; }).join(" + ");

    // DUP(고중량일 · 저중량 고반복일 교차) — 상급 또는 균형 발달(B)에서 켤 수 있습니다.
    var dup = null;
    if (opts.dup) {
      var days = ["월", "화", "수", "목", "금"].slice(0, Math.max(3, Math.min(5, state.sessions || 3)));
      var rows = days.map(function (d, i) {
        var heavy = i % 2 === 0;
        return {
          day: d, heavy: heavy,
          label: heavy ? "고중량" : "저중량 고반복",
          rep: heavy ? "주 동작 4×4~6 · RIR 1~2" : "같은 동작 3×12~15 · RIR 2~3",
          rest: heavy ? "세트 사이 2~3분" : "세트 사이 60~90초"
        };
      });
      dup = {
        enabled: true,
        rows: rows,
        note: "같은 주에 무거운 날과 가벼운 날을 번갈아 둡니다. 주 동작은 그대로 두고 중량·반복만 바꾸므로 자세를 새로 배우지 않아도 됩니다.",
        caution: "고중량일 다음 날은 같은 부위를 다시 하지 않습니다. 수면이 부족하거나 통증이 있으면 그날은 저중량일로 바꾸세요."
      };
    }

    return {
      dup: dup,
      condition: opts.condition || "ok",
      joints: (opts.joints || []).slice(),
      boost: !!opts.boost,
      envLabel: envShort,
      levelLabel: LEVEL_LABEL[level],
      plan: session.plan,
      planLabel: planLabel(session.plan.target),
      totalMin: session.plan.total,
      mainCount: session.mainCount,
      sports: sports,
      note: lvl === 0
        ? "입문자는 한 번에 한 단계만 올라갑니다. 통증 0이 2주 유지될 때만 다음 단계가 열립니다."
        : "미달은 벌이 아니라 조정입니다. 2주 연속 미완료면 볼륨을 20% 줄여 다시 설계합니다.",
      stages: stages,
      daily: session.groups,
      titles: [
        { name: "첫 스캔 완료", cond: "5각도 스캔 1회", earned: !!state.scanDone },
        { name: "프로필 완성", cond: "성별·키·체중·주종목 저장", earned: !!state.profileDone },
        { name: "첫 퀘스트 클리어", cond: "일일 퀘스트 1개 완료", earned: !!state.questDone },
        { name: "3일 연속 기록", cond: "휴식일 '쉼' 체크도 인정", earned: streak >= 3, progress: Math.min(streak, 3) + "/3일" },
        { name: "5세션 달성", cond: "운동 세션 5회 저장", earned: done >= 5, progress: Math.min(done, 5) + "/5회" },
        { name: "볼륨 10,000kg", cond: "세트 기록 누적 볼륨(무게×횟수)", earned: totalV >= 10000, progress: kgTxt(Math.min(totalV, 10000)) + "/10,000kg" },
        { name: "2-for-2 증량", cond: "2세션 연속 목표 +2회 → 증량 적용", earned: inc >= 1, progress: Math.min(inc, 1) + "/1회" }
      ]
    };
  }

  /** v0.8.0 플레이어용 — 분할·회복일과 무관하게 '선택한 방식'의 동작 목록을 만듭니다.
      (휴식일 축소 루틴이 아니라, 사용자가 오늘 고른 세션을 주행해야 하기 때문입니다.) */
  function playerPlan(state, opts) {
    opts = opts || {};
    state = state || {};
    var env = opts.env || (state.envs && state.envs[0]) || "home";
    var level = opts.level || state.level || "novice";
    var sports = state.sports && state.sports.length ? state.sports.slice() : [];
    var candidate = opts.candidate || { priority: ["thigh", "chest", "lat", "glute", "waist", "core"] };
    var s = buildSession([env], level, candidate, sports, state.sessionMin || opts.minutes || 25, {
      condition: "ok",
      gender: state.gender || "male",
      weight: state.weight || 72,
      loads: state.loads || {}
    });
    return { groups: s.groups, env: s.env, mainItems: s.mainItems, warmGroup: s.warmGroup };
  }

  window.Quests = {
    build: build,
    playerPlan: playerPlan,
    plan: allocPlan,
    planTracks: TRACK_KEYS,
    trackPlan: trackPlan,
    planLabel: planLabel,
    planBreak: planBreak,
    roadmap: roadmap,
    microGroups: microGroups,
    ENV_LABEL: ENV_LABEL,
    LEVEL_LABEL: LEVEL_LABEL
  };
})();
