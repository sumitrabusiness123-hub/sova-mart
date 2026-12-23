/* Sova Mart motion. Small vanilla versions of React Bits ideas (SplitText, ClickSpark, GlareHover, CountUp, SpotlightCard,
 * Magnet, AnimatedList), used only on this website.
 * React Bits: Copyright (c) 2026 David Haz, MIT + Commons Clause, https://github.com/DavidHDev/react-bits
 * Provided "as is", without warranty of any kind. Full licence: https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md
 *
 * Optional layer: without this file the shop works the same. Nothing runs for people who ask for reduced motion.
 */
(function () {
  "use strict";
  if (!Element.prototype.animate || !window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const OUT = "cubic-bezier(.2, .8, .2, 1)", POP = "cubic-bezier(.2, 1.6, .4, 1)";

  const css = document.createElement("style");
  css.textContent = `
  .sm-w { display: inline-block; font-style: normal; }
  .sova-hero h1 .sm-w { animation: smWord .6s ${OUT} both; animation-delay: calc(var(--w) * 60ms); }
  .section-head.reveal h2 .sm-w { opacity: 0; transform: translateY(.6em); transition: opacity .45s ease, transform .55s ${OUT}; transition-delay: calc(var(--w) * 70ms + 80ms); }
  .section-head.reveal.in h2 .sm-w { opacity: 1; transform: none; }
  html.playful .section-head.reveal h2::after { transform: scaleX(0); transform-origin: left; transition: transform .7s ${OUT} .25s; }
  html.playful .section-head.reveal.in h2::after { transform: none; }
  @keyframes smWord { from { opacity: 0; transform: translateY(.7em); } }
  .btn, .sova-hero .sh-btn { position: relative; }
  .btn:not(:disabled)::after, .sova-hero .sh-btn::after { content: ""; position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
    background: linear-gradient(115deg, transparent 42%, rgba(255, 255, 255, .5) 50%, transparent 58%) 130% 0 / 260% 100% no-repeat; }
  .sova-hero .sh-btn:not(.sh-btn-line)::after { animation: smGlare 1s ease-in-out 1.4s 2; }
  @media (hover: hover) { .btn:not(:disabled):hover::after, .sova-hero .sh-btn:hover::after { background-position: -40% 0; transition: background-position .7s ease; } }
  @keyframes smGlare { to { background-position: -40% 0; } }
  .perk { --sx: 50%; --sy: 50%; }
  .perk.sm-spot { background-image: radial-gradient(180px circle at var(--sx) var(--sy), rgba(255, 201, 60, .3), transparent 70%); }
  .main-nav.open a { animation: smItem .32s ${OUT} both; animation-delay: calc(var(--n, 0) * 28ms); }
  @keyframes smItem { from { opacity: 0; transform: translateX(-14px); } }
  .sm-layer { position: fixed; z-index: 80; pointer-events: none; }
  @media print { .sm-w { opacity: 1 !important; transform: none !important; } }`;
  document.head.appendChild(css);

  /* SplitText: words rise one after another. Whole words stay intact, so screen readers and search read them normally. */
  let n = 0;
  const split = (node) => {
    [...node.childNodes].forEach((c) => {
      if (c.nodeType === 1) return split(c);
      if (c.nodeType !== 3 || !c.data.trim()) return;
      const f = document.createDocumentFragment();
      c.data.split(/(\s+)/).forEach((t) => {
        if (!t) return;
        if (!t.trim()) return f.append(t);
        const s = document.createElement("i"); s.className = "sm-w"; s.style.setProperty("--w", n++); s.textContent = t; f.append(s);
      });
      c.replaceWith(f);
    });
  };

  /* CountUp: the total glides to its new value and always ends on the exact text the shop wrote. */
  let lastTotal = null;
  const count = (el) => {
    const end = el.textContent, m = end.match(/^(\D*)([\d,]+(?:\.\d+)?)$/);
    if (!m) return;
    const to = Number(m[2].replace(/,/g, "")), from = lastTotal;
    lastTotal = to;
    if (from === null || from === to) return;
    const t0 = performance.now(), show = (v) => { el.textContent = m[1] + Math.round(v).toLocaleString("en-IN"); };
    show(from);
    setTimeout(() => { el.textContent = end; el.dataset.sm = "done"; }, 520);   // also when the tab is in the background
    const step = (t) => {
      if (el.dataset.sm === "done") return;
      const k = Math.min(1, Math.max(0, t - t0) / 420), e = 1 - Math.pow(1 - k, 3);
      if (k < 1) show(from + (to - from) * e); else el.textContent = end;
      if (k < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const scan = () => {
    document.querySelectorAll("#home .sova-hero h1, #home .section-head.reveal h2").forEach((h) => { if (!h.dataset.sm) { h.dataset.sm = "1"; h.setAttribute("aria-label", h.textContent.replace(/\s+/g, " ").trim()); n = 0; split(h); } });
    document.querySelectorAll(".summary .total > span:last-child").forEach((el) => { if (!el.dataset.sm) { el.dataset.sm = "1"; count(el); } });
    document.querySelectorAll(".main-nav a").forEach((a, i) => { if (!a.dataset.sm) { a.dataset.sm = "1"; a.style.setProperty("--n", i); } });
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  scan();

  /* ClickSpark: eight short lines burst from the tap point. */
  const spark = (x, y, colors) => {
    const S = 120, d = Math.min(2, devicePixelRatio || 1), c = document.createElement("canvas"), g = c.getContext("2d");
    c.className = "sm-layer"; c.width = c.height = S * d; c.style.cssText = `width:${S}px;height:${S}px;left:${x - S / 2}px;top:${y - S / 2}px`;
    document.body.append(c); g.scale(d, d); g.lineWidth = 3; g.lineCap = "round";
    const t0 = performance.now();
    const draw = (t) => {
      const k = Math.max(0, (t - t0) / 460);
      if (k >= 1) return c.remove();
      const e = 1 - Math.pow(1 - k, 3), r = 14 + e * 36, len = 13 * (1 - e);
      g.clearRect(0, 0, S, S);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2, cx = Math.cos(a), cy = Math.sin(a);
        g.strokeStyle = colors[i % colors.length]; g.beginPath(); g.moveTo(60 + cx * r, 60 + cy * r); g.lineTo(60 + cx * (r + len), 60 + cy * (r + len)); g.stroke();
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  };
  const pop = (el) => el && el.animate([{ transform: "scale(1)" }, { transform: "scale(1.45)" }, { transform: "scale(1)" }], { duration: 380, easing: POP });

  /* The product photo flies into the cart icon, so it is clear where the item went. */
  const fly = (img) => {
    const to = document.querySelector('.header-actions a[href="cart.html"]');
    if (!img || !to || !img.complete) return pop(document.getElementById("cartBadge"));
    const a = img.getBoundingClientRect(), b = to.getBoundingClientRect(), size = Math.min(a.width, 130), k = img.cloneNode();
    k.className = "sm-layer"; k.alt = ""; k.removeAttribute("id"); k.loading = "eager";
    k.style.cssText = `width:${size}px;height:${size}px;object-fit:cover;border-radius:18px;left:${a.left + (a.width - size) / 2}px;top:${Math.max(0, a.top + (a.height - size) / 2)}px`;
    document.body.append(k);
    const r = k.getBoundingClientRect(), dx = b.left + b.width / 2 - r.left - size / 2, dy = b.top + b.height / 2 - r.top - size / 2;
    const run = k.animate([{ transform: "none", opacity: 1 }, { transform: `translate(${dx * 0.45}px, ${dy * 0.6 - 40}px) scale(.62)`, opacity: 1, offset: 0.5 }, { transform: `translate(${dx}px, ${dy}px) scale(.12)`, opacity: 0.5 }], { duration: 620, easing: "cubic-bezier(.4, 0, .3, 1)" });
    run.onfinish = run.oncancel = () => { k.remove(); pop(document.getElementById("cartBadge")); };
  };

  document.addEventListener("click", (e) => {
    const t = e.target.closest && e.target.closest("[data-add], #addBtn, [data-wish], [data-img]");
    if (!t || t.disabled) return;
    if (t.matches("[data-img]")) {
      const img = document.querySelector("#mainImg img");
      if (img) img.animate([{ opacity: 0.2, transform: "scale(1.05)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: OUT });
      return;
    }
    const r = t.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
    if (t.matches("[data-wish]")) { pop(t); pop(document.getElementById("wishBadge")); return spark(r.left + r.width / 2, r.top + r.height / 2, ["#ff4f8b", "#d41cb2"]); }
    spark(x, y, ["#ffb81c", "#ff4f8b", "#0a9bd8"]);
    fly(t.id === "addBtn" ? document.querySelector("#mainImg img") : (t.closest(".card") || document).querySelector(".pvisual img"));
  });

  if (!mouse) return;
  /* Magnet: hero toys lean gently towards the pointer, nearer toys more. SpotlightCard: a soft light follows it on the promise cards. */
  const DEPTH = { "sh-panda": 7, "sh-parrot": 11, "sh-truck": 16, "sh-duck": 19 };
  let raf = 0, ev = null;
  const move = () => {
    raf = 0;
    const el = ev.target.closest ? ev.target : null, perk = el && el.closest(".perk"), hero = el && el.closest(".sova-hero");
    if (perk) { const r = perk.getBoundingClientRect(); perk.classList.add("sm-spot"); perk.style.setProperty("--sx", ev.clientX - r.left + "px"); perk.style.setProperty("--sy", ev.clientY - r.top + "px"); }
    document.querySelectorAll(".perk.sm-spot").forEach((p) => { if (p !== perk) p.classList.remove("sm-spot"); });
    document.querySelectorAll(".sova-hero .sh-toy").forEach((toy) => {
      if (!hero) { toy.style.translate = ""; return; }
      const r = hero.getBoundingClientRect(), d = DEPTH[toy.classList[1]] || 8;
      toy.style.translate = `${(((ev.clientX - r.left) / r.width - 0.5) * d).toFixed(1)}px ${(((ev.clientY - r.top) / r.height - 0.5) * d * 0.6).toFixed(1)}px`;
    });
  };
  document.addEventListener("pointermove", (e) => { ev = e; if (!raf) raf = requestAnimationFrame(move); }, { passive: true });
  css.textContent += ".sova-hero .sh-toy { transition: transform .35s cubic-bezier(.2, .8, .2, 1), translate .35s ease-out; }";
})();
