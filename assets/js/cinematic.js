/* Sova Mart — cinematic theme behaviour: scroll reveals, header state. Lightweight and optional. */
(function () {
  "use strict";
  const root = document.documentElement;
  if (!root.classList.contains("cinematic") && !root.classList.contains("playful")) return;
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Header gets a deeper glass once the page scrolls.
  const onScroll = () => { const h = document.querySelector(".site-header"); if (h) h.classList.toggle("scrolled", window.scrollY > 10); };
  window.addEventListener("scroll", onScroll, { passive: true });

  // Reveal sections and cards one screen before they are reached (staggered within a grid), so fast scrolling never shows an empty page.
  if (reduce || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px 100% 0px" });
  const SEL = "main section:not(.slider) .section-head, .card, .cat, .char, .offer-card, .promo-card, .perk, .form-card, .summary, .values div, .product-layout > *, .line";
  const scan = () => {
    document.querySelectorAll(SEL).forEach((el) => {
      if (el.dataset.rv) return;
      el.dataset.rv = "1";
      const sibs = el.parentElement ? Array.prototype.indexOf.call(el.parentElement.children, el) : 0;
      el.style.setProperty("--d", Math.min(sibs % 6, 5) * 0.03 + "s");
      el.classList.add("reveal");
      io.observe(el);
    });
  };
  // Content is rendered by app.js after the store data loads; watch for it.
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", scan);
  scan();
})();
