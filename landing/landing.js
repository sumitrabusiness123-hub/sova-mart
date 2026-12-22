/* Sova Mart landing: the MotionSites "Figgo" crowd, restyled as Sova Mart collections.
   Each vinyl figure stands for one collection; chips, receipt and cart use the store's real products. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const CART_KEY = "sovamart_cart";

  // Figure geometry (1600x900 design px) from the design; word/cat are Sova Mart collections.
  const FIGS = [
    { id: "bubble", x: 59.1, y: 290.0, w: 196.2, h: 305.3, color: "#F2479B", word: "GIFTS", label: "Gifts", cat: "gifts", g: "g1", q: [0, 552, -0.1645, -0.2461, 1.2869, 1.4174] },
    { id: "kai", x: 550.9, y: 260.0, w: 318.8, h: 469.1, color: "#F03700", word: "TOYS", label: "Toys", cat: "toys", g: "g1", q: [552, 551, -0.1114, -0.2436, 1.2118, 1.4139] },
    { id: "volt", x: 220.0, y: 337.6, w: 240.3, h: 340.0, color: "#4FB81C", word: "ZOOM", label: "RC cars", cat: "rc-cars-gadgets", g: "g2", q: [0, 552, -0.0384, -0.1587, 1.0652, 1.2902] },
    { id: "pixel", x: 422.6, y: 284.4, w: 177.1, h: 267.9, color: "#7A35E0", word: "WOW", label: "Novelty", cat: "novelty-items", g: "g1", q: [1103, 551, -0.1002, -0.2211, 1.2204, 1.3851] },
    { id: "rin", x: 882.4, y: 296.8, w: 170.6, h: 298.5, color: "#6E8A2C", word: "HOME", label: "Home", cat: "household-products", g: "g2", q: [552, 551, -0.1255, -0.1349, 1.2859, 1.2618] },
    { id: "orbit", x: 1067.4, y: 284.1, w: 139.4, h: 245.9, color: "#1F64E0", word: "PLAY", label: "Games", cat: "toys", skip: 3, g: "g2", q: [1103, 551, -0.1062, -0.1290, 1.2897, 1.2553] },
    { id: "oni", x: 1198.8, y: 337.9, w: 188.5, h: 335.3, color: "#D61F2C", word: "PARTY", label: "Party", cat: "birthday-party", g: "g1", q: [1654, 552, -0.1366, -0.1819, 1.3890, 1.3383] },
    { id: "drip", x: 1370.0, y: 284.4, w: 144.4, h: 255.9, color: "#F2A900", word: "HUGS", label: "Plush", cat: "toys", skip: 6, g: "g2", q: [1654, 552, -0.0994, -0.1236, 1.2925, 1.2499] },
  ];
  FIGS.forEach((f, i) => { f.i = i; f.bottom = f.y + f.h; f.d = (f.bottom - 430) / 400 + 0.6; f.items = []; });

  let store = { products: [], shipping: { free_above: 499, fee: 49 } };
  let active = 1, open = -1, mode = "crowd", phone = false, u = 1;
  const body = document.body;

  /* ---------- stage scaling ---------- */
  const stage = $("#stage");
  function layout() {
    const w = innerWidth, h = innerHeight;
    phone = w <= 760;
    body.classList.toggle("phone", phone);
    if (!phone) {
      u = Math.min(w / 1600, h / 900) * 0.995;
      stage.style.transform = `translate(${-800 * u}px, ${-450 * u}px) scale(${u})`;
      wordBox.style.cssText = "";
    } else {
      u = Math.min(w / 720, (h - 250) / 520);
      const f = FIGS[open >= 0 ? open : active];
      const cx = Math.max(440, Math.min(1160, f.x + f.w / 2));
      stage.style.transform = `translate(${-cx * u}px, ${-470 * u + 20}px) scale(${u})`;
      // the word box spans only the visible part of the stage on a phone
      const vw = w / u;
      wordBox.style.left = (cx - vw / 2) + "px"; wordBox.style.right = "auto"; wordBox.style.width = vw + "px"; wordBox.style.padding = "0";
    }
    if (mode === "grid") placeGrid();
    fitCache.clear();
    if (curWord) renderWord(curWord, 0, true);
    if (open >= 0) placeHint();
  }

  /* ---------- giant word: fitted with font-stretch, rolled letter by letter ---------- */
  const wordBox = $("#word");
  const fitCache = new Map();
  let curWord = "";
  const measurer = document.createElement("span");
  measurer.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap;font:italic 900 422px/1 Archivo,'Arial Black',sans-serif;letter-spacing:-.02em";
  stage.appendChild(measurer);
  function fit(word) {
    if (fitCache.has(word)) return fitCache.get(word);
    const max = phone ? (innerWidth / u) * 0.9 : 1380;
    let size = phone ? Math.min(422, max * 0.3) : 422;
    measurer.textContent = word;
    measurer.style.fontSize = size + "px";
    let lo = 62, hi = 125, best = 62;
    for (let k = 0; k < 9; k++) {
      const mid = (lo + hi) / 2;
      measurer.style.fontStretch = mid + "%";
      if (measurer.offsetWidth <= max) { best = mid; lo = mid; } else hi = mid;
    }
    measurer.style.fontStretch = best + "%";
    const wdt = measurer.offsetWidth;
    if (wdt < max * 0.8) size = Math.min(size * 1.12, size * (max * 0.8) / Math.max(wdt, 1));
    const r = { stretch: best, size };
    fitCache.set(word, r);
    return r;
  }
  function renderWord(word, dir, instant) {
    const old = wordBox.querySelectorAll(".w");
    const ft = fit(word);
    const el = document.createElement("div");
    el.className = "w";
    el.style.fontStretch = ft.stretch + "%";
    el.style.fontSize = ft.size + "px";
    el.innerHTML = [...word].map((c) => `<span>${c}</span>`).join("");
    if (instant || reduce || !dir) { old.forEach((o) => o.remove()); wordBox.appendChild(el); curWord = word; return; }
    old.forEach((o) => {
      [...o.children].forEach((s, k) => { s.style.transitionDelay = k * 0.03 + "s"; s.style.transform = `translateY(${-dir * 105}%)`; });
      setTimeout(() => o.remove(), 900);
    });
    [...el.children].forEach((s) => { s.style.transform = `translateY(${dir * 105}%)`; });
    wordBox.appendChild(el);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      [...el.children].forEach((s, k) => { s.style.transitionDelay = 0.05 + k * 0.035 + "s"; s.style.transform = "translateY(0)"; });
    }));
    curWord = word;
  }

  /* ---------- the crowd ---------- */
  const crowd = $("#crowd");
  FIGS.forEach((f) => {
    const el = document.createElement("div");
    el.className = "fig";
    el.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px;z-index:${10 + Math.round(f.bottom)}`;
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", `${f.label} collection figure`);
    el.innerHTML = `<div class="b"><div class="im" style="background-image:url(/landing/assets/${f.id}.webp);background-position:${-f.x}px ${-f.y}px"></div></div>
      <button class="hit" type="button" aria-label="Open the ${f.label} collection"></button><span class="lab"></span>`;
    crowd.appendChild(el);
    f.el = el;
  });

  /* ---------- camera drift ---------- */
  const far = $("#far");
  let tx = 0, ty = 0, px = 0, py = 0;
  addEventListener("pointermove", (e) => { tx = e.clientX / innerWidth - 0.5; ty = e.clientY / innerHeight - 0.5; }, { passive: true });
  function tick() {
    px += (tx - px) * 0.07; py += (ty - py) * 0.07;
    if (mode === "crowd" && open < 0 && !reduce && !phone) {
      FIGS.forEach((f) => { f.el.style.translate = `${(-px * 70 * f.d).toFixed(2)}px ${(-py * 14 * f.d).toFixed(2)}px`; });
      far.style.translate = `${(-px * 18).toFixed(2)}px ${(-py * 4).toFixed(2)}px`;
      wordBox.style.translate = `${(-px * 26).toFixed(2)}px ${(-py * 6).toFixed(2)}px`;
    }
    requestAnimationFrame(tick);
  }

  /* ---------- VIEW cursor + hover ---------- */
  const pill = $("#pill");
  let leaveT = 0, prefetchT = 0;
  addEventListener("pointermove", (e) => { pill.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`; }, { passive: true });
  FIGS.forEach((f) => {
    const hit = f.el.querySelector(".hit");
    hit.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      clearTimeout(leaveT);
      body.classList.add("hovering");
      if (open < 0) setBar(f.i);
      clearTimeout(prefetchT);
      prefetchT = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => video(f.g).load && preload(f.g)), 850);
    });
    hit.addEventListener("pointerleave", () => { leaveT = setTimeout(() => body.classList.remove("hovering"), 60); });
    hit.addEventListener("click", (e) => {
      e.stopPropagation();
      if (mode === "grid") setMode("crowd");
      if (open === f.i) return;
      openFig(f.i);
    });
    hit.addEventListener("focus", () => { if (open < 0) setBar(f.i); });
  });

  /* ---------- bottom bar ---------- */
  const nameMask = $(".idx__mask"), countEl = $("#count"), chipsEl = $("#chips"), shopLink = $("#shopLink");
  let barIdx = -1;
  const money = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  function chipHTML(p) {
    const th = p.images && p.images[0] ? `<img src="/${p.images[0].thumb || p.images[0].src}" alt="">` : (p.emoji || "🎁");
    return `<button class="chip" type="button" data-id="${p.id}" aria-label="Add ${p.name} to cart, ${money(p.price)}"><span class="th">${th}</span><span><b>${p.name}</b><em>${money(p.price)}</em></span></button>`;
  }
  function setBar(i, dir) {
    if (i === barIdx) return;
    const prev = barIdx; barIdx = i; active = i;
    const f = FIGS[i];
    dir = dir || (prev < 0 ? 1 : (i > prev ? 1 : -1));
    countEl.textContent = `${String(i + 1).padStart(2, "0")} / 08`;
    // roll the name
    const mask = nameMask;
    const nn = document.createElement("div");
    nn.className = "idx__name";
    nn.textContent = f.label.toUpperCase();
    nn.style.transform = `translateY(${dir * 110}%)`;
    mask.appendChild(nn);
    const olds = [...mask.querySelectorAll(".idx__name")].filter((n) => n !== nn);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      nn.style.transform = "translateY(0)";
      olds.forEach((o) => { o.style.transform = `translateY(${-dir * 110}%)`; setTimeout(() => o.remove(), 650); });
    }));
    // swap the chips
    const old = [...chipsEl.children];
    old.forEach((c) => c.classList.add("out"));
    setTimeout(() => {
      chipsEl.innerHTML = f.items.map(chipHTML).join("");
      [...chipsEl.children].forEach((c, k) => { c.classList.add("out"); c.style.transitionDelay = k * 0.05 + "s"; });
      requestAnimationFrame(() => requestAnimationFrame(() => [...chipsEl.children].forEach((c) => c.classList.remove("out"))));
    }, old.length ? 180 : 0);
    shopLink.href = `/shop.html?cat=${encodeURIComponent(f.cat)}`;
    shopLink.setAttribute("aria-label", `Shop the ${f.label} collection`);
    if (phone) layout();
  }

  /* ---------- open / close ---------- */
  const flood = $("#flood");
  function floodTo(f) {
    const r = f.el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.45;
    const R = Math.max(Math.hypot(cx, cy), Math.hypot(innerWidth - cx, cy), Math.hypot(cx, innerHeight - cy), Math.hypot(innerWidth - cx, innerHeight - cy));
    const c = document.createElement("i");
    c.style.left = cx + "px"; c.style.top = cy + "px"; c.style.background = f.color;
    flood.appendChild(c);
    const done = () => {
      document.documentElement.style.setProperty("--bg", f.color);
      document.querySelector('meta[name="theme-color"]').content = f.color;
      [...flood.children].forEach((o) => { if (o !== c) o.remove(); });
    };
    if (reduce || !c.animate) { c.style.transform = `scale(${(2 * R + 40) / 320})`; done(); return; }
    c.animate([{ transform: "scale(0)" }, { transform: `scale(${(2 * R + 40) / 320})` }], { duration: 750, easing: "cubic-bezier(.6,0,.2,1)", fill: "forwards" }).onfinish = done;
  }
  function openFig(i, dir) {
    const f = FIGS[i];
    const prevWordIdx = FIGS.findIndex((x) => x.word === curWord);
    const d = dir || (i > prevWordIdx ? 1 : -1);
    if (open >= 0 && open !== i) stopSpin(FIGS[open]);
    open = i;
    FIGS.forEach((x) => x.el.classList.toggle("open", x.i === i));
    document.documentElement.style.setProperty("--c", f.color);
    floodTo(f);
    setTimeout(() => { if (curWord !== f.word) renderWord(f.word, d); }, 140);
    body.classList.add("focus");
    // keep the receipt clear of the figure: right-hand figures get it on the left
    body.classList.toggle("rc-left", !phone && f.x + f.w / 2 > 900);
    FIGS.forEach((x) => { x.el.style.translate = ""; });
    setBar(i, d);
    fillReceipt(f);
    startSpin(f);
    placeHint();
    $("#live").textContent = `${f.label} collection opened`;
    if (phone) layout();
  }
  function closeFig() {
    if (open < 0) return;
    stopSpin(FIGS[open]);
    FIGS[open].el.classList.remove("open");
    open = -1;
    body.classList.remove("focus", "can-spin");
  }
  $("#x").addEventListener("click", (e) => { e.stopPropagation(); closeFig(); });
  $("#more").addEventListener("click", (e) => { e.stopPropagation(); openFig(barIdx < 0 ? 1 : barIdx); });
  document.addEventListener("click", (e) => {
    if (open < 0) return;
    if (e.target.closest(".fig.open, #rc, .ui, #x, #hint, .chip")) return;
    closeFig();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeFig();
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const step = e.key === "ArrowRight" ? 1 : -1;
      const base = open >= 0 ? open : (barIdx < 0 ? 1 : barIdx);
      const n = (base + step + 8) % 8;
      if (open >= 0) openFig(n, step); else setBar(n, step);
    }
  });
  // phone swipe
  let sx = null;
  addEventListener("touchstart", (e) => { sx = e.touches[0].clientX; }, { passive: true });
  addEventListener("touchend", (e) => {
    if (sx === null || body.classList.contains("dragging")) return;
    const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) < 50 || mode === "grid") return;
    const step = dx < 0 ? 1 : -1;
    const base = open >= 0 ? open : (barIdx < 0 ? 1 : barIdx);
    const n = (base + step + 8) % 8;
    if (open >= 0) openFig(n, step); else setBar(n, step);
  }, { passive: true });

  function placeHint() {
    const hint = $("#hint");
    if (open < 0) return;
    const r = FIGS[open].el.getBoundingClientRect();
    const hw = hint.offsetWidth || 220;
    const left = Math.max(10, Math.min(innerWidth - hw - 10, r.left + r.width / 2 - hw / 2));
    const top = Math.min(innerHeight - 52, r.bottom + 12);
    hint.style.left = left + "px"; hint.style.top = top + "px";
  }

  /* ---------- receipt ---------- */
  function fillReceipt(f) {
    $("#rcMeta").textContent = `DROP ${String(f.i + 1).padStart(2, "0")} · ${f.word} SERIES · DHUPGURI`;
    $("#rcList").innerHTML = f.items.map((p) => `<li><span>${p.name.toUpperCase()}</span><span>${money(p.price)}</span></li>`).join("");
    const sub = f.items.reduce((s, p) => s + p.price, 0);
    const ship = sub >= (store.shipping.free_above || 499) ? 0 : (store.shipping.fee || 0);
    $("#rcSub").textContent = money(sub);
    $("#rcShipLabel").textContent = `DELIVERY (FREE ABOVE ${money(store.shipping.free_above || 499)})`;
    $("#rcShip").textContent = ship ? money(ship) : "FREE";
    $("#rcTotal").textContent = money(sub + ship);
  }
  $("#rcAdd").addEventListener("click", (e) => {
    e.stopPropagation();
    if (open < 0) return;
    FIGS[open].items.forEach((p, k) => setTimeout(() => addToCart(p, e.currentTarget), k * 120));
  });

  /* ---------- cart (shared with the shop) ---------- */
  const bag = $("#bag"), bagN = $("#bagn");
  const loadCart = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return []; } };
  const saveCart = (c) => { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch (e) { /* private mode */ } };
  function countCart() { bagN.textContent = loadCart().reduce((n, x) => n + (x.qty || 0), 0); }
  function addToCart(p, fromEl) {
    if (!p || p.stock <= 0) { $("#live").textContent = `${p ? p.name : "Item"} is out of stock`; return; }
    const c = loadCart();
    const line = c.find((x) => x.id === p.id);
    if (line) line.qty = Math.min(line.qty + 1, p.stock); else c.push({ id: p.id, qty: 1 });
    saveCart(c);
    const land = () => { countCart(); bag.classList.remove("pop"); void bag.offsetWidth; bag.classList.add("pop"); $("#live").textContent = `Added ${p.name} to cart`; };
    if (reduce || !fromEl || !document.body.animate) return land();
    const a = fromEl.getBoundingClientRect(), b = bag.getBoundingClientRect();
    const fly = document.createElement("div");
    fly.className = "fly"; fly.textContent = p.emoji || "🎁";
    fly.style.left = a.left + a.width / 2 - 30 + "px"; fly.style.top = a.top + a.height / 2 - 30 + "px";
    document.body.appendChild(fly);
    const dx = b.left + b.width / 2 - (a.left + a.width / 2), dy = b.top + b.height / 2 - (a.top + a.height / 2);
    fly.animate([
      { transform: "translate(0,0) scale(1)", opacity: 1 },
      { transform: `translate(${dx * 0.6}px, ${dy * 0.6 - 60}px) scale(.7)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${dx}px, ${dy}px) scale(.15)`, opacity: 0.4 },
    ], { duration: 800, easing: "cubic-bezier(.5,0,.3,1)" }).onfinish = () => { fly.remove(); land(); };
  }
  chipsEl.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip");
    if (!chip) return;
    e.stopPropagation();
    addToCart(store.products.find((p) => p.id === chip.dataset.id), chip.querySelector(".th"));
  });
  $("#plus").addEventListener("click", (e) => { e.stopPropagation(); const f = FIGS[barIdx < 0 ? 1 : barIdx]; addToCart(f.items[0], e.currentTarget); });
  addEventListener("storage", countCart);

  /* ---------- FIGURES / SETS ---------- */
  const JX = [0, -40, 30, -20, 25, -35, 40, -15], JY = [0, 30, -18, 24, -26, 10, -30, 20];
  function placeGrid() {
    const cols = phone ? 2 : 4, rows = phone ? 4 : 2;
    const W = phone ? 880 : 1360, H = phone ? 1100 : 640, X0 = phone ? 360 : 120, Y0 = phone ? -60 : 150;
    const cw = W / cols, ch = H / rows;
    FIGS.forEach((f, k) => {
      const col = k % cols, row = Math.floor(k / cols);
      const s = Math.min(ch * 0.66 / f.h, cw * 0.7 / f.w);
      const cx = X0 + cw * (col + 0.5) + (phone ? 0 : JX[k]);
      const by = Y0 + ch * row + ch * 0.82 + (phone ? 0 : JY[k]);
      const dx = cx - (f.x + f.w / 2), dy = by - (f.y + f.h);
      f.el.style.transformOrigin = "50% 100%";
      f.el.style.translate = "";
      f.el.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
      f.el.querySelector(".lab").style.scale = String(1 / s);
    });
  }
  function setMode(m) {
    if (m === mode) return;
    mode = m;
    closeFig();
    body.classList.toggle("grid", m === "grid");
    document.querySelectorAll(".toggle button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m)));
    if (m === "grid") placeGrid();
    else FIGS.forEach((f) => { f.el.style.transform = ""; });
  }
  document.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); setMode(b.dataset.mode); }));

  /* ---------- 360° turntable: chroma-keyed video quarter, drag to scrub ---------- */
  const videos = {};
  const vidState = { g1: "idle", g2: "idle" };
  function video(g) {
    if (videos[g]) return videos[g];
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto"; v.crossOrigin = "anonymous";
    v.src = `/landing/assets/${g}.mp4`;
    v.addEventListener("error", () => { vidState[g] = "error"; FIGS.forEach((f) => { if (f.g === g && f.i === open) body.classList.remove("can-spin"); }); });
    v.addEventListener("loadeddata", () => { vidState[g] = "ready"; });
    videos[g] = v;
    return v;
  }
  function preload(g) { const v = video(g); if (vidState[g] === "idle") { vidState[g] = "loading"; v.load(); } }

  const VS = `attribute vec2 p;varying vec2 uv;void main(){uv=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;
  const FS = (green) => `precision mediump float;varying vec2 uv;uniform sampler2D t;uniform float s;uniform float o;
    void main(){vec4 c=texture2D(t,vec2(uv.x*s+o,uv.y));
    ${green ? "float d=c.g-max(c.r,c.b);float a=1.-smoothstep(.10,.30,d);c.g=min(c.g,max(c.r,c.b)*.96);"
            : "float d=min(c.r,c.b)-c.g;float a=1.-smoothstep(.10,.30,d);c.r-=max(d,0.)*.9;c.b-=max(d,0.)*.9;"}
    gl_FragColor=vec4(c.rgb*a,a);}`;
  function setupGL(f) {
    if (f.gl !== undefined) return f.gl;
    const [x0, qw, l, t, w, h] = f.q;
    const b = f.el.querySelector(".b");
    const cv = document.createElement("canvas"); cv.className = "gl"; cv.width = qw; cv.height = 946;
    const sc = document.createElement("canvas"); sc.className = "sc"; sc.width = qw; sc.height = 946;
    [cv, sc].forEach((c) => { c.style.cssText = `left:${l * 100}%;top:${t * 100}%;width:${w * 100}%;height:${h * 100}%`; b.appendChild(c); });
    f.sc = sc; f.cv = cv; f.cache = new Array(72);
    const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, preserveDrawingBuffer: true });
    if (!gl) { f.gl = null; return null; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS(f.g === "g1")));
    gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1f(gl.getUniformLocation(pr, "s"), qw / 2206); gl.uniform1f(gl.getUniformLocation(pr, "o"), x0 / 2206);
    gl.uniform1i(gl.getUniformLocation(pr, "t"), 0);
    gl.viewport(0, 0, qw, 946);
    f.gl = gl;
    return gl;
  }
  function drawFrame(f, v, meta) {
    const gl = f.gl;
    if (!gl || open !== f.i || f.scrubbing) return;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, v);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!f.el.classList.contains("spin")) { f.el.classList.add("spin"); body.classList.add("can-spin"); }
    const t = meta ? meta.mediaTime : v.currentTime;
    const slot = Math.floor((t / (v.duration || 10)) * 72) % 72;
    if (!f.cache[slot] && window.createImageBitmap) createImageBitmap(f.cv).then((bm) => { f.cache[slot] = bm; }).catch(() => {});
  }
  function loopFrames(f, v) {
    const step = (now, meta) => {
      if (open !== f.i) return;
      drawFrame(f, v, meta);
      if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(() => step(0, null));
    };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(step); else requestAnimationFrame(() => step(0, null));
  }
  function startSpin(f) {
    if (reduce || vidState[f.g] === "error") return;
    const gl = setupGL(f);
    if (!gl) return;
    const v = video(f.g);
    preload(f.g);
    try { v.currentTime = 0; } catch (e) { /* not ready */ }
    const p = v.play(); if (p && p.catch) p.catch(() => {});
    loopFrames(f, v);
  }
  function stopSpin(f) {
    f.el.classList.remove("spin", "scrub", "dragging");
    const v = videos[f.g]; if (v) v.pause();
  }
  // drag to rotate
  let drag = null;
  FIGS.forEach((f) => {
    const hit = f.el.querySelector(".hit");
    hit.addEventListener("pointerdown", (e) => {
      if (open !== f.i || !f.cache || !f.cache.some(Boolean)) return;
      const v = videos[f.g]; v.pause();
      f.scrubbing = true; f.el.classList.add("scrub", "dragging"); body.classList.add("dragging");
      drag = { f, x: e.clientX, start: ((v.currentTime / (v.duration || 10)) * 72), pos: 0, vel: 0, lastX: e.clientX, moved: false };
      drag.pos = drag.start;
      hit.setPointerCapture(e.pointerId);
      drawScrub(f, drag.pos);
    });
    hit.addEventListener("pointermove", (e) => {
      if (!drag || drag.f !== f) return;
      const w = f.cv.getBoundingClientRect().width || 300;
      const npos = drag.start - ((e.clientX - drag.x) / w) * 72 * 0.8;
      drag.vel = npos - drag.pos; drag.pos = npos; drag.moved = true;
      drawScrub(f, drag.pos);
    });
    const end = () => {
      if (!drag || drag.f !== f) return;
      const d = drag; drag = null;
      body.classList.remove("dragging"); f.el.classList.remove("dragging");
      const coast = () => {
        d.vel *= 0.93; d.pos += d.vel; drawScrub(f, d.pos);
        if (Math.abs(d.vel) > 0.02) return requestAnimationFrame(coast);
        const v = videos[f.g];
        const t = ((((d.pos % 72) + 72) % 72) / 72) * (v.duration || 10);
        const resume = () => { v.removeEventListener("seeked", resume); f.scrubbing = false; f.el.classList.remove("scrub"); if (open === f.i) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } };
        v.addEventListener("seeked", resume); v.currentTime = t;
      };
      coast();
    };
    hit.addEventListener("pointerup", end); hit.addEventListener("pointercancel", end);
  });
  function drawScrub(f, pos) {
    const ctx = f.sc.getContext("2d");
    const p = ((pos % 72) + 72) % 72;
    const nearest = (k) => { for (let d = 0; d < 72; d++) { const a = f.cache[(k + d) % 72] || f.cache[(k - d + 72) % 72]; if (a) return a; } return null; };
    const a = nearest(Math.floor(p)), b = nearest((Math.floor(p) + 1) % 72);
    ctx.clearRect(0, 0, f.sc.width, f.sc.height);
    if (a) { ctx.globalAlpha = 1; ctx.drawImage(a, 0, 0); }
    if (b && b !== a) { ctx.globalAlpha = p - Math.floor(p); ctx.drawImage(b, 0, 0); ctx.globalAlpha = 1; }
  }

  /* ---------- clock ---------- */
  const clock = $("#clock");
  const setClock = () => { clock.textContent = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); };
  setClock(); setInterval(setClock, 15000);

  /* ---------- data, intro ---------- */
  function assignItems() {
    const ps = store.products.filter((p) => p.stock > 0);
    const byCat = (c) => ps.filter((p) => p.category === c);
    FIGS.forEach((f) => {
      let list = byCat(f.cat).slice(f.skip || 0);
      if (list.length < 3) list = list.concat(ps.filter((p) => !list.includes(p)).slice((f.i * 3) % Math.max(ps.length - 3, 1)));
      f.items = list.slice(0, 3);
      const min = Math.min(...f.items.map((p) => p.price));
      f.el.querySelector(".lab").textContent = `${String(f.i + 1).padStart(2, "0")}. ${f.word}${isFinite(min) ? " · from " + money(min) : ""}`;
    });
  }
  async function boot() {
    layout();
    addEventListener("resize", layout);
    countCart();
    const imgs = FIGS.map((f) => `/landing/assets/${f.id}.webp`).concat("/landing/assets/far.webp").map((src) => { const i = new Image(); i.src = src; return i.decode ? i.decode().catch(() => {}) : Promise.resolve(); });
    const data = fetch("/api/store", { credentials: "same-origin" }).then((r) => r.json()).then((d) => {
      store.products = d.products || [];
      if (d.settings && d.settings.shipping) store.shipping = d.settings.shipping;
      if (d.settings && d.settings.social && d.settings.social.google_review) $("#rcReview").href = d.settings.social.google_review;
    }).catch(() => {});
    // The giant word must be measured in Archivo itself, so load that face before fitting.
    const fontLoad = document.fonts ? Promise.all([document.fonts.load('italic 900 100px Archivo', 'TOYS'), document.fonts.load('italic 800 20px "Barlow Condensed"')]).catch(() => {}) : null;
    await Promise.all([Promise.all(imgs), data, fontLoad]);
    fitCache.clear();
    FIGS.forEach((f) => fit(f.word));
    assignItems();
    renderWord("TOYS", 0, true);
    setBar(1, 1);
    FIGS.forEach((f) => { f.el.style.transitionDelay = (0.15 + Math.abs(f.x + f.w / 2 - 800) / 1600).toFixed(2) + "s"; });
    [...wordBox.querySelectorAll(".w span")].forEach((s, k) => { s.style.transitionDelay = 0.2 + k * 0.04 + "s"; });
    requestAnimationFrame(() => body.classList.remove("pre"));
    setTimeout(() => { FIGS.forEach((f) => { f.el.style.transitionDelay = ""; }); wordBox.querySelectorAll(".w span").forEach((s) => { s.style.transitionDelay = ""; }); }, 1400);
    requestAnimationFrame(tick);
  }
  boot();
})();
