/* ============================================================
   체형스캔 BETA — 설정 파일
   여기만 고치면 피드백 수집처·엔진 주소를 바꿀 수 있습니다.
   ============================================================ */
window.APP_CONFIG = {
  appName: "체형스캔 BETA",
  version: "0.1.0-beta",
  builtAt: "2026-12-07",

  // 마스터님께 후기를 받을 곳 (비워두면 [복사]·[카톡 공유]만 동작)
  feedback: {
    // Google Apps Script 웹앱 / Zapier / Make / Formspree 등 POST를 받는 URL
    webhookUrl: "",
    // Google Form으로 받고 싶을 때 (action URL + 각 문항 entry ID)
    googleForm: {
      actionUrl: "",
      fields: {
        rating: "",
        liked: "",
        pain: "",
        wouldUse: "",
        name: "",
        contact: "",
        meta: ""
      }
    },
    // 카톡 공유 후 안내 문구
    note: "복사한 뒤 카톡에 붙여넣어 마스터님께 보내 주세요."
  },

  analysis: {
    // @mediapipe/tasks-vision (Apache-2.0) — 앞에서부터 시도, 실패하면 다음 CDN
    tasksVision: [
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.20",
      "https://unpkg.com/@mediapipe/tasks-vision@0.10.20"
    ],
    modelUrl: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
    maxFrames: 32,          // 영상에서 뽑을 최대 프레임 수
    frameMaxWidth: 720,     // 분석용 프레임 가로 상한
    maxVideoSeconds: 60,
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
