/* ============================================================
   3D 동작 가이드 — v0.4.0 S4 (anim3d.js)
   · 12개 동작 패턴(스쿼트·힌지·런지·브리지·밀기·당기기·어깨·코어·유산소·수영·가동성·중둔근)을
     관절 각도 키프레임 2개(시작↔끝)로 2초 루프 재생합니다.
   · 자극 근육은 emissive 하이라이트로 표시합니다.
   · 드래그로 회전, 재생/일시정지.
   · WebGL 실패 시 호출측이 기존 2컷 SVG(exercise-figs.js)를 그대로 씁니다.

   ※ 자산 메모: 3D 마네킹은 three.js 기본 도형(캡슐·구)으로 코드에서 조립합니다.
     (외부 캐릭터/애니메이션 파일을 쓰지 않아 라이선스·다운로드 의존이 없습니다.
      Quaternius CC0 팩은 배포처가 itch.io 로그인 게이트라 이 빌드에서는 받지 않았습니다.)
   ============================================================ */
import * as THREE from "./vendor/three.module.js";

const D2R = Math.PI / 180;

/* 관절 각도: 학술 표기 대신 "화면에서 보이는 방향" 기준(도)
   hip.x  = 다리를 앞으로 드는 각
   knee   = 무릎 굽힘
   sh.x   = 팔을 앞으로 드는 각 / sh.z = 옆으로 벌리는 각
   elbow  = 팔꿈치 굽힘
   lean   = 상체 숙임(+) / 젖힘(−)
   root   = 몸 전체 눕힘(수영·브리지·코어)
   yaw    = 몸 전체 좌우 회전 */
function pose(o) {
  return Object.assign({
    root: 0, rootY: 0.9, lean: 0, yaw: 0,
    hipL: [0, 0], hipR: [0, 0], kneeL: 0, kneeR: 0,
    shL: [0, 0], shR: [0, 0], elbowL: 0, elbowR: 0, head: 0
  }, o || {});
}

const A = (a, b) => [a, b];

/* 12개 패턴 — a: 시작, b: 끝 */
const POSES = {
  squat: {
    a: pose({ lean: 6, hipL: A(70, 6), hipR: A(70, 6), kneeL: 95, kneeR: 95, shL: A(75, 6), shR: A(75, 6) }),
    b: pose({ lean: 0, shL: A(6, 4), shR: A(6, 4) }),
    muscle: ["quads", "glutes"]
  },
  hinge: {
    a: pose({ lean: 8, hipL: A(4, 3), hipR: A(4, 3), kneeL: 8, kneeR: 8 }),
    b: pose({ lean: 62, hipL: A(26, 3), hipR: A(26, 3), kneeL: 26, kneeR: 26, shL: A(10, 2), shR: A(10, 2) }),
    muscle: ["hamstrings", "glutes"]
  },
  lunge: {
    a: pose({ lean: 4, shL: A(4, 4), shR: A(4, 4) }),
    b: pose({ lean: 8, hipL: A(72, 4), hipR: A(-24, 4), kneeL: 88, kneeR: 42, shL: A(10, 6), shR: A(10, 6) }),
    muscle: ["quads", "glutes"]
  },
  bridge: {
    a: pose({ root: -84, rootY: 0.35, hipL: A(48, 8), hipR: A(48, 8), kneeL: 72, kneeR: 72, shL: A(0, 42), shR: A(0, 42) }),
    b: pose({ root: -84, rootY: 0.42, hipL: A(6, 8), hipR: A(6, 8), kneeL: 30, kneeR: 30, shL: A(0, 40), shR: A(0, 40) }),
    muscle: ["glutes", "hamstrings"]
  },
  push: {
    a: pose({ lean: 2, shL: A(38, 14), shR: A(38, 14), elbowL: 95, elbowR: 95 }),
    b: pose({ lean: 2, shL: A(88, 16), shR: A(88, 16), elbowL: 8, elbowR: 8 }),
    muscle: ["chest", "triceps"]
  },
  pull: {
    a: pose({ lean: 8, shL: A(78, 10), shR: A(78, 10), elbowL: 6, elbowR: 6 }),
    b: pose({ lean: 6, shL: A(46, 12), shR: A(46, 12), elbowL: 96, elbowR: 96 }),
    muscle: ["back", "biceps"]
  },
  shoulder: {
    a: pose({ shL: A(6, 8), shR: A(6, 8) }),
    b: pose({ shL: A(4, 86), shR: A(4, 86) }),
    muscle: ["shoulders"]
  },
  core: {
    a: pose({ root: -78, rootY: 0.5, hipL: A(6, 6), hipR: A(6, 6), kneeL: 10, kneeR: 10, shL: A(0, 8), shR: A(0, 8) }),
    b: pose({ root: -78, rootY: 0.5, hipL: A(30, 6), hipR: A(30, 6), kneeL: 58, kneeR: 58, shL: A(0, 8), shR: A(0, 8) }),
    muscle: ["core"]
  },
  cardio: {
    a: pose({ lean: 8, hipL: A(34, 3), hipR: A(-26, 3), kneeL: 24, kneeR: 52, shL: A(-30, 8), shR: A(34, 8), elbowL: 76, elbowR: 76 }),
    b: pose({ lean: 8, hipL: A(-26, 3), hipR: A(34, 3), kneeL: 52, kneeR: 24, shL: A(34, 8), shR: A(-30, 8), elbowL: 76, elbowR: 76 }),
    muscle: ["quads", "core"]
  },
  swim: {
    a: pose({ root: -86, rootY: 0.55, hipL: A(6, 4), hipR: A(-4, 4), kneeL: 16, kneeR: 8, shL: A(150, 10), shR: A(30, 12), elbowL: 16, elbowR: 40 }),
    b: pose({ root: -86, rootY: 0.55, hipL: A(-4, 4), hipR: A(6, 4), kneeL: 8, kneeR: 16, shL: A(30, 12), shR: A(150, 10), elbowL: 40, elbowR: 16 }),
    muscle: ["back", "shoulders"]
  },
  mobility: {
    a: pose({ lean: 78, hipL: A(84, 6), hipR: A(84, 6), kneeL: 88, kneeR: 88, shL: A(88, 8), shR: A(88, 8), head: 18 }),
    b: pose({ lean: 58, hipL: A(80, 6), hipR: A(80, 6), kneeL: 92, kneeR: 92, shL: A(84, 8), shR: A(84, 8), head: -22 }),
    muscle: ["core", "back"]
  },
  abduct: {
    a: pose({ shL: A(2, 14), shR: A(2, 14) }),
    b: pose({ shL: A(2, 20), shR: A(2, 20), hipL: A(0, 22), hipR: A(0, 22) }),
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

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  if ("outputColorSpace" in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x7c8ea0, 1.25));
  const key = new THREE.DirectionalLight(0xffffff, 1.9);
  key.position.set(2, 3, 3);
  scene.add(key);
  const back = new THREE.DirectionalLight(0xcdefff, 0.8);
  back.position.set(-2, 1, -2.5);
  scene.add(back);

  const SKIN = new THREE.MeshStandardMaterial({ color: 0x2f6070, roughness: 0.55, metalness: 0.05 });
  const HI = new THREE.MeshStandardMaterial({ color: 0x18c2ae, roughness: 0.4, metalness: 0.1, emissive: 0x18c2ae, emissiveIntensity: 0.85 });
  const mat = {};   // 세그먼트별 재질

  const root = new THREE.Group();
  scene.add(root);

  const joints = {};
  const segs = {};

  function seg(name, parent, opts2) {
    const g = new THREE.Group();
    if (opts2 && opts2.at) g.position.set(opts2.at[0], opts2.at[1], opts2.at[2]);
    parent.add(g);
    const length = (opts2 && opts2.len) || 0.3;
    const radius = (opts2 && opts2.r) || 0.07;
    const m = new THREE.MeshStandardMaterial({ color: opts2 && opts2.color ? opts2.color : 0x33697a, roughness: 0.58, metalness: 0.04 });
    mat[name] = m;
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.02, length - radius * 2), 4, 10), m);
    mesh.position.y = -length / 2;
    g.add(mesh);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.94, 12, 10), m);
    g.add(ball);
    joints[name] = g;
    segs[name] = mesh;
    return g;
  }

  /* 골반 → 척추 → 가슴 → 머리 */
  const pelvis = seg("pelvis", root, { at: [0, 0.98, 0], len: 0.2, r: 0.11 });
  const abdomen = seg("abdomen", pelvis, { at: [0, 0, 0], len: 0.16, r: 0.095 });
  const chest = seg("chest", abdomen, { at: [0, -0.16, 0], len: 0.26, r: 0.115 });
  const neck = seg("neck", chest, { at: [0, -0.26, 0], len: 0.09, r: 0.045 });
  const head = seg("head", neck, { at: [0, -0.09, 0], len: 0.2, r: 0.085 });

  /* 팔 — 가슴 위쪽 좌우 */
  const armUL = seg("armUL", chest, { at: [0.16, -0.04, 0], len: 0.28, r: 0.052 });
  const armFL = seg("armFL", armUL, { at: [0, -0.28, 0], len: 0.26, r: 0.043 });
  const armUR = seg("armUR", chest, { at: [-0.16, -0.04, 0], len: 0.28, r: 0.052 });
  const armFR = seg("armFR", armUR, { at: [0, -0.28, 0], len: 0.26, r: 0.043 });

  /* 다리 — 골반 좌우 */
  const thighL = seg("thighL", pelvis, { at: [0.085, 0, 0], len: 0.42, r: 0.075 });
  const shinL = seg("shinL", thighL, { at: [0, -0.42, 0], len: 0.4, r: 0.055 });
  const footL = seg("footL", shinL, { at: [0, -0.4, 0], len: 0.16, r: 0.042 });
  footL.rotation.x = -Math.PI / 2;
  const thighR = seg("thighR", pelvis, { at: [-0.085, 0, 0], len: 0.42, r: 0.075 });
  const shinR = seg("shinR", thighR, { at: [0, -0.42, 0], len: 0.4, r: 0.055 });
  const footR = seg("footR", shinR, { at: [0, -0.4, 0], len: 0.16, r: 0.042 });
  footR.rotation.x = -Math.PI / 2;

  const state = { pattern: o.pattern || "squat", playing: true, az: 18, t0: performance.now(), muscles: [] };

  function setPattern(p) {
    state.pattern = POSES[p] ? p : "squat";
    state.muscles = (POSES[state.pattern].muscle || []).reduce((acc, k) => acc.concat(MUSCLE[k] || []), []);
    Object.keys(mat).forEach((k) => {
      mat[k].emissive.setHex(0x000000);
      mat[k].emissiveIntensity = 0;
      mat[k].color.setHex(k === "chest" ? 0x2f6070 : 0x33697a);
    });
  }

  function apply(p) {
    root.rotation.x = p.root * D2R;
    root.rotation.y = p.yaw * D2R;
    root.position.y = p.rootY - 0.98;
    pelvis.rotation.x = p.lean * D2R;
    chest.rotation.x = -p.lean * 0.25 * D2R;
    neck.rotation.x = p.head * D2R;
    armUL.rotation.set(p.shL[0] * D2R, 0, -p.shL[1] * D2R);
    armUR.rotation.set(p.shR[0] * D2R, 0, p.shR[1] * D2R);
    armFL.rotation.x = -p.elbowL * D2R;
    armFR.rotation.x = -p.elbowR * D2R;
    thighL.rotation.set(p.hipL[0] * D2R, 0, -p.hipL[1] * D2R);
    thighR.rotation.set(p.hipR[0] * D2R, 0, p.hipR[1] * D2R);
    shinL.rotation.x = -p.kneeL * D2R;
    shinR.rotation.x = -p.kneeR * D2R;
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
    const h = Math.max(150, Math.round(w * 0.98));
    renderer.setSize(w, h, false);
    canvas.style.height = h + "px";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.position.set(0, 0.05, 2.9);
    camera.lookAt(0, -0.05, 0);
  }

  let dragging = false, lastX = 0, last = 0, raf = 0, vis = true;
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true; lastX = e.clientX;
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    state.az -= (e.clientX - lastX) * 0.7;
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
    const k = raw < 0.5 ? raw * 2 : (1 - raw) * 2;          // A→B→A
    const e = k * k * (3 - 2 * k);                           // smoothstep
    apply(lerpPose(P.a, P.b, e));
    root.rotation.y += 0;
    root.rotation.y = state.az * D2R;
    const pulse = 0.55 + 0.45 * Math.sin(now / 260);
    state.muscles.forEach((k2) => {
      if (!mat[k2]) return;
      mat[k2].emissive.setHex(0x18c2ae);
      mat[k2].emissiveIntensity = 0.35 + pulse * 0.5;
      mat[k2].color.setHex(0x1f8f86);
    });
    renderer.render(scene, camera);
  }

  setPattern(state.pattern);
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(wrap);
  else window.addEventListener("resize", resize);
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
