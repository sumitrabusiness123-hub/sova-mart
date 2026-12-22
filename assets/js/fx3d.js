/* Sova Mart — 3D tilt for cards/tiles and pointer parallax in the hero. Mouse devices only. */
(function () {
  "use strict";
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches;

  // Number the character tiles so their glow pulses ripple across the grid.
  const numberTiles = () => document.querySelectorAll(".char").forEach((el, i) => el.style.setProperty("--i", i));
  new MutationObserver(numberTiles).observe(document.documentElement, { childList: true, subtree: true });

  if (reduce || !fine) return;
  const SEL = ".card, .char, .cat, .offer-card, .promo-card, .values div";
  const MAX = 10; // degrees
  let active = null, raf = 0, last = null;

  const prep = (el) => {
    if (el.classList.contains("fx-tilt")) return;
    el.classList.add("fx-tilt");
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    const g = document.createElement("span"); g.className = "fx-glare"; g.setAttribute("aria-hidden", "true"); el.appendChild(g);
  };
  const apply = () => {
    raf = 0;
    if (!active || !last) return;
    const r = active.getBoundingClientRect();
    const x = (last.clientX - r.left) / r.width, y = (last.clientY - r.top) / r.height;
    active.style.setProperty("--ry", ((x - 0.5) * 2 * MAX).toFixed(2) + "deg");
    active.style.setProperty("--rx", ((0.5 - y) * 2 * MAX).toFixed(2) + "deg");
    active.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
    active.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
  };
  const reset = (el) => { el.classList.remove("fx-active"); el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); };

  document.addEventListener("pointerover", (e) => {
    const el = e.target.closest && e.target.closest(SEL);
    if (el === active) return;
    if (active) reset(active);
    active = el || null;
    if (active) { prep(active); active.classList.add("fx-active"); }
  }, { passive: true });
  document.addEventListener("pointermove", (e) => {
    last = e;
    if (active && !raf) raf = requestAnimationFrame(apply);
    // Hero parallax: logo art turns towards the pointer, headline drifts the other way.
    const slider = e.target.closest && e.target.closest(".slider");
    if (slider) {
      const r = slider.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
      slider.querySelectorAll(".brand-art").forEach((a) => { a.style.setProperty("--hy", (nx * 16).toFixed(2) + "deg"); a.style.setProperty("--hx", (-ny * 12).toFixed(2) + "deg"); });
      slider.querySelectorAll(".slide-inner h1").forEach((h) => { h.style.setProperty("--tx", (-nx * 14).toFixed(1) + "px"); h.style.setProperty("--ty", (-ny * 10).toFixed(1) + "px"); });
    }
  }, { passive: true });
  document.addEventListener("pointerleave", () => { if (active) reset(active); active = null; }, true);
})();
