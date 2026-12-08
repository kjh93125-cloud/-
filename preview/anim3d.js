/* ============================================================
   3D 동작 가이드 — v0.8.1 (anim3d.js)
   · 16개 동작 패턴(스쿼트·힌지·런지·브리지·밀기·당기기·어깨·코어·유산소·걷기·
     수영·가동성·중둔근·어깨돌리기·팔벌려뛰기·호흡)을
     관절 각도 키프레임 2개(시작↔끝)로 2초 루프 재생합니다.
   · 자극 근육은 **몸통 메쉬 + 근육 패치**를 강조색(기본 청록, 플레이어는 코랄)으로
     칠하고 부드럽게 펄스 발광합니다. 패치는 앞/뒤를 구분합니다
     (앞허벅지=quads ↔ 뒷허벅지=hamstrings, 가슴 ↔ 등, 이두 ↔ 삼두).
   · 드래그로 회전, 재생/일시정지(compact 모드에서는 숨김).
   · WebGL 실패 시 호출측이 기존 2컷 SVG(exercise-figs.js)를 그대로 씁니다.

   ※ 자산 메모: 이 마네킹은 three.js 기본 도형(캡슐·구)으로 코드에서 조립한 리그입니다.
     외부 캐릭터·애니메이션 파일을 쓰지 않습니다(다운로드 의존·라이선스 이슈 0).
   ※ 좌표계: y 위, +z 앞. 사람은 +z 쪽을 바라봅니다.
     thigh.rotation.x = −(hip) 이면 무릎이 앞으로, shin.rotation.x = +(knee) 이면 발뒤꿈치가 뒤로 갑니다.
   ============================================================ */
import * as THREE from "./vendor/three.module.js";

const D2R = Math.PI / 180;

function pose(o) {
  return Object.assign({
    root: 0,        // 몸 전체 기울임(°): −=등 대고 눕기, +=엎드리기
    yaw: 0,         // 눕는 동작은 90° 돌려 옆에서 봅니다
    rootY: 0.95,    // 골반 높이(m)
    lean: 0,        // 상체 숙임(+)
    hipL: [0, 3], hipR: [0, 3],   // [앞으로 들기, 옆으로 벌리기]
    kneeL: 0, kneeR: 0,
    shL: [0, 7], shR: [0, 7],     // [앞으로 들기, 옆으로 벌리기]
    elbowL: 0, elbowR: 0,
    head: 0
  }, o || {});
}

const POSES = {
  /* 무릎 굽혀 앉았다 일어서기 */
  squat: {
    a: pose({ lean: 8, hipL: [78, 7], hipR: [78, 7], kneeL: 95, kneeR: 95, shL: [78, 8], shR: [78, 8] }),
    b: pose({ lean: 2, hipL: [3, 3], hipR: [3, 3], kneeL: 5, kneeR: 5, shL: [6, 5], shR: [6, 5] }),
    muscle: ["quads", "glutes"]
  },
  /* 엉덩이 접으며 숙이기(데드리프트·RDL) */
  hinge: {
    a: pose({ lean: 5, shL: [4, 4], shR: [4, 4] }),
    b: pose({ lean: 62, hipL: [30, 4], hipR: [30, 4], kneeL: 24, kneeR: 24, shL: [30, 4], shR: [30, 4] }),
    muscle: ["hamstrings", "glutes"]
  },
  lunge: {
    a: pose({ shL: [4, 5], shR: [4, 5] }),
    b: pose({ lean: 8, hipL: [72, 4], hipR: [-18, 4], kneeL: 86, kneeR: 38, shL: [8, 6], shR: [8, 6] }),
    muscle: ["quads", "glutes"]
  },
  /* 누워서 엉덩이 들기 */
  bridge: {
    a: pose({ root: -86, yaw: 90, rootY: 0.32, lean: -4, hipL: [56, 10], hipR: [56, 10], kneeL: 76, kneeR: 76, shL: [0, 44], shR: [0, 44] }),
    b: pose({ root: -86, yaw: 90, rootY: 0.46, lean: -4, hipL: [8, 10], hipR: [8, 10], kneeL: 30, kneeR: 30, shL: [0, 42], shR: [0, 42] }),
    muscle: ["glutes", "hamstrings"]
  },
  /* 가슴 밀기(푸시업·프레스) */
  push: {
    a: pose({ lean: 3, shL: [34, 16], shR: [34, 16], elbowL: 88, elbowR: 88 }),
    b: pose({ lean: 3, shL: [86, 18], shR: [86, 18], elbowL: 8, elbowR: 8 }),
    muscle: ["chest", "triceps"]
  },
  /* 당기기(로우·풀다운) */
  pull: {
    a: pose({ lean: 10, shL: [74, 12], shR: [74, 12], elbowL: 6, elbowR: 6 }),
    b: pose({ lean: 8, shL: [44, 14], shR: [44, 14], elbowL: 92, elbowR: 92 }),
    muscle: ["back", "biceps"]
  },
  /* 어깨 옆으로 들기 */
  shoulder: {
    a: pose({ shL: [6, 10], shR: [6, 10] }),
    b: pose({ shL: [4, 88], shR: [4, 88] }),
    muscle: ["shoulders"]
  },
  /* 플랭크 — 엎드려 전완으로 지지, 머리–골반–발꿈치 일직선 */
  plank: {
    a: pose({ root: 78, yaw: 90, rootY: 0.30, lean: 2, hipL: [2, 4], hipR: [2, 4], kneeL: 4, kneeR: 4, shL: [72, 18], shR: [72, 18], elbowL: 82, elbowR: 82, head: -16 }),
    b: pose({ root: 78, yaw: 90, rootY: 0.31, lean: 0, hipL: [0, 4], hipR: [0, 4], kneeL: 2, kneeR: 2, shL: [76, 18], shR: [76, 18], elbowL: 88, elbowR: 88, head: -20 }),
    muscle: ["core"]
  },
  /* 크런치·데드버그 */
  core: {
    a: pose({ root: -74, yaw: 90, rootY: 0.44, hipL: [10, 7], hipR: [10, 7], kneeL: 12, kneeR: 12, shL: [0, 10], shR: [0, 10] }),
    b: pose({ root: -74, yaw: 90, rootY: 0.44, hipL: [40, 7], hipR: [40, 7], kneeL: 66, kneeR: 66, shL: [0, 10], shR: [0, 10] }),
    muscle: ["core"]
  },
  /* 러닝 */
  cardio: {
    a: pose({ lean: 10, hipL: [34, 3], hipR: [-24, 3], kneeL: 26, kneeR: 58, shL: [-26, 8], shR: [30, 8], elbowL: 72, elbowR: 72 }),
    b: pose({ lean: 10, hipL: [-24, 3], hipR: [34, 3], kneeL: 58, kneeR: 26, shL: [30, 8], shR: [-26, 8], elbowL: 72, elbowR: 72 }),
    muscle: ["quads", "core"]
  },
  /* 걷기 — 러닝보다 보폭·팔 스윙이 작습니다(웜업·회복) */
  walk: {
    a: pose({ lean: 4, hipL: [20, 4], hipR: [-13, 4], kneeL: 12, kneeR: 26, shL: [-13, 8], shR: [15, 8], elbowL: 26, elbowR: 26 }),
    b: pose({ lean: 4, hipL: [-13, 4], hipR: [20, 4], kneeL: 26, kneeR: 12, shL: [15, 8], shR: [-13, 8], elbowL: 26, elbowR: 26 }),
    muscle: ["quads", "calves"]
  },
  /* 자유형 — 엎드려 수평 */
  swim: {
    a: pose({ root: 84, yaw: 90, rootY: 0.72, lean: 0, hipL: [8, 4], hipR: [-6, 4], kneeL: 18, kneeR: 8, shL: [150, 12], shR: [26, 12], elbowL: 14, elbowR: 38 }),
    b: pose({ root: 84, yaw: 90, rootY: 0.72, lean: 0, hipL: [-6, 4], hipR: [8, 4], kneeL: 8, kneeR: 18, shL: [26, 12], shR: [150, 12], elbowL: 38, elbowR: 14 }),
    muscle: ["back", "shoulders"]
  },
  /* 고양이·소 — 네발 자세 */
  mobility: {
    a: pose({ lean: 78, rootY: 0.62, hipL: [86, 8], hipR: [86, 8], kneeL: 90, kneeR: 90, shL: [86, 10], shR: [86, 10], head: 20 }),
    b: pose({ lean: 58, rootY: 0.62, hipL: [82, 8], hipR: [82, 8], kneeL: 94, kneeR: 94, shL: [82, 10], shR: [82, 10], head: -22 }),
    muscle: ["core", "back"]
  },
  /* 옆으로 다리 벌리기 */
  abduct: {
    a: pose({ shL: [2, 14], shR: [2, 14] }),
    b: pose({ shL: [2, 22], shR: [2, 22], hipL: [0, 24], hipR: [0, 24] }),
    muscle: ["glutes"]
  },
  /* 어깨 회전 — 팔을 앞에서 머리 위까지 크게 돌립니다 */
  armcircle: {
    a: pose({ lean: 2, shL: [8, 26], shR: [8, 26], elbowL: 22, elbowR: 22 }),
    b: pose({ lean: 2, shL: [148, 16], shR: [148, 16], elbowL: 10, elbowR: 10 }),
    muscle: ["shoulders"]
  },
  /* 팔 벌려 뛰기 — 다리 벌리고 팔 들어올리기 */
  jack: {
    a: pose({ rootY: 0.95, hipL: [0, 4], hipR: [0, 4], shL: [0, 8], shR: [0, 8] }),
    b: pose({ rootY: 0.95, hipL: [0, 26], hipR: [0, 26], shL: [6, 118], shR: [6, 118] }),
    muscle: ["shoulders", "calves"]
  },
  /* 호흡 정리 — 갈비뼈를 펴며 천천히 숨 (쿨다운) */
  breathe: {
    a: pose({ lean: 5, shL: [4, 9], shR: [4, 9], head: 2 }),
    b: pose({ lean: -7, rootY: 0.96, shL: [2, 24], shR: [2, 24], head: -7 }),
    muscle: ["core", "back"]
  }
};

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

export async function createAnim(container, opts) {
  const o = opts || {};
  if (!webglOK()) throw new Error("no-webgl");

  const BASE = o.tone != null ? o.tone : 0x3a7484;
  const BASE2 = o.tone2 != null ? o.tone2 : 0x356b7a;
  const ACCENT = o.accent != null ? o.accent : 0x18c2ae;
  const PATCH_BASE = o.patchTone != null ? o.patchTone : BASE2;

  const wrap = document.createElement("div");
  wrap.className = "a3d-wrap" + (o.compact ? " a3d-compact" : "");
  wrap.innerHTML = '<canvas class="a3d-canvas" aria-label="3D 동작 마네킹 — 드래그로 회전"></canvas>' +
    (o.compact ? '' : '<div class="a3d-bar"><button type="button" data-play aria-pressed="true">⏸ 일시정지</button>' +
      '<span class="a3d-hint">드래그로 회전</span></div>');
  container.appendChild(wrap);
  const canvas = wrap.querySelector("canvas");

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

  /* root = 회전(yaw) 그룹, body = 몸 기울임(root)·높이 그룹.
     yaw 를 바깥에 두어야 누운 동작(브리지·플랭크·수영)을 **옆에서** 볼 수 있습니다. */
  const root = new THREE.Group();
  scene.add(root);
  const body = new THREE.Group();
  root.add(body);
  const joints = {};
  const segs = {};
  const mat = {};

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

  /* 발은 앞으로 눕힙니다 */
  footL.rotation.x = -Math.PI / 2.15;
  footR.rotation.x = -Math.PI / 2.15;

  /* 근육 패치 — 그룹별로 재질 1개를 공유해 좌우가 같이 빛납니다. */
  const groups = {};
  const patchGeo = new THREE.SphereGeometry(1, 12, 8);
  (function buildPatches() {
    PATCHES.forEach(function (p) {
      const key = p[0], parent = joints[p[1]];
      if (!parent) return;
      if (!groups[key]) {
        groups[key] = { mat: new THREE.MeshStandardMaterial({ color: PATCH_BASE, roughness: 0.6, metalness: 0.02 }), meshes: [] };
      }
      const m = new THREE.Mesh(patchGeo, groups[key].mat);
      m.position.set(p[2], p[3], p[4]);
      m.scale.set(p[5], p[6], p[7]);
      parent.add(m);
      groups[key].meshes.push(m);
    });
  })();

  /* 뒤쪽 근육(등·햄스트링·둔근·삼두)이 주타깃이면 뒤 3/4에서 보여 줍니다.
     누운 동작은 옆에서 보므로 각도를 그대로 둡니다. */
  const LYING = { plank: 1, core: 1, bridge: 1, swim: 1, mobility: 1 };
  const POSTERIOR = { back: 1, hamstrings: 1, glutes: 1, triceps: 1 };
  function azFor(hit, poseKey) {
    var first = (hit && hit[0]) || "";
    if (!LYING[poseKey] && POSTERIOR[first]) return 205;
    return 20;
  }

  const state = {
    pattern: o.pattern || "squat",
    playing: true,
    az: 20,
    azTarget: 20,
    userRot: false,
    t0: performance.now(),
    muscles: [],
    hitOverride: Array.isArray(o.hit) ? o.hit.slice() : null,
    fitX: 0,
    fitY: 0.87,
    fitW: 0.6,
    fitH: 1.75,
    fitD: 0.3,
    fitAt: 0
  };

  /* 구도 자동 맞춤 — 누운 동작(플랭크·브리지·수영)은 몸이 가로로 퍼져
     고정 카메라로는 화면을 벗어납니다. 0.2초마다 바운딩 박스를 재서
     몸 전체가 들어오는 거리를 씁니다. */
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
      state.fitX = fitCenter.x;
      state.fitY = fitCenter.y;
      state.fitW = fitSize.x;
      state.fitH = fitSize.y;
      state.fitD = fitSize.z;
    } catch (e) { console.warn("[anim3d] 구도 계산 실패", e && e.message); }
  }
  function camDist() {
    /* 세로 화면에서는 가로·깊이도 같은 화면 배율로 들어와야 합니다. */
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
    state.pattern = POSES[p] ? p : "squat";
    if (!state.userRot) state.azTarget = azFor(state.hitOverride, state.pattern);
    state.muscles = state.hitOverride && state.hitOverride.length
      ? validHits(state.hitOverride)
      : validHits(POSES[state.pattern].muscle || []);
    state.fitAt = 0;   // 다음 프레임에서 구도를 다시 잡습니다
    paintColors();
  }

  /** 타격 부위 교체 — 빈 배열이면 동작 기본값으로 돌아갑니다. */
  function setHit(keys) {
    state.hitOverride = Array.isArray(keys) && keys.length ? keys.slice() : null;
    state.muscles = state.hitOverride
      ? validHits(state.hitOverride)
      : validHits(POSES[state.pattern].muscle || []);
    if (!state.userRot) state.azTarget = azFor(state.muscles, state.pattern);
    paintColors();
  }

  function apply(p) {
    root.rotation.y = (state.az + (p.yaw || 0)) * D2R;
    body.rotation.x = p.root * D2R;
    body.position.y = p.rootY - 0.95;
    pelvis.rotation.x = 0;
    abdomen.rotation.x = -p.lean * D2R;
    chest.rotation.x = p.lean * 0.18 * D2R;
    neck.rotation.x = p.head * D2R;
    armUL.rotation.set(-p.shL[0] * D2R, 0, -p.shL[1] * D2R);
    armUR.rotation.set(-p.shR[0] * D2R, 0, p.shR[1] * D2R);
    armFL.rotation.x = -p.elbowL * D2R;
    armFR.rotation.x = -p.elbowR * D2R;
    thighL.rotation.set(-p.hipL[0] * D2R, 0, -p.hipL[1] * D2R);
    thighR.rotation.set(-p.hipR[0] * D2R, 0, p.hipR[1] * D2R);
    shinL.rotation.x = p.kneeL * D2R;
    shinR.rotation.x = p.kneeR * D2R;
  }

  function lerpPose(a, b, t) {
    const out = {};
    Object.keys(a).forEach((k) => {
      const va = a[k], vb = b[k];
      if (Array.isArray(va)) out[k] = [va[0] + (vb[0] - va[0]) * t, va[1] + (vb[1] - va[1]) * t];
      else if (typeof va === "number") out[k] = va + (vb - va) * t;
      else out[k] = va;
    });
    return out;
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

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!vis || document.hidden) return;
    if (now - last < 33) return;
    last = now;
    const P = POSES[state.pattern];
    const cycle = 2000;
    const raw = state.playing ? ((now - state.t0) % cycle) / cycle : 0.5;
    const k = raw < 0.5 ? raw * 2 : (1 - raw) * 2;
    const e = k * k * (3 - 2 * k);
    if (Math.abs(state.azTarget - state.az) > 0.4) {
      state.az += (state.azTarget - state.az) * 0.14;
    }
    const cur = lerpPose(P.a, P.b, e);
    apply(cur);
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
  apply(POSES[state.pattern].a);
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
    dispose() {
      cancelAnimationFrame(raf);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      if (observer) { try { observer.disconnect(); } catch (e) { console.warn("[anim3d] 크기 감시 해제 실패", e && e.message); } }
      else window.removeEventListener("resize", scheduleResize);
      Object.keys(segs).forEach((k) => segs[k].geometry.dispose());
      Object.keys(mat).forEach((k) => mat[k].dispose());
      Object.keys(groups).forEach((k) => groups[k].mat.dispose());
      patchGeo.dispose();
      renderer.dispose();
      if (renderer.forceContextLoss) { try { renderer.forceContextLoss(); } catch (e) { console.warn("[anim3d] WebGL 컨텍스트 해제 실패", e && e.message); } }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
  };
}
