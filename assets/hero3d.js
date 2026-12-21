// 3D gift box for the homepage hero. three.js is served from this site (vendor/),
// so it works under the site's Content-Security-Policy (script-src 'self').
import * as THREE from "../vendor/three.module.min.js";

const stage = document.getElementById("gift-stage");
const canvas = document.getElementById("gift3d");

// Brand colours, matching assets/style.css and assets/icon.svg.
const C = {
  coral: 0xff7a59,
  coralLight: 0xff9a7a,
  gold: 0xffd24d,
  navy: 0x2b3a67,
  pink: 0xffd6e0,
  blue: 0xd6f0ff,
  green: 0xe3ffd6,
  cream: 0xfff1c9,
  lilac: 0xeadcff,
  white: 0xffffff,
};

const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
} catch {
  renderer = null; // no WebGL: the static icon stays in place
}

if (stage && canvas && renderer) start();

function start() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);

  // ---------- Lights ----------
  scene.add(new THREE.HemisphereLight(0xfff3e6, C.navy, 1.2));
  const key = new THREE.DirectionalLight(0xfff4e0, 2.4);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fb4ff, 1.8);
  rim.position.set(-6, 2, -4);
  scene.add(rim);
  const fill = new THREE.PointLight(C.coral, 24, 20);
  fill.position.set(-4, -3, 5);
  scene.add(fill);

  // ---------- Helpers ----------
  const mat = (color, opts = {}) =>
    new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, ...opts });

  function roundedBox(w, h, d, r = 0.12, seg = 4) {
    const s = new THREE.Shape();
    const x = -w / 2 + r, y = -h / 2 + r, iw = w - 2 * r, ih = h - 2 * r;
    s.moveTo(x, y - r);
    s.lineTo(x + iw, y - r);
    s.quadraticCurveTo(x + iw + r, y - r, x + iw + r, y);
    s.lineTo(x + iw + r, y + ih);
    s.quadraticCurveTo(x + iw + r, y + ih + r, x + iw, y + ih + r);
    s.lineTo(x, y + ih + r);
    s.quadraticCurveTo(x - r, y + ih + r, x - r, y + ih);
    s.lineTo(x - r, y);
    s.quadraticCurveTo(x - r, y - r, x, y - r);
    const g = new THREE.ExtrudeGeometry(s, {
      depth: d - 2 * r, bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: seg, curveSegments: seg,
    });
    g.center();
    g.computeVertexNormals();
    return g;
  }

  function starGeometry(outer = 0.5, inner = 0.22, depth = 0.18) {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      i === 0 ? s.moveTo(Math.cos(a) * r, Math.sin(a) * r) : s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
    g.center();
    return g;
  }

  function spinningTopGeometry() {
    const pts = [[0, -0.75], [0.12, -0.55], [0.55, -0.1], [0.62, 0.05], [0.5, 0.2], [0.14, 0.28], [0.1, 0.55], [0, 0.58]]
      .map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 48);
  }

  const root = new THREE.Group();
  scene.add(root);

  // ---------- Gift box ----------
  const gift = new THREE.Group();
  root.add(gift);

  const boxW = 2.6, boxH = 2.1;
  const ribbonMat = mat(C.gold, { roughness: 0.25, clearcoat: 1 });
  const boxMat = mat(C.coral, { roughness: 0.45 });
  const lidMat = mat(C.coralLight, { roughness: 0.42 });

  gift.add(new THREE.Mesh(roundedBox(boxW, boxH, boxW, 0.08), boxMat));
  gift.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.42, boxH + 0.02, boxW + 0.04), ribbonMat),
    new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.04, boxH + 0.02, 0.42), ribbonMat),
  );

  // the lid hinges on its back edge
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, boxH / 2, -boxW / 2 - 0.1);
  gift.add(lidPivot);
  const lid = new THREE.Group();
  lid.position.set(0, 0.24, boxW / 2 + 0.1);
  lidPivot.add(lid);
  lid.add(new THREE.Mesh(roundedBox(boxW + 0.22, 0.48, boxW + 0.22, 0.08), lidMat));
  lid.add(
    new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.5, boxW + 0.26), ribbonMat),
    new THREE.Mesh(new THREE.BoxGeometry(boxW + 0.26, 0.5, 0.44), ribbonMat),
  );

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

  // warm light that spills out when the lid opens
  const innerLight = new THREE.PointLight(C.gold, 0, 9, 1.6);
  innerLight.position.set(0, boxH / 2 - 0.2, 0);
  gift.add(innerLight);

  // soft shadow under the box
  const blob = document.createElement("canvas");
  blob.width = blob.height = 128;
  const g2 = blob.getContext("2d");
  const grd = g2.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(10,14,32,0.55)");
  grd.addColorStop(1, "rgba(10,14,32,0)");
  g2.fillStyle = grd;
  g2.fillRect(0, 0, 128, 128);
  const blobTex = new THREE.CanvasTexture(blob);
  blobTex.colorSpace = THREE.SRGBColorSpace;
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 5.5),
    new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -boxH / 2 - 0.9;
  root.add(shadow);

  gift.rotation.set(0.32, -0.6, 0);

  // ---------- Sparkles rising from the box ----------
  const SPARKS = reduceMotion ? 0 : 120;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkSeed = new Float32Array(SPARKS * 4); // x, z, speed, phase
  for (let i = 0; i < SPARKS; i++) {
    sparkSeed[i * 4] = (Math.random() - 0.5) * boxW * 0.8;
    sparkSeed[i * 4 + 1] = (Math.random() - 0.5) * boxW * 0.8;
    sparkSeed[i * 4 + 2] = 0.6 + Math.random() * 1.2;
    sparkSeed[i * 4 + 3] = Math.random();
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({
    color: C.gold, size: 0.09, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  gift.add(new THREE.Points(sparkGeo, sparkMat));

  // ---------- Floating toys (category-card colours) ----------
  const toys = [];
  function addToy(mesh, { pos, spin = [0.2, 0.4, 0], bob = 0.25, speed = 1 }) {
    mesh.position.set(...pos);
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    root.add(mesh);
    toys.push({
      mesh, base: new THREE.Vector3(...pos), spin: new THREE.Vector3(...spin), bob, speed,
      phase: Math.random() * Math.PI * 2, kick: new THREE.Vector3(),
    });
  }
  const block = roundedBox(0.9, 0.9, 0.9, 0.1);
  addToy(new THREE.Mesh(block, mat(C.blue)), { pos: [-3.0, 1.6, 0.4] });
  addToy(new THREE.Mesh(block, mat(C.pink)), { pos: [2.5, -1.4, 1.2], speed: 0.8 });
  addToy(new THREE.Mesh(roundedBox(0.6, 0.6, 0.6, 0.08), mat(C.cream)), { pos: [2.8, 2.2, -1.2], speed: 1.3 });
  addToy(new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), mat(C.green, { roughness: 0.2 })),
    { pos: [-2.5, -1.8, 1.4], speed: 0.9, bob: 0.35 });
  addToy(new THREE.Mesh(new THREE.SphereGeometry(0.32, 32, 24), mat(C.coralLight, { roughness: 0.2 })),
    { pos: [1.5, 2.9, 0.4], speed: 1.4 });
  addToy(new THREE.Mesh(spinningTopGeometry(), mat(C.lilac, { roughness: 0.3 })),
    { pos: [-3.3, -0.1, -1.4], spin: [0, 2.4, 0], speed: 1.1 });
  addToy(new THREE.Mesh(starGeometry(), mat(C.gold, { roughness: 0.2, emissive: C.gold, emissiveIntensity: 0.12 })),
    { pos: [3.2, 0.5, 0.2], spin: [0.1, 0.9, 0.3] });
  addToy(new THREE.Mesh(starGeometry(0.32, 0.14, 0.12), mat(C.white)),
    { pos: [-1.4, 2.9, -0.8], spin: [0.3, 1.1, 0] });
  addToy(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.15, 24, 64), mat(C.coral)),
    { pos: [-0.6, -2.7, 0.8], spin: [0.6, 0.3, 0.2], speed: 0.7 });

  // ---------- Confetti ----------
  const CONFETTI = reduceMotion ? 0 : 70;
  const confettiColors = [C.gold, C.coral, C.pink, C.blue, C.white, C.green];
  const confetti = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.12, 0.22),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    Math.max(CONFETTI, 1),
  );
  confetti.count = CONFETTI;
  const conf = [];
  const respawn = (c) => {
    c.p.set((Math.random() - 0.5) * 10, 5, (Math.random() - 0.5) * 5 - 1);
    c.v.set(0, -0.3 - Math.random() * 0.4, 0);
  };
  for (let i = 0; i < CONFETTI; i++) {
    confetti.setColorAt(i, new THREE.Color(confettiColors[i % confettiColors.length]));
    const c = {
      p: new THREE.Vector3(), v: new THREE.Vector3(),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3(Math.random() * 2, Math.random() * 2, Math.random() * 2),
    };
    respawn(c);
    c.p.y = Math.random() * 10 - 5;
    conf.push(c);
  }
  if (confetti.instanceColor) confetti.instanceColor.needsUpdate = true;
  root.add(confetti);

  // ---------- Size ----------
  function layout() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole scene (about 4.6 units tall and wide) in view at any aspect ratio
    camera.position.set(0, 0.5, 15.5 / Math.min(1, camera.aspect));
    camera.updateProjectionMatrix();
  }
  layout();
  new ResizeObserver(() => { layout(); if (!running) renderer.render(scene, camera); }).observe(stage);

  // ---------- Interaction ----------
  const pointer = new THREE.Vector2(), target = new THREE.Vector2();
  stage.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    target.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  });
  stage.addEventListener("pointerleave", () => target.set(0, 0));

  let burst = 0;
  canvas.addEventListener("pointerdown", () => {
    if (reduceMotion) return;
    burst = 1;
    for (const t of toys) t.kick.copy(t.base).normalize().multiplyScalar(0.9);
    for (const c of conf) {
      c.p.set((Math.random() - 0.5) * 1.6, 1.2, (Math.random() - 0.5) * 1.6);
      c.v.set((Math.random() - 0.5) * 6, 4 + Math.random() * 4, (Math.random() - 0.5) * 3);
    }
  });

  // ---------- Animation ----------
  const clock = new THREE.Clock();
  const dummy = new THREE.Object3D();
  let running = false;

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    pointer.lerp(target, 0.06);
    burst = Math.max(0, burst - dt * 0.6);
    root.rotation.y = pointer.x * 0.35;
    root.rotation.x = -pointer.y * 0.18;

    gift.position.y = Math.sin(t * 1.1) * 0.12;
    gift.rotation.y = -0.6 + Math.sin(t * 0.35) * 0.25;
    const open = 0.5 + 0.5 * Math.sin(t * 0.8 - Math.PI / 2);
    const lidOpen = Math.max(open * 0.55, burst);
    lidPivot.rotation.x = -lidOpen * 1.1;
    lid.position.y = 0.24 + lidOpen * 0.35;
    innerLight.intensity = 6 + lidOpen * 40;
    sparkMat.opacity = Math.min(1, lidOpen * 1.6);

    for (let i = 0; i < SPARKS; i++) {
      const life = (sparkSeed[i * 4 + 3] + t * sparkSeed[i * 4 + 2] * 0.35) % 1;
      sparkPos[i * 3] = sparkSeed[i * 4] * (1 + life * 0.8);
      sparkPos[i * 3 + 1] = boxH / 2 + life * (2.2 + lidOpen * 1.5);
      sparkPos[i * 3 + 2] = sparkSeed[i * 4 + 1] * (1 + life * 0.8);
    }
    sparkGeo.attributes.position.needsUpdate = true;

    for (const toy of toys) {
      toy.kick.multiplyScalar(1 - dt * 2.2);
      toy.mesh.position.set(
        toy.base.x + toy.kick.x,
        toy.base.y + toy.kick.y + Math.sin(t * toy.speed + toy.phase) * toy.bob,
        toy.base.z + toy.kick.z,
      );
      toy.mesh.rotation.x += toy.spin.x * dt * (1 + burst * 4);
      toy.mesh.rotation.y += toy.spin.y * dt * (1 + burst * 4);
      toy.mesh.rotation.z += toy.spin.z * dt;
    }

    for (let i = 0; i < CONFETTI; i++) {
      const c = conf[i];
      c.v.y = Math.max(c.v.y - dt * 2.2, -0.8);
      c.v.x *= 1 - dt * 0.8;
      c.v.z *= 1 - dt * 0.8;
      c.p.addScaledVector(c.v, dt);
      c.p.x += Math.sin(t * 1.3 + i) * dt * 0.2;
      if (c.p.y < -5) respawn(c);
      c.r.x += c.w.x * dt;
      c.r.y += c.w.y * dt;
      dummy.position.copy(c.p);
      dummy.rotation.copy(c.r);
      dummy.updateMatrix();
      confetti.setMatrixAt(i, dummy.matrix);
    }
    confetti.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
    if (running) requestAnimationFrame(frame);
  }

  if (reduceMotion) {
    // one still frame with the lid part-open
    clock.start();
    clock.elapsedTime = 1.6;
    frame();
  } else {
    const play = () => {
      if (running) return;
      running = true;
      clock.getDelta();
      requestAnimationFrame(frame);
    };
    // only animate while the stage is on screen and the tab is visible
    let visible = false;
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && !document.hidden) play(); else running = false;
    }).observe(stage);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) running = false; else if (visible) play();
    });
    frame();
  }
  stage.classList.add("is-3d");
}
