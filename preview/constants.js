// @ts-check
/* ============================================================
   체형스캔 공용 상수 — v0.9.2 (단일 원천 · W1/W2)
   ------------------------------------------------------------
   이 파일 하나만 고치면 앱 버전·저장 키 이름·보정 파라미터 이름이
   모든 모듈에 같이 반영됩니다. 숫자나 이름을 다른 파일에 다시 적지 마세요.

   · VERSION      앱 버전(운영 승격 시에도 그대로 쓰는 값)
   · CHANNEL      "preview" | "beta" — 승격 스크립트가 beta 로 바꿉니다
   · KEYS         localStorage 키 21개(이름 → 실제 키)
   · PARAMS       2D(avatar.js)·3D(body3d.js)·보정(v060.js)이 함께 쓰는 이름
   ============================================================ */
(function () {
  "use strict";

  /**
   * @typedef {Object} TunePart
   * @property {string} key   저장 키(tune.pct[key])
   * @property {string} label 화면 이름
   * @property {string} hint  짧은 설명
   */

  /**
   * @typedef {Object} BSConst
   * @property {string} VERSION
   * @property {string} CHANNEL
   * @property {string} VERSION_FULL
   * @property {string} VERSION_LABEL
   * @property {number} SCHEMA_VERSION
   * @property {number} ONBOARD_VERSION
   * @property {number} LOG_VERSION
   * @property {number} PROGRESS_VERSION
   * @property {Object<string, string>} KEYS
   * @property {{CORE: string[], CORRECTION: string[], TUNE_PARTS: TunePart[]}} PARAMS
   * @property {{maxFrames: number, frameMaxWidth: number, maxVideoSeconds: number}} LIMITS
   */

  /** 앱 버전 — 이 값 하나만 고칩니다. */
  var VERSION = "0.9.2";
  /** 배포 채널 — preview 폴더는 preview, 운영 승격본은 beta. */
  var CHANNEL = "preview";

  /** @type {Object<string, string>} */
  var KEYS = {
    ONBOARD: "fitplace.bodyscan.onboard.v2",
    PROGRESS: "fitplace.bodyscan.beta.v1",
    LOG: "fitplace.bodyscan.log.v2",
    LOADS: "fitplace.bodyscan.loads.v1",
    ENDURANCE: "fitplace.bodyscan.endurance.v1",
    BAR: "fitplace.bodyscan.bar",
    TUNE: "fitplace.bodyscan.tune.v1",
    SCANS: "fitplace.bodyscan.scans.v1",
    GEAR: "fitplace.bodyscan.gear.v1",
    INJURY: "fitplace.bodyscan.injury.v1",
    SUPERSET: "fitplace.bodyscan.superset.v1",
    ROUTINES: "fitplace.bodyscan.routines.v1",
    SWAPS: "fitplace.bodyscan.swaps.v1",
    PAINHOLD: "fitplace.bodyscan.painhold.v1",
    MUSCLE: "fitplace.bodyscan.body3d.muscle",
    RESTORED: "fitplace.bodyscan.restored",
    BACKUP_AT: "fitplace.bodyscan.backup.at",
    /* v0.8.0 — 30초 온보딩 · 주행 기록 · 기초체력 측정 · 화면 설정 */
    QUICK: "fitplace.bodyscan.quick.v1",
    PLAYER: "fitplace.bodyscan.player.v1",
    BASELINE: "fitplace.bodyscan.baseline.v1",
    UI: "fitplace.bodyscan.ui.v1"
  };

  /** @type {TunePart[]} 수동 보정 6부위 — 화면·저장·3D가 같은 목록을 씁니다. */
  var TUNE_PARTS = [
    { key: "shoulder", label: "어깨", hint: "어깨너비" },
    { key: "chest", label: "가슴", hint: "가슴둘레" },
    { key: "waist", label: "허리", hint: "허리둘레" },
    { key: "hip", label: "골반", hint: "힙둘레" },
    { key: "thigh", label: "허벅지", hint: "허벅지둘레" },
    { key: "calf", label: "종아리", hint: "종아리둘레" }
  ];

  /** @type {BSConst} */
  var BS_CONST = {
    VERSION: VERSION,
    CHANNEL: CHANNEL,
    VERSION_FULL: VERSION + "-" + CHANNEL,
    VERSION_LABEL: "v" + VERSION + (CHANNEL === "preview" ? " 미리보기" : " 베타"),
    SCHEMA_VERSION: 3,
    ONBOARD_VERSION: 2,
    LOG_VERSION: 2,
    PROGRESS_VERSION: 1,
    KEYS: KEYS,
    /* 2D 아바타 · 3D 마네킹 · 보정 모듈이 **같은 이름**으로 주고받는 파라미터.
       CORE 는 비율(0~1), CORRECTION 은 배율(1.0 = 보정 없음)입니다. */
    PARAMS: {
      CORE: ["shoulderFrac", "waistFrac", "hipFrac", "legRatio", "cva", "bmi", "muscle"],
      CORRECTION: ["chestF", "thighF", "calfF"],
      TUNE_PARTS: TUNE_PARTS
    },
    LIMITS: { maxFrames: 32, frameMaxWidth: 720, maxVideoSeconds: 60 }
  };

  window.BS_CONST = BS_CONST;
})();
