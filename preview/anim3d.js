/* ============================================================
   3D 동작 가이드 — v0.4.0 S4 (anim3d.js)
   · 12개 동작 패턴(스쿼트·힌지·런지·브리지·밀기·당기기·어깨·코어·유산소·수영·가동성·중둔근)을
     관절 각도 키프레임 2개(시작↔끝)로 2초 루프 재생합니다.
   · 자극 근육은 emissive 하이라이트로 표시합니다.
   · 드래그로 회전, 재생/일시정지.
   · WebGL 실패 시 호출측이 기존 2컷 SVG(exercise-figs.js)를 그대로 씁니다.

   ※ 자산 메모: 이 마네킹은 three.js 기본 도형(캡슐·구)으로 코드에서 조립한 리그입니다.
     외부 캐릭터·애니메이션 파일을 쓰지 않습니다(다운로드 의존·라이선스 이슈 0).
     Quaternius CC0 팩은 배포처가 itch.io 로그인 게이트라 이 빌드에서는 받지 않았습니다.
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
  /* 플랭크·크런치 */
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
  }
};

const MUSCLE = {
  quads: ["thighL", "thighR"],
  hamstrings: ["thighL", "thighR"],
  glutes: ["pelvis"],
  chest: ["chest"],
  back: ["chest"],
  shoulders: ["armUL", "armUR"],
  biceps: ["armUL", "armUR"],
  triceps: ["armUL", "armUR"],
  core: ["abdomen", "pelvis"],
  calves: ["shinL", "shinR"]
};

export function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) { return false; }
}

export async function createAnim(container, opts) {
  const o = opts || {};
  if (!webglOK()) throw new Error("no-webgl");

  const wrap = document.createElement("div");
  wrap.className = "a3d-wrap";
  wrap.innerHTML = '<canvas class="a3d-canvas" aria-label="3D 동작 마네킹 — 드래그로 회전"></canvas>' +
    '<div class="a3d-bar"><button type="button" data-play aria-pressed="true">⏸ 일시정지</button>' +
    '<span class="a3d-hint">드래그로 회전</span></div>';
  container.appendChild(wrap);
  const canvas = wrap.querySelector("canvas");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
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

  const root = new THREE.Group();
  scene.add(root);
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
      color: opts2.color || 0x3a7484, roughness: 0.55, metalness: 0.05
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
  const pelvis = seg("pelvis", root, { at: [0, 0.95, 0], len: 0.18, r: 0.115, up: true });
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

  const state = { pattern: o.pattern || "squat", playing: true, az: 20, t0: performance.now(), muscles: [] };

  function setPattern(p) {
    state.pattern = POSES[p] ? p : "squat";
    state.muscles = (POSES[state.pattern].muscle || []).reduce((acc, k) => acc.concat(MUSCLE[k] || []), []);
    Object.keys(mat).forEach((k) => {
      mat[k].emissive.setHex(0x000000);
      mat[k].emissiveIntensity = 0;
      mat[k].color.setHex(k === "chest" || k === "pelvis" ? 0x356b7a : 0x3a7484);
    });
  }

  function apply(p) {
    root.rotation.x = p.root * D2R;
    root.rotation.y = (state.az + (p.yaw || 0)) * D2R;
    root.position.y = p.rootY - 0.95;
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
    const w = Math.max(140, wrap.clientWidth || container.clientWidth || 220);
    const h = Math.max(170, Math.min(280, Math.round(w * 0.92)));
    renderer.setSize(w, h, false);
    canvas.style.height = h + "px";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.set(0, 1.01, 4.25);
    camera.lookAt(0, 0.855, 0);
  }

  let dragging = false, lastX = 0, last = 0, raf = 0, vis = true;
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    state.az -= (e.clientX - lastX) * 0.8;
    lastX = e.clientX;
  });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("pointercancel", () => { dragging = false; });
  wrap.querySelector("[data-play]").addEventListener("click", (e) => {
    state.playing = !state.playing;
    e.currentTarget.textContent = state.playing ? "⏸ 일시정지" : "▶ 재생";
    e.currentTarget.setAttribute("aria-pressed", state.playing ? "true" : "false");
  });

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!vis) return;
    if (now - last < 33) return;
    last = now;
    const P = POSES[state.pattern];
    const cycle = 2000;
    const raw = state.playing ? ((now - state.t0) % cycle) / cycle : 0.5;
    const k = raw < 0.5 ? raw * 2 : (1 - raw) * 2;
    const e = k * k * (3 - 2 * k);
    const cur = lerpPose(P.a, P.b, e);
    apply(cur);
    camera.position.set(0, cur.rootY + 0.06, 4.25);
    camera.lookAt(0, cur.rootY * 0.9, 0);
    const pulse = 0.55 + 0.45 * Math.sin(now / 280);
    state.muscles.forEach((name) => {
      if (!mat[name]) return;
      mat[name].emissive.setHex(0x18c2ae);
      mat[name].emissiveIntensity = 0.32 + pulse * 0.5;
      mat[name].color.setHex(0x1f8f86);
    });
    renderer.render(scene, camera);
  }

  setPattern(state.pattern);
  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
  }
  if ("ResizeObserver" in window) new ResizeObserver(scheduleResize).observe(wrap);
  else window.addEventListener("resize", scheduleResize);
  resize();
  raf = requestAnimationFrame(frame);

  return {
    el: wrap,
    setPattern,
    setVisible(v) { vis = !!v; },
    dispose() {
      cancelAnimationFrame(raf);
      renderer.dispose();
      Object.keys(segs).forEach((k) => segs[k].geometry.dispose());
      Object.keys(mat).forEach((k) => mat[k].dispose());
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
  };
}
