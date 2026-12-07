// SOVAMART online catalogue: catalogue grid, phone gate, product grid, list and WhatsApp order.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const BOOT = JSON.parse($("#boot").textContent);
  let ME = BOOT.me;
  const API = "/catalogue/api.php";
  const rupee = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const money = (n) => rupee.format(n);

  // ---------- helpers ----------
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function media(src, box, alt = "") {
    box.textContent = "";
    if (!src) return;
    if (src.startsWith("demo:")) { const [, emoji, color] = src.split(":"); box.textContent = emoji; box.style.background = color; return; }
    const img = el("img"); img.src = src; img.alt = alt; img.loading = "lazy"; img.decoding = "async"; box.append(img);
  }
  async function api(params, body) {
    const url = API + "?" + new URLSearchParams(params);
    const r = await fetch(url, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" } : { credentials: "same-origin" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.error || "Something went wrong. Please try again."), { status: r.status });
    return d;
  }
  let toastT;
  function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove("show"), 1800); }
  const waUrl = (text) => "https://wa.me/" + (BOOT.shop.whatsapp || "").replace(/\D/g, "") + "?text=" + encodeURIComponent(text);

  // ---------- overlays ----------
  let lastFocus = null;
  function openOv(id) {
    lastFocus = document.activeElement;
    const o = $("#" + id); o.hidden = false; document.body.classList.add("noscroll");
    const f = $("input:not(.hp):not([type=hidden]), button", o); f && f.focus({ preventScroll: true });
  }
  function closeOv(id) {
    $("#" + id).hidden = true;
    if (!$$(".overlay").some((o) => !o.hidden)) document.body.classList.remove("noscroll");
    lastFocus && lastFocus.focus && lastFocus.focus({ preventScroll: true });
  }
  $$(".overlay").forEach((o) => {
    o.addEventListener("click", (e) => { if ((e.target === o && o.id !== "gate") || e.target.closest("[data-close]")) closeOv(o.id); });
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const open = $$(".overlay").filter((o) => !o.hidden && o.id !== "gate").pop();
    if (open) closeOv(open.id); else if (!$("#gate").hidden) (gateDone ? cancelGate() : goBack());
  });

  // ---------- list (cart), kept in the browser ----------
  const LKEY = "sm_list";
  let LIST = {};
  try { LIST = JSON.parse(localStorage.getItem(LKEY)) || {}; } catch { LIST = {}; }
  const saveList = () => { localStorage.setItem(LKEY, JSON.stringify(LIST)); updateBadge(); };
  const listCount = () => Object.values(LIST).reduce((s, x) => s + x.qty, 0);
  const listTotal = () => Object.values(LIST).reduce((s, x) => s + x.qty * x.price, 0);
  function updateBadge() {
    const n = listCount();
    $$(".badge").forEach((b) => { b.hidden = !n; b.textContent = n; });
    const bar = $("#order-bar");
    bar.hidden = !n || !$("#review").hidden;
    document.body.classList.toggle("has-bar", !bar.hidden);
    $("#order-bar-text").textContent = `${n} item${n === 1 ? "" : "s"} · ${money(listTotal())}`;
    $$("[data-pid]").forEach(renderAction);
  }
  function setQty(p, q) {
    if (q <= 0) delete LIST[p.id];
    else LIST[p.id] = { qty: Math.min(999, q), name: p.name, price: p.price, img: p.imgs[0] || "" };
    saveList();
  }
  // Every "add to list" control is a [data-pid] box that re-renders from LIST.
  const PRODUCTS = new Map();
  function renderAction(box) {
    const p = PRODUCTS.get(box.dataset.pid); if (!p) return;
    box.textContent = "";
    if (p.stock !== "in") { const b = el("button", "add", "Out of stock"); b.disabled = true; box.append(b); return; }
    const q = LIST[p.id]?.qty || 0;
    if (!q) {
      const b = el("button", "add", "Add to list");
      b.onclick = () => { setQty(p, 1); toast("Added to list"); };
      box.append(b);
    } else {
      const w = el("div", "qty");
      const m = el("button", "", "−"); m.setAttribute("aria-label", "Remove one"); m.onclick = () => setQty(p, q - 1);
      const s = el("span", "", `${q} in list`);
      const pl = el("button", "", "+"); pl.setAttribute("aria-label", "Add one more"); pl.onclick = () => setQty(p, q + 1);
      w.append(m, s, pl); box.append(w);
    }
  }

  // ---------- product tiles ----------
  function card(p) {
    PRODUCTS.set(p.id, p);
    const c = el("article", "card");
    const imgBtn = el("button", "card-img"); imgBtn.setAttribute("aria-label", "View " + p.name);
    media(p.imgs[0], imgBtn, p.name);
    if (p.imgs.length > 1) imgBtn.append(el("span", "count-pill", `${p.imgs.length} photos`));
    if (p.mrp > p.price) imgBtn.append(el("span", "off", Math.round((1 - p.price / p.mrp) * 100) + "% OFF"));
    if (p.stock !== "in") imgBtn.append(el("span", "oos", "OUT OF STOCK"));
    imgBtn.onclick = () => openProduct(p);
    const body = el("div", "card-body");
    body.append(el("h2", "card-name", p.name), priceEl(p));
    const act = el("div"); act.dataset.pid = p.id; renderAction(act);
    c.append(imgBtn, body, act);
    return c;
  }
  function priceEl(p) {
    const e = el("p", "price", money(p.price));
    if (p.mrp > p.price) e.append(el("s", "", money(p.mrp)));
    return e;
  }
  function openProduct(p) {
    const m = $("#pd-media"), dots = $("#pd-dots");
    m.textContent = ""; dots.textContent = "";
    const pics = p.big.length ? p.big : [""];
    pics.forEach((src, i) => { const d = el("div"); media(src, d, p.name); m.append(d); const dot = el("i", i ? "" : "on"); dots.append(dot); });
    dots.hidden = pics.length < 2;
    m.onscroll = () => { const i = Math.round(m.scrollLeft / m.clientWidth); $$("i", dots).forEach((d, j) => d.classList.toggle("on", i === j)); };
    m.scrollLeft = 0;
    $("#pd-name").textContent = p.name;
    $("#pd-price").replaceWith(Object.assign(priceEl(p), { id: "pd-price" }));
    $("#pd-desc").textContent = p.desc;
    const act = $("#pd-action"); act.dataset.pid = p.id; renderAction(act);
    openOv("pd");
  }

  // ---------- routing ----------
  const view = { mode: "home", slug: "", q: "", page: 0, next: null, loading: false, token: 0 };
  function navigate(url, replace) { history[replace ? "replaceState" : "pushState"]({ inApp: true }, "", url); route(); }
  window.addEventListener("popstate", route);
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a.cat-tile");
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); sessionStorage.setItem("sm_scroll", scrollY); navigate(a.getAttribute("href")); }
    if (e.target.closest("[data-open-list]")) openReview();
  });
  const goBack = () => (history.state && history.state.inApp ? history.back() : navigate("/catalogue/"));
  $("#back").onclick = goBack;

  function route() {
    const u = new URL(location.href);
    const c = u.searchParams.get("c"), q = (u.searchParams.get("q") || "").trim();
    $$(".overlay").forEach((o) => { if (o.id !== "done") o.hidden = true; });
    document.body.classList.remove("noscroll");
    document.body.removeAttribute("data-hue"); // a catalogue's colour only shows while it is open
    if (c) return openCatalogue(c);
    if (q) return openSearch(q);
    home();
  }

  function home() {
    view.mode = "home"; view.token++;
    $("#home").hidden = false; $("#list-view").hidden = true; $("#bar").hidden = true;
    document.title = BOOT.shop.name + " catalogue – toys & gifts, Dhupguri";
    $("#q").value = "";
    const y = +sessionStorage.getItem("sm_scroll") || 0; sessionStorage.removeItem("sm_scroll");
    requestAnimationFrame(() => scrollTo(0, y));
  }
  // Demo catalogue covers are emoji tiles (no photo yet).
  BOOT.catalogues.forEach((c) => {
    const box = $(`.cat-tile[data-slug="${CSS.escape(c.slug)}"] .cat-img`);
    if (box && c.cover && c.cover.startsWith("demo:")) media(c.cover, box);
  });

  function showList(title, sub) {
    $("#home").hidden = true; $("#list-view").hidden = false; $("#bar").hidden = false;
    $("#bar-title").textContent = title; $("#bar-sub").textContent = sub || "";
    $("#prod-grid").textContent = ""; $("#empty").hidden = true; $("#locked-grid").hidden = true;
    scrollTo(0, 0);
  }

  async function openCatalogue(slug) {
    const meta = BOOT.catalogues.find((c) => c.slug === slug);
    Object.assign(view, { mode: "cat", slug, page: 0, next: 0, token: view.token + 1 });
    setBarSearch(false);
    // Carry the colour of the catalogue's home tile into its page (same 8-colour cycle as app.css).
    const idx = BOOT.catalogues.findIndex((c) => c.slug === slug); if (idx >= 0) document.body.dataset.hue = idx % 8;
    showList(meta ? meta.title : "Catalogue", meta ? `${meta.count} item${meta.count === 1 ? "" : "s"}` : "");
    document.title = (meta ? meta.title : "Catalogue") + " – " + BOOT.shop.name;
    if (meta && meta.gated && !ME) return lock(meta);
    await loadMore();
  }
  function lock(meta) {
    const g = $("#locked-grid"); g.textContent = ""; g.hidden = false;
    for (let i = 0; i < 10; i++) { const s = el("span"); media(meta.cover || "", s); g.append(s); }
    openGate(null);
  }

  async function openSearch(q) {
    Object.assign(view, { mode: "search", q, page: 0, next: 0, token: view.token + 1 });
    showList("", ""); setBarSearch(true, q);
    document.title = `“${q}” – ${BOOT.shop.name} catalogue`;
    await loadMore();
  }
  function setBarSearch(on, q = "") {
    $("#bar-search").hidden = !on; $(".bar-title").hidden = on; $("#bar-search-btn").hidden = on;
    if (on) $("#bar-q").value = q;
  }
  $("#bar-search-btn").onclick = () => { setBarSearch(true, ""); $("#bar-q").focus(); };
  const submitSearch = (q) => { q = q.trim(); if (q) navigate("/catalogue/?q=" + encodeURIComponent(q), view.mode === "search"); };
  $("#search").onsubmit = (e) => { e.preventDefault(); submitSearch($("#q").value); };
  let debounce;
  $("#bar-q").oninput = (e) => { clearTimeout(debounce); debounce = setTimeout(() => submitSearch(e.target.value), 450); };
  $("#bar-search").onsubmit = (e) => { e.preventDefault(); clearTimeout(debounce); submitSearch($("#bar-q").value); };

  async function loadMore() {
    if (view.loading || view.next == null || view.mode === "home") return;
    const token = view.token; view.loading = true; $("#loader").hidden = false;
    try {
      const d = view.mode === "cat" ? await api({ a: "cat", slug: view.slug, page: view.next }) : await api({ a: "search", q: view.q, page: view.next });
      if (token !== view.token) return;
      if (d.locked) { lock(BOOT.catalogues.find((c) => c.slug === view.slug) || {}); view.next = null; return; }
      const grid = $("#prod-grid");
      d.items.forEach((p) => grid.append(card(p)));
      view.next = d.next;
      if (view.mode === "search") $("#bar-sub").textContent = `${d.total} result${d.total === 1 ? "" : "s"}`;
      if (!grid.children.length) {
        $("#empty").hidden = false;
        $("#empty").textContent = view.mode === "search" ? `No products found for “${view.q}”. Try another word, or ask us on WhatsApp.` : "No products in this catalogue yet.";
      }
    } catch (err) {
      if (token === view.token) { $("#empty").hidden = false; $("#empty").textContent = err.message; }
    } finally {
      if (token === view.token) { view.loading = false; $("#loader").hidden = view.next == null; }
    }
  }
  new IntersectionObserver((es) => es[0].isIntersecting && loadMore(), { rootMargin: "600px" }).observe($("#loader"));

  // ---------- phone gate (with SMS OTP through Firebase when the shop has switched it on) ----------
  const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
  let fb = null, confirmRes = null, gateDone = null;
  async function firebase() {
    if (!fb) {
      const [app, a] = await Promise.all([import(FB + "firebase-app.js"), import(FB + "firebase-auth.js")]);
      const auth = a.getAuth(app.initializeApp(BOOT.otp));
      auth.useDeviceLanguage();
      fb = { auth, a, verifier: new a.RecaptchaVerifier(auth, "recaptcha", { size: "invisible" }) };
    }
    return fb;
  }
  function resetCaptcha() {
    if (!fb) return;
    try { fb.verifier.clear(); } catch { /* already cleared */ }
    $("#recaptcha").textContent = "";
    fb.verifier = new fb.a.RecaptchaVerifier(fb.auth, "recaptcha", { size: "invisible" });
  }
  const FB_ERR = { "auth/invalid-verification-code": "Wrong code. Please check the SMS and try again.",
    "auth/code-expired": "The code has expired. Tap “Change number” to get a new one.",
    "auth/too-many-requests": "Too many tries. Please wait a few minutes and try again.",
    "auth/invalid-phone-number": "Please enter a valid mobile number.",
    "auth/quota-exceeded": "SMS service is busy. Please try again later.",
    "auth/network-request-failed": "No internet connection. Please try again." };
  const otpErr = (x) => FB_ERR[x && x.code] || (x && x.status ? x.message : "Could not send or check the code. Please try again.");
  function otpStep(on, phone) {
    const f = $("#gate-form");
    $("#otp-step").hidden = !on; $(".phone", f).hidden = on;
    $("#gate-btn").firstChild.textContent = on ? "VERIFY " : "START ";
    if (on) { $("#otp-sent").textContent = `We sent a 6-digit code by SMS to ${phone}.`; f.code.value = ""; f.code.focus(); }
  }
  $("#otp-change").onclick = () => { confirmRes = null; $("#gate .err").textContent = ""; otpStep(false); resetCaptcha(); };
  // Ask for (and verify) the number before checkout; onDone runs once the number is confirmed.
  function openGate(onDone) {
    gateDone = onDone; $("#gate-cancel").hidden = !onDone; $("#gate .err").textContent = "";
    $("#gate p:not(.err):not([id])").textContent = onDone ? "Verify your mobile number to send the order" : "Enter your phone number to view this catalogue";
    openOv("gate");
  }
  function cancelGate() { gateDone = null; $("#gate-cancel").hidden = true; closeOv("gate"); }
  $("#gate-cancel").onclick = cancelGate;

  $("#gate-form").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("#gate-btn"), err = $(".err", f);
    const digits = f.phone.value.replace(/\D/g, "");
    if (!confirmRes && (f.cc.value === "91" ? !/^[6-9]\d{9}$/.test(digits) : digits.length < 7)) { err.textContent = "Please enter a valid mobile number."; f.phone.focus(); return; }
    btn.disabled = true; err.textContent = "";
    try {
      let body = { cc: f.cc.value, phone: digits, catalogue: view.slug, website: f.website.value };
      if (BOOT.otp) {
        const { auth, a, verifier } = await firebase();
        if (!confirmRes) {
          confirmRes = await a.signInWithPhoneNumber(auth, "+" + f.cc.value + digits, verifier);
          otpStep(true, "+" + f.cc.value + " " + digits);
          return;
        }
        const code = f.code.value.replace(/\D/g, "");
        if (code.length !== 6) { err.textContent = "Please enter the 6-digit code from the SMS."; f.code.focus(); return; }
        const cred = await confirmRes.confirm(code);
        body = { idToken: await cred.user.getIdToken(), catalogue: view.slug, website: f.website.value };
        a.signOut(auth).catch(() => {}); // the shop keeps its own signed cookie; no Firebase session is kept
      }
      const d = await api({ a: "identify" }, body);
      confirmRes = null; otpStep(false);
      ME = { phone: d.phone, name: "" };
      $("#gate-cancel").hidden = true; closeOv("gate");
      if (gateDone) { const cb = gateDone; gateDone = null; cb(); return; }
      $("#locked-grid").hidden = true;
      view.next = 0; view.token++; await loadMore();
    } catch (x) {
      err.textContent = BOOT.otp ? otpErr(x) : x.message;
      if (BOOT.otp && !confirmRes) resetCaptcha();
    } finally { btn.disabled = false; }
  };

  // ---------- review list + checkout ----------
  async function openReview() {
    $("#order-bar").hidden = true;
    renderReview();
    const f = $("#checkout");
    if (ME) { f.name.value = f.name.value || ME.name || ""; $(".ph", f).hidden = true; } else $(".ph", f).hidden = !!BOOT.otp;
    openOv("review");
    // Refresh names and prices from the server; drop items that no longer exist.
    const ids = Object.keys(LIST);
    if (!ids.length) return;
    try {
      const d = await api({ a: "products", ids: ids.join(",") });
      const fresh = new Map(d.items.map((p) => [p.id, p]));
      ids.forEach((id) => {
        const p = fresh.get(id);
        if (!p || p.stock !== "in") delete LIST[id];
        else { PRODUCTS.set(id, p); Object.assign(LIST[id], { name: p.name, price: p.price, img: p.imgs[0] || "" }); }
      });
      saveList(); renderReview();
    } catch { /* keep the saved copy */ }
  }
  function renderReview() {
    const box = $("#review-lines"); box.textContent = "";
    const ids = Object.keys(LIST);
    $("#checkout").hidden = !ids.length;
    if (!ids.length) { box.append(el("p", "", "Your list is empty. Tap “Add to list” on any product.")); $("#review-total").textContent = ""; return; }
    ids.forEach((id) => {
      const x = LIST[id], line = el("div", "line");
      const im = el("div", "line-img"); media(x.img, im, x.name);
      const info = el("div", "line-info"); info.append(el("b", "", x.name), el("span", "", `${money(x.price)} × ${x.qty} = ${money(x.price * x.qty)}`));
      const q = el("div", "qty");
      const m = el("button", "", "−"), s = el("span", "", x.qty), pl = el("button", "", "+");
      m.setAttribute("aria-label", "Remove one"); pl.setAttribute("aria-label", "Add one more");
      const p = { id, name: x.name, price: x.price, imgs: [x.img] };
      m.onclick = () => { setQty(p, x.qty - 1); renderReview(); };
      pl.onclick = () => { setQty(p, x.qty + 1); renderReview(); };
      q.append(m, s, pl); line.append(im, info, q); box.append(line);
    });
    $("#review-total").textContent = `Total: ${money(listTotal())}`;
  }
  const reviewObs = new MutationObserver(updateBadge);
  reviewObs.observe($("#review"), { attributes: true, attributeFilter: ["hidden"] });

  $("#checkout").onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target, btn = $("button", f), err = $(".err", f);
    const name = f.name.value.trim(), digits = f.phone.value.replace(/\D/g, "");
    if (!name) { err.textContent = "Please enter your name."; f.name.focus(); return; }
    if (BOOT.otp && !ME) return openGate(() => { err.textContent = ""; toast("Number verified ✓ Now tap “Send order on WhatsApp”."); });
    if (!ME && (f.cc.value === "91" ? !/^[6-9]\d{9}$/.test(digits) : digits.length < 7)) { err.textContent = "Please enter a valid mobile number."; f.phone.focus(); return; }
    // Open the WhatsApp tab now (inside the click) so pop-up blockers allow it.
    const w = window.open("", "_blank");
    btn.disabled = true; err.textContent = "";
    try {
      const items = Object.entries(LIST).map(([id, x]) => ({ id, qty: x.qty }));
      const d = await api({ a: "order" }, { items, name, cc: f.cc.value, phone: digits, note: f.note.value.trim(), website: f.website.value });
      if (!ME) ME = { phone: "+" + f.cc.value + digits, name };
      ME.name = name;
      const lines = d.lines.map((l, i) => `${i + 1}. ${l.name} × ${l.qty} = ${money(l.price * l.qty)}`).join("\n");
      const text = `Hello Sova Mart! New order ${d.no}\n\n${lines}\n\nTotal: ${money(d.total)}\nName: ${name}\nPhone: ${ME.phone}` + (f.note.value.trim() ? `\nNote: ${f.note.value.trim()}` : "");
      const url = waUrl(text);
      if (w) w.location.href = url;
      LIST = {}; saveList(); f.note.value = "";
      closeOv("review");
      $("#done-text").textContent = `Your order ${d.no} (${money(d.total)}) has been saved.\nPlease press “Send” in WhatsApp so the shop receives it.`;
      $("#done-wa").href = url;
      openOv("done");
    } catch (x) {
      if (w) w.close();
      if (x.status === 401 && BOOT.otp) { ME = null; openGate(() => toast("Number verified ✓ Now tap “Send order on WhatsApp”.")); } else err.textContent = x.message;
    } finally { btn.disabled = false; }
  };

  updateBadge();
  route();
})();
