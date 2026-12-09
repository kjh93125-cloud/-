/* ============================================================
   3D 동작 가이드 — v0.9.1 (anim3d.js)
   · 30개 동작 원형(archetype) + 정지 자세 13종을 관절 각도 키프레임으로 재생합니다.
   · v0.9.1 모캡 클립 재생 — 푸시업은 실제 사람 영상에서 뽑은 클립
     (assets/mocap/pushup.json · 99키 · 30Hz · 2600ms)을 그대로 재생합니다.
     클립을 못 받으면(404·파싱 실패·4초 타임아웃) 절차적 키로 자동 폴백하고 콘솔에 1줄 남깁니다.
     다른 동작은 파일만 갈아 끼우면 됩니다(MOCAP 표 · README 「모캡 클립」 절).
   · v0.8.3 자연스러움 4장치 — 키프레임 값(문헌 각도)은 그대로 두고 "지나는 방법"만 바꿉니다.
       ① C1 보간(3차 Hermite) — 키마다 속도가 0 이 되어 멈추던 것을 이어서 흐르게.
       ② 겹침동작 — 근위부(골반) → 원위부(전완·머리) 40~110ms 위상 지연.
       ③ 정착 — 멈추는 지점에서 1~3° 넘었다가 감쇠(관성).
       ④ 호흡·체중 이동 — 판정 대상 관절각이 아닌 축에만.
   · v0.8.1 리깅 결함 4가지를 고쳤습니다.
       ① 지면 접지 솔버 — 매 프레임 몸에서 가장 낮은 점(캡슐 끝−반지름)을 재서
          그 점이 y=0에 닿도록 body 를 내립니다. 동작마다 손으로 넣던 rootY 제거.
       ② 발목 솔버 — 정강이의 월드 회전을 읽어 발의 월드 자세를 역보정합니다.
          foot 값은 "평평한 발에서 발끝을 내린 각(°)": + 는 발끝 내림(발바닥굴곡),
          − 는 발끝 들림(배측굴곡). 0 이면 발바닥이 지면과 평행.
       ③ 고관절 회전 — hip = [굴곡, 벌림, 외회전] 3값. 외회전으로 발끝·무릎 방향이
          같이 돌아가 "무릎이 발끝 방향" 추적이 표현됩니다.
       ④ 다중 키프레임 + 구간 이징 — 하강 감속·정지·상승 가속으로 기계적 왕복 제거.
   · 각도 근거: _qa/v082/29원형_관절각_대조표.md (문헌 출처·코드 값 1:1 대조)
   · 틀린 채로 움직이는 애니메이션을 남기지 않습니다. 리깅으로 정확히 표현할 수
     없는 동작은 acc:'still'(정확한 정지 1컷) 또는 acc:'none'(3D 없이 설명만)입니다.
   · WebGL 실패 시 호출측이 2컷 SVG(exercise-figs.js) 또는 설명으로 대체합니다.

   ※ 자산 메모: three.js 기본 도형(캡슐·구·상자)으로 코드에서 조립한 리그입니다.
   ※ 좌표계: y 위, +z 앞. 사람은 +z 쪽을 바라봅니다.
     thigh.rotation.x = −(굴곡) 이면 무릎이 앞으로, shin.rotation.x = +(무릎 굽힘) 이면
     발뒤꿈치가 뒤로 갑니다. 몸통 앞숙임은 pelvis/abdomen/chest 의 +rotation.x 입니다.
   ============================================================ */
import * as THREE from "./vendor/three.module.js";

const D2R = Math.PI / 180;

/* ---------------------------------------------------------------- 자세 기본값
   배열 값은 모두 [앞으로 들기, 옆으로 벌리기, 회전] 3값입니다(2값도 허용). */
function pose(o) {
  const p = Object.assign({
    root: 0,      // 몸 전체 기울임(°): −=등 대고 눕기, +=엎드리기
    roll: 0,      // 몸 전체 옆으로 눕기(°) — 사이드 플랭크
    yaw: 0,       // 보는 방향 보정(°)
    lift: 0,      // 지면 접지 뒤 추가로 띄우기(m) — 점프
    pelvis: 0,    // 골반 앞숙임(°)
    lean: 0,      // 몸통 앞숙임(°) — pelvis·abdomen·chest 에 나눠 넣습니다
    abdomen: null, chest: null,   // 직접 지정하면 lean 보다 우선
    head: 0,      // 목 앞숙임(°)
    hipL: [0, 3, 0], hipR: [0, 3, 0],
    kneeL: 0, kneeR: 0,
    footL: 0, footR: 0,           // 0=발바닥 평행, +=발끝 내림
    shL: [0, 7, 0], shR: [0, 7, 0],
    elbowL: 0, elbowR: 0,
    eq: null,     // 기구: 'seat' | 'step' | 'kb' | 'bar'
    rootZ: 0      // v0.9.1 — 골반 수평 이동(m). 모캡 클립 전용, 0이면 기존과 완전히 동일
  }, o || {});
  ["hipL", "hipR", "shL", "shR"].forEach(function (k) {
    const a = p[k] || [0, 0, 0];
    p[k] = [a[0] || 0, a[1] || 0, a[2] || 0];
  });
  return p;
}

/* 팔을 몸 옆에 늘어뜨린 자세 — 몸통이 숙은 만큼 어깨를 펴서 팔이 수직으로 떨어집니다. */
function hang(lean, ab) {
  return [Math.max(0, lean), ab == null ? 8 : ab, 0];
}

/* ---------------------------------------------------------------- 키프레임
   keys: [{t: 0~1, p: pose, ease: 'io'|'dec'|'acc'|'lin'}] — t 순서대로.
   ease 는 "이 키에 도착할 때까지"의 가속입니다.
     dec = 도착하며 느려짐(하강 끝), acc = 도착하며 빨라짐(상승), io = 부드럽게. */
function kf(keys) { return keys; }

/* view: 기본 카메라 방위각(°). 20=앞 3/4, 205=뒤 3/4, 90=옆 */
/* 동작별 tempo(1회 시간, ms) — v0.8.3. v0.8.2 는 전 원형이 2000ms 고정이라
   러닝이 분당 60걸음(실제 160~180), 힌지가 30회/분(실제 12~15회)으로 어긋났습니다.
   근거: 러닝·걷기·사이클 카덴스(160~180걸음/분·100~120걸음/분·70rpm) ·
     힌지 3~5초/회 · 스쿼트 20~30회/분 · 푸시업 1.8s·데드리프트 3.2s·런지 3.2s(ara3dgen 클립 길이) ·
     케틀벨 스윙 2~2.4초/회.
   키의 t 는 "하강/정지/상승 비율"이라 cycle 만 바꾸면 그 비율대로 함께 늘어납니다.
   예) 스쿼트 3600ms → 하강 1,584 · 정지 360 · 상승 1,440 · 여유 216ms. */
const POSES = {

  /* ---------- 하체 ---------- */
  /* 앉았다 일어서기 — 발 어깨너비·발끝 15° 외회전, 무릎은 발끝 방향.
     바닥: 고관절(대퇴–몸통) 120°, 무릎 110°, 발목 배측굴곡 18°, 몸통 28°. */
  squat: {
    ko: "스쿼트", acc: "anim", cycle: 3600, view: 20, eq: null, muscle: ["quads", "glutes"],
    keys: kf([
      { t: 0, p: pose({ lean: 5, hipL: [6, 9, 8], hipR: [6, 9, 8], kneeL: 8, kneeR: 8, shL: hang(5), shR: hang(5), elbowL: 6, elbowR: 6 }) },
      { t: 0.44, ease: "dec", p: pose({ lean: 32, hipL: [90, 16, 12], hipR: [90, 16, 12], kneeL: 113, kneeR: 113, shL: [86, 14], shR: [86, 14], elbowL: 12, elbowR: 12 }) },
      { t: 0.54, ease: "io", p: pose({ lean: 32, hipL: [90, 16, 12], hipR: [90, 16, 12], kneeL: 113, kneeR: 113, shL: [86, 14], shR: [86, 14], elbowL: 12, elbowR: 12 }) },
      { t: 0.94, ease: "acc", p: pose({ lean: 5, hipL: [6, 9, 8], hipR: [6, 9, 8], kneeL: 8, kneeR: 8, shL: hang(5), shR: hang(5), elbowL: 6, elbowR: 6 }) },
      { t: 1, p: pose({ lean: 5, hipL: [6, 9, 8], hipR: [6, 9, 8], kneeL: 8, kneeR: 8, shL: hang(5), shR: hang(5), elbowL: 6, elbowR: 6 }) }
    ])
  },

  /* 엉덩이 접으며 숙이기(RDL) — 무릎 28°, 몸통 60°, 등 중립, 팔은 수직.
     문헌: 몸통 60~66°, 무릎 15~33°, 고관절(대퇴–몸통) 80° */
  hinge: {
    ko: "힌지(RDL)", acc: "anim", cycle: 4000, view: 20, eq: null, muscle: ["hamstrings", "glutes", "back"],
    keys: kf([
      { t: 0, p: pose({ lean: 4, hipL: [5, 7], hipR: [5, 7], kneeL: 8, kneeR: 8, shL: hang(4), shR: hang(4) }) },
      { t: 0.46, ease: "dec", p: pose({ lean: 64, pelvis: 12, abdomen: 26, chest: 26, hipL: [45, 8], hipR: [45, 8], kneeL: 43, kneeR: 43, shL: hang(58, 10), shR: hang(58, 10), head: -8 }) },
      { t: 0.56, ease: "io", p: pose({ lean: 64, pelvis: 12, abdomen: 26, chest: 26, hipL: [45, 8], hipR: [45, 8], kneeL: 43, kneeR: 43, shL: hang(58, 10), shR: hang(58, 10), head: -8 }) },
      { t: 0.95, ease: "acc", p: pose({ lean: 4, hipL: [5, 7], hipR: [5, 7], kneeL: 8, kneeR: 8, shL: hang(4), shR: hang(4) }) }
    ])
  },

  /* 런지 — 앞무릎 90°, 뒷무릎 바닥 5cm, 상체 세움.
     앞: 고관절 80·무릎 88·발목 8° / 뒤: 고관절 −22·무릎 86·발끝 45° */
  lunge: {
    ko: "런지", acc: "anim", cycle: 3800, view: 20, eq: null, muscle: ["quads", "glutes"],
    keys: kf([
      { t: 0, p: pose({ hipL: [8, 5], hipR: [8, 5], kneeL: 10, kneeR: 10, shL: hang(6), shR: hang(6) }) },
      { t: 0.42, ease: "dec", p: pose({ lean: 8, hipL: [88, 6, 4], hipR: [-22, 4], kneeL: 96, kneeR: 86, footR: 45, shL: hang(8, 6), shR: hang(8, 6) }) },
      { t: 0.54, ease: "io", p: pose({ lean: 8, hipL: [88, 6, 4], hipR: [-22, 4], kneeL: 96, kneeR: 86, footR: 45, shL: hang(8, 6), shR: hang(8, 6) }) },
      { t: 0.95, ease: "acc", p: pose({ hipL: [8, 5], hipR: [8, 5], kneeL: 10, kneeR: 10, shL: hang(6), shR: hang(6) }) }
    ])
  },

  /* 계단 오르기 — 낮은 상자(30cm)에 한 발, 무릎 90°까지 들어 올려 딛고 올라섭니다. */
  stepup: {
    ko: "스텝업", acc: "still", view: 60, eq: "step", muscle: ["quads", "glutes"],
    keys: kf([
      { t: 0, p: pose({ lean: 10, hipL: [83, 7], hipR: [6, 6], kneeL: 100, kneeR: 10, footL: -10, shL: [26, 12], shR: [10, 8], head: -6 }) },
      { t: 1, p: pose({ lean: 10, hipL: [83, 7], hipR: [6, 6], kneeL: 100, kneeR: 10, footL: -10, shL: [26, 12], shR: [10, 8], head: -6 }) }
    ])
  },

  /* 카프 레이즈 — 무릎 편 채 발끝으로 서기. 발목 발바닥굴곡 0→32°.
     문헌: 발뒤꿈치 들기 시 발목 가동범위 35~43°, 최대 발바닥굴곡 30° 내외. */
  calfraise: {
    ko: "카프 레이즈", acc: "anim", cycle: 2200, view: 20, eq: null, muscle: ["calves"],
    keys: kf([
      { t: 0, p: pose({ hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 0, footR: 0, shL: hang(2), shR: hang(2) }) },
      { t: 0.38, ease: "dec", p: pose({ hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 32, footR: 32, shL: hang(2), shR: hang(2), lift: 0.005 }) },
      { t: 0.52, ease: "io", p: pose({ hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 32, footR: 32, shL: hang(2), shR: hang(2) }) },
      { t: 0.9, ease: "acc", p: pose({ hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 0, footR: 0, shL: hang(2), shR: hang(2) }) },
      { t: 1, p: pose({ hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 0, footR: 0, shL: hang(2), shR: hang(2) }) }
    ])
  },

  /* 앉아 무릎 펴기(레그 익스텐션) — 의자에 앉아 고관절 90°, 무릎 90°→5°. */
  legext: {
    ko: "레그 익스텐션", acc: "anim", cycle: 2600, view: 90, eq: "seat", muscle: ["quads"],
    keys: kf([
      { t: 0, p: pose({ lean: 4, hipL: [88, 6], hipR: [88, 6], kneeL: 88, kneeR: 88, shL: [16, 22], shR: [16, 22], elbowL: 20, elbowR: 20 }) },
      { t: 0.4, ease: "dec", p: pose({ lean: 4, hipL: [88, 6], hipR: [88, 6], kneeL: 6, kneeR: 6, footL: -10, footR: -10, shL: [16, 22], shR: [16, 22], elbowL: 20, elbowR: 20 }) },
      { t: 0.55, ease: "io", p: pose({ lean: 4, hipL: [88, 6], hipR: [88, 6], kneeL: 6, kneeR: 6, footL: -10, footR: -10, shL: [16, 22], shR: [16, 22], elbowL: 20, elbowR: 20 }) },
      { t: 0.92, ease: "acc", p: pose({ lean: 4, hipL: [88, 6], hipR: [88, 6], kneeL: 88, kneeR: 88, shL: [16, 22], shR: [16, 22], elbowL: 20, elbowR: 20 }) }
    ])
  },

  /* 앉아 다리 밀기(레그 프레스) — 등받이에 기대 고관절 100°, 무릎 100°→10°.
     문헌: 무릎 90° 이상 접지 말 것, 끝에서 잠그지 말 것(15° 남김). */
  legpress: {
    ko: "레그 프레스", acc: "anim", cycle: 2800, view: 90, eq: "seat", muscle: ["quads", "glutes"],
    keys: kf([
      { t: 0, p: pose({ root: -24, lean: 6, hipL: [104, 10], hipR: [104, 10], kneeL: 100, kneeR: 100, shL: [14, 24], shR: [14, 24], elbowL: 26, elbowR: 26, head: 12 }) },
      { t: 0.42, ease: "dec", p: pose({ root: -24, lean: 6, hipL: [98, 10], hipR: [98, 10], kneeL: 18, kneeR: 18, footL: -18, footR: -18, shL: [14, 24], shR: [14, 24], elbowL: 26, elbowR: 26, head: 12 }) },
      { t: 0.56, ease: "io", p: pose({ root: -24, lean: 6, hipL: [98, 10], hipR: [98, 10], kneeL: 18, kneeR: 18, footL: -18, footR: -18, shL: [14, 24], shR: [14, 24], elbowL: 26, elbowR: 26, head: 12 }) },
      { t: 0.92, ease: "acc", p: pose({ root: -24, lean: 6, hipL: [104, 10], hipR: [104, 10], kneeL: 100, kneeR: 100, shL: [14, 24], shR: [14, 24], elbowL: 26, elbowR: 26, head: 12 }) }
    ])
  },

  /* 엎드려 무릎 굽히기(레그 컬) — 엎드려 무릎 10°→105°, 골반은 바닥에. */
  legcurl: {
    ko: "레그 컬", acc: "anim", cycle: 2600, view: 90, eq: null, muscle: ["hamstrings"],
    keys: kf([
      { t: 0, p: pose({ root: 84, yaw: 90, hipL: [-6, 6], hipR: [-6, 6], kneeL: 10, kneeR: 10, shL: [150, 16], shR: [150, 16], elbowL: 96, elbowR: 96, head: -34 }) },
      { t: 0.4, ease: "dec", p: pose({ root: 84, yaw: 90, hipL: [-6, 6], hipR: [-6, 6], kneeL: 105, kneeR: 105, shL: [150, 16], shR: [150, 16], elbowL: 96, elbowR: 96, head: -34 }) },
      { t: 0.54, ease: "io", p: pose({ root: 84, yaw: 90, hipL: [-6, 6], hipR: [-6, 6], kneeL: 105, kneeR: 105, shL: [150, 16], shR: [150, 16], elbowL: 96, elbowR: 96, head: -34 }) },
      { t: 0.9, ease: "acc", p: pose({ root: 84, yaw: 90, hipL: [-6, 6], hipR: [-6, 6], kneeL: 10, kneeR: 10, shL: [150, 16], shR: [150, 16], elbowL: 96, elbowR: 96, head: -34 }) }
    ])
  },

  /* 옆으로 다리 들기(중둔근) — 선 자세에서 고관절 벌림 0→28°. */
  abduct: {
    ko: "다리 벌리기", acc: "anim", cycle: 2600, view: 20, eq: null, muscle: ["glutes"],
    keys: kf([
      { t: 0, p: pose({ hipL: [2, 4], hipR: [2, 4], kneeL: 4, kneeR: 4, shL: [2, 14], shR: [2, 14] }) },
      { t: 0.45, ease: "io", p: pose({ hipL: [2, 30, -6], hipR: [2, 3], kneeL: 4, kneeR: 4, shL: [2, 18], shR: [2, 12] }) },
      { t: 0.55, ease: "io", p: pose({ hipL: [2, 30, -6], hipR: [2, 3], kneeL: 4, kneeR: 4, shL: [2, 18], shR: [2, 12] }) },
      { t: 0.95, ease: "io", p: pose({ hipL: [2, 4], hipR: [2, 4], kneeL: 4, kneeR: 4, shL: [2, 14], shR: [2, 14] }) }
    ])
  },

  /* ---------- 눕거나 엎드린 자세 ---------- */
  /* 힙 브리지 — 누워 발바닥 고정, 엉덩이만 듭니다. 무릎 95° 유지. */
  bridge: {
    ko: "힙 브리지", acc: "anim", cycle: 2800, view: 90, eq: null, muscle: ["glutes", "hamstrings"],
    keys: kf([
      { t: 0, p: pose({ root: -86, yaw: 90, lean: -4, hipL: [62, 12], hipR: [62, 12], kneeL: 96, kneeR: 96, shL: [0, 46, 0], shR: [0, 46, 0], head: 6 }) },
      { t: 0.4, ease: "dec", p: pose({ root: -86, yaw: 90, lean: -4, hipL: [8, 12], hipR: [8, 12], kneeL: 92, kneeR: 92, shL: [0, 46, 0], shR: [0, 46, 0], head: 6 }) },
      { t: 0.55, ease: "io", p: pose({ root: -86, yaw: 90, lean: -4, hipL: [8, 12], hipR: [8, 12], kneeL: 92, kneeR: 92, shL: [0, 46, 0], shR: [0, 46, 0], head: 6 }) },
      { t: 0.95, ease: "io", p: pose({ root: -86, yaw: 90, lean: -4, hipL: [62, 12], hipR: [62, 12], kneeL: 96, kneeR: 96, shL: [0, 46, 0], shR: [0, 46, 0], head: 6 }) }
    ])
  },

  /* 크런치 — 누워서 갈비뼈를 골반 쪽으로 말기(척추 굴곡 22°). */
  core: {
    ko: "크런치", acc: "anim", cycle: 3000, view: 90, eq: null, muscle: ["core"],
    keys: kf([
      { t: 0, p: pose({ root: -84, yaw: 90, hipL: [56, 9], hipR: [56, 9], kneeL: 92, kneeR: 92, shL: [26, 40], shR: [26, 40, 0], elbowL: 70, elbowR: 70, head: 14 }) },
      { t: 0.42, ease: "dec", p: pose({ root: -84, yaw: 90, abdomen: 22, chest: 10, hipL: [58, 9], hipR: [58, 9], kneeL: 96, kneeR: 96, shL: [40, 40], shR: [40, 40], elbowL: 78, elbowR: 78, head: 20 }) },
      { t: 0.58, ease: "io", p: pose({ root: -84, yaw: 90, abdomen: 22, chest: 10, hipL: [58, 9], hipR: [58, 9], kneeL: 96, kneeR: 96, shL: [40, 40], shR: [40, 40], elbowL: 78, elbowR: 78, head: 20 }) },
      { t: 0.95, ease: "io", p: pose({ root: -84, yaw: 90, hipL: [56, 9], hipR: [56, 9], kneeL: 92, kneeR: 92, shL: [26, 40], shR: [26, 40], elbowL: 70, elbowR: 70, head: 14 }) }
    ])
  },

  /* 플랭크 — 전완 수직, 머리–골반–발꿈치 일직선. 호흡만 1° 흔듭니다. */
  plank: {
    ko: "플랭크", acc: "anim", cycle: 4000, view: 90, eq: null, muscle: ["core"],
    keys: kf([
      { t: 0, p: pose({ root: 82, yaw: 90, hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [84, 20], shR: [84, 20], elbowL: 84, elbowR: 84, head: -18 }) },
      { t: 0.5, p: pose({ root: 81, yaw: 90, hipL: [0, 5], hipR: [0, 5], kneeL: 2, kneeR: 2, footL: 56, footR: 56, shL: [85, 20], shR: [85, 20], elbowL: 85, elbowR: 85, head: -20 }) },
      { t: 1, p: pose({ root: 82, yaw: 90, hipL: [2, 5], hipR: [2, 5], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [84, 20], shR: [84, 20], elbowL: 84, elbowR: 84, head: -18 }) }
    ])
  },

  /* 사이드 플랭크 — 옆으로 누워 아래팔로 지지, 몸통 일직선. */
  sideplank: {
    ko: "사이드 플랭크", acc: "anim", cycle: 4000, view: 20, eq: null, muscle: ["core"],
    keys: kf([
      { t: 0, p: pose({ roll: 88, yaw: 90, hipL: [0, 2], hipR: [0, 2], kneeL: 3, kneeR: 3, footL: 58, footR: 58, shL: [88, 6], elbowL: 86, shR: [10, 86], elbowR: 8, head: -4 }) },
      { t: 0.5, p: pose({ roll: 88, yaw: 90, hipL: [0, 2], hipR: [0, 2], kneeL: 3, kneeR: 3, footL: 58, footR: 58, shL: [89, 6], elbowL: 87, shR: [10, 88], elbowR: 6, head: -6 }) },
      { t: 1, p: pose({ roll: 88, yaw: 90, hipL: [0, 2], hipR: [0, 2], kneeL: 3, kneeR: 3, footL: 58, footR: 58, shL: [88, 6], elbowL: 86, shR: [10, 86], elbowR: 8, head: -4 }) }
    ])
  },

  /* 버드독 — 네발에서 반대 팔·다리를 수평까지. 허리 중립 유지. */
  birddog: {
    ko: "버드독", acc: "anim", cycle: 3600, view: 60, eq: null, muscle: ["core"],
    keys: kf([
      { t: 0, p: pose({ root: 82, yaw: 60, hipL: [86, 8], hipR: [86, 8], kneeL: 88, kneeR: 88, footL: 52, footR: 52, shL: [88, 8], shR: [88, 8], elbowL: 2, elbowR: 2, head: -74 }) },
      { t: 0.4, ease: "io", p: pose({ root: 82, yaw: 60, hipL: [86, 8], hipR: [10, 8], kneeL: 88, kneeR: 10, footL: 52, footR: 50, shL: [176, 10], shR: [88, 8], elbowL: 2, elbowR: 2, head: -74 }) },
      { t: 0.6, ease: "io", p: pose({ root: 82, yaw: 60, hipL: [86, 8], hipR: [10, 8], kneeL: 88, kneeR: 10, footL: 52, footR: 50, shL: [176, 10], shR: [88, 8], elbowL: 2, elbowR: 2, head: -74 }) },
      { t: 1, ease: "io", p: pose({ root: 82, yaw: 60, hipL: [86, 8], hipR: [86, 8], kneeL: 88, kneeR: 88, footL: 52, footR: 52, shL: [88, 8], shR: [88, 8], elbowL: 2, elbowR: 2, head: -74 }) }
    ])
  },

  /* 데드버그 — 누워 팔 수직·무릎 90°에서 반대 팔·다리만 내립니다. */
  deadbug: {
    ko: "데드버그", acc: "anim", cycle: 3600, view: 90, eq: null, muscle: ["core"],
    keys: kf([
      { t: 0, p: pose({ root: -88, yaw: 90, hipL: [90, 8], hipR: [90, 8], kneeL: 90, kneeR: 90, shL: [92, 8], shR: [92, 8], elbowL: 4, elbowR: 4, head: 4 }) },
      { t: 0.42, ease: "io", p: pose({ root: -88, yaw: 90, hipL: [90, 8], hipR: [26, 8], kneeL: 90, kneeR: 22, shL: [150, 10], shR: [92, 8], elbowL: 6, elbowR: 4, head: 4 }) },
      { t: 0.58, ease: "io", p: pose({ root: -88, yaw: 90, hipL: [90, 8], hipR: [26, 8], kneeL: 90, kneeR: 22, shL: [150, 10], shR: [92, 8], elbowL: 6, elbowR: 4, head: 4 }) },
      { t: 1, ease: "io", p: pose({ root: -88, yaw: 90, hipL: [90, 8], hipR: [90, 8], kneeL: 90, kneeR: 90, shL: [92, 8], shR: [92, 8], elbowL: 4, elbowR: 4, head: 4 }) }
    ])
  },

  /* 마운틴 클라이머 — 플랭크 자세에서 무릎을 가슴 쪽으로 번갈아 당깁니다. */
  mountain: {
    ko: "마운틴 클라이머", acc: "anim", cycle: 1200, view: 90, eq: null, muscle: ["core", "quads"],
    keys: kf([
      { t: 0, p: pose({ root: 80, yaw: 90, hipL: [96, 8], hipR: [6, 8], kneeL: 104, kneeR: 8, footL: 54, footR: 54, shL: [86, 16], shR: [86, 16], elbowL: 8, elbowR: 8, head: -22 }) },
      { t: 0.5, p: pose({ root: 80, yaw: 90, hipL: [6, 8], hipR: [96, 8], kneeL: 8, kneeR: 104, footL: 54, footR: 54, shL: [86, 16], shR: [86, 16], elbowL: 8, elbowR: 8, head: -22 }) },
      { t: 1, p: pose({ root: 80, yaw: 90, hipL: [96, 8], hipR: [6, 8], kneeL: 104, kneeR: 8, footL: 54, footR: 54, shL: [86, 16], shR: [86, 16], elbowL: 8, elbowR: 8, head: -22 }) }
    ])
  },

  /* ---------- 팔 ---------- */
  /* 푸시업 — 머리–골반–발꿈치 일직선, 팔꿈치는 몸통에서 45°. */
  push: {
    ko: "푸시업", acc: "anim", cycle: 2600, view: 90, eq: null, muscle: ["chest", "triceps"],
    keys: kf([
      { t: 0, p: pose({ root: 80, yaw: 90, hipL: [2, 6], hipR: [2, 6], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [88, 40], shR: [88, 40], elbowL: 6, elbowR: 6, head: -20 }) },
      { t: 0.44, ease: "dec", p: pose({ root: 80, yaw: 90, hipL: [2, 6], hipR: [2, 6], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [62, 42], shR: [62, 42], elbowL: 92, elbowR: 92, head: -26 }) },
      { t: 0.56, ease: "io", p: pose({ root: 80, yaw: 90, hipL: [2, 6], hipR: [2, 6], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [62, 42], shR: [62, 42], elbowL: 92, elbowR: 92, head: -26 }) },
      { t: 0.95, ease: "acc", p: pose({ root: 80, yaw: 90, hipL: [2, 6], hipR: [2, 6], kneeL: 4, kneeR: 4, footL: 56, footR: 56, shL: [88, 40], shR: [88, 40], elbowL: 6, elbowR: 6, head: -20 }) }
    ])
  },

  /* 벤치프레스 — 벤치에 누워(몸통 수평) 가슴 위에서 밀어 올립니다.
     문헌: 스티킹 구간 팔꿈치 굽힘 89~93°, 어깨 외전 57~64°, 어깨 굽힘 −7~7° (Gomo 2013). */
  bench: {
    ko: "벤치프레스", acc: "anim", cycle: 3200, view: 20, eq: "bench", muscle: ["chest", "triceps"],
    keys: kf([
      { t: 0, p: pose({ root: -90, yaw: 0, lift: 0.42, hipL: [70, 12], hipR: [70, 12], kneeL: 82, kneeR: 82,
                       shL: [76, 60], shR: [76, 60], elbowL: 90, elbowR: 90, head: 8 }) },
      { t: 0.42, ease: "dec", p: pose({ root: -90, yaw: 0, lift: 0.42, hipL: [70, 12], hipR: [70, 12], kneeL: 82, kneeR: 82,
                       shL: [90, 62], shR: [90, 62], elbowL: 8, elbowR: 8, head: 8 }) },
      { t: 0.56, ease: "io", p: pose({ root: -90, yaw: 0, lift: 0.42, hipL: [70, 12], hipR: [70, 12], kneeL: 82, kneeR: 82,
                       shL: [90, 62], shR: [90, 62], elbowL: 8, elbowR: 8, head: 8 }) },
      { t: 0.94, ease: "acc", p: pose({ root: -90, yaw: 0, lift: 0.42, hipL: [70, 12], hipR: [70, 12], kneeL: 82, kneeR: 82,
                       shL: [76, 60], shR: [76, 60], elbowL: 90, elbowR: 90, head: 8 }) }
    ])
  },

  /* 당기기(수직) — 팔을 머리 위에서 가슴 앞으로 내립니다(랫풀다운·풀다운). */
  pull: {
    ko: "수직 당기기", acc: "anim", cycle: 2800, view: 20, eq: "bar", muscle: ["back", "biceps"],
    keys: kf([
      { t: 0, p: pose({ lean: 6, hipL: [4, 7], hipR: [4, 7], kneeL: 8, kneeR: 8, shL: [168, 26], shR: [168, 26], elbowL: 8, elbowR: 8 }) },
      { t: 0.44, ease: "dec", p: pose({ lean: 10, hipL: [4, 7], hipR: [4, 7], kneeL: 8, kneeR: 8, shL: [58, 22], shR: [58, 22], elbowL: 104, elbowR: 104, head: 4 }) },
      { t: 0.56, ease: "io", p: pose({ lean: 10, hipL: [4, 7], hipR: [4, 7], kneeL: 8, kneeR: 8, shL: [58, 22], shR: [58, 22], elbowL: 104, elbowR: 104, head: 4 }) },
      { t: 0.95, ease: "acc", p: pose({ lean: 6, hipL: [4, 7], hipR: [4, 7], kneeL: 8, kneeR: 8, shL: [168, 26], shR: [168, 26], elbowL: 8, elbowR: 8 }) }
    ])
  },

  /* 당기기(수평·로우) — 힌지 자세에서 팔꿈치를 뒤로 당깁니다. */
  row: {
    ko: "수평 당기기(로우)", acc: "anim", cycle: 2600, view: 20, eq: null, muscle: ["back", "biceps"],
    keys: kf([
      { t: 0, p: pose({ lean: 34, pelvis: 6, abdomen: 14, chest: 14, hipL: [14, 8], hipR: [14, 8], kneeL: 24, kneeR: 24, shL: [92, 12], shR: [92, 12], elbowL: 6, elbowR: 6, head: -24 }) },
      { t: 0.44, ease: "dec", p: pose({ lean: 34, pelvis: 6, abdomen: 14, chest: 14, hipL: [14, 8], hipR: [14, 8], kneeL: 24, kneeR: 24, shL: [52, 26], shR: [52, 26], elbowL: 96, elbowR: 96, head: -20 }) },
      { t: 0.56, ease: "io", p: pose({ lean: 34, pelvis: 6, abdomen: 14, chest: 14, hipL: [14, 8], hipR: [14, 8], kneeL: 24, kneeR: 24, shL: [52, 26], shR: [52, 26], elbowL: 96, elbowR: 96, head: -20 }) },
      { t: 0.95, ease: "acc", p: pose({ lean: 34, pelvis: 6, abdomen: 14, chest: 14, hipL: [14, 8], hipR: [14, 8], kneeL: 24, kneeR: 24, shL: [92, 12], shR: [92, 12], elbowL: 6, elbowR: 6, head: -24 }) }
    ])
  },

  /* 오버헤드 프레스 — 어깨 높이(팔꿈치 90°)에서 머리 위로 밀어 올립니다. */
  press: {
    ko: "오버헤드 프레스", acc: "anim", cycle: 2800, view: 20, eq: null, muscle: ["shoulders", "triceps"],
    keys: kf([
      { t: 0, p: pose({ lean: 2, hipL: [6, 8], hipR: [6, 8], kneeL: 8, kneeR: 8, shL: [46, 26], shR: [46, 26], elbowL: 88, elbowR: 88 }) },
      { t: 0.4, ease: "dec", p: pose({ lean: 4, hipL: [6, 8], hipR: [6, 8], kneeL: 8, kneeR: 8, shL: [168, 22], shR: [168, 22], elbowL: 8, elbowR: 8, head: -4 }) },
      { t: 0.56, ease: "io", p: pose({ lean: 4, hipL: [6, 8], hipR: [6, 8], kneeL: 8, kneeR: 8, shL: [168, 22], shR: [168, 22], elbowL: 8, elbowR: 8, head: -4 }) },
      { t: 0.94, ease: "acc", p: pose({ lean: 2, hipL: [6, 8], hipR: [6, 8], kneeL: 8, kneeR: 8, shL: [46, 26], shR: [46, 26], elbowL: 88, elbowR: 88 }) }
    ])
  },

  /* 어깨 옆으로 들기 — 팔을 몸 옆에서 수평(외전 88°)까지. */
  shoulder: {
    ko: "레터럴 레이즈", acc: "anim", cycle: 2400, view: 20, eq: null, muscle: ["shoulders"],
    keys: kf([
      { t: 0, p: pose({ shL: [4, 10], shR: [4, 10], elbowL: 8, elbowR: 8 }) },
      { t: 0.45, ease: "io", p: pose({ shL: [4, 88], shR: [4, 88], elbowL: 12, elbowR: 12 }) },
      { t: 0.6, ease: "io", p: pose({ shL: [4, 88], shR: [4, 88], elbowL: 12, elbowR: 12 }) },
      { t: 0.95, ease: "io", p: pose({ shL: [4, 10], shR: [4, 10], elbowL: 8, elbowR: 8 }) }
    ])
  },

  /* 어깨 회전 — 팔을 앞에서 머리 위까지 크게 돌립니다. */
  armcircle: {
    ko: "어깨 회전", acc: "anim", cycle: 3000, view: 20, eq: null, muscle: ["shoulders"],
    keys: kf([
      { t: 0, p: pose({ shL: [8, 26], shR: [8, 26], elbowL: 20, elbowR: 20 }) },
      { t: 0.35, ease: "io", p: pose({ shL: [92, 20], shR: [92, 20], elbowL: 12, elbowR: 12 }) },
      { t: 0.7, ease: "io", p: pose({ shL: [168, 16], shR: [168, 16], elbowL: 8, elbowR: 8 }) },
      { t: 1, ease: "io", p: pose({ shL: [8, 26], shR: [8, 26], elbowL: 20, elbowR: 20 }) }
    ])
  },

  /* ---------- 유산소 ---------- */
  /* 러닝 — 지지 다리 발바닥이 땅에 닿고 반대는 뒤로. */
  cardio: {
    ko: "러닝", acc: "anim", cycle: 700, view: 90, eq: null, muscle: ["quads", "core"],
    keys: kf([
      { t: 0, p: pose({ lean: 10, hipL: [34, 4], hipR: [-24, 4], kneeL: 26, kneeR: 58, footL: 0, footR: 30, shL: [-26, 8], shR: [30, 8], elbowL: 72, elbowR: 72 }) },
      { t: 0.5, p: pose({ lean: 10, hipL: [-24, 4], hipR: [34, 4], kneeL: 58, kneeR: 26, footL: 30, footR: 0, shL: [30, 8], shR: [-26, 8], elbowL: 72, elbowR: 72 }) },
      { t: 1, p: pose({ lean: 10, hipL: [34, 4], hipR: [-24, 4], kneeL: 26, kneeR: 58, footL: 0, footR: 30, shL: [-26, 8], shR: [30, 8], elbowL: 72, elbowR: 72 }) }
    ])
  },

  /* 걷기 — 러닝보다 보폭·팔 스윙이 작습니다(웜업·회복). */
  walk: {
    ko: "걷기", acc: "anim", cycle: 1100, view: 90, eq: null, muscle: ["quads", "calves"],
    keys: kf([
      { t: 0, p: pose({ lean: 4, hipL: [20, 4], hipR: [-13, 4], kneeL: 12, kneeR: 26, footL: 0, footR: 18, shL: [-13, 8], shR: [15, 8], elbowL: 26, elbowR: 26 }) },
      { t: 0.5, p: pose({ lean: 4, hipL: [-13, 4], hipR: [20, 4], kneeL: 26, kneeR: 12, footL: 18, footR: 0, shL: [15, 8], shR: [-13, 8], elbowL: 26, elbowR: 26 }) },
      { t: 1, p: pose({ lean: 4, hipL: [20, 4], hipR: [-13, 4], kneeL: 12, kneeR: 26, footL: 0, footR: 18, shL: [-13, 8], shR: [15, 8], elbowL: 26, elbowR: 26 }) }
    ])
  },

  /* 사이클 — 앉아서 페달. 무릎 100°↔35°(6시 방향 30~40°), 몸통 기울임 40°. */
  cycle: {
    ko: "사이클", acc: "anim", cycle: 900, view: 90, eq: "seat", muscle: ["quads", "calves"],
    keys: kf([
      { t: 0, p: pose({ lean: 40, hipL: [78, 8], hipR: [52, 8], kneeL: 96, kneeR: 42, footL: 12, footR: -6, shL: [70, 18], shR: [70, 18], elbowL: 12, elbowR: 12, head: -26 }) },
      { t: 0.25, p: pose({ lean: 40, hipL: [52, 8], hipR: [78, 8], kneeL: 42, kneeR: 96, footL: -6, footR: 12, shL: [70, 18], shR: [70, 18], elbowL: 12, elbowR: 12, head: -26 }) },
      { t: 0.5, p: pose({ lean: 40, hipL: [78, 8], hipR: [52, 8], kneeL: 96, kneeR: 42, footL: 12, footR: -6, shL: [70, 18], shR: [70, 18], elbowL: 12, elbowR: 12, head: -26 }) },
      { t: 0.75, p: pose({ lean: 40, hipL: [52, 8], hipR: [78, 8], kneeL: 42, kneeR: 96, footL: -6, footR: 12, shL: [70, 18], shR: [70, 18], elbowL: 12, elbowR: 12, head: -26 }) },
      { t: 1, p: pose({ lean: 40, hipL: [78, 8], hipR: [52, 8], kneeL: 96, kneeR: 42, footL: 12, footR: -6, shL: [70, 18], shR: [70, 18], elbowL: 12, elbowR: 12, head: -26 }) }
    ])
  },

  /* 자유형 — 엎드려 수평, 팔은 앞으로 뻗어 번갈아 돌립니다. */
  swim: {
    ko: "자유형", acc: "anim", cycle: 1400, view: 90, eq: null, muscle: ["back", "shoulders"],
    keys: kf([
      { t: 0, p: pose({ root: 88, yaw: 90, hipL: [8, 5], hipR: [-6, 5], kneeL: 22, kneeR: 10, footL: 46, footR: 46, shL: [172, 14], shR: [26, 14], elbowL: 10, elbowR: 34, head: -30 }) },
      { t: 0.5, p: pose({ root: 88, yaw: 90, hipL: [-6, 5], hipR: [8, 5], kneeL: 10, kneeR: 22, footL: 46, footR: 46, shL: [26, 14], shR: [172, 14], elbowL: 34, elbowR: 10, head: -30 }) },
      { t: 1, p: pose({ root: 88, yaw: 90, hipL: [8, 5], hipR: [-6, 5], kneeL: 22, kneeR: 10, footL: 46, footR: 46, shL: [172, 14], shR: [26, 14], elbowL: 10, elbowR: 34, head: -30 }) }
    ])
  },

  /* 케틀벨 스윙 — 힌지로 시작해 폭발적으로 펴며 벨을 가슴 높이로.
     문헌: 바닥 고관절 85°, 팔은 수동적으로 휘둘림, 무릎 30~40°. */
  swing: {
    ko: "케틀벨 스윙", acc: "anim", cycle: 2000, view: 20, eq: "kb", muscle: ["glutes", "hamstrings", "core"],
    keys: kf([
      { t: 0, p: pose({ lean: 56, pelvis: 10, abdomen: 24, chest: 22, hipL: [16, 10], hipR: [16, 10], kneeL: 34, kneeR: 34, shL: [22, 12], shR: [22, 12], elbowL: 8, elbowR: 8, head: -14 }) },
      { t: 0.3, ease: "acc", p: pose({ lean: 4, hipL: [-4, 8], hipR: [-4, 8], kneeL: 4, kneeR: 4, shL: [92, 14], shR: [92, 14], elbowL: 4, elbowR: 4, head: 2 }) },
      { t: 0.45, ease: "io", p: pose({ lean: 4, hipL: [-4, 8], hipR: [-4, 8], kneeL: 4, kneeR: 4, shL: [92, 14], shR: [92, 14], elbowL: 4, elbowR: 4, head: 2 }) },
      { t: 0.9, ease: "io", p: pose({ lean: 56, pelvis: 10, abdomen: 24, chest: 22, hipL: [16, 10], hipR: [16, 10], kneeL: 34, kneeR: 34, shL: [22, 12], shR: [22, 12], elbowL: 8, elbowR: 8, head: -14 }) },
      { t: 1, p: pose({ lean: 56, pelvis: 10, abdomen: 24, chest: 22, hipL: [16, 10], hipR: [16, 10], kneeL: 34, kneeR: 34, shL: [22, 12], shR: [22, 12], elbowL: 8, elbowR: 8, head: -14 }) }
    ])
  },

  /* 팔 벌려 뛰기 — 다리 벌리고 팔 들어올리기. */
  jack: {
    ko: "팔 벌려 뛰기", acc: "anim", cycle: 1400, view: 20, eq: null, muscle: ["shoulders", "calves"],
    keys: kf([
      { t: 0, p: pose({ hipL: [0, 4], hipR: [0, 4], shL: [0, 8], shR: [0, 8] }) },
      { t: 0.3, ease: "io", p: pose({ hipL: [0, 26], hipR: [0, 26], shL: [6, 118], shR: [6, 118], lift: 0.05 }) },
      { t: 0.5, ease: "io", p: pose({ hipL: [0, 4], hipR: [0, 4], shL: [0, 8], shR: [0, 8] }) },
      { t: 0.8, ease: "io", p: pose({ hipL: [0, 26], hipR: [0, 26], shL: [6, 118], shR: [6, 118], lift: 0.05 }) },
      { t: 1, p: pose({ hipL: [0, 4], hipR: [0, 4], shL: [0, 8], shR: [0, 8] }) }
    ])
  },

  /* 호흡 정리 — 갈비뼈를 펴며 천천히 숨 (쿨다운). */
  breathe: {
    ko: "호흡 정리", acc: "anim", cycle: 6000, view: 20, eq: null, muscle: ["core", "back"],
    keys: kf([
      { t: 0, p: pose({ lean: 3, shL: [4, 10], shR: [4, 10], head: 2 }) },
      { t: 0.5, p: pose({ lean: -4, chest: -4, shL: [2, 26], shR: [2, 26], head: -6 }) },
      { t: 1, p: pose({ lean: 3, shL: [4, 10], shR: [4, 10], head: 2 }) }
    ])
  },

  /* ---------- 가동성 ---------- */
  /* 고양이·소 — 네발 자세에서 척추를 둥글게(고양이) → 펴기(소). */
  mobility: {
    ko: "고양이-소", acc: "anim", cycle: 4000, view: 90, eq: null, muscle: ["core", "back"],
    keys: kf([
      { t: 0, p: pose({ root: 80, yaw: 90, pelvis: -6, abdomen: -14, chest: -16, hipL: [88, 8], hipR: [88, 8], kneeL: 90, kneeR: 90, footL: 54, footR: 54, shL: [88, 10], shR: [88, 10], head: -18 }) },
      { t: 0.5, p: pose({ root: 80, yaw: 90, pelvis: 8, abdomen: 10, chest: 14, hipL: [86, 8], hipR: [86, 8], kneeL: 92, kneeR: 92, footL: 54, footR: 54, shL: [86, 10], shR: [86, 10], head: -74 }) },
      { t: 1, p: pose({ root: 80, yaw: 90, pelvis: -6, abdomen: -14, chest: -16, hipL: [88, 8], hipR: [88, 8], kneeL: 90, kneeR: 90, footL: 54, footR: 54, shL: [88, 10], shR: [88, 10], head: -18 }) }
    ])
  },

  /* ---------- 정지 자세(1컷) — 리깅으로 정확히 표현할 수 없는 동작 ----------
     acc:'still' 이면 움직이지 않고 한 자세를 유지합니다(호흡만 0.4°). */
  /* 벽 앉기 — 벽에 등 대고 허벅지 수평 유지 */
  wallsit: {
    ko: "벽 앉기", acc: "still", view: 70, eq: null, muscle: ["quads", "glutes"],
    keys: kf([{ t: 0, p: pose({ lean: 6, hipL: [92, 12, 8], hipR: [92, 12, 8], kneeL: 108, kneeR: 108, shL: [80, 16], shR: [80, 16], elbowL: 10, elbowR: 10 }) }, { t: 1, p: pose({ lean: 6, hipL: [92, 12, 8], hipR: [92, 12, 8], kneeL: 108, kneeR: 108, shL: [80, 16], shR: [80, 16], elbowL: 10, elbowR: 10 }) }])
  },
  /* 매달리기 — 팔을 머리 위로 뻗어 매달린 자세 */
  hang: {
    ko: "매달리기", acc: "still", view: 20, eq: "bar", muscle: ["back", "biceps"],
    keys: kf([{ t: 0, p: pose({ lean: 2, hipL: [12, 8], hipR: [12, 8], kneeL: 24, kneeR: 24, footL: 34, footR: 34, shL: [176, 16], shR: [176, 16], elbowL: 4, elbowR: 4, head: -2, lift: 0.34 }) }, { t: 1, p: pose({ lean: 2, hipL: [12, 8], hipR: [12, 8], kneeL: 24, kneeR: 24, footL: 34, footR: 34, shL: [176, 16], shR: [176, 16], elbowL: 4, elbowR: 4, head: -2, lift: 0.34 }) }])
  },
  /* 엎드려 상체 들기(백 익스텐션·슈퍼맨) */
  proneext: {
    ko: "엎드려 상체 들기", acc: "still", view: 90, eq: null, muscle: ["back", "glutes"],
    keys: kf([{ t: 0, p: pose({ root: 84, yaw: 90, pelvis: -8, abdomen: -14, chest: -12, hipL: [-8, 8], hipR: [-8, 8], kneeL: 6, kneeR: 6, footL: 60, footR: 60, shL: [150, 24], shR: [150, 24], head: -58 }) }, { t: 1, p: pose({ root: 84, yaw: 90, pelvis: -8, abdomen: -14, chest: -12, hipL: [-8, 8], hipR: [-8, 8], kneeL: 6, kneeR: 6, footL: 60, footR: 60, shL: [150, 24], shR: [150, 24], head: -58 }) }])
  },
  /* 코브라 — 엎드려 손으로 상체를 밀어 올린 스트레칭 */
  cobra: {
    ko: "코브라", acc: "still", view: 90, eq: null, muscle: ["back"],
    keys: kf([{ t: 0, p: pose({ root: 82, yaw: 90, pelvis: 0, abdomen: -18, chest: -14, hipL: [-6, 8], hipR: [-6, 8], kneeL: 4, kneeR: 4, footL: 62, footR: 62, shL: [40, 34], shR: [40, 34], elbowL: 12, elbowR: 12, head: -50 }) }, { t: 1, p: pose({ root: 82, yaw: 90, pelvis: 0, abdomen: -18, chest: -14, hipL: [-6, 8], hipR: [-6, 8], kneeL: 4, kneeR: 4, footL: 62, footR: 62, shL: [40, 34], shR: [40, 34], elbowL: 12, elbowR: 12, head: -50 }) }])
  },
  /* 햄스트링 스트레치 — 선 자세에서 무릎 펴고 상체 숙이기 */
  "stretch-ham": {
    ko: "햄스트링 스트레치", acc: "still", view: 90, eq: null, muscle: ["hamstrings"],
    keys: kf([{ t: 0, p: pose({ lean: 76, pelvis: 12, abdomen: 34, chest: 30, hipL: [10, 6], hipR: [10, 6], kneeL: 6, kneeR: 6, shL: hang(74, 10), shR: hang(74, 10), head: -20 }) }, { t: 1, p: pose({ lean: 76, pelvis: 12, abdomen: 34, chest: 30, hipL: [10, 6], hipR: [10, 6], kneeL: 6, kneeR: 6, shL: hang(74, 10), shR: hang(74, 10), head: -20 }) }])
  },
  /* 가슴 스트레치 — 문틀에 팔을 대고 몸을 앞으로 */
  "stretch-pec": {
    ko: "가슴 스트레치", acc: "still", view: 20, eq: null, muscle: ["chest"],
    keys: kf([{ t: 0, p: pose({ lean: -6, hipL: [6, 8], hipR: [6, 8], kneeL: 10, kneeR: 10, shL: [10, 82], shR: [10, 82], elbowL: 84, elbowR: 84, head: -4 }) }, { t: 1, p: pose({ lean: -6, hipL: [6, 8], hipR: [6, 8], kneeL: 10, kneeR: 10, shL: [10, 82], shR: [10, 82], elbowL: 84, elbowR: 84, head: -4 }) }])
  },
  /* 고관절 스트레치 — 반무릎 자세에서 골반을 앞으로 */
  "stretch-hipflex": {
    ko: "고관절 스트레치", acc: "still", view: 90, eq: null, muscle: ["quads"],
    keys: kf([{ t: 0, p: pose({ lean: 4, hipL: [84, 6], hipR: [-22, 4], kneeL: 90, kneeR: 96, footR: 58, shL: [8, 10], shR: [8, 10], head: -4 }) }, { t: 1, p: pose({ lean: 4, hipL: [84, 6], hipR: [-22, 4], kneeL: 90, kneeR: 96, footR: 58, shL: [8, 10], shR: [8, 10], head: -4 }) }])
  },
  /* 90/90 — 앉아 양 고관절 90° 벌려 회전 */
  "stretch-9090": {
    ko: "90/90 고관절", acc: "still", view: 60, eq: null, muscle: ["glutes"],
    keys: kf([{ t: 0, p: pose({ lean: 14, hipL: [88, 34, 40], hipR: [88, 10, -10], kneeL: 90, kneeR: 90, shL: [40, 30], shR: [40, 30], elbowL: 30, elbowR: 30, head: -8 }) }, { t: 1, p: pose({ lean: 14, hipL: [88, 34, 40], hipR: [88, 10, -10], kneeL: 90, kneeR: 90, shL: [40, 30], shR: [40, 30], elbowL: 30, elbowR: 30, head: -8 }) }])
  },
  /* 흉추 회전 — 네발에서 한 손을 머리에 대고 돌리기 */
  "stretch-thoracic": {
    ko: "흉추 회전", acc: "still", view: 60, eq: null, muscle: ["back", "core"],
    keys: kf([{ t: 0, p: pose({ root: 80, yaw: 60, hipL: [86, 8], hipR: [86, 8], kneeL: 90, kneeR: 90, footL: 54, footR: 54, shL: [88, 8], shR: [92, 8], elbowL: 2, elbowR: 120, head: -60 }) }, { t: 1, p: pose({ root: 80, yaw: 60, hipL: [86, 8], hipR: [86, 8], kneeL: 90, kneeR: 90, footL: 54, footR: 54, shL: [88, 8], shR: [92, 8], elbowL: 2, elbowR: 120, head: -60 }) }])
  },
  /* 발목 가동성 — 벽 짚고 앞 무릎을 벽 쪽으로 */
  "stretch-ankle": {
    ko: "발목 가동성", acc: "still", view: 90, eq: null, muscle: ["calves"],
    keys: kf([{ t: 0, p: pose({ lean: 10, hipL: [78, 6], hipR: [10, 6], kneeL: 92, kneeR: 8, footR: 22, shL: [40, 12], shR: [40, 12], elbowL: 14, elbowR: 14, head: -6 }) }, { t: 1, p: pose({ lean: 10, hipL: [78, 6], hipR: [10, 6], kneeL: 92, kneeR: 8, footR: 22, shL: [40, 12], shR: [40, 12], elbowL: 14, elbowR: 14, head: -6 }) }])
  },
  /* 폼롤러 흉추 신전 — 롤러 위에 누워 가슴 열기 */
  "stretch-foam": {
    ko: "폼롤러 흉추 신전", acc: "still", view: 90, eq: "seat", muscle: ["back"],
    keys: kf([{ t: 0, p: pose({ root: -84, yaw: 90, abdomen: -10, chest: -14, hipL: [62, 10], hipR: [62, 10], kneeL: 88, kneeR: 88, shL: [150, 30], shR: [150, 30], elbowL: 8, elbowR: 8, head: 10 }) }, { t: 1, p: pose({ root: -84, yaw: 90, abdomen: -10, chest: -14, hipL: [62, 10], hipR: [62, 10], kneeL: 88, kneeR: 88, shL: [150, 30], shR: [150, 30], elbowL: 8, elbowR: 8, head: 10 }) }])
  },
  /* 정적 스트레칭(전신) — 팔을 머리 위로 뻗어 옆구리 늘리기 */
  stretch: {
    ko: "정적 스트레칭", acc: "still", view: 20, eq: null, muscle: ["core", "back"],
    keys: kf([{ t: 0, p: pose({ lean: 2, hipL: [4, 8], hipR: [4, 8], kneeL: 6, kneeR: 6, shL: [170, 20], shR: [170, 20], elbowL: 6, elbowR: 6, head: -8 }) }, { t: 1, p: pose({ lean: 2, hipL: [4, 8], hipR: [4, 8], kneeL: 6, kneeR: 6, shL: [170, 20], shR: [170, 20], elbowL: 6, elbowR: 6, head: -8 }) }])
  }
};

/* ---------------------------------------------------------------- 모캡 클립 (v0.9.1)
   실제 사람 영상에서 뽑은 동작을 “그대로” 재생합니다.

   · 클립 파일: `assets/mocap/<이름>.json` — {meta, keys:[{t, p, rootZ}]}
       meta.cycle_ms  반복 1회 시간(ms) · keys[i].t 0~1 · 30Hz 등간격 · p 는 pose() 와 같은 필드
   · 클립은 POSES 를 건드리지 않고 **따로** 보관합니다. 그래서
       ① 못 불러오면 POSES 의 절차적 키가 그대로 남아 있어 폴백이 공짜이고
       ② 모캡이 없는 동작은 종전 코드 경로를 1줄도 바꾸지 않습니다.
   · 언제 받나: 그 동작이 처음 재생될 때 1번(lazy). 4초 안에 못 받거나 파싱이 틀리면
     콘솔에 1줄(warn) 남기고 절차적 애니메이션으로 계속합니다 — 화면이 비지 않습니다.
   · 다른 클립은 파일만 갈아 끼우면 됩니다(코드 수정 없음).
       { push: { src: "assets/mocap/pushup.json" } }  ← 여기에 한 줄 추가/수정
   · 재생: 30Hz 실측값이라 겹침(lag)·정착(settle)·저역통과를 끄고 C1 보간만 씁니다
     (키 시각에서 값이 클립과 정확히 일치 — 곡선을 다듬다 각도를 틀리지 않습니다).
   ⚠ 이 폴더(_mocap/)는 앱이 참조하지 않습니다. 앱은 preview/assets/mocap/ 만 봅니다. */
const MOCAP = {
  push: { src: "assets/mocap/pushup.json" }
};
const MOCAP_CLIPS = {};    // 성공한 클립만 { keys, cycle, effort, name, quality }
const MOCAP_TRIED = {};    // 1회만 시도(실패도 기억) — 원형을 오갈 때 서버를 다시 두드리지 않게
const MOCAP_WAIT = 4000;   // ms — 이 시간을 넘기면 폴백

function mocapClip(pattern) {
  const c = MOCAP_CLIPS[pattern];
  return c && c.keys && c.keys.length > 1 ? c : null;
}

/** 클립 키 → 재생기 입력. rootZ 는 키 옆에 있으므로 p 안으로 옮겨 넣습니다. */
function clipKeys(clip) {
  const out = [];
  const K = (clip && clip.keys) || [];
  for (let i = 0; i < K.length; i++) {
    const p = Object.assign({}, K[i].p || {});
    p.rootZ = K[i].rootZ || p.rootZ || 0;
    out.push({ t: K[i].t, p: pose(p) });     // pose() 가 배열 3값·기본값을 채웁니다
  }
  return out;
}

/** 힘 쓰는 지점(effort) — 시작 자세에서 가장 멀어진 키. 박자(onBeat)·effortPhase 가 씁니다. */
function clipEffort(keys) {
  const v0 = flatten(keys[0].p);
  let best = -1, bi = 0, chs = v0.length;
  for (let i = 1; i < keys.length; i++) {
    const v = flatten(keys[i].p);
    let s = 0;
    for (let c = 0; c < chs; c++) s += Math.abs(v[c] - v0[c]);
    if (s > best) { best = s; bi = i; }
  }
  return keys[bi].t;
}

/** 클립 하나를 불러옵니다(lazy · 1회). 이미 성공했으면 즉시 true. */
export function loadMocap(name) {
  const m = MOCAP[name];
  if (!m) return Promise.resolve(false);
  if (MOCAP_CLIPS[name]) return Promise.resolve(true);
  if (MOCAP_TRIED[name]) return MOCAP_TRIED[name];
  /* 앱과 같은 캐시버스팅(?v=)을 클립에도 답니다 — 클립을 갈아 끼우고 VERSION 을 올리면
     브라우저가 옛 클립을 쓰지 않습니다. */
  let url = m.src;
  try {
    const self = new URL(import.meta.url);
    const u = new URL(m.src, self);
    if (self.search) u.search = self.search;
    url = u.href;
  } catch (e) { /* 구형 브라우저 — 상대 경로 그대로 */ }
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (e) { /* 무시 */ } }, MOCAP_WAIT) : 0;
  MOCAP_TRIED[name] = fetch(url, ctrl ? { signal: ctrl.signal } : {})
    .then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    })
    .then(function (clip) {
      const keys = clipKeys(clip);
      if (keys.length < 2) throw new Error("키 " + keys.length + "개");
      const meta = (clip && clip.meta) || {};
      const base = POSES[name] && POSES[name].cycle;
      MOCAP_CLIPS[name] = {
        keys: keys,
        cycle: meta.cycle_ms || base || 2000,
        effort: clipEffort(keys),
        name: meta.name || name,
        quality: meta.quality || ""
      };
      console.info("[anim3d] 모캡 클립 재생 — " + name + " " + keys.length + "키 · " + MOCAP_CLIPS[name].cycle + "ms");
      return true;
    })
    .catch(function (err) {
      console.warn("[anim3d] 모캡 클립을 못 불러와 기존 애니메이션으로 재생합니다 — " +
        name + " (" + (err && err.message ? err.message : err) + ")");
      return false;
    });
  MOCAP_TRIED[name].then(function () { if (timer) clearTimeout(timer); });
  return MOCAP_TRIED[name];
}

/** 검수용 — 지금 재생 중인 클립 정보(없으면 null). */
export function mocapInfo(name) {
  const c = mocapClip(name);
  return c ? { name: c.name, keys: c.keys.length, cycle: c.cycle, effort: c.effort, quality: c.quality } : null;
}

/* ---------------------------------------------------------------- 정렬 가이드선
   선은 "무엇을 맞추는 기준"인지가 분명한 것만 넣습니다. 근거는 대조표에 적었습니다.
     knee  무릎 관절에서 내린 수직선 — 무릎이 발끝(2번째 발가락) 위에 오는지.
           근거: 스쿼트·런지의 무릎 정렬(외반 금지) 교정 지침(NSCA·ACSM)
     hip   고관절에서 내린 수직선 — 엉덩이가 뒤로 빠진 힌지인지.
           근거: 힙 힌지 "hips back" 교정 지침
     spine 발목–골반–머리를 잇는 선 — 플랭크·푸시업의 골반 처짐/들림 판정.
           근거: 머리–어깨–골반–무릎–발목 일직선 지침(NSCA 코어) */
const GUIDE = {
  squat: "knee", lunge: "knee", stepup: "knee", legpress: "knee", legext: "knee",
  wallsit: "knee", calfraise: "knee", cycle: "knee",
  hinge: "hip", swing: "hip",
  plank: "spine", push: "spine", mountain: "spine", sideplank: "spine",
  bridge: "spine", core: "spine", deadbug: "spine", birddog: "spine",
  legcurl: "spine", proneext: "spine", cobra: "spine"
};

/* 뒤쪽 근육(등·햄스트링·둔근·삼두)이 주타깃이면 뒤 3/4에서 보여 줍니다.
   누운 동작은 옆에서 보므로 각도를 그대로 둡니다. */
const LYING = { plank: 1, core: 1, bridge: 1, swim: 1, mobility: 1, sideplank: 1, birddog: 1, deadbug: 1, mountain: 1, legcurl: 1 };
const POSTERIOR = { back: 1, hamstrings: 1, glutes: 1, triceps: 1 };
function azFor(hit, poseKey) {
  var first = (hit && hit[0]) || "";
  if (!LYING[poseKey] && POSTERIOR[first]) return 205;
  return 20;
}

/* 시점 — 원형별 기본 시점을 정하고, 사용자가 고르면 그 선택을 유지합니다. */
const VIEWS = { front: 0, side: 90, q34: 26 };
function defaultView(key, hit) {
  const P = POSES[key];
  if (!P) return "front";
  if (P.view === 90) return "side";
  return azFor(hit, key) === 205 ? "q34" : "front";
}

/* 가이드·시점 선택은 모듈에 남겨 포즈를 바꿔도 유지합니다. */
let GUIDE_ON = true;
let VIEW_PICK = null;

/* 강조 그룹 → 몸통 메쉬(세그먼트) 이름 */
const GROUP_SEG = {
  quads: ["thighL", "thighR"],
  hamstrings: ["thighL", "thighR"],
  glutes: ["pelvis"],
  chest: ["chest"],
  back: ["chest"],
  shoulders: ["armUL", "armUR"],
  biceps: ["armUL", "armUR"],
  triceps: ["armUL", "armUR"],
  core: ["abdomen"],
  calves: ["shinL", "shinR"]
};

/* 색 밝기 조절(0~1) — 몸통을 살짝 죽여 강조색이 도드라지게 */
function shade(hex, f) {
  var r = Math.round(((hex >> 16) & 255) * f);
  var g = Math.round(((hex >> 8) & 255) * f);
  var b = Math.round((hex & 255) * f);
  return (Math.min(255, r) << 16) | (Math.min(255, g) << 8) | Math.min(255, b);
}

export function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) { return false; }
}

/** 근육 패치 위치 — [관절 그룹, x, y, z, sx, sy, sz] (m) */
const PATCHES = [
  ["quads", "thighL", 0, -0.20, 0.048, 0.058, 0.112, 0.05],
  ["quads", "thighR", 0, -0.20, 0.048, 0.058, 0.112, 0.05],
  ["hamstrings", "thighL", 0, -0.21, -0.046, 0.056, 0.118, 0.046],
  ["hamstrings", "thighR", 0, -0.21, -0.046, 0.056, 0.118, 0.046],
  ["glutes", "pelvis", 0.06, -0.035, -0.082, 0.058, 0.055, 0.046],
  ["glutes", "pelvis", -0.06, -0.035, -0.082, 0.058, 0.055, 0.046],
  ["chest", "chest", 0, 0.10, 0.092, 0.082, 0.092, 0.032],
  ["back", "chest", 0, 0.115, -0.094, 0.088, 0.10, 0.032],
  ["shoulders", "armUL", 0, -0.006, 0, 0.062, 0.072, 0.062],
  ["shoulders", "armUR", 0, -0.006, 0, 0.062, 0.072, 0.062],
  ["biceps", "armUL", 0, -0.15, 0.04, 0.038, 0.072, 0.028],
  ["biceps", "armUR", 0, -0.15, 0.04, 0.038, 0.072, 0.028],
  ["triceps", "armUL", 0, -0.155, -0.04, 0.038, 0.078, 0.028],
  ["triceps", "armUR", 0, -0.155, -0.04, 0.038, 0.078, 0.028],
  ["core", "abdomen", 0, 0.03, 0.086, 0.072, 0.084, 0.026],
  ["calves", "shinL", 0, -0.19, -0.036, 0.043, 0.096, 0.034],
  ["calves", "shinR", 0, -0.19, -0.036, 0.043, 0.096, 0.034]
];

/* ---------------------------------------------------------------- 동작 엔진 (v0.8.3)
   v0.8.2 는 키프레임 구간마다 이징 곡선을 갈아 끼웠습니다(lerp + easeIn).
   그래서 키를 지날 때마다 속도가 0 이 되어 "멈췄다 출발"하는 로봇 느낌이 났고,
   어깨·무릎·머리가 같은 시각에 같이 서고 같이 출발했습니다.

   v0.8.3 은 "키 값(문헌 각도)"을 1도도 건드리지 않고 "키 사이를 지나는 방법"만 바꿉니다.
     ① C1 보간 — 키 전체를 관통하는 3차 Hermite(비균등 Catmull-Rom 기울기).
        기울기는 Fritsch–Carlson 으로 제한해 키 사이 값이 관절 범위 밖으로 튀지 않습니다.
     ② 겹침동작 — 관절마다 위상 지연(8~112ms). 근위부(골반)가 먼저, 원위부(전완·머리)가
        늦게 따라옵니다. 지연은 사이클 길이 대비 위상으로 넣어 tempo 를 바꿔도 ms 가 유지됩니다.
     ③ 정착 — 멈추는 지점에서 1~3° 넘었다가 감쇠하며 돌아옵니다(관성).
     ④ 저역 통과 — 곡선을 18~40ms 가우시안으로 눌러 가속도가 끊기지 않게. 정지 구간(300ms↑)의
        가운데 값은 그대로 유지됩니다(각도 정확도 불변).

   판정 대상 관절각(hip·knee·trunk·ankle·elbow)은 정지 구간의 가운데에서 키 값과 1° 이내,
   구간 끝에서 0.5° 이내로 복귀합니다(정착 진폭만큼만 최대 3° 벗어남).
   _qa/qa_v083_natural.py C2~C5 가 60fps 전 구간에서 확인합니다. */

/* 자세 하나를 채널 26개로 폅니다 — 관절마다 위상을 따로 주려면 낱개 채널이어야 합니다.
   abdomen·chest 가 비어 있으면 v0.8.2 와 같은 규칙(lean×0.45 · lean×0.55)으로 채웁니다. */
const CH = ["root", "roll", "yaw", "lift",
  "pelvis", "abdomen", "chest", "head",
  "hipLx", "hipLy", "hipLz", "hipRx", "hipRy", "hipRz",
  "kneeL", "kneeR", "footL", "footR",
  "shLx", "shLy", "shLz", "shRx", "shRy", "shRz",
  "elbowL", "elbowR",
  "rootZ"];   // 27번째 — v0.9.1 모캡 골반 수평 보정(m). 값이 0이면 기존과 완전히 동일

function flatten(p) {
  const lean = p.lean || 0;
  const hL = p.hipL || [0, 0, 0], hR = p.hipR || [0, 0, 0];
  const sL = p.shL || [0, 0, 0], sR = p.shR || [0, 0, 0];
  return [
    p.root || 0, p.roll || 0, p.yaw || 0, p.lift || 0,
    p.pelvis || 0,
    p.abdomen != null ? p.abdomen : lean * 0.45,
    p.chest != null ? p.chest : lean * 0.55,
    p.head || 0,
    hL[0] || 0, hL[1] || 0, hL[2] || 0, hR[0] || 0, hR[1] || 0, hR[2] || 0,
    p.kneeL || 0, p.kneeR || 0, p.footL || 0, p.footR || 0,
    sL[0] || 0, sL[1] || 0, sL[2] || 0, sR[0] || 0, sR[1] || 0, sR[2] || 0,
    p.elbowL || 0, p.elbowR || 0,
    p.rootZ || 0
  ];
}

/* 채널 26개 → apply() 가 쓰는 자세 모양 */
function buildPose(v) {
  return {
    root: v[0], roll: v[1], yaw: v[2], lift: v[3],
    pelvis: v[4], abdomen: v[5], chest: v[6], head: v[7],
    hipL: [v[8], v[9], v[10]], hipR: [v[11], v[12], v[13]],
    kneeL: v[14], kneeR: v[15], footL: v[16], footR: v[17],
    shL: [v[18], v[19], v[20]], shR: [v[21], v[22], v[23]],
    elbowL: v[24], elbowR: v[25],
    rootZ: v[26]
  };
}

/* 위상 지연(ms) — 겹침동작. 근위부 0 → 원위부로 갈수록 커집니다.
   (원위부가 늦게 따라오는 것이 "사람처럼" 보이는 핵심입니다. 손·머리가 가장 늦습니다.) */
const LAG_BASE = {
  root: 0, roll: 0, yaw: 0, lift: 0,
  pelvis: 0, abdomen: 22, chest: 42, head: 78,
  /* 하체는 한 덩어리로 같은 지연 — 다리 안에서 위상이 갈리면 ankle(=knee−hip−foot)이
     흔들려 판정 지표가 왜곡됩니다(계측에서 확인). 겹침은 골반→하체→몸통→팔→머리로 줍니다. */
  hipLx: 8, hipLy: 8, hipLz: 8, hipRx: 8, hipRy: 8, hipRz: 8,
  kneeL: 8, kneeR: 8, footL: 8, footR: 8,
  shLx: 40, shLy: 40, shLz: 40, shRx: 40, shRy: 40, shRz: 40,
  elbowL: 68, elbowR: 68
};

/* 원형별 위상차(ms) — 관절 이름 하나로 좌우를 같이 지정합니다.
   겹침은 "몸통 → 다리 → 팔 → 머리" 순서로 줍니다. 다리 안에서 고관절·무릎·발목 위상을
   갈라 주면 ankle(=knee−hip−foot) 판정값이 흔들려(큰 수의 차이) 정확도가 떨어집니다.
   힌지·스윙·로우는 골반 → 흉추 순으로 등이 늦게 펴지고, 프레스·풀은 어깨 → 팔꿈치 → 손. */
const LAG_PAT = {
  squat: { hip: 8, knee: 8, foot: 8, abdomen: 26, chest: 50, sh: 58, elbow: 92, head: 96 },
  lunge: { hip: 8, knee: 8, foot: 8, abdomen: 26, chest: 50, sh: 58, elbow: 92, head: 96 },
  legext: { hip: 8, knee: 8, foot: 8, sh: 34, elbow: 56 },
  legpress: { hip: 8, knee: 8, foot: 8, sh: 34, elbow: 56 },
  legcurl: { hip: 8, knee: 8, foot: 8 },
  calfraise: { hip: 8, knee: 8, foot: 8 },
  abduct: { hip: 8, knee: 8, foot: 8, abdomen: 18, chest: 34 },
  bridge: { hip: 8, abdomen: 26, chest: 46, head: 70 },
  hinge: { pelvis: 0, abdomen: 42, chest: 78, head: 112, hip: 8, knee: 8, foot: 8, sh: 74, elbow: 104 },
  swing: { pelvis: 0, abdomen: 40, chest: 74, head: 104, hip: 8, knee: 8, foot: 8, sh: 66, elbow: 92 },
  row: { pelvis: 0, abdomen: 36, chest: 64, head: 96, sh: 26, elbow: 54 },
  press: { sh: 0, elbow: 46, chest: 30, abdomen: 20, head: 62 },
  pull: { sh: 0, elbow: 44, chest: 28, abdomen: 18, head: 60 },
  bench: { sh: 0, elbow: 44, chest: 26, abdomen: 18, head: 60 },
  push: { sh: 0, elbow: 42, chest: 24, abdomen: 16, head: 58 },
  shoulder: { sh: 0, elbow: 40, chest: 26, head: 56 },
  armcircle: { sh: 0, elbow: 44, chest: 30, head: 62 }
};
const LAG_CACHE = {};
function lagTable(pattern) {
  if (LAG_CACHE[pattern]) return LAG_CACHE[pattern];
  const out = CH.map(function (c) { return LAG_BASE[c] || 0; });
  const ov = LAG_PAT[pattern];
  if (ov) {
    Object.keys(ov).forEach(function (k) {
      const v = ov[k];
      if (k === "hip") { out[CH.indexOf("hipLx")] = out[CH.indexOf("hipRx")] = v; }
      else if (k === "knee") { out[CH.indexOf("kneeL")] = out[CH.indexOf("kneeR")] = v; }
      else if (k === "foot") { out[CH.indexOf("footL")] = out[CH.indexOf("footR")] = v; }
      else if (k === "sh") { out[CH.indexOf("shLx")] = out[CH.indexOf("shRx")] = v; }
      else if (k === "elbow") { out[CH.indexOf("elbowL")] = out[CH.indexOf("elbowR")] = v; }
      else if (CH.indexOf(k) >= 0) out[CH.indexOf(k)] = v;
    });
  }
  LAG_CACHE[pattern] = out;
  return out;
}

/* 키별 ease — v0.8.2 의 "도착 이징"이 아니라 "그 키를 지날 때의 속도 비율"로 재해석합니다.
   1 = 이웃 키와 같은 흐름, 1 미만 = 그 키에서 느려짐, 1 초과 = 폭발적으로. */
function easeIn(kind) {
  if (kind === "dec") return 0.55;    // 도착하며 느려짐 — 내려놓는(이심성) 구간
  if (kind === "acc") return 1.25;    // 도착하며 빨라짐 — 밀어내는(구심성) 구간
  if (kind === "lin") return 1.0;
  return 0.85;                        // "io"/기본 — 부드럽게 이어짐
}

/* 곡선 = 한 채널의 (시각, 값, 기울기). 반복 동작은 이음새를 넘어 매끄럽게 잇도록
   첫 점과 끝 점을 같은 점으로 보고 순환 계산합니다. */
function buildCurve(keys, ci) {
  const T = [], V = [], E = [];
  for (let i = 0; i < keys.length; i++) {
    T.push(keys[i].t);
    V.push(flatten(keys[i].p)[ci]);
    E.push(keys[i].ease || null);
  }
  /* 끝 점이 시작 점의 복제(1.0 == 0)면 버리고, 이음새를 한 구간으로 이어 붙입니다.
     이렇게 해야 t=0.95~1.0 처럼 마지막 키 뒤 구간에서도 외삽이 아니라 보간이 됩니다. */
  let n = T.length;
  while (n > 2 && T[n - 1] >= 0.999 && Math.abs(V[n - 1] - V[0]) < 1e-6) {
    T.pop(); V.pop(); E.pop(); n--;
  }
  const M = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    if (n < 2) { M[0] = 0; break; }
    const p = (k === 0) ? n - 1 : k - 1;
    const q = (k === n - 1) ? 0 : k + 1;
    const tPrev = (k === 0) ? T[p] - 1 : T[p];                 // 순환: 앞 점은 1.0 만큼 뒤
    const tNext = (k === n - 1) ? T[0] + 1 : T[q];
    const dtP = Math.max(1e-6, T[k] - tPrev);
    const dtN = Math.max(1e-6, tNext - T[k]);
    const dvP = (V[k] - V[p]) / dtP;
    const dvN = (V[q] - V[k]) / dtN;
    let m = (dvP * dtN + dvN * dtP) / (dtP + dtN);             // Catmull-Rom(비균등)
    m *= easeIn(E[k]);                                         // 키별 속도 프로파일
    if (dvP * dvN <= 0) m = 0;                                 // 극점 = 자연 정지
    else {
      const lim = 3 * Math.min(Math.abs(dvP), Math.abs(dvN));
      if (Math.abs(m) > lim) m = (m < 0 ? -lim : lim);
    }
    M[k] = m;
  }
  /* 몸통은 pelvis·abdomen·chest 세 채널의 합이 판정값(trunk)이라 넘침을 0.6 배로 낮춥니다. */
  const trunkCh = (CH[ci] === "pelvis" || CH[ci] === "abdomen" || CH[ci] === "chest");
  return { T: T, V: V, M: M, arr: arrivalsOf(T, V, trunkCh ? 0.6 : 1) };
}

/* 정착 지점 — "멈추는" 키(들어오는 변화율이 있는데 나가는 변화율이 0/반대)를 찾습니다.
   넘침 크기는 그 구간에서 움직인 각도의 3.5%(최대 2.6°) — 속도가 아니라 폭 기준이라
   tempo 를 바꿔도 진폭이 그대로입니다. */
const SETTLE_MS = 240;
const SETTLE_MAX = 2.6;
const SETTLE_MIN = 8;
function arrivalsOf(T, V, scale) {
  const out = [];
  const n = T.length;
  for (let i = 0; i < n; i++) {
    const p = (i === 0) ? n - 1 : i - 1;
    const q = (i === n - 1) ? 0 : i + 1;
    const tPrev = (i === 0) ? T[p] - 1 : T[p];
    const tNext = (i === n - 1) ? T[0] + 1 : T[q];
    const dP = Math.max(1e-6, T[i] - tPrev);
    const dN = Math.max(1e-6, tNext - T[i]);
    const dvP = (V[i] - V[p]) / dP;
    const dvN = (V[q] - V[i]) / dN;
    if (Math.abs(dvN) > 0.5) continue;                         // 나가면서 계속 움직이면 도착이 아님
    if (Math.abs(dvP) < 1e-6) continue;
    const travel = Math.abs(V[i] - V[p]);
    if (travel < SETTLE_MIN) continue;
    const amp = Math.min(SETTLE_MAX, travel * 0.035) * (dvP < 0 ? -1 : 1) * (scale || 1);
    out.push({ t: T[i], amp: amp });
  }
  return out;
}

/* 정착 곡선 — sin²(πx)·e^(−3x). 양 끝에서 기울기가 0 이라 본 동작과 C1 으로 이어집니다.
   (사인파를 그대로 쓰면 도착 순간에 속도가 갑자기 생겨 오히려 튑니다 — 계측에서 확인.) */
const SETTLE_PEAK = (function () {
  let m = 1e-6;
  for (let i = 1; i < 400; i++) {
    const x = i / 400;
    const v = Math.sin(Math.PI * x) * Math.sin(Math.PI * x) * Math.exp(-3 * x);
    if (v > m) m = v;
  }
  return m;
})();

/* 가우시안 저역 통과(±1·2·3σ) — 가속도가 끊기지 않게. 정지 구간(300ms↑)은 값이 유지됩니다. */
const SMOOTH_W = [0.399, 0.242, 0.054, 0.0044];

/* 곡선 위 t(0~1) 의 값. 마지막 키에서 첫 키로 되돌아오는 이음새도 한 구간으로 이어
   계산하므로, 마지막 키 뒤(예: t=0.97)에서도 외삽이 아니라 순환 보간입니다. */
function evalCurve(c, t) {
  const T = c.T, V = c.V, M = c.M, n = T.length;
  t -= Math.floor(t);                                          // 0~1 순환
  let i = n - 1;
  for (let k = 0; k < n; k++) { if (t >= T[k]) i = k; else break; }
  const wrap = (i === n - 1);
  const t0 = T[i], t1 = wrap ? T[0] + 1 : T[i + 1];
  const v1 = wrap ? V[0] : V[i + 1];
  const m1 = wrap ? M[0] : M[i + 1];
  const dt = t1 - t0;
  if (!(dt > 0)) return V[i];
  let u = (t - t0) / dt;
  if (u < 0) u = 0;
  if (u > 1) u = 1;
  const uu = u * u, uuu = uu * u;
  const h00 = 2 * uuu - 3 * uu + 1, h10 = uuu - 2 * uu + u;
  const h01 = -2 * uuu + 3 * uu, h11 = uuu - uu;
  return h00 * V[i] + h10 * dt * M[i] + h01 * v1 + h11 * dt * m1;
}

function smoothCurve(c, t, sig) {
  if (!(sig > 0)) return evalCurve(c, t);
  let s = SMOOTH_W[0] * evalCurve(c, t);
  for (let k = 1; k < SMOOTH_W.length; k++) {
    s += SMOOTH_W[k] * (evalCurve(c, t + k * sig) + evalCurve(c, t - k * sig));
  }
  return s;
}

function settleCurve(c, ph, cycleMs) {
  if (!c.arr.length) return 0;
  const W = Math.min(SETTLE_MS, cycleMs * 0.22) / 1000;        // 초
  if (!(W > 0.02)) return 0;
  let s = 0;
  for (let i = 0; i < c.arr.length; i++) {
    const a = c.arr[i];
    let d = ph - a.t;
    d -= Math.floor(d);                                        // 0~1
    const sec = d * cycleMs / 1000;
    if (sec > W) continue;
    const x = sec / W;
    const sn = Math.sin(Math.PI * x);
    s += a.amp * Math.min(1, cycleMs / 2000) * (sn * sn * Math.exp(-3 * x)) / SETTLE_PEAK;
  }
  return s;
}

/* 채널 곡선 캐시 — POSES 는 정적이라 한 번만 만듭니다. */
const CURVE_CACHE = typeof WeakMap === "function" ? new WeakMap() : null;
function curvesOf(keys) {
  let c = CURVE_CACHE ? CURVE_CACHE.get(keys) : null;
  if (c) return c;
  c = CH.map(function (_, ci) { return buildCurve(keys, ci); });
  if (CURVE_CACHE) CURVE_CACHE.set(keys, c);
  return c;
}

/** 키프레임 배열에서 t(0~1) 위치의 자세를 구합니다.
 *  opt: {cycle: 사이클(ms), lags: 채널별 지연(ms) 배열, settle: bool, sigma: 위상 단위 σ} */
function samplePose(keys, t, opt) {
  if (!keys || !keys.length) return null;
  if (keys.length === 1) return keys[0].p;
  const o = opt || {};
  const cycle = o.cycle || 2000;
  const sig = o.sigma != null ? o.sigma : Math.min(40, Math.max(18, cycle * 0.011)) / cycle;
  const cs = curvesOf(keys);
  const v = new Array(CH.length);
  for (let ci = 0; ci < CH.length; ci++) {
    const lag = o.lags ? (o.lags[ci] || 0) : 0;
    const tt = t - lag / cycle;
    let val = smoothCurve(cs[ci], tt, sig);
    if (o.settle && cs[ci].arr.length) val += settleCurve(cs[ci], tt, cycle);
    v[ci] = val;
  }
  return buildPose(v);
}

/* 원형 하나의 시각 t 자세 — 겹침·정착·저역통과를 모두 적용한 실제 재생값. */
export function poseAt(pattern, t, opt) {
  const P = POSES[pattern];
  if (!P) return null;
  const o = opt || {};
  /* v0.9.1 — 모캡 클립은 겹침·정착·저역통과 없이 C1 보간만(키 시각에서 클립 값과 일치) */
  const clip = mocapClip(pattern);
  if (clip) return samplePose(clip.keys, t, { cycle: o.cycle || clip.cycle || 2000, sigma: 0 });
  const moving = P.acc === "anim" && !P.still;
  return samplePose(P.keys, t, {
    cycle: o.cycle || P.cycle || 2000,
    lags: moving && o.lags !== false ? lagTable(pattern) : null,
    settle: moving && o.settle !== false,
    sigma: o.sigma
  });
}

/** 자세에서 판정 지표를 뽑습니다 — _qa/make_angle_table.py 의 metrics() 와 같은 정의. */
export function anglesOf(p) {
  const abd = p.abdomen != null ? p.abdomen : (p.lean || 0) * 0.45;
  const cst = p.chest != null ? p.chest : (p.lean || 0) * 0.55;
  const hip = p.hipL ? p.hipL[0] : 0;
  const knee = p.kneeL || 0;
  return {
    hip: hip, hipR: p.hipR ? p.hipR[0] : 0,
    knee: knee, kneeR: p.kneeR || 0,
    trunk: (p.pelvis || 0) + abd + cst,
    ankle: knee - hip - (p.footL || 0),
    elbow: p.elbowL || 0,
    shoulder: p.shL ? p.shL[0] : 0, shoulderAbd: p.shL ? p.shL[1] : 0,
    head: p.head || 0, pelvis: p.pelvis || 0
  };
}

export { POSES };

export async function createAnim(container, opts) {
  const o = opts || {};
  if (!webglOK()) throw new Error("no-webgl");

  const BASE = o.tone != null ? o.tone : 0x3a7484;
  const BASE2 = o.tone2 != null ? o.tone2 : 0x356b7a;
  const ACCENT = o.accent != null ? o.accent : 0x18c2ae;
  const PATCH_BASE = o.patchTone != null ? o.patchTone : BASE2;
  const GEAR = o.gear != null ? o.gear : 0x8fa6b4;

  const wrap = document.createElement("div");
  wrap.className = "a3d-wrap" + (o.compact ? " a3d-compact" : "");
  wrap.innerHTML = '<canvas class="a3d-canvas" aria-label="3D 동작 마네킹 — 드래그로 회전"></canvas>' +
    '<span class="a3d-tag" hidden>정지 자세 · 표준 각도</span>' +
    '<div class="a3d-chips">' +
      '<button type="button" data-ch="guide" aria-pressed="true">가이드</button>' +
      '<button type="button" data-ch="view">정면</button>' +
      '<button type="button" data-ch="speed">1×</button>' +
      '<button type="button" data-ch="play" aria-pressed="true">❚❚</button>' +
      '<button type="button" data-ch="step" hidden>▸|</button>' +
    '</div>' +
    (o.compact ? '' : '<div class="a3d-bar"><button type="button" data-play aria-pressed="true">⏸ 일시정지</button>' +
      '<span class="a3d-hint">드래그로 회전</span></div>');
  container.appendChild(wrap);
  const canvas = wrap.querySelector("canvas");
  const tag = wrap.querySelector(".a3d-tag");
  const chips = wrap.querySelector(".a3d-chips");
  const chipGuide = wrap.querySelector('[data-ch="guide"]');
  const chipView = wrap.querySelector('[data-ch="view"]');
  const chipSpeed = wrap.querySelector('[data-ch="speed"]');
  const chipPlay = wrap.querySelector('[data-ch="play"]');
  const chipStep = wrap.querySelector('[data-ch="step"]');
  const VIEW_LABEL = { front: "정면", side: "측면", q34: "3·4" };

  const renderer = new THREE.WebGLRenderer({
    canvas, antialias: true, alpha: true, preserveDrawingBuffer: true,
    powerPreference: o.lowPower ? "low-power" : "default"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  if ("outputColorSpace" in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x7c8ea0, 1.3));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(1.8, 3, 2.6);
  scene.add(key);
  const back = new THREE.DirectionalLight(0xcdefff, 0.9);
  back.position.set(-2, 1.2, -2.4);
  scene.add(back);
  const fill = new THREE.DirectionalLight(0xffffff, 0.45);
  fill.position.set(-1.4, 0.4, 2);
  scene.add(fill);

  /* 바닥 — 접지가 눈에 보이게 하는 얇은 원판(장면 고정, 구도 계산에서 제외) */
  const floorMat = new THREE.MeshStandardMaterial({ color: 0xdfeaf0, roughness: 0.95, metalness: 0, transparent: true, opacity: 0.85 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 40), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.002;
  scene.add(floor);

  /* root = 회전(yaw) 그룹, body = 몸 기울임(root)·높이 그룹.
     yaw 를 바깥에 두어야 누운 동작을 **옆에서** 볼 수 있습니다. */
  const root = new THREE.Group();
  scene.add(root);
  const body = new THREE.Group();
  root.add(body);
  const gear = new THREE.Group();
  root.add(gear);
  const joints = {};
  const segs = {};
  const mat = {};
  const bone = {};   // 접지 계산용: {len, r}

  /* seg(name, parent, {at:[x,y,z], len, r, up}) — up:true면 관절 위쪽으로 뻗습니다 */
  function seg(name, parent, opts2) {
    const g = new THREE.Group();
    const at = opts2.at || [0, 0, 0];
    g.position.set(at[0], at[1], at[2]);
    parent.add(g);
    const length = opts2.len || 0.3;
    const radius = opts2.r || 0.07;
    const m = new THREE.MeshStandardMaterial({
      color: opts2.color || BASE, roughness: 0.55, metalness: 0.05
    });
    mat[name] = m;
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.02, length - radius * 2), 4, 12), m);
    mesh.position.y = (opts2.up ? 1 : -1) * length / 2;
    g.add(mesh);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.98, 14, 12), m);
    g.add(ball);
    joints[name] = g;
    segs[name] = mesh;
    bone[name] = { len: length, r: radius, up: !!opts2.up };
    return g;
  }

  /* 골반(0.95m) → 척추 → 가슴 → 목 → 머리 (위로) */
  const pelvis = seg("pelvis", body, { at: [0, 0.95, 0], len: 0.18, r: 0.115, up: true });
  const abdomen = seg("abdomen", pelvis, { at: [0, 0.15, 0], len: 0.16, r: 0.10, up: true });
  const chest = seg("chest", abdomen, { at: [0, 0.15, 0], len: 0.26, r: 0.12, up: true });
  const neck = seg("neck", chest, { at: [0, 0.26, 0], len: 0.10, r: 0.048, up: true });
  const head = seg("head", neck, { at: [0, 0.10, 0], len: 0.21, r: 0.088, up: true });

  /* 팔 — 어깨에서 아래로 */
  const armUL = seg("armUL", chest, { at: [0.165, 0.20, 0], len: 0.28, r: 0.052 });
  const armFL = seg("armFL", armUL, { at: [0, -0.28, 0], len: 0.26, r: 0.043 });
  const armUR = seg("armUR", chest, { at: [-0.165, 0.20, 0], len: 0.28, r: 0.052 });
  const armFR = seg("armFR", armUR, { at: [0, -0.28, 0], len: 0.26, r: 0.043 });

  /* 다리 — 골반에서 아래로 */
  const thighL = seg("thighL", pelvis, { at: [0.085, -0.02, 0], len: 0.42, r: 0.077 });
  const shinL = seg("shinL", thighL, { at: [0, -0.42, 0], len: 0.40, r: 0.055 });
  const footL = seg("footL", shinL, { at: [0, -0.40, 0], len: 0.15, r: 0.043 });
  const thighR = seg("thighR", pelvis, { at: [-0.085, -0.02, 0], len: 0.42, r: 0.077 });
  const shinR = seg("shinR", thighR, { at: [0, -0.42, 0], len: 0.40, r: 0.055 });
  const footR = seg("footR", shinR, { at: [0, -0.40, 0], len: 0.15, r: 0.043 });

  /* 접지 계산에 쓰는 뼈 목록(몸통·팔·다리 전부) */
  const CONTACT = ["pelvis", "abdomen", "chest", "neck", "head",
    "armUL", "armFL", "armUR", "armFR",
    "thighL", "shinL", "footL", "thighR", "shinR", "footR"];

  /* 근육 패치 — 그룹별로 재질 1개를 공유해 좌우가 같이 빛납니다. */
  const groups = {};
  const patchGeo = new THREE.SphereGeometry(1, 12, 8);
  (function buildPatches() {
    PATCHES.forEach(function (p) {
      const gkey = p[0], parent = joints[p[1]];
      if (!parent) return;
      if (!groups[gkey]) {
        groups[gkey] = { mat: new THREE.MeshStandardMaterial({ color: PATCH_BASE, roughness: 0.6, metalness: 0.02 }), meshes: [] };
      }
      const m = new THREE.Mesh(patchGeo, groups[gkey].mat);
      m.position.set(p[2], p[3], p[4]);
      m.scale.set(p[5], p[6], p[7]);
      parent.add(m);
      groups[gkey].meshes.push(m);
    });
  })();

  /* ---- 기구(의자·상자·바·케틀벨) — 바닥에 놓이므로 root 에 붙입니다 ---- */
  const gearMat = new THREE.MeshStandardMaterial({ color: GEAR, roughness: 0.7, metalness: 0.1 });
  const seatMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 0.44), gearMat);
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.05), gearMat);
  const seatLeg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.36), gearMat);
  const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.5), gearMat);
  const benchMesh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.07, 1.1), gearMat);
  const benchLegs = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.5), gearMat);
  const barMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 10), gearMat);
  barMesh.rotation.z = Math.PI / 2;
  const kbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 12), gearMat);
  [seatMesh, seatBack, seatLeg, stepMesh, benchMesh, benchLegs, barMesh, kbMesh].forEach(function (m) { m.visible = false; gear.add(m); });
  stepMesh.position.set(0, 0.15, 0.46);

  /* ---- 정렬 가이드선 — 장면 고정 좌표(월드)에 얇은 반투명 선 ----
     지오메트리는 한 번만 만들고 위치 값만 갱신합니다(iOS 발열 대비). */
  const guideMat = new THREE.LineBasicMaterial({ color: 0x6c93a6, transparent: true, opacity: 0.55 });
  const guideGroup = new THREE.Group();
  scene.add(guideGroup);
  function mkLine(n) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const l = new THREE.Line(g, guideMat);
    l.frustumCulled = false;
    guideGroup.add(l);
    return { line: l, geo: g, n: n };
  }
  const gLine = { kneeL: mkLine(2), kneeR: mkLine(2), hip: mkLine(2), spine: mkLine(3) };
  const vG1 = new THREE.Vector3(), vG2 = new THREE.Vector3(), vG3 = new THREE.Vector3();
  function setLine(L, pts) {
    const a = L.geo.attributes.position;
    for (let i = 0; i < pts.length; i++) a.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
    a.needsUpdate = true;
    L.geo.setDrawRange(0, pts.length);
  }
  /* 기구는 root(회전 그룹) 안에 있습니다 — 월드 좌표를 root-로컬로 변환해 넣습니다. */
  function setGear(mesh, wx, wy, wz) {
    const a = -root.rotation.y, c = Math.cos(a), s = Math.sin(a);
    mesh.position.set(wx * c + wz * s, wy, -wx * s + wz * c);
  }

  function updateGuides() {
    const kind = GUIDE[state.pattern];
    const show = state.guide && !!kind;
    guideGroup.visible = !!show;
    if (!show) return;
    gLine.kneeL.line.visible = gLine.kneeR.line.visible = (kind === "knee");
    gLine.hip.line.visible = (kind === "hip");
    gLine.spine.line.visible = (kind === "spine");
    if (kind === "knee") {
      /* 무릎관절 → 지면 수직선(발끝 위에 오는지) */
      joints.shinL.getWorldPosition(vG1);
      vG2.set(vG1.x, 0.012, vG1.z);
      setLine(gLine.kneeL, [vG1, vG2]);
      joints.shinR.getWorldPosition(vG1);
      vG2.set(vG1.x, 0.012, vG1.z);
      setLine(gLine.kneeR, [vG1, vG2]);
    } else if (kind === "hip") {
      joints.thighL.getWorldPosition(vG1);
      joints.thighR.getWorldPosition(vG2);
      vG1.add(vG2).multiplyScalar(0.5);
      vG3.set(vG1.x, 0.012, vG1.z);
      setLine(gLine.hip, [vG1, vG3]);
    } else if (kind === "spine") {
      joints.footL.getWorldPosition(vG1);
      joints.footR.getWorldPosition(vG2);
      vG1.add(vG2).multiplyScalar(0.5);
      joints.pelvis.getWorldPosition(vG2);
      joints.head.getWorldPosition(vG3);
      setLine(gLine.spine, [vG1, vG2, vG3]);
    }
  }

  /* 뒤쪽 근육이면 뒤 3/4 시점(LYING·POSTERIOR·azFor 는 모듈 위에 있습니다) */

  const state = {
    pattern: o.pattern || "squat",
    playing: true,
    az: 20,
    azTarget: 20,
    userRot: false,
    t0: performance.now(),
    phase: 0,
    lastNow: 0,
    stepBy: 0,
    speed: 1,
    /* v0.8.3 — 반복마다 ±5% 주기 편차(기계적 반복 제거) · 호흡·체중 이동 */
    jit: 1,
    br: 0,
    sway: 0,
    roll: 0,
    headYaw: 0,
    breathOn: true,
    guide: true,
    viewPick: null,
    onBeat: null,
    muscles: [],
    hitOverride: Array.isArray(o.hit) ? o.hit.slice() : null,
    fitX: 0,
    fitY: 0.87,
    fitW: 0.6,
    fitH: 1.75,
    fitD: 0.3,
    fitAt: 0
  };
  /* 가이드·시점 선택은 화면을 옮겨도 유지(W: 사용자가 고른 시점 유지) */
  if (VIEW_PICK) state.viewPick = VIEW_PICK;
  if (GUIDE_ON != null) state.guide = GUIDE_ON;

  /* 지금 그려지는 자세의 yaw — 모캡 클립은 자기 yaw, 아니면 원형/첫 키 yaw.
     yaw 는 원형 항목이 아니라 **키 안에** 있어서(P.yaw 는 v0.8.3까지 늘 undefined) 키 값을 같이 봅니다. */
  function activeYaw() {
    const P = POSES[state.pattern];
    if (!P) return 0;
    const clip = mocapClip(state.pattern);
    if (clip) return clip.keys[0].p.yaw || 0;
    const keyYaw = P.keys && P.keys[0] && P.keys[0].p && P.keys[0].p.yaw;
    return P.yaw != null ? P.yaw : (keyYaw || 0);
  }

  function applyView() {
    const P = POSES[state.pattern];
    if (!P) return;
    const mode = state.viewPick || defaultView(state.pattern, state.muscles);
    const base = (mode === "q34" && azFor(state.muscles, state.pattern) === 205) ? 205 : VIEWS[mode];
    /* v0.9.1 — 실제로 그려지는 yaw 로 카메라를 맞춥니다.
       빼먹으면 엎드린 원형(푸시업·플랭크 등 yaw 90)이 측면이 아니라 머리·발끝 정면에서 보입니다.
       모캡 클립은 자기 yaw 를 들고 오므로 클립 것을 우선합니다. */
    const yaw = activeYaw();
    state.azTarget = base - yaw;
    state.yawUsed = yaw;
    state.userRot = false;
  }

  function paintChips() {
    const P = POSES[state.pattern];
    const mode = state.viewPick || (P ? defaultView(state.pattern, state.muscles) : "front");
    if (chipGuide) {
      chipGuide.textContent = state.guide ? "가이드 ON" : "가이드 OFF";
      chipGuide.setAttribute("aria-pressed", state.guide ? "true" : "false");
      chipGuide.classList.toggle("on", state.guide);
    }
    if (chipView) chipView.textContent = VIEW_LABEL[mode] || "정면";
    if (chipSpeed) chipSpeed.textContent = (state.speed === 0.5 ? "0.5×" : "1×");
    if (chipPlay) {
      chipPlay.textContent = state.playing ? "❚❚" : "▸";
      chipPlay.setAttribute("aria-pressed", state.playing ? "true" : "false");
    }
    if (chipStep) chipStep.hidden = state.playing;
  }

  if (chips) {
    chips.addEventListener("click", function (e) {
      const b = e.target.closest("[data-ch]");
      if (!b) return;
      const ch = b.getAttribute("data-ch");
      if (ch === "guide") { state.guide = !state.guide; GUIDE_ON = state.guide; }
      else if (ch === "view") {
        const P = POSES[state.pattern];
        const order = ["front", "side", "q34"];
        const cur = state.viewPick || (P ? defaultView(state.pattern, state.muscles) : "front");
        const nx = order[(order.indexOf(cur) + 1) % order.length];
        state.viewPick = nx; VIEW_PICK = nx;
      }
      else if (ch === "speed") state.speed = state.speed === 0.5 ? 1 : 0.5;
      else if (ch === "play") state.playing = !state.playing;
      else if (ch === "step") state.stepBy = 1;
      if (ch === "view") applyView();
      paintChips();
      e.stopPropagation();
    });
    /* 버튼을 누를 때 캔버스 드래그가 시작되지 않게 */
    chips.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
  }

  /* 구도 자동 맞춤 — 누운 동작은 몸이 가로로 퍼져 고정 카메라로는 화면을 벗어납니다.
     0.2초마다 바운딩 박스를 재서 몸 전체가 들어오는 거리를 씁니다. */
  const fitBox = new THREE.Box3();
  const fitCenter = new THREE.Vector3();
  const fitSize = new THREE.Vector3();
  const FOV_RAD = 30 * D2R;
  function refit() {
    try {
      fitBox.setFromObject(root);
      if (!isFinite(fitBox.min.x) || !isFinite(fitBox.max.y)) return;
      fitBox.getCenter(fitCenter);
      fitBox.getSize(fitSize);
      state.fitX = fitCenter.x - root.position.x;   // 체중 이동(호흡)은 카메라가 따라가지 않게
      state.fitY = fitCenter.y;
      state.fitW = fitSize.x;
      state.fitH = fitSize.y;
      state.fitD = fitSize.z;
    } catch (e) { console.warn("[anim3d] 구도 계산 실패", e && e.message); }
  }
  function camDist() {
    var asp = camera.aspect || 1;
    var need = Math.max(state.fitH, state.fitW / asp, state.fitD / asp);
    var d = (Math.max(0.42, need) / 2) / Math.tan(FOV_RAD / 2) * (o.compact ? 1.04 : 1.14);
    return Math.max(o.compact ? 2.2 : 2.6, Math.min(9, d));
  }

  function paintColors() {
    const any = state.muscles.length > 0;
    Object.keys(mat).forEach(function (k) {
      const base = (k === "chest" || k === "pelvis") ? BASE2 : BASE;
      mat[k].color.setHex(shade(base, any ? 0.8 : 1));
      mat[k].emissive.setHex(0x000000);
      mat[k].emissiveIntensity = 0;
    });
    Object.keys(groups).forEach(function (k) {
      groups[k].mat.color.setHex(shade(PATCH_BASE, any ? 0.9 : 1));
      groups[k].mat.emissive.setHex(0x000000);
      groups[k].mat.emissiveIntensity = 0;
    });
  }

  function validHits(keys) {
    return (keys || []).filter(function (k) { return !!GROUP_SEG[k]; });
  }

  function setPattern(p) {
    state.pattern = POSES[p] ? p : null;
    const P = POSES[state.pattern];
    /* v0.9.1 — 모캡 클립은 이 원형이 처음 띄워질 때 1번만 받습니다(lazy). 실패는 폴백 */
    if (state.pattern && MOCAP[state.pattern]) loadMocap(state.pattern);
    if (tag) {
      tag.hidden = !(P && P.acc === "still");
      tag.textContent = "정지 자세 · 표준 각도";
    }
    if (!P) return;
    state.phase = 0;
    rollJitter();
    state.azTarget = state.userRot ? state.azTarget : 0;
    applyView();
    state.muscles = state.hitOverride && state.hitOverride.length
      ? validHits(state.hitOverride)
      : validHits(P.muscle || []);
    state.fitAt = 0;
    paintChips();
    paintColors();
  }

  /** 타격 부위 교체 — 빈 배열이면 동작 기본값으로 돌아갑니다. */
  function setHit(keys) {
    state.hitOverride = Array.isArray(keys) && keys.length ? keys.slice() : null;
    const P = POSES[state.pattern];
    state.muscles = state.hitOverride
      ? validHits(state.hitOverride)
      : validHits((P && P.muscle) || []);
    paintColors();
  }

  /* ---- 발목 솔버 -------------------------------------------------------
     정강이의 월드 회전을 읽어 발의 월드 자세를 "지면 기준"으로 다시 잡습니다.
     foot 값 + = 발끝 내림(발바닥굴곡), − = 발끝 들림. */
  const qTmp = new THREE.Quaternion();
  const qDes = new THREE.Quaternion();
  const AX = new THREE.Vector3(1, 0, 0);
  const AY = new THREE.Vector3(0, 1, 0);
  const qYaw = new THREE.Quaternion();
  function solveFoot(footJoint, shinJoint, footDeg) {
    const pitch = -Math.PI / 2 + (footDeg || 0) * D2R;
    qYaw.setFromAxisAngle(AY, root.rotation.y);
    qDes.setFromAxisAngle(AX, pitch);
    qYaw.multiply(qDes);                       // 바라보는 방향 + 발끝 기울기
    shinJoint.getWorldQuaternion(qTmp);
    qTmp.invert().multiply(qYaw);              // 부모(정강이) 기준으로 역보정
    footJoint.quaternion.copy(qTmp);
  }

  /* ---- 지면 접지 솔버 ---------------------------------------------------
     몸에서 가장 낮은 점(캡슐 양 끝 − 반지름)을 재서 그 점이 y=0 이 되게 내립니다. */
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  function groundMinY() {
    let min = Infinity;
    for (let i = 0; i < CONTACT.length; i++) {
      const nm = CONTACT[i];
      const j = joints[nm];
      if (!j) continue;
      const b = bone[nm];
      j.getWorldPosition(vA);
      vB.set(0, b.up ? b.len : -b.len, 0);
      j.localToWorld(vB);
      const lo = Math.min(vA.y, vB.y) - b.r;
      if (lo < min) min = lo;
    }
    return min;
  }

  function apply(p) {
    const P = POSES[state.pattern];
    /* v0.8.3 — 호흡·체중 이동(미세 흔들림).
       판정 대상 관절각이 아닌 축(좌우 이동 · 몸통 기울기 · 흉곽 부피 · 목 좌우)에만 넣습니다.
       그래서 문헌 각도 대조값은 1도도 변하지 않습니다(_qa/qa_v083_natural.py E). */
    const br = state.breathOn ? (state.br || 0) : 0;
    const sw = state.breathOn ? (state.sway || 0) : 0;
    root.position.x = sw * 0.009;                              // 좌우 체중 이동 0.9cm
    root.position.z = 0;
    root.rotation.y = (state.az + (p.yaw || 0)) * D2R;
    body.rotation.set((p.root || 0) * D2R, 0, ((p.roll || 0) + (state.breathOn ? (state.roll || 0) : 0)) * D2R);
    body.position.set(0, 0, p.rootZ || 0);   // v0.9.1 모캡: 골반 수평 보정(0이면 종전과 동일)
    pelvis.rotation.x = (p.pelvis || 0) * D2R;
    abdomen.rotation.x = (p.abdomen != null ? p.abdomen : (p.lean || 0) * 0.45) * D2R;
    chest.rotation.x = (p.chest != null ? p.chest : (p.lean || 0) * 0.55) * D2R;
    neck.rotation.x = (p.head || 0) * D2R;
    neck.rotation.y = (state.breathOn ? (state.headYaw || 0) : 0) * D2R;
    /* 흉곽·복부 부피 호흡 — 각도가 아니라 메쉬 배율이라 관절각에 영향이 없습니다. */
    if (segs.chest) segs.chest.scale.set(1 + br * 0.012, 1, 1 + br * 0.022);
    if (segs.abdomen) segs.abdomen.scale.set(1 + br * 0.010, 1, 1 + br * 0.016);
    /* z 회전 부호: 왼쪽(+x)은 +, 오른쪽(−x)은 − 여야 몸 밖(벌림)으로 갑니다. */
    armUL.rotation.set(-p.shL[0] * D2R, p.shL[2] * D2R, p.shL[1] * D2R);
    armUR.rotation.set(-p.shR[0] * D2R, -p.shR[2] * D2R, -p.shR[1] * D2R);
    armFL.rotation.x = -p.elbowL * D2R;
    armFR.rotation.x = -p.elbowR * D2R;
    thighL.rotation.set(-p.hipL[0] * D2R, p.hipL[2] * D2R, p.hipL[1] * D2R);
    thighR.rotation.set(-p.hipR[0] * D2R, -p.hipR[2] * D2R, -p.hipR[1] * D2R);
    shinL.rotation.x = p.kneeL * D2R;
    shinR.rotation.x = p.kneeR * D2R;

    /* ① 발목 먼저 — 정강이 회전만 알면 되므로 위치와 무관합니다. */
    body.updateMatrixWorld(true);
    solveFoot(footL, shinL, p.footL);
    solveFoot(footR, shinR, p.footR);
    body.updateMatrixWorld(true);

    /* ② 접지 — 가장 낮은 점을 y=0 으로 */
    const low = groundMinY();
    if (isFinite(low)) body.position.y = -low + (p.lift || 0);

    /* ③ 기구 위치 — 몸의 실제 위치를 보고 바닥에 놓습니다. */
    const eq = (P && P.eq) || null;
    seatMesh.visible = seatBack.visible = seatLeg.visible = (eq === "seat");
    stepMesh.visible = (eq === "step");
    benchMesh.visible = benchLegs.visible = (eq === "bench");
    barMesh.visible = (eq === "bar" || eq === "bench");
    kbMesh.visible = (eq === "kb");
    body.updateMatrixWorld(true);
    if (eq === "seat") {
      pelvis.getWorldPosition(vA);
      const top = vA.y - 0.10;
      setGear(seatMesh, vA.x, top - 0.03, vA.z - 0.02);
      setGear(seatLeg, vA.x, top - 0.24, vA.z - 0.02);
      setGear(seatBack, vA.x, vA.y + 0.12, vA.z - 0.26);
    } else if (eq === "bar") {
      chest.getWorldPosition(vA);
      const h = vA.y + 0.62;
      setGear(barMesh, vA.x, h, vA.z + 0.02);
    } else if (eq === "bench") {
      /* 누운 몸의 등 아래에 벤치 — 머리 방향으로 길게 */
      pelvis.getWorldPosition(vA);
      setGear(benchMesh, vA.x, vA.y - 0.15, vA.z - 0.34);
      setGear(benchLegs, vA.x, vA.y - 0.45, vA.z - 0.3);
      /* 바는 두 손 위 — 손은 아래팔 끝입니다. */
      joints.armFL.getWorldPosition(vA);
      vB.set(0, -0.26, 0);
      joints.armFL.localToWorld(vB);
      setGear(barMesh, vB.x, vB.y + 0.01, vB.z);
    } else if (eq === "step") {
      joints.footL.getWorldPosition(vA);
      vB.set(0, -0.14, 0);
      joints.footL.localToWorld(vB);
      setGear(stepMesh, vB.x, vB.y - 0.15, vB.z - 0.05);
    } else if (eq === "kb") {
      armFL.getWorldPosition(vA);
      vB.set(0, -0.26, 0);
      armFL.localToWorld(vB);
      setGear(kbMesh, vB.x, vB.y, vB.z);
    }
    updateGuides();
  }

  function resize() {
    const hostEl = wrap.parentNode && wrap.parentNode.clientWidth ? wrap.parentNode : container;
    const hostW = Math.max(140, (hostEl && hostEl.clientWidth) || wrap.clientWidth || 240);
    const hostH = (wrap.parentNode && wrap.parentNode.clientHeight) || o.height || 0;
    let w, h;
    if (o.compact) {
      h = Math.max(120, Math.min(hostH || 184, Math.round(hostW * 0.66)));
      w = Math.min(hostW, Math.round(h * 1.25));
    } else {
      w = Math.max(160, hostW);
      h = Math.max(150, Math.min(280, Math.round(w * 0.92)));
    }
    renderer.setSize(w, h, false);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.set(state.fitX, state.fitY + 0.02, camDist());
    camera.lookAt(state.fitX, state.fitY, 0);
  }

  let dragging = false, lastX = 0, last = 0, raf = 0, vis = true;
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    state.az -= (e.clientX - lastX) * 0.8;
    state.azTarget = state.az;
    state.userRot = true;
    lastX = e.clientX;
  });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("pointercancel", () => { dragging = false; });
  const playBtn = wrap.querySelector("[data-play]");
  if (playBtn) {
    playBtn.addEventListener("click", (e) => {
      state.playing = !state.playing;
      e.currentTarget.textContent = state.playing ? "⏸ 일시정지" : "▶ 재생";
      e.currentTarget.setAttribute("aria-pressed", state.playing ? "true" : "false");
    });
  }

  /* 반복마다 ±5% — 사람은 같은 주기로 정확히 반복하지 않습니다. */
  function rollJitter() { state.jit = 0.95 + Math.random() * 0.1; }

  /* 지금 원형의 1회 시간(ms) — 모캡 클립이 있으면 클립 meta.cycle_ms 가 우선입니다. */
  function cycleOf(pat) {
    const c = mocapClip(pat);
    const P = POSES[pat];
    return (c ? c.cycle : (P && P.cycle)) || 2000;
  }

  /* 지금 원형의 시각 t 자세 — 겹침(위상 지연)·정착·저역통과를 모두 적용한 재생값. */
  function sampleAt(t) {
    const P = POSES[state.pattern];
    if (!P) return null;
    /* v0.9.1 — 모캡 클립(30Hz 실측)은 겹침·정착·저역통과를 끄고 C1 보간만 합니다.
       키 시각에서 값이 클립과 정확히 일치하고, 부드러움은 30Hz 키 자체가 냅니다. */
    const clip = mocapClip(state.pattern);
    if (clip) {
      return samplePose(clip.keys, t, { cycle: (clip.cycle || 2000) * state.jit / (state.speed || 1), sigma: 0 });
    }
    const moving = P.acc === "anim" && !P.still;
    return samplePose(P.keys, t, {
      cycle: ((P.cycle || 2000) * state.jit) / (state.speed || 1),
      lags: moving ? lagTable(state.pattern) : null,
      settle: moving
    });
  }
  /* 저사양(iOS 플레이어)은 30fps, 가이드·검수 화면은 60fps 로 그립니다. */
  const FRAME_MS = o.lowPower ? 33 : 16;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!vis || document.hidden) return;
    if (now - last < FRAME_MS) return;
    last = now;
    const P = POSES[state.pattern];
    if (!P) return;
    const cycle = cycleOf(state.pattern) * state.jit / (state.speed || 1);
    const dt = state.lastNow ? now - state.lastNow : 0;
    state.lastNow = now;
    /* 호흡 0.23Hz · 체중 이동 0.21Hz · 몸통 미세 기울기 · 목 좌우 — 시간 기준이라
       멈춰 있어도(일시정지) 마네킹이 살아 있습니다. */
    const sec = now / 1000;
    state.br = Math.sin(sec * 2 * Math.PI * 0.23);
    state.sway = Math.sin(sec * 2 * Math.PI * 0.21 + 1.1);
    state.roll = Math.sin(sec * 2 * Math.PI * 0.17 + 2.3) * 0.16;
    state.headYaw = Math.sin(sec * 2 * Math.PI * 0.13 + 0.7) * 0.6;
    const prev = state.phase;
    if (state.playing && P.acc === "anim" && !P.still) {
      state.phase += dt / cycle;
      if (state.phase >= 1) { state.phase -= Math.floor(state.phase); rollJitter(); }
    }
    if (state.stepBy) {
      state.phase = (state.phase + state.stepBy * (1 / 12) + 1) % 1;
      state.stepBy = 0;
    }
    if (Math.abs(state.azTarget - state.az) > 0.4) {
      state.az += (state.azTarget - state.az) * 0.14;
    }
    /* v0.9.1 — 클립이 늦게 도착하면 yaw 가 달라집니다(푸시업 절차적 90° vs 클립 0°).
       사용자가 직접 돌려 보지 않았으면 시점을 다시 맞춥니다. */
    if (!state.userRot && Math.abs(activeYaw() - (state.yawUsed || 0)) > 1e-6) applyView();
    const cur = sampleAt(state.phase);
    apply(cur);
    /* 동작의 "힘 쓰는 지점"에서 한 번 — 0.5배속이면 간격도 같이 늘어납니다.
       모캡 클립은 키가 30Hz 로 촘촘해 키[1] 이 힘 쓰는 지점이 아닙니다 — 클립의 박자 지점을 씁니다. */
    const mc = mocapClip(state.pattern);
    const beat = mc ? mc.effort : (P.keys && P.keys[1] ? P.keys[1].t : null);
    if (state.onBeat && beat != null && state.playing && P.acc === "anim" && P.keys.length > 2) {
      if (prev < beat && state.phase >= beat) { try { state.onBeat(); } catch (e) { console.warn("[anim3d] 큐 실패", e && e.message); } }
    }
    if (now - state.fitAt > 200) { state.fitAt = now; refit(); }
    camera.position.set(state.fitX, state.fitY + 0.02, camDist());
    camera.lookAt(state.fitX, state.fitY, 0);
    const pulse = 0.5 + 0.5 * Math.sin(now / 320);
    state.muscles.forEach((name) => {
      const segNames = GROUP_SEG[name] || [];
      segNames.forEach((sn) => {
        const m = mat[sn];
        if (!m) return;
        m.emissive.setHex(ACCENT);
        m.emissiveIntensity = 0.30 + pulse * 0.34;
        m.color.setHex(ACCENT);
      });
      const g = groups[name];
      if (g) {
        g.mat.emissive.setHex(ACCENT);
        g.mat.emissiveIntensity = 0.26 + pulse * 0.36;
        g.mat.color.setHex(ACCENT);
      }
    });
    renderer.render(scene, camera);
  }

  setPattern(state.pattern);
  state.az = state.azTarget;
  paintChips();
  const firstPose = sampleAt(0);
  if (firstPose) apply(firstPose);
  refit();
  let resizeRaf = 0;
  let observer = null;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
  }
  if ("ResizeObserver" in window) {
    observer = new ResizeObserver(scheduleResize);
    observer.observe(wrap);
    if (wrap.parentNode) observer.observe(wrap.parentNode);
  } else window.addEventListener("resize", scheduleResize);
  resize();
  raf = requestAnimationFrame(frame);

  return {
    el: wrap,
    setPattern,
    setHit,
    getPattern() { return state.pattern; },
    getHit() { return state.muscles.slice(); },
    setVisible(v) { vis = !!v; },
    /* ---- v0.8.2 — 시점·가이드선·배속·한 프레임 ---- */
    setView(mode) { state.viewPick = VIEWS[mode] != null ? mode : null; applyView(); },
    getView() { return state.viewPick || defaultView(state.pattern, state.muscles); },
    setGuide(on) { state.guide = !!on; if (guideGroup) guideGroup.visible = state.guide; paintChips(); },
    getGuide() { return state.guide; },
    setSpeed(x) { state.speed = x === 0.5 ? 0.5 : 1; paintChips(); },
    getSpeed() { return state.speed; },
    pauseDemo() { state.playing = false; paintChips(); },
    playDemo() { state.playing = true; paintChips(); },
    isPlaying() { return state.playing; },
    stepFrame() { state.playing = false; state.stepBy = (state.stepBy || 0) - 1; paintChips(); },
    /* QA·검수용 — 특정 국면(0~1)에서 멈춥니다. */
    setPhase(t) { state.phase = Math.max(0, Math.min(0.999, t || 0)); state.playing = false; paintChips(); },
    effortPhase() {
      const mc = mocapClip(state.pattern);
      if (mc) return mc.effort;
      const P = POSES[state.pattern];
      return P && P.keys && P.keys[1] ? P.keys[1].t : 0;
    },
    onBeat(fn) { state.onBeat = fn; },
    /* ---- v0.8.3 — 자연스러움 계측·캐프처 ---- */
    cycleMs() { return cycleOf(state.pattern) * state.jit / (state.speed || 1); },
    baseCycleMs() { return cycleOf(state.pattern); },
    /* 정지 구간의 가운데 — 검수는 여기서 각도를 읽습니다(겹침·정착이 모두 끝난 지점). */
    holdPhase() {
      const P = POSES[state.pattern];
      if (!P || !P.keys || P.keys.length < 3) return 0;
      return (P.keys[1].t + P.keys[2].t) / 2;
    },
    angles() { return anglesOf(sampleAt(state.phase) || {}); },
    sample(t) { return sampleAt(t); },
    setBreath(on) { state.breathOn = !!on; },
    /* 한 장면을 지금 바로 그립니다 — 영상·스틸 캐프처용(프레임 대기 없이). */
    draw(t) {
      if (t != null) state.phase = Math.max(0, Math.min(0.999999, t));
      const cur = sampleAt(state.phase);
      if (cur) apply(cur);
      renderer.render(scene, camera);
      return cur;
    },
    /* QA·검수용 — 지금 자세의 실제 수치(접지 확인)를 돌려줍니다. */
    probe() {
      const P = POSES[state.pattern];
      const cur = sampleAt(state.phase);
      body.updateMatrixWorld(true);
      let min = Infinity;
      for (let i = 0; i < CONTACT.length; i++) {
        const nm = CONTACT[i], j = joints[nm];
        if (!j) continue;
        const b = bone[nm];
        j.getWorldPosition(vA);
        vB.set(0, b.up ? b.len : -b.len, 0);
        j.localToWorld(vB);
        min = Math.min(min, vA.y - b.r, vB.y - b.r);
      }
      return {
        pattern: state.pattern, acc: P ? P.acc : null, minY: min, phase: state.phase,
        angles: anglesOf(cur || {}),
        cycle: cycleOf(state.pattern) * state.jit / (state.speed || 1),
        mocap: !!mocapClip(state.pattern),
        jit: state.jit,
        sway: root.position.x,
        breath: state.br,
        chestScale: segs.chest ? segs.chest.scale.x : 1,
        pelvisY: (function () { pelvis.getWorldPosition(vA); return vA.y; })(),
        headY: (function () { head.getWorldPosition(vA); return vA.y; })(),
        lift: cur ? (cur.lift || 0) : 0,
        /* 검수용 — 아래팔 끝(손)의 월드 좌표. 손이 바닥에 붙어 있는지 재는 값입니다. */
        wrist: (function () {
          joints.armFL.getWorldPosition(vA);
          vB.set(0, -0.26, 0);
          joints.armFL.localToWorld(vB);
          return { x: vB.x, y: vB.y, z: vB.z };
        })(),
        fit: { x: state.fitX, y: state.fitY, h: state.fitH, w: state.fitW, d: state.fitD, dist: camDist(), az: state.az },
        pose: cur
      };
    },
    dispose() {
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (observer) { try { observer.disconnect(); } catch (e) { console.warn("[anim3d] 크기 감시 해제 실패", e && e.message); } }
      else window.removeEventListener("resize", scheduleResize);
      Object.keys(segs).forEach((k) => segs[k].geometry.dispose());
      Object.keys(mat).forEach((k) => mat[k].dispose());
      Object.keys(groups).forEach((k) => groups[k].mat.dispose());
      [floorMat, gearMat].forEach(function (m) { m.dispose(); });
      [floor, seatMesh, seatBack, seatLeg, stepMesh, benchMesh, benchLegs, barMesh, kbMesh].forEach(function (m) { if (m.geometry) m.geometry.dispose(); });
      patchGeo.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) { try { renderer.forceContextLoss(); } catch (e) { console.warn("[anim3d] WebGL 컨텍스트 해제 실패", e && e.message); } }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
  };
}
