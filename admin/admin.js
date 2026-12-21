// SOVAMART admin: confirm dialogs, mobile menu, photo manager, upload previews, live previews and theme presets.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];

  // Confirm before destructive actions (no inline JavaScript, so the strict CSP stays on).
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-confirm]");
    if (b && !confirm(b.dataset.confirm)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  // Mobile menu
  const mb = $("#menu-btn");
  if (mb) {
    mb.addEventListener("click", () => document.body.classList.toggle("nav-open"));
    document.addEventListener("click", (e) => { if (document.body.classList.contains("nav-open") && !e.target.closest("#side,#menu-btn")) document.body.classList.remove("nav-open"); });
  }

  // Selects that save straight away (order status, filters)
  $$("[data-autosubmit]").forEach((s) => s.addEventListener("change", () => s.form.requestSubmit ? s.form.requestSubmit() : s.form.submit()));

  // ---- Existing photos: reorder, make cover, remove ----
  const box = $("[data-photos]");
  const renumber = () => box && $$("[data-photo]", box).forEach((p, i) => { $("[data-order]", p).value = i; });
  if (box) box.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    const p = b.closest("[data-photo]");
    if (b.hasAttribute("data-move")) {
      const sib = +b.dataset.move < 0 ? p.previousElementSibling : p.nextElementSibling;
      if (sib) +b.dataset.move < 0 ? box.insertBefore(p, sib) : box.insertBefore(sib, p);
    } else if (b.hasAttribute("data-cover")) box.prepend(p);
    else if (b.hasAttribute("data-remove")) {
      const del = $("[data-del]", p), on = !p.classList.contains("removed");
      p.classList.toggle("removed", on); del.value = on ? "1" : ""; b.setAttribute("aria-label", on ? "Undo remove" : "Remove"); b.title = b.getAttribute("aria-label");
    }
    renumber(); updatePreviewImg();
  });

  // ---- Upload areas: drag & drop + previews ----
  $$("[data-drop]").forEach((zone) => {
    const input = $("input[type=file]", zone);
    ["dragenter", "dragover"].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add("over"); }));
    ["dragleave", "drop"].forEach((t) => zone.addEventListener(t, () => zone.classList.remove("over")));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      const files = [...e.dataTransfer.files].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
      if (!files.length) return;
      const dt = new DataTransfer(); (input.multiple ? files : files.slice(0, 1)).forEach((f) => dt.items.add(f));
      input.files = dt.files; input.dispatchEvent(new Event("change"));
    });
  });
  const urls = [];
  const imgFor = (file) => { const u = URL.createObjectURL(file); urls.push(u); const i = new Image(); i.src = u; i.alt = ""; return i; };
  $$("[data-multi-preview]").forEach((input) => input.addEventListener("change", () => {
    const out = $("[data-new-previews]"); out.textContent = "";
    [...input.files].slice(0, 10).forEach((f) => out.append(imgFor(f)));
    const zone = input.closest("[data-drop]"); $("b", zone).textContent = input.files.length ? `${input.files.length} new photo(s) ready — they are uploaded when you save` : "Drop photos here or tap to choose";
    updatePreviewImg();
  }));
  $$("[data-single-preview]").forEach((input) => input.addEventListener("change", () => {
    const prev = $("[data-cover-prev]"); if (!prev || !input.files[0]) return;
    prev.textContent = ""; prev.append(imgFor(input.files[0]));
  }));

  // ---- Live product preview ----
  const money = (v) => (v > 0 ? "₹" + (+v).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : "");
  $$("[data-pv]").forEach((inp) => inp.addEventListener("input", () => {
    const out = $(`[data-pv-out="${inp.dataset.pv}"]`); if (!out) return;
    out.textContent = inp.dataset.pv === "name" ? (inp.value || "Product name") : money(inp.value) || (inp.dataset.pv === "price" ? "₹0" : "");
  }));
  function updatePreviewImg() {
    const pv = $("[data-pv-img]"); if (!pv) return;
    const first = box && $$("[data-photo]:not(.removed)", box)[0];
    const fresh = $("[data-new-previews] img");
    const src = first ? first.firstElementChild.cloneNode(true) : fresh ? fresh.cloneNode() : null;
    pv.textContent = ""; if (src) { src.className = ""; pv.append(src); } else pv.textContent = "📦";
  }

  // ---- Appearance: presets + live phone preview ----
  const pv = $("#pv");
  if (pv) {
    const light = (h) => { const n = parseInt(h.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.6; };
    // Same rule as hex_button() in lib.php: darken the primary until white text on it reaches 4.5:1.
    const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const lum = (h) => { const c = rgb(h).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const mixBlack = (h, a) => "#" + rgb(h).map((v) => Math.round(v * (1 - a)).toString(16).padStart(2, "0")).join("");
    const btn = (h) => { let c = h; for (let i = 0; i < 20 && 1.05 / (lum(c) + 0.05) < 4.5; i++) c = mixBlack(h, (i + 1) * 0.05); return c; };
    const val = (k) => $(`[data-var="${k}"]`).value;
    const paint = () => {
      const s = pv.style;
      s.setProperty("--pv-page", val("page")); s.setProperty("--pv-header", val("header")); s.setProperty("--pv-primary", btn(val("primary")));
      s.setProperty("--pv-price", val("price")); s.setProperty("--pv-text", light(val("page")) ? "#22263a" : "#fff");
      s.setProperty("--pv-bar-text", light(val("header")) ? "#22263a" : "#fff"); s.setProperty("--pv-search", light(val("page")) ? "rgba(0,0,0,.06)" : "rgba(0,0,0,.3)");
    };
    $$("[data-var]").forEach((i) => i.addEventListener("input", paint));
    $$("[data-preset]").forEach((b) => b.addEventListener("click", () => {
      const [pg, hd, pr, pc] = b.dataset.preset.split(",");
      Object.entries({ page: pg, header: hd, primary: pr, price: pc }).forEach(([k, v]) => { $(`[data-var="${k}"]`).value = v; });
      paint();
    }));
    const nm = $("[data-name]"); nm && nm.addEventListener("input", () => { $("[data-name-out]").textContent = nm.value || "SOVAMART"; });
    const lg = $("[data-logo]"); lg && lg.addEventListener("change", () => {
      if (!lg.files[0]) return; const u = URL.createObjectURL(lg.files[0]); urls.push(u);
      $("[data-logo-img]").src = u; $("[data-logo-prev]").src = u;
    });
    paint();
  }
  addEventListener("pagehide", () => urls.forEach((u) => URL.revokeObjectURL(u)));
})();
