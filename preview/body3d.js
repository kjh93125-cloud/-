/* ============================================================
   3D 체형 마네킹 뷰어 — v0.4.0 S4 (body3d.js)
   · 자산: MakeHuman hm08 CC0 메시 (13,572정점 · 부위별 모프)
     — `assets/body-mesh.bin` (로컬) · 라이선스 사본 `assets/licenses/`
   · three.js(MIT) 로컬 벤들(`vendor/three.module.js`) · 체형 탭 진입 시 지연 로드
   · 정면/측면/후면 프리셋 · 드래그 360° · 핀치·버튼 줌
   · Before 반투명 + After 솔리드 겹쳐보기(depthWrite:false · renderOrder 2패스)
   · WebGL 미지원·로드 실패 시 호출측이 기존 SVG로 폴백합니다.
   ============================================================ */
import * as THREE from "./vendor/three.module.js";

const SCALE = 0.0001;            // 자산 단위 → m
const HEIGHT_HINT = 1.73;        // 원본 메시 키 (m)

let assetPromise = null;

async function loadAsset() {
  if (assetPromise) return assetPromise;
  assetPromise = (async () => {
    const url = new URL("./assets/body-mesh.bin", import.meta.url);
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) throw new Error("body-mesh.bin " + res.status);
    const buf = await res.arrayBuffer();
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x31425342) throw new Error("자산 헤더 오류");
    const mlen = dv.getUint32(4, true);
    const man = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, mlen)));
    let dataOff = 8 + mlen;
    dataOff += (4 - (dataOff % 4)) % 4;
    return { buf, man, dataOff };
  })();
  return assetPromise;
}

function int16(buf, dataOff, off, len) {
  return new Int16Array(buf, dataOff + off, len / 2);
}

/* ---------- 비율 → 모프 가중치 ---------- */
/* 기준 비율(남/여) — 앱의 기준선 분석(demoMetrics)과 같은 값 */
export const REF = {
  male: { shoulder: 0.231, waist: 0.1426, hips: 0.1526, bmi: 23.5 },
  female: { shoulder: 0.208, waist: 0.1444, hips: 0.1661, bmi: 21.5 }
};
/* 모프 가중치 1.0당 실제 폭 변화량(실측) — 화면상 %가 실제 %와 맞도록 나눕니다. */
const SENS = { shoulder: 0.093, waist: 0.045, hips: 0.20, chest: 0.09, thigh: 0.10 };

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

export function morphWeights(params, gender) {
  const ref = REF[gender === "female" ? "female" : "male"];
  const p = params || {};
  const out = [];
  const add = (name, v) => {
    if (!v || Math.abs(v) < 0.002) return;
    out.push([name, clamp(v, -1, 1)]);
  };
  const rel = (v, base, sens) => (v > 0 ? clamp((v / base - 1) / sens, -1, 1) : clamp((v / base - 1) / sens, -1, 1));

  const wSh = rel(Number(p.shoulderFrac) || ref.shoulder, ref.shoulder, SENS.shoulder);
  const wWa = rel(Number(p.waistFrac) || ref.waist, ref.waist, SENS.waist);
  const wHip = rel(Number(p.hipFrac) || ref.hips, ref.hips, SENS.hips);
  add("shoulderWidth", wSh);
  add("waist", wWa);
  add("hips", wHip);
  add("chest", wSh * 0.5);
  add("thigh", wHip * 0.45);
  add("upperArm", wSh * 0.3);

  /*@v060:weights 수동 보정(가슴·허벅지·종아리) 배율 — 1.0이 기준 */
  const addF = (name, f, sens) => {
    if (!isFinite(f)) return;
    if (Math.abs(f - 1) < 0.004) return;
    out.push([name, clamp((f - 1) / sens, -1, 1)]);
  };
  addF("chest", Number(p.chestF), 0.10);
  addF("thigh", Number(p.thighF), 0.12);
  addF("calf", Number(p.calfF), 0.14);

  /* 근육 표현 0~1 — 형태만 바꾸는 시각값(체성분 아님) */
  const m = clamp(Number(p.muscle), 0, 1);
  if (isFinite(m) && m > 0.02) add("maxmuscle-averageweight", m * 0.9);
  else if (m < -0.02) add("minmuscle-averageweight", -m * 0.9);

  /* 체격(체중) 표현 — BMI 기준, 과장 방지 클램프 */
  const bmi = Number(p.bmi);
  if (isFinite(bmi) && bmi > 0) {
    if (bmi > 25) add("averagemuscle-maxweight", clamp((bmi - 25) / 14, 0, 0.75));
    else if (bmi < 20) add("averagemuscle-minweight", clamp((20 - bmi) / 6, 0, 0.8));
  }
  return out;
}

/*@v060:blend 두 시점의 비율을 부드럽게 잇습니다(4주~1년 모프 보간). */
function blendParams(a, b, t) {
  const A = a || {}, B = b || {};
  const out = {};
  Object.keys(Object.assign({}, A, B)).forEach((k) => {
    const x = Number(A[k]), y = Number(B[k]);
    if (isFinite(x) && isFinite(y)) out[k] = x + (y - x) * t;
    else if (isFinite(y)) out[k] = y;
    else if (isFinite(x)) out[k] = x;
  });
  return out;
}

function morphList(asset, gender) {
  const g = gender === "female" ? "female" : "male";
  return asset.man.morphs.filter((x) => x.id.startsWith(g + "."));
}

function buildBase(asset, gender) {
  const g = asset.man.genders[gender === "female" ? "female" : "male"];
  const src = int16(asset.buf, asset.dataOff, g.off, g.len);
  const base = new Float32Array(src.length);
  const unit = asset.man.scale || SCALE;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < src.length; i++) {
    base[i] = src[i] * unit;
    if (i % 3 === 1) {
      if (base[i] < minY) minY = base[i];
      if (base[i] > maxY) maxY = base[i];
    }
  }
  return { base, minY, maxY, height: maxY - minY };
}

function buildIndex(asset) {
  const quads = int16(asset.buf, asset.dataOff, asset.man.quads.off, asset.man.quads.count * 8);
  const eyes = int16(asset.buf, asset.dataOff, asset.man.eyes.off, asset.man.eyes.count * 8);
  const idx = new Uint32Array((quads.length / 4 + eyes.length / 4) * 6);
  let k = 0;
  const pushQuads = (arr) => {
    for (let i = 0; i < arr.length; i += 4) {
      const a = arr[i], b = arr[i + 1], c = arr[i + 2], d = arr[i + 3];
      idx[k++] = a; idx[k++] = b; idx[k++] = c;
      idx[k++] = a; idx[k++] = c; idx[k++] = d;
    }
  };
  pushQuads(quads);
  pushQuads(eyes);
  return idx;
}

/* 법선이 몸통 바깥을 향하도록 감기 순서 확인 */
function ensureOutward(geom, positions) {
  const normal = geom.getAttribute("normal");
  if (!normal) return;
  let dot = 0, n = 0;
  const step = Math.max(1, Math.floor(positions.length / 3 / 900));
  for (let i = 0; i < positions.length; i += 3 * step) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    const d = normal.getX(i / 3) * x + normal.getZ(i / 3) * (z - 0.02);
    dot += d; n++;
  }
  if (n && dot / n < 0) {
    const a = geom.getIndex();
    for (let i = 0; i < a.count; i += 3) {
      const t = a.getX(i + 1);
      a.setX(i + 1, a.getX(i + 2));
      a.setX(i + 2, t);
    }
    a.needsUpdate = true;
    geom.computeVertexNormals();
  }
}

const MEASURED = ["shoulderWidth", "waist", "hips", "chest", "thigh", "calf", "upperArm", "neck"];

function applyWeights(geom, base, weights, asset, gender) {
  const pos = geom.getAttribute("position");
  const arr = pos.array;
  arr.set(base);
  const g = gender === "female" ? "female" : "male";
  const list = morphList(asset, gender);
  for (let w = 0; w < weights.length; w++) {
    const name = weights[w][0];
    const val = weights[w][1];
    const measured = MEASURED.indexOf(name) >= 0;
    const id = measured ? g + "." + name + (val > 0 ? ".incr" : ".decr") : g + "." + name;
    const m = list.find((x) => x.id === id);
    if (!m) continue;
    const k = measured ? Math.abs(val) : val;
    const t = int16(asset.buf, asset.dataOff, m.off, m.len);
    for (let i = 0; i < t.length; i += 4) {
      const v = t[i] * 3;
      arr[v] += t[i + 1] * SCALE * k;
      arr[v + 1] += t[i + 2] * SCALE * k;
      arr[v + 2] += t[i + 3] * SCALE * k;
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
}

/* ---------- 뷰어 ---------- */
const VIEWS = {
  front: { az: 0, pol: 88 },
  side: { az: -90, pol: 88 },
  back: { az: 180, pol: 88 },
  iso: { az: 32, pol: 82 }
};

export function webglOK() {
  try {
    const c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) { return false; }
}

export async function createViewer(container, opts) {
  const o = opts || {};
  if (!webglOK()) throw new Error("no-webgl");
  const asset = await loadAsset();

  const wrap = document.createElement("div");
  wrap.className = "b3d-wrap";
  wrap.innerHTML =
    '<canvas class="b3d-canvas" aria-label="3D 체형 마네킹 — 드래그로 회전, 핀치나 버튼으로 확대"></canvas>' +
    '<div class="b3d-loading"><span></span>3D 체형을 불러오는 중…</div>' +
    '<div class="b3d-hud">' +
      '<div class="b3d-views" role="group" aria-label="시점">' +
        '<button type="button" data-view="front">정면</button>' +
        '<button type="button" data-view="side">측면</button>' +
        '<button type="button" data-view="back">후면</button>' +
        '<button type="button" data-view="iso">360°</button>' +
      '</div>' +
      '<div class="b3d-zoom">' +
        '<button type="button" data-zoom="in" aria-label="확대">＋</button>' +
        '<button type="button" data-zoom="out" aria-label="축소">−</button>' +
      '</div>' +
    '</div>' +
    '<div class="b3d-foot">' +
      '<label class="b3d-toggle"><input type="checkbox" data-ghost checked> Before 겹쳐보기</label>' +
      '<label class="b3d-muscle">근육 표현 <input type="range" min="0" max="100" step="5" value="35" data-muscle></label>' +
      '<button type="button" class="b3d-shot" data-shot>이미지 저장</button>' +
    '</div>';
  container.appendChild(wrap);
  const canvas = wrap.querySelector("canvas");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });

  /* WebGL 컨텍스트 손실(iOS 메모리 회수·GPU 리셋) — 크래시 대신 2D 아바타로 넘깁니다.
     preventDefault 를 불러야 브라우저가 복구를 시도하고, 우리는 복구를 기다리지 않고
     호출측(body3d-api)에 알려 2D 그림을 남깁니다. */
  let contextLost = false;
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (contextLost) return;
    contextLost = true;
    try { cancelAnimationFrame(raf); } catch (err) { console.warn("[body3d] 렌더 루프 정지 실패", err && err.message); }
    state.ready = false;
    console.warn("[body3d] WebGL 컨텍스트를 잃었습니다 — 2D 아바타로 대체합니다.");
    try { if (typeof o.onLost === "function") o.onLost({ reason: "webglcontextlost" }); }
    catch (err) { console.warn("[body3d] onLost 처리 실패", err && err.message); }
  });
  canvas.addEventListener("webglcontextrestored", () => {
    console.warn("[body3d] WebGL 컨텍스트가 복구되었습니다.");
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if ("outputColorSpace" in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 30);
  const FIT_DIST = 3.62;
  const target = new THREE.Vector3(0, 0.02, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8fa3b5, 1.15);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(1.6, 2.6, 2.4);
  const rim = new THREE.DirectionalLight(0xbfe9ff, 1.25);
  rim.position.set(-2.2, 1.4, -2.0);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6);
  fill.position.set(-1.2, 0.6, 1.8);
  scene.add(hemi, key, rim, fill);

  const onMuscle = o.onMuscle || null;
  const state = {
    gender: o.gender === "female" ? "female" : "male",
    now: o.params || {},
    goal: o.goal || null,
    ghost: true,
    muscle: 0.35,
    az: VIEWS.iso.az,
    pol: VIEWS.iso.pol,
    dist: 3.62,
    autoRotate: false,
    dirty: true,
    ready: false,
    anim: null
  };

  const group = new THREE.Group();
  scene.add(group);

  const idx = buildIndex(asset);
  const info = buildBase(asset, state.gender);

  const matSolid = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#2f6d7a"), roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide
  });
  const matGhost = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#9fb3c4"), roughness: 0.85, metalness: 0,
    transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide
  });
  const matGhostInner = new THREE.MeshStandardMaterial({
    color: new THREE.Color("#c9d6e2"), roughness: 0.9, metalness: 0,
    transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide,
    depthFunc: THREE.GreaterDepth
  });

  function makeGeom() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(info.base.length), 3));
    g.setIndex(new THREE.BufferAttribute(idx.slice(), 1));
    g.getAttribute("position").array.set(info.base);
    g.computeVertexNormals();
    ensureOutward(g, info.base);
    return g;
  }

  const geoSolid = makeGeom();
  const geoGhost = makeGeom();
  geoGhost.setIndex(geoSolid.getIndex());

  const ghostInner = new THREE.Mesh(geoGhost, matGhostInner);
  ghostInner.renderOrder = 1;
  const ghostMesh = new THREE.Mesh(geoGhost, matGhost);
  ghostMesh.renderOrder = 2;
  const solid = new THREE.Mesh(geoSolid, matSolid);
  solid.renderOrder = 3;
  group.add(ghostInner, ghostMesh, solid);

  /* 가이드 링(어깨·허리·골반) */
  const ringGroup = new THREE.Group();
  group.add(ringGroup);
  const ringMat = new THREE.LineBasicMaterial({ color: 0x18c2ae, transparent: true, opacity: 0.55 });
  const rings = [0.54, 0.31, 0.10].map(() => {
    const l = new THREE.LineLoop(new THREE.BufferGeometry(), ringMat);
    ringGroup.add(l);
    return l;
  });

  function pct(arr, p) {
    if (!arr.length) return 0;
    const a = arr.slice().sort((x, y) => x - y);
    return a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
  }

  /* 가이드 링 — 팔·손 같은 돌출부를 빼고 몸통 둘레만 잡습니다(80/20 분위). */
  function applyRing(ring, height) {
    const pos = geoSolid.getAttribute("position").array;
    const xs = [], zs = [];
    for (let i = 0; i < pos.length; i += 3) {
      if (Math.abs(pos[i + 1] - height) > 0.025) continue;
      if (Math.abs(pos[i]) > 0.30) continue;          // 팔·손 제외
      xs.push(Math.abs(pos[i])); zs.push(pos[i + 2]);
    }
    if (xs.length < 8) { ring.visible = false; return; }
    ring.visible = true;
    const rx = pct(xs, 0.97) * 1.03;
    const rzMin = pct(zs, 0.03), rzMax = pct(zs, 0.97);
    const cz = (rzMin + rzMax) / 2, rz = Math.max(0.02, (rzMax - rzMin) / 2);
    const seg = 72, arr = new Float32Array(seg * 3);
    for (let i = 0; i < seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      arr[i * 3] = Math.cos(t) * (rx + 0.004);
      arr[i * 3 + 1] = height;
      arr[i * 3 + 2] = cz + Math.sin(t) * (rz + 0.004);
    }
    ring.geometry.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    ring.geometry.computeBoundingSphere();
  }

  /*@v060:paint */
  function paintMeshes(nowP, goalP) {
    const sw = morphWeights(Object.assign({}, nowP, { muscle: state.muscle }), state.gender);
    applyWeights(geoSolid, info.base, sw, asset, state.gender);
    if (state.ghost && goalP) {
      const gw = morphWeights(Object.assign({}, goalP, { muscle: state.muscle }), state.gender);
      applyWeights(geoGhost, info.base, gw, asset, state.gender);
    } else if (state.ghost) {
      applyWeights(geoGhost, info.base, sw, asset, state.gender);
    }
    applyRing(rings[0], 0.54);
    applyRing(rings[1], 0.31);
    applyRing(rings[2], 0.10);
    state.dirty = true;
  }

  function updateMeshes() { paintMeshes(state.now, state.goal); }

  function resize() {
    const w = Math.max(180, wrap.clientWidth || container.clientWidth || 300);
    const h = Math.max(300, Math.min(520, o.height || Math.round(w * 1.18)));
    renderer.setSize(w, h, false);
    canvas.style.height = h + "px";
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    state.dirty = true;
  }

  function placeCamera() {
    const pol = (state.pol * Math.PI) / 180;
    const az = (state.az * Math.PI) / 180;
    const r = state.dist;
    camera.position.set(
      target.x + r * Math.sin(pol) * Math.sin(az),
      target.y + r * Math.cos(pol),
      target.z + r * Math.sin(pol) * Math.cos(az)
    );
    camera.lookAt(target);
    state.dirty = true;
  }
  placeCamera();

  /* --- 조작 --- */
  let dragging = false, lastX = 0, lastY = 0, pinch = 0;
  const pointers = new Map();

  function onDown(e) {
    canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) { dragging = true; lastX = e.clientX; lastY = e.clientY; state.autoRotate = false; }
    if (pointers.size === 2) {
      const p = Array.from(pointers.values());
      pinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    }
  }
  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const p = Array.from(pointers.values());
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      if (pinch) state.dist = clamp(state.dist * (pinch / (d || 1)), 1.6, 7);
      pinch = d;
      placeCamera();
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    state.az -= dx * 0.55;
    state.pol = clamp(state.pol - dy * 0.4, 40, 140);
    placeCamera();
  }
  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (!pointers.size) dragging = false;
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.dist = clamp(state.dist * (1 + Math.sign(e.deltaY) * 0.08), 1.6, 7);
    placeCamera();
  }, { passive: false });

  wrap.addEventListener("click", (e) => {
    const v = e.target.closest("[data-view]");
    if (v) { const view = VIEWS[v.dataset.view]; state.az = view.az; state.pol = view.pol; state.dist = FIT_DIST; placeCamera(); return; }
    const z = e.target.closest("[data-zoom]");
    if (z) { state.dist = clamp(state.dist * (z.dataset.zoom === "in" ? 0.86 : 1.16), 1.6, 7); placeCamera(); return; }
    if (e.target.closest("[data-shot]")) {
      try {
        const url = renderer.domElement.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = url; a.download = "체형스캔-3D-" + new Date().toISOString().slice(0, 10) + ".png";
        document.body.appendChild(a); a.click(); a.remove();
      } catch (err) { console.warn("[body3d] 이미지 저장 실패", err && err.message); }
    }
  });
  wrap.querySelector("[data-ghost]").addEventListener("change", (e) => {
    state.ghost = e.target.checked;
    ghostMesh.visible = ghostInner.visible = state.ghost;
    updateMeshes();
  });
  wrap.querySelector("[data-muscle]").addEventListener("input", (e) => {
    state.muscle = Number(e.target.value) / 100;
    updateMeshes();
    if (onMuscle) onMuscle(state.muscle);
  });



  let visible = true;
  let raf = 0;
  let last = 0;
  function frame(t) {
    if (contextLost) return;
    raf = requestAnimationFrame(frame);
    if (!visible) return;
    if (state.autoRotate) { state.az += 0.35; placeCamera(); }
    if (state.anim) {
      const k = clamp((t - state.anim.t0) / state.anim.dur, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      paintMeshes(
        blendParams(state.anim.from, state.now, e),
        state.goal ? blendParams(state.anim.fromGoal, state.goal, e) : null
      );
      if (k >= 1) state.anim = null;
    }
    if (!state.dirty) return;
    if (t - last < 28) return;       // 모프 계산은 ~30fps로 제한
    last = t;
    state.dirty = false;
    renderer.render(scene, camera);
  }

  /* ResizeObserver 콜백에서 바로 캔버스 크기를 바꾸면 "loop completed with undelivered
     notifications" 경고가 콘솔에 찍힙니다. 다음 프레임으로 미뤄 한 번만 처리합니다. */
  let resizeRaf = 0;
  function scheduleResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => { resizeRaf = 0; resize(); });
  }
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => scheduleResize()).observe(wrap);
  } else {
    window.addEventListener("resize", () => scheduleResize());
  }

  resize();
  updateMeshes();
  ghostMesh.visible = ghostInner.visible = state.ghost;
  const loading = wrap.querySelector(".b3d-loading");
  loading.classList.add("done");
  setTimeout(() => { loading.style.display = "none"; }, 400);
  state.ready = true;
  raf = requestAnimationFrame(frame);

  return {
    el: wrap,
    setParams(params) { state.now = params || {}; state.anim = null; updateMeshes(); },
    /*@v060:ease 시점·보정 변경은 700ms 동안 부드럽게 이어집니다. */
    setCompare(now, goal) {
      const from = state.now || {}, fromGoal = state.goal || null;
      state.now = now || {};
      state.goal = goal || null;
      if (o.ease === false) { state.anim = null; updateMeshes(); return; }
      state.anim = { t0: performance.now(), from: from, fromGoal: fromGoal, dur: 700 };
      state.dirty = true;
    },
    setView(name) { const v = VIEWS[name] || VIEWS.iso; state.az = v.az; state.pol = v.pol; placeCamera(); },
    setGender(g) {
      state.gender = g === "female" ? "female" : "male";
      const info2 = buildBase(asset, state.gender);
      info.base = info2.base; info.minY = info2.minY; info.maxY = info2.maxY; info.height = info2.height;
      updateMeshes();
    },
    setMuscle(v) { state.muscle = clamp(Number(v) || 0, 0, 1); state.anim = null; updateMeshes(); },
    setVisible(v) { visible = !!v; if (visible) state.dirty = true; },
    dispose() {
      contextLost = true;
      cancelAnimationFrame(raf);
      try { renderer.dispose(); } catch (err) { console.warn("[body3d] 렌더러 정리 실패", err && err.message); }
      geoSolid.dispose(); geoGhost.dispose();
      matSolid.dispose(); matGhost.dispose(); matGhostInner.dispose();
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    }
  };
}

export const info = {
  source: "MakeHuman hm08 (CC0 1.0)",
  vertices: 13572,
  license: "CC0-1.0",
  notes: "비율 미리보기입니다. 실제 신체 치수를 측정한 스캔이 아닙니다."
};
