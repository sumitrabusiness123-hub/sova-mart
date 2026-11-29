import * as THREE from "three";

const PALETTE = {
  ink: 0x040203,
  maroon: 0x5d0e1a,
  red: 0xba2519,
  teal: 0x469c95,
  yellow: 0xf9f40a,
  amber: 0xe1a126,
  mist: 0xd3dbd1,
  slate: 0x49524f,
};

const canvas = document.getElementById("scene");
const hero = canvas.parentElement;
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- Renderer / scene / camera ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0.6, 16);

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0xffe9d6, PALETTE.maroon, 1.1));

const key = new THREE.DirectionalLight(0xfff4e0, 2.6);
key.position.set(5, 8, 6);
scene.add(key);

const rim = new THREE.DirectionalLight(PALETTE.teal, 2.2);
rim.position.set(-6, 2, -4);
scene.add(rim);

const fill = new THREE.PointLight(PALETTE.red, 30, 20);
fill.position.set(-4, -3, 5);
scene.add(fill);

// ---------- Helpers ----------
const mat = (color, opts = {}) =>
  new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.38,
    metalness: 0.0,
    clearcoat: 0.6,
    clearcoatRoughness: 0.25,
    ...opts,
  });

function roundedBox(w, h, d, r = 0.12, seg = 4) {
  const shape = new THREE.Shape();
  const x = -w / 2 + r, y = -h / 2 + r, iw = w - 2 * r, ih = h - 2 * r;
  shape.moveTo(x, y - r);
  shape.lineTo(x + iw, y - r);
  shape.quadraticCurveTo(x + iw + r, y - r, x + iw + r, y);
  shape.lineTo(x + iw + r, y + ih);
  shape.quadraticCurveTo(x + iw + r, y + ih + r, x + iw, y + ih + r);
  shape.lineTo(x, y + ih + r);
  shape.quadraticCurveTo(x - r, y + ih + r, x - r, y + ih);
  shape.lineTo(x - r, y);
  shape.quadraticCurveTo(x - r, y - r, x, y - r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: d - 2 * r,
    bevelEnabled: true,
    bevelSize: r,
    bevelThickness: r,
    bevelSegments: seg,
    curveSegments: seg,
  });
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

function starGeometry(outer = 0.5, inner = 0.22, depth = 0.18) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 3,
  });
  geo.center();
  return geo;
}

function spinningTopGeometry() {
  const pts = [
    [0.0, -0.75], [0.12, -0.55], [0.55, -0.1], [0.62, 0.05],
    [0.5, 0.2], [0.14, 0.28], [0.1, 0.55], [0.0, 0.58],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 48);
}

// ---------- Root group (positioned per breakpoint) ----------
const root = new THREE.Group();
scene.add(root);

// ---------- Gift box ----------
const gift = new THREE.Group();
root.add(gift);

const boxW = 2.6, boxH = 2.1;
const ribbonMat = mat(PALETTE.yellow, { roughness: 0.25, clearcoat: 1 });
const boxMat = mat(PALETTE.red, { roughness: 0.45 });

const body = new THREE.Mesh(roundedBox(boxW, boxH, boxW, 0.08), boxMat);
gift.add(body);

// ribbons on the body (wrap around 4 sides)
const bandA = new THREE.Mesh(new THREE.BoxGeometry(0.42, boxH + 0.02, boxW + 0.04), ribbonMat);
const bandB = new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.04, boxH + 0.02, 0.42), ribbonMat);
gift.add(bandA, bandB);

// lid hinges on its back edge
const lidPivot = new THREE.Group();
lidPivot.position.set(0, boxH / 2, -boxW / 2 - 0.1);
gift.add(lidPivot);

const lid = new THREE.Group();
lid.position.set(0, 0.24, boxW / 2 + 0.1);
lidPivot.add(lid);

const lidMesh = new THREE.Mesh(roundedBox(boxW + 0.22, 0.48, boxW + 0.22, 0.08), boxMat);
lid.add(lidMesh);
lid.add(
  new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, boxW + 0.26), ribbonMat),
  new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.26, 0.5, 0.44), ribbonMat),
);

// bow: two squashed tori + knot
const bow = new THREE.Group();
bow.position.y = 0.32;
lid.add(bow);
const loopGeo = new THREE.TorusGeometry(0.42, 0.13, 16, 48);
for (const side of [-1, 1]) {
  const loop = new THREE.Mesh(loopGeo, ribbonMat);
  loop.position.set(side * 0.42, 0.28, 0);
  loop.rotation.set(0, 0, side * 0.5);
  loop.scale.set(1, 0.75, 0.6);
  bow.add(loop);
}
const knot = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), ribbonMat);
knot.position.y = 0.12;
bow.add(knot);

// light that spills out of the box when the lid opens
const innerLight = new THREE.PointLight(PALETTE.yellow, 0, 9, 1.6);
innerLight.position.set(0, boxH / 2 - 0.2, 0);
gift.add(innerLight);

// soft blob shadow
function blobTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(0,0,0,0.55)");
  grd.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const shadow = new THREE.Mesh(
  new THREE.PlaneGeometry(5.5, 5.5),
  new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }),
);
shadow.rotation.x = -Math.PI / 2;
shadow.position.y = -boxH / 2 - 0.9;
root.add(shadow);

gift.rotation.set(0.32, -0.6, 0);

// ---------- Sparkles rising from the box ----------
const SPARKS = reduceMotion ? 0 : 140;
const sparkGeo = new THREE.BufferGeometry();
const sparkPos = new Float32Array(SPARKS * 3);
const sparkSeed = new Float32Array(SPARKS * 4); // x, z, speed, phase
for (let i = 0; i < SPARKS; i++) {
  sparkSeed[i * 4 + 0] = (Math.random() - 0.5) * boxW * 0.8;
  sparkSeed[i * 4 + 1] = (Math.random() - 0.5) * boxW * 0.8;
  sparkSeed[i * 4 + 2] = 0.6 + Math.random() * 1.2;
  sparkSeed[i * 4 + 3] = Math.random();
}
sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
const sparkMat = new THREE.PointsMaterial({
  color: PALETTE.yellow,
  size: 0.09,
  transparent: true,
  opacity: 0,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const sparks = new THREE.Points(sparkGeo, sparkMat);
gift.add(sparks);

// ---------- Floating toys ----------
const toys = [];
function addToy(mesh, { pos, spin = [0.2, 0.4, 0], bob = 0.25, speed = 1 }) {
  mesh.position.set(...pos);
  mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
  root.add(mesh);
  toys.push({
    mesh,
    base: new THREE.Vector3(...pos),
    spin: new THREE.Vector3(...spin),
    bob,
    speed,
    phase: Math.random() * Math.PI * 2,
    kick: new THREE.Vector3(),
  });
}

const block = roundedBox(0.9, 0.9, 0.9, 0.1);
addToy(new THREE.Mesh(block, mat(PALETTE.teal)), { pos: [-3.1, 1.7, 0.6] });
addToy(new THREE.Mesh(block, mat(PALETTE.amber)), { pos: [2.5, -1.4, 1.2], speed: 0.8 });
addToy(new THREE.Mesh(roundedBox(0.6, 0.6, 0.6, 0.08), mat(PALETTE.mist)), { pos: [3.3, 2.3, -1.2], speed: 1.3 });

addToy(new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), mat(PALETTE.yellow, { roughness: 0.2 })),
  { pos: [-2.6, -1.9, 1.6], speed: 0.9, bob: 0.35 });
addToy(new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), mat(PALETTE.teal, { roughness: 0.2 })),
  { pos: [1.6, 3.0, 0.4], speed: 1.4 });

const top = new THREE.Mesh(spinningTopGeometry(), mat(PALETTE.amber, { roughness: 0.3 }));
addToy(top, { pos: [-3.6, -0.2, -1.4], spin: [0, 2.4, 0], speed: 1.1 });

addToy(new THREE.Mesh(starGeometry(), mat(PALETTE.yellow, { roughness: 0.2, emissive: PALETTE.amber, emissiveIntensity: 0.15 })),
  { pos: [3.7, 0.5, 0.2], spin: [0.1, 0.9, 0.3] });
addToy(new THREE.Mesh(starGeometry(0.32, 0.14, 0.12), mat(PALETTE.mist)),
  { pos: [-1.4, 3.0, -0.8], spin: [0.3, 1.1, 0] });

addToy(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 24, 64), mat(PALETTE.red)),
  { pos: [-0.8, -2.7, 0.8], spin: [0.6, 0.3, 0.2], speed: 0.7 });

// ---------- Confetti (instanced) ----------
const CONFETTI = reduceMotion ? 0 : 90;
const confettiColors = [PALETTE.yellow, PALETTE.teal, PALETTE.amber, PALETTE.mist, PALETTE.red];
const confetti = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.12, 0.22),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
  Math.max(CONFETTI, 1),
);
confetti.count = CONFETTI;
const confettiState = [];
for (let i = 0; i < CONFETTI; i++) {
  confetti.setColorAt(i, new THREE.Color(confettiColors[i % confettiColors.length]));
  confettiState.push({
    p: new THREE.Vector3((Math.random() - 0.5) * 12, Math.random() * 10 - 5, (Math.random() - 0.5) * 6 - 1),
    v: new THREE.Vector3(0, -0.3 - Math.random() * 0.4, 0),
    r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
    w: new THREE.Vector3(Math.random() * 2, Math.random() * 2, Math.random() * 2),
  });
}
if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;
root.add(confetti);

// ---------- Layout ----------
let isNarrow = false;
function layout() {
  const w = hero.clientWidth, h = hero.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  isNarrow = w < 860;
  if (isNarrow) {
    camera.fov = 46;
    root.position.set(0, 3.1, 0);
    root.scale.setScalar(Math.min(0.66, w / 600));
  } else {
    camera.fov = 35;
    root.position.set(Math.min(4.0, (w / h) * 2.1), 0.3, 0);
    root.scale.setScalar(0.92);
  }
  camera.updateProjectionMatrix();
}
layout();
new ResizeObserver(layout).observe(hero);

// ---------- Interaction ----------
const pointer = new THREE.Vector2();
const target = new THREE.Vector2();
hero.addEventListener("pointermove", (e) => {
  const r = hero.getBoundingClientRect();
  target.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
});
hero.addEventListener("pointerleave", () => target.set(0, 0));

let burst = 0;
canvas.addEventListener("pointerdown", () => {
  burst = 1;
  for (const t of toys) {
    t.kick.copy(t.base).normalize().multiplyScalar(0.9);
  }
  for (const c of confettiState) {
    c.p.set((Math.random() - 0.5) * 1.6, 1.2, (Math.random() - 0.5) * 1.6);
    c.v.set((Math.random() - 0.5) * 6, 4 + Math.random() * 4, (Math.random() - 0.5) * 3);
  }
});

// ---------- Loop ----------
const clock = new THREE.Clock();
const dummy = new THREE.Object3D();
let running = true;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  pointer.lerp(target, 0.06);
  burst = Math.max(0, burst - dt * 0.6);

  // tilt the whole set toward the pointer
  root.rotation.y = pointer.x * 0.35;
  root.rotation.x = -pointer.y * 0.18;

  // gift: gentle float + slow turn; lid breathes open, bursts on click
  gift.position.y = Math.sin(t * 1.1) * 0.12;
  gift.rotation.y = -0.6 + Math.sin(t * 0.35) * 0.25;
  const open = 0.5 + 0.5 * Math.sin(t * 0.8 - Math.PI / 2); // 0..1
  const lidOpen = Math.max(open * 0.55, burst);
  lidPivot.rotation.x = -lidOpen * 1.1;
  lid.position.y = 0.24 + lidOpen * 0.35;
  innerLight.intensity = 6 + lidOpen * 40;
  sparkMat.opacity = Math.min(1, lidOpen * 1.6);

  for (let i = 0; i < SPARKS; i++) {
    const s = sparkSeed[i * 4 + 2];
    const life = (sparkSeed[i * 4 + 3] + t * s * 0.35) % 1;
    sparkPos[i * 3 + 0] = sparkSeed[i * 4 + 0] * (1 + life * 0.8);
    sparkPos[i * 3 + 1] = boxH / 2 + life * (2.2 + lidOpen * 1.5);
    sparkPos[i * 3 + 2] = sparkSeed[i * 4 + 1] * (1 + life * 0.8);
  }
  sparkGeo.attributes.position.needsUpdate = true;

  // toys
  for (const toy of toys) {
    toy.kick.multiplyScalar(1 - dt * 2.2);
    toy.mesh.position.set(
      toy.base.x + toy.kick.x + pointer.x * 0.25 * toy.base.z,
      toy.base.y + toy.kick.y + Math.sin(t * toy.speed + toy.phase) * toy.bob,
      toy.base.z + toy.kick.z,
    );
    toy.mesh.rotation.x += toy.spin.x * dt * (1 + burst * 4);
    toy.mesh.rotation.y += toy.spin.y * dt * (1 + burst * 4);
    toy.mesh.rotation.z += toy.spin.z * dt;
  }

  // confetti
  for (let i = 0; i < CONFETTI; i++) {
    const c = confettiState[i];
    c.v.y -= dt * 2.2;
    c.v.y = Math.max(c.v.y, -0.8);
    c.v.x *= 1 - dt * 0.8;
    c.v.z *= 1 - dt * 0.8;
    c.p.addScaledVector(c.v, dt);
    c.p.x += Math.sin(t * 1.3 + i) * dt * 0.2;
    if (c.p.y < -5) {
      c.p.set((Math.random() - 0.5) * 12, 5, (Math.random() - 0.5) * 6 - 1);
      c.v.set(0, -0.3 - Math.random() * 0.4, 0);
    }
    c.r.x += c.w.x * dt;
    c.r.y += c.w.y * dt;
    dummy.position.copy(c.p);
    dummy.rotation.copy(c.r);
    dummy.updateMatrix();
    confetti.setMatrixAt(i, dummy.matrix);
  }
  confetti.instanceMatrix.needsUpdate = true;

  renderer.render(scene, camera);
  if (running && !reduceMotion) requestAnimationFrame(frame);
}

if (reduceMotion) {
  // one composed still frame
  clock.start();
  clock.elapsedTime = 1.6;
  frame();
  new ResizeObserver(() => renderer.render(scene, camera)).observe(hero);
} else {
  frame();
  // pause when the hero is off screen or the tab is hidden
  const resume = () => {
    if (!running) {
      running = true;
      clock.getDelta();
      requestAnimationFrame(frame);
    }
  };
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting && !document.hidden) resume();
    else running = false;
  }).observe(hero);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) running = false;
    else resume();
  });
}
