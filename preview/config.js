/* ============================================================
   체형스캔 BETA — 설정 파일
   여기만 고치면 피드백 수집처·엔진 주소를 바꿀 수 있습니다.
   ============================================================ */
/* 버전은 constants.js 한 곳에서만 정합니다(승격 스크립트가 CHANNEL 만 beta 로 바꿈). */
var _C = window.BS_CONST || {};
window.APP_CONFIG = {
  preview: true,          // preview/ 검증용 — 운영 루트와 저장소 분리
  versionLabel: _C.VERSION_LABEL || "v0.8.3 미리보기",
  appName: "체형스캔 BETA",
  version: _C.VERSION_FULL || "0.8.3-preview",
  builtAt: "2026-12-09",

  // 마스터님께 후기를 받을 곳 (비워두면 [복사]·[카톡 공유]만 동작)
  feedback: {
    // Google Apps Script 웹앱 / Zapier / Make / Formspree 등 POST를 받는 URL
    webhookUrl: "",
    // Google Form 자동 수거 (v0.1.9 연결됨)
    // 설문지: 체형스캔 베타 후기 수거 (v0.1.9) · kjh93125@naver.com Drive
    googleForm: {
      actionUrl: "https://docs.google.com/forms/d/e/1FAIpQLSfZu7MaJKZb05Pjcah0KFjYmAkKD2nzLYdCqvxv_HICxJ2tFg/formResponse",
      fields: {
        rating: "entry.468881179",     // 만족도 (1~5)
        liked: "entry.855033861",      // 좋았던 점
        pain: "entry.401451868",       // 불편했던 점
        wouldUse: "entry.2052012306",  // 쓸 의향
        name: "entry.1178551645",      // 이름 (선택)
        contact: "entry.335392500",    // 연락처 (선택)
        meta: "entry.1958859248"       // 리포트 전문
      }
    },
    // 카톡 공유 후 안내 문구
    note: "[바로 보내기]는 마스터님 후기함으로 자동 접수됩니다. 복사·카톡으로 보내도 됩니다."
  },

  analysis: {
    // @mediapipe/tasks-vision (Apache-2.0) — 앞에서부터 시도, 실패하면 다음 CDN
    tasksVision: [
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20",
      "https://unpkg.com/@mediapipe/tasks-vision@0.10.20"
    ],
    modelUrl: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
    maxFrames: 32,          // 영상에서 뽑을 최대 프레임 수
    frameMaxWidth: 1080,    // 분석용 프레임 가로 상한 — 0.9.2: 720 → 1080(픽셀당 오차 1/1.5)
    frameMaxHeight: 1920,   // 세로 영상 세로 상한(가로 상한과 같은 배율)
    requirePortrait: true,  // 세로 촬영 강제 — 실시간 코치가 가로 화면 촬영을 통과시키지 않습니다
    subpixel: { lo: 0.2, hi: 0.8 },  // 마스크 경계 가중 구간(0.5 하드 임계 대신) — 서브픽셀 폭
    edgeMarginPx: 1.0,      // 마스크가 화면 경계 이 거리 안에 닿으면 프레이밍 실패(상·하·좌·우)
    medianMaxFrames: 6,     // 각도별 중앙값 계측에 쓰는 최대 프레임 수
    engineReuseLimit: 1,    // 스캔 1회당 엔진 재생성 — 연속 스캔 시 GPU 컨텍스트 사망 방지
    maxVideoSeconds: 60,
    stallMs: 20000,         // 진행 표시가 이 시간 동안 멈추면 '응답 없음' 안내 + 취소
    timeoutMs: 120000,      // 분석 전체 상한 — 넘으면 자동 취소
    gateDeg: 12,            // 목표 각도와의 허용 오차
    minCoreVis: 0.6,        // 핵심 관절 최소 가시성
    targets: [
      { key: "front", label: "정면 0°", deg: 0 },
      { key: "left45", label: "좌 45°", deg: 45 },
      { key: "left90", label: "측면 90°", deg: 90 },
      { key: "back", label: "후면 180°", deg: 180 },
      { key: "right45", label: "우 45°", deg: 315 }
    ]
  },

  // 12주 현실 상한 (비율 기준) — 표시 상한을 넘는 값은 코드에서 막습니다.
  caps: {
    waist: 0.030,     // 허리 폭 −3%
    shoulder: 0.005,  // 어깨 폭 +0.5%
    hip: 0.013        // 엉덩이 폭 +1.3%
  }
};
