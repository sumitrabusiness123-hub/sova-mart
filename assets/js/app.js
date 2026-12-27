/* Sova Mart — public website. All products, prices, stock, categories, banners, offers and
 * settings come live from the admin-controlled database through /api/store. */
(function () {
  "use strict";

  const CART_KEY = "sovamart_cart";
  const WISH_KEY = "sovamart_wishlist";
  const params = new URLSearchParams(location.search);
  const PREVIEW = params.get("preview") === "1";

  let S = null;            // settings
  let PRODUCTS = [];
  let CATEGORIES = [];
  let BANNERS = [];
  let OFFERS = [];
  let PAY = { cod: true, upi: true, online: false };

  /* ---------- helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const money = (n) => (S ? S.general.currency : "₹") + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });
  // Line icons (same style everywhere, unlike emoji that look different on every phone)
  const ICONS = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    heart: '<path d="M12 20.5s-7.6-4.6-9.6-9.3C.9 7.7 3.3 4 7 4c2.1 0 3.6 1.1 5 3 1.4-1.9 2.9-3 5-3 3.7 0 6.1 3.7 4.6 7.2-2 4.7-9.6 9.3-9.6 9.3z"/>',
    cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.6 12.1a1.6 1.6 0 0 0 1.6 1.3h8.5a1.6 1.6 0 0 0 1.6-1.2L21 7H5.9"/>',
    truck: '<path d="M2 6h12v10H2zM14 10h4.5l3.5 3.5V16h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 9.5v.01M18 14.5v.01"/>',
    phone: '<rect x="6.5" y="2" width="11" height="20" rx="2.2"/><path d="M11 18h2"/>',
    card: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>',
    gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8C10.5 5 7 4.5 7 6.8 7 8 9.5 8 12 8zm0 0c1.5-3 5-3.5 5-1.2C17 8 14.5 8 12 8z"/>',
    returns: '<path d="M3 12a9 9 0 1 0 2.7-6.4L3 8.2"/><path d="M3 3.5v4.7h4.7"/>',
    chat: '<path d="M21 11.6a8.6 8.6 0 0 1-12.7 7.6L3 21l1.8-5.1A8.6 8.6 0 1 1 21 11.6z"/>',
  };
  const ic = (name, filled = false) => `<svg class="ic" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false" fill="${filled ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ""}</svg>`;
  const heart = (on) => ic("heart", on);
  const esc = (s) => String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  /* Links typed in the admin: only web, email and phone links, judged the way the browser itself reads the address. */
  const safeUrl = (u) => {
    if (!u) return "#";
    try { return ["http:", "https:", "mailto:", "tel:"].includes(new URL(u, document.baseURI).protocol) ? u : "#"; } catch (e) { return "#"; }
  };
  const asset = (p) => (!p ? "" : /^https?:\/\//.test(p) ? p : p.replace(/^\/+/, ""));
  /* A picture address inside CSS url('…'): esc() alone is undone by the browser before the CSS is read. */
  const cssUrl = (p) => `url('${esc(asset(p).replace(/["'()\\\x00-\x20]/g, (c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")))}')`;
  const byId = (id) => PRODUCTS.find((p) => p.id === id);
  const catById = (id) => CATEGORIES.find((c) => c.id === id);
  const inCat = (p, cat) => p.category === cat || p.subcategory === cat;
  /* No selling price yet: shown as "Price on request" with a WhatsApp button, and never sold online (the server refuses it too). */
  const onRequest = (p) => !(p.regular_price > 0);
  const askPrice = (p, cls) => `<a class="${cls}" target="_blank" rel="noopener" href="https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(`Hi ${S.general.store_name}, what is the price of "${p.name}" (${p.sku})?\n${new URL("product.html?id=" + encodeURIComponent(p.id), document.baseURI)}`)}">Ask price on WhatsApp</a>`;
  const off = (p) => (!onRequest(p) && p.mrp && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);
  const api = async (path, opts = {}) => {
    const res = await fetch("api" + path, { credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, ...opts });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || "Something went wrong. Please try again."); e.data = data; e.status = res.status; throw e; }
    return data;
  };

  function load(key) { try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; } }
  function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage unavailable */ } }

  /* ---------- cart & wishlist ---------- */
  const Cart = {
    items() { return load(CART_KEY).filter((i) => { const p = byId(i.id); return p && !onRequest(p); }); },
    count() { return this.items().reduce((n, i) => n + i.qty, 0); },
    add(id, qty = 1) {
      const p = byId(id);
      if (!p || p.stock <= 0 || onRequest(p)) return;
      const items = this.items();
      const line = items.find((i) => i.id === id);
      if (line) line.qty = Math.min(line.qty + qty, p.stock);
      else items.push({ id, qty: Math.min(qty, p.stock) });
      save(CART_KEY, items);
      updateBadges();
      toast(`Added “${p.name}” to cart`);
    },
    setQty(id, qty) {
      const p = byId(id);
      let items = this.items();
      if (qty <= 0 || !p) items = items.filter((i) => i.id !== id);
      else items.forEach((i) => { if (i.id === id) i.qty = Math.min(qty, p.stock); });
      save(CART_KEY, items);
      updateBadges();
    },
    clear() { save(CART_KEY, []); updateBadges(); },
    payload() { return this.items().map((i) => ({ id: byId(i.id).pid, qty: i.qty })); },
    /** Local estimate; authoritative totals come from the server (/api/cart/price). */
    totals() {
      const ship = S.shipping;
      const subtotal = this.items().reduce((s, i) => s + byId(i.id).price * i.qty, 0);
      const mrpTotal = this.items().reduce((s, i) => { const p = byId(i.id); return s + (p.mrp || p.price) * i.qty; }, 0);
      const shipping = subtotal === 0 || subtotal >= ship.free_above ? 0 : ship.fee;
      return { subtotal, savings: mrpTotal - subtotal, shipping, discount: 0, total: subtotal + shipping };
    },
  };

  const Wish = {
    items() { return load(WISH_KEY).filter(byId); },
    has(id) { return this.items().includes(id); },
    toggle(id) {
      let w = this.items();
      w = w.includes(id) ? w.filter((x) => x !== id) : w.concat(id);
      save(WISH_KEY, w);
      updateBadges();
      return w.includes(id);
    },
  };

  /* Google review link: the admin's link, or a Google Maps search for the shop until one is set. */
  const reviewUrl = () => (S.social && S.social.google_review) || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${S.general.store_name} ${S.contact.city || ""}`.trim())}`;
  const reviewButton = (label = "Review us on Google") => `<a class="g-review" href="${esc(safeUrl(reviewUrl()))}" target="_blank" rel="noopener"><span class="g-review__stars" aria-hidden="true">★★★★★</span><span>${label}</span></a>`;

  /* ---------- theme from admin design settings ---------- */
  // "playful" | "cinematic" | "classic"; older saves only had the cinematic on/off switch.
  const themeOf = (d) => (["playful", "cinematic", "classic"].includes(d.theme) ? d.theme : d.cinematic === false ? "classic" : "cinematic");
  function applyDesign() {
    const d = S.design, root = document.documentElement.style;
    const theme = themeOf(d);
    document.documentElement.classList.toggle("cinematic", theme === "cinematic");
    document.documentElement.classList.toggle("playful", theme === "playful");
    if (d.brand_color) { root.setProperty("--brand", d.brand_color); root.setProperty("--brand-dark", shade(d.brand_color, -18)); }
    if (d.accent_color) root.setProperty("--accent", d.accent_color);
    if (d.ink_color && theme === "classic") root.setProperty("--ink", d.ink_color);
    if (d.font && d.font !== "Poppins") {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(d.font)}:wght@400;500;600;700;800&display=swap`;
      document.head.appendChild(l);
      document.documentElement.style.fontFamily = `"${d.font}", system-ui, sans-serif`;
    }
    if (d.favicon) $$('link[rel="icon"]').forEach((l) => (l.href = asset(d.favicon)));
    const page = document.body.dataset.page;
    if (page === "home") {
      document.title = S.general.site_title;
      setMeta("name", "description", S.general.site_description);
    }
    if (S.seo.google_verification) setMeta("name", "google-site-verification", S.seo.google_verification);
    if (!S.seo.robots_index) setMeta("name", "robots", "noindex");
    if (!PREVIEW) analytics();
  }
  function shade(hex, pct) {
    const n = parseInt(hex.slice(1).padEnd(6, "0").slice(0, 6), 16);
    const f = (c) => Math.max(0, Math.min(255, Math.round(c + (pct / 100) * 255)));
    return "#" + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((c) => c.toString(16).padStart(2, "0")).join("");
  }
  function setMeta(attr, key, val) {
    let m = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!m) { m = document.createElement("meta"); m.setAttribute(attr, key); document.head.appendChild(m); }
    m.setAttribute("content", val);
  }
  function analytics() {
    const ga = S.seo.ga4_id, px = S.seo.meta_pixel_id;
    if (ga && /^G-[A-Z0-9]+$/.test(ga)) {
      const s = document.createElement("script"); s.async = true; s.src = "https://www.googletagmanager.com/gtag/js?id=" + ga; document.head.appendChild(s);
      window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); }; window.gtag("js", new Date()); window.gtag("config", ga);
    }
    if (px && /^\d+$/.test(px)) {
      /* eslint-disable */
      !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s); }(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
      /* eslint-enable */
      window.fbq("init", px); window.fbq("track", "PageView");
    }
  }
  const track = (ev, data) => { try { if (window.gtag) window.gtag("event", ev, data); if (window.fbq) window.fbq("track", ev === "purchase" ? "Purchase" : ev === "add_to_cart" ? "AddToCart" : ev, data); } catch (e) { /* ignore */ } };

  /* ---------- layout ---------- */
  function header() {
    const page = document.body.dataset.page;
    const g = S.general, d = S.design;
    const link = (href, label, key) => `<a href="${esc(href)}" class="${page === key ? "active" : ""}">${esc(label)}</a>`;
    const menuCats = CATEGORIES.filter((c) => !c.parent && c.menu && c.count > 0);
    const ann = [d.announcement_enabled ? d.announcement : "", ...OFFERS.filter((o) => o.banner).map((o) => o.banner)].filter(Boolean);
    const logo = d.logo ? `<img src="${esc(asset(d.logo))}" alt="${esc(g.store_name)}" class="logo-img">` : `<span class="logo-mark">${esc((g.store_name || "S").slice(0, 1))}</span><span>${esc(g.store_name.split(" ")[0])}<b>${esc(g.store_name.split(" ").slice(1).join(" "))}</b></span>`;
    return `
    ${PREVIEW ? `<div class="preview-bar">👁 Preview of unpublished changes — customers don't see this yet</div>` : ""}
    ${ann.length ? `<div class="topbar">${ann.map(esc).join(" &nbsp;·&nbsp; ")}</div>` : ""}
    <header class="site-header">
      <div class="container header-row">
        <button class="icon-btn menu-btn" aria-label="Open menu" id="menuBtn">${ic("menu")}</button>
        <a href="index.html" class="logo">${logo}</a>
        <form class="search" action="shop.html" role="search">
          <input type="search" name="q" placeholder="Search toys, gifts, decor…" aria-label="Search products" value="${esc(params.get("q") || "")}">
          <button type="submit" aria-label="Search">${ic("search")}</button>
        </form>
        <nav class="header-actions">
          <a href="shop.html?wishlist=1" class="icon-btn" aria-label="Wishlist">${ic("heart")}<span class="badge" id="wishBadge"></span></a>
          <a href="cart.html" class="icon-btn" aria-label="Cart">${ic("cart")}<span class="badge" id="cartBadge"></span></a>
        </nav>
      </div>
      <nav class="main-nav" id="mainNav">
        <div class="container">
          ${link("index.html", "Home", "home")}
          ${link("shop.html", "Shop All", "shop")}
          ${menuCats.map((c) => `<a href="shop.html?cat=${esc(c.id)}" class="${params.get("cat") === c.id ? "active" : ""}">${esc(c.name)}</a>`).join("")}
          ${(d.menu_extra || []).map((m) => `<a href="${esc(safeUrl(m.url))}" class="${location.pathname.endsWith(m.url) ? "active" : ""}">${esc(m.label)}</a>`).join("")}
        </div>
      </nav>
    </header>`;
  }

  function footer() {
    const g = S.general, c = S.contact, so = S.social;
    const social = [["Instagram", so.instagram], ["Facebook", so.facebook], ["YouTube", so.youtube]].filter(([, u]) => u);
    return `
    <footer class="site-footer">
      <div class="container footer-grid">
        <div>
          <a href="index.html" class="logo"><span class="logo-mark">${esc(g.store_name.slice(0, 1))}</span><span>${esc(g.store_name)}</span></a>
          <p>${esc(g.tagline)}. ${esc(S.design.footer_text)}</p>
          ${social.length ? `<div class="social">${social.map(([n, u]) => `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener">${n}</a>`).join("")}</div>` : ""}
          ${reviewButton()}
        </div>
        <div>
          <h4>Shop</h4>
          ${CATEGORIES.filter((x) => !x.parent && x.count > 0).slice(0, 9).map((x) => `<a href="shop.html?cat=${esc(x.id)}">${esc(x.name)}</a>`).join("")}
        </div>
        <div>
          <h4>Help</h4>
          <a href="policies.html#shipping">Shipping</a>
          <a href="policies.html#returns">Returns & Refunds</a>
          <a href="policies.html#privacy">Privacy Policy</a>
          <a href="policies.html#terms">Terms & Conditions</a>
          <a href="contact.html">Contact Us</a>
        </div>
        <div>
          <h4>Contact</h4>
          <p>📍 ${esc(c.address)}</p>
          <p>📞 <a href="tel:${esc(c.phone.replace(/\s/g, ""))}">${esc(c.phone)}</a></p>
          ${c.email ? `<p>✉️ <a href="mailto:${esc(c.email)}">${esc(c.email)}</a></p>` : ""}
          <p>${ic("chat")} <a href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">Chat on WhatsApp</a></p>
        </div>
      </div>
      <div class="container footer-bottom"><span>© ${new Date().getFullYear()} ${esc(g.store_name)}. All rights reserved.</span>
        <a class="dev-credit" href="developer/"><img src="assets/img/brand/developer-sm.webp" alt="" width="40" height="34" loading="lazy"><span>Designed &amp; developed by <b>Rupak Mazumdar</b></span></a></div>
    </footer>
    ${c.whatsapp_button ? `<a class="wa-float" href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${ic("chat")}</a>` : ""}
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  }

  /* The floating WhatsApp button steps aside while it would cover a button, link or field of the page. */
  function floatAside() {
    const f = $(".wa-float");
    if (!f) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const r = f.getBoundingClientRect(), hit = (el) => { const b = el.closest(".btn, button, input, select, textarea, .cat, .char, .site-footer a"); return b && !f.contains(b); };
      let covers = false;
      for (const x of [0, 0.5, 1]) for (const y of [0, 0.5, 1]) if (!covers) covers = document.elementsFromPoint(r.left + r.width * x, r.top + r.height * y).some(hit);
      f.classList.toggle("aside", covers && document.activeElement !== f);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(check); };
    ["scroll", "resize", "load", "focusin"].forEach((e) => window.addEventListener(e, ask, { passive: true }));
    document.addEventListener("transitionend", ask);   // a card finished sliding into place
    new ResizeObserver(ask).observe(document.body);   // the page grew or shrank under it
    ask();
  }

  function updateBadges() {
    const c = Cart.count(), w = Wish.items().length;
    const cb = $("#cartBadge"), wb = $("#wishBadge");
    if (cb) { cb.textContent = c; cb.hidden = c === 0; }
    if (wb) { wb.textContent = w; wb.hidden = w === 0; }
  }

  let toastTimer;
  function toast(msg) {
    const t = $("#toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove("show"), 2400);
  }

  /* ---------- product UI ---------- */
  function visual(p, cls = "", i = 0) {
    const cat = catById(p.category);
    const img = p.images && p.images[i];
    if (img) return `<div class="pvisual ${cls}"><img src="${esc(asset(cls === "large" ? img.src : img.thumb))}" alt="${esc(img.alt || p.name)}" loading="lazy"></div>`;
    return `<div class="pvisual ${cls}" style="background:${esc(cat ? cat.color : "#f3f3f3")}"><span aria-hidden="true">${esc(p.emoji || "🎁")}</span></div>`;
  }

  function badges(p) {
    const b = [];
    if (onRequest(p)) { /* stock is told on WhatsApp */ }
    else if (p.stock <= 0) b.push(`<span class="tag tag-out">Out of stock</span>`);
    else if (off(p)) b.push(`<span class="tag tag-off">${off(p)}% OFF</span>`);
    if (p.offer && p.offer.badge) b.push(`<span class="tag tag-offer">${esc(p.offer.badge)}</span>`);
    if (p.new) b.push(`<span class="tag tag-new">New</span>`);
    if (p.bestseller) b.push(`<span class="tag tag-best">Bestseller</span>`);
    return `<div class="tags">${b.join("")}</div>`;
  }

  function priceHtml(p) {
    if (onRequest(p)) return `<div class="price"><b>Price on request</b></div>`;
    return `<div class="price"><b>${money(p.price)}</b>${p.mrp && p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ""}</div>`;
  }

  function card(p) {
    return `
    <article class="card">
      <a href="product.html?id=${encodeURIComponent(p.id)}" class="card-link">
        ${visual(p)}
        ${badges(p)}
        <h3>${esc(p.name)}</h3>
      </a>
      <button class="wish ${Wish.has(p.id) ? "on" : ""}" data-wish="${esc(p.id)}" aria-pressed="${Wish.has(p.id)}" aria-label="Save ${esc(p.name)} to wishlist">${heart(Wish.has(p.id))}</button>
      ${priceHtml(p)}
      ${onRequest(p) ? askPrice(p, "btn btn-small") : `<button class="btn btn-small" data-add="${esc(p.id)}" ${p.stock <= 0 ? "disabled" : ""}>${p.stock <= 0 ? "Sold out" : "Add to cart"}</button>`}
    </article>`;
  }

  function grid(list) {
    return list.length
      ? `<div class="grid">${list.map(card).join("")}</div>`
      : `<div class="empty"><p>No products found.</p><a href="shop.html" class="btn">Browse all products</a></div>`;
  }

  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) { const p = byId(add.dataset.add); Cart.add(add.dataset.add, Number(add.dataset.qty || 1)); if (p) track("add_to_cart", { currency: "INR", value: p.price, items: [{ item_id: p.sku, item_name: p.name }] }); return; }
    const wish = e.target.closest("[data-wish]");
    if (wish) {
      const on = Wish.toggle(wish.dataset.wish);
      wish.classList.toggle("on", on);
      wish.innerHTML = heart(on);
      wish.setAttribute("aria-pressed", String(on));
      toast(on ? "Saved to wishlist" : "Removed from wishlist");
    }
  });

  /* ---------- pages ---------- */
  const pages = {
    home() {
      const h = S.home, per = h.products_per_section || 8;
      const heroBanners = BANNERS.filter((b) => b.placement === "hero");
      // Picture-only top slider (admin: Homepage → "Top slider shows only the banner pictures").
      const picHero = h.hero_only_banners ? [1, 2, 3].filter((n) => h["hero_banner_" + n]).map((n) => ({ pic: true, image: h["hero_banner_" + n], link_url: h["hero_banner_" + n + "_link"] || "shop.html" })) : [];
      const promos = BANNERS.filter((b) => b.placement === "promo");
      // Main categories, each followed by its subcategories (from 5 products up, the same rule as the catalogue page).
      const topCats = CATEGORIES.filter((c) => !c.parent && c.count > 0).flatMap((c) => [c, ...CATEGORIES.filter((s) => s.parent === c.id && s.count >= 5)]);
      // A category without its own picture shows a product photo, a different one on each tile where possible.
      const usedCovers = new Set();
      const cover = (c) => {
        if (c.image) return c.image;
        const l = PRODUCTS.filter((p) => inCat(p, c.id) && p.images && p.images.length), p = l.find((x) => !usedCovers.has(x.id)) || l[0];
        if (p) usedCovers.add(p.id);
        return p ? p.images[0].thumb || p.images[0].src : "";
      };
      const sec = (title, link, body) => `<section><div class="container"><div class="section-head"><h2>${esc(title)}</h2>${link ? `<a href="${esc(link)}">View all →</a>` : ""}</div>${body}</div></section>`;
      const blocks = {
        hero: () => picHero.length ? (window.SovaHero ? window.SovaHero.html(h, { esc, money, byId }) : slider(picHero, "pic-hero")) : (heroBanners.length || h.brand_hero !== false || h.hero_video || h.hero_video_2) ? slider([
            ...(h.brand_hero !== false ? [{ brand: true }] : []),
            ...(h.hero_video ? [{ image: h.hero_video, poster: h.hero_video_poster, title: "", button_text: "" }] : []),
           ...(h.hero_video_2 ? [{ image: h.hero_video_2, poster: h.hero_video_2_poster, title: "", button_text: "" }] : []),
            ...heroBanners]) : `<section class="hero"><div class="container"><div>
            <h1>${esc(h.hero_title)} <span>${esc(h.hero_highlight)}</span></h1><p>${esc(h.hero_text)}</p>
            <div class="hero-actions"><a href="shop.html" class="btn">Shop now</a><a href="shop.html?cat=gifts" class="btn btn-ghost">Find a gift</a></div></div>
            <div class="hero-art" aria-hidden="true">${(h.hero_emojis || "").split(/\s+/).filter(Boolean).slice(0, 6).map((e) => `<span>${esc(e)}</span>`).join("")}</div></div></section>`,
        perks: () => `<section class="perks-band"><div class="container perks-grid">
            <div class="perk"><span>${ic("truck")}</span><div><b>Fast delivery</b><small>Free above ${money(S.shipping.free_above)}</small></div></div>
            ${PAY.cod ? `<div class="perk"><span>${ic("cash")}</span><div><b>Cash on Delivery</b><small>Pay when it arrives</small></div></div>` : `<div class="perk"><span>${ic("phone")}</span><div><b>UPI payment</b><small>GPay, PhonePe, Paytm</small></div></div>`}
            <div class="perk"><span>${ic("gift")}</span><div><b>Gift wrapping</b><small>Ready to give</small></div></div>
            <div class="perk"><span>${ic("returns")}</span><div><b>Easy returns</b><small>Within 7 days</small></div></div></div></section>`,
        categories: () => topCats.length ? sec("Shop by category", "shop.html", `<div class="cats${topCats.length > 6 ? " cats-many" : ""}">${topCats.map((c) => [c, cover(c)]).map(([c, img]) => `
            ${img ? `<a class="cat cat-photo" href="shop.html?cat=${esc(c.id)}">
              <img class="cat-cover" src="${esc(asset(img))}" alt="" loading="lazy">
              <span class="cat-label"><b>${esc(c.name)}</b><small>${c.count} item${c.count === 1 ? "" : "s"}</small></span></a>` : `
            <a class="cat" href="shop.html?cat=${esc(c.id)}" style="background:${esc(c.color)}">
              <span class="glass-icon"><span class="cat-emoji" aria-hidden="true">${esc(c.emoji)}</span></span>
              <span>${esc(c.name)}</span><small>${c.count} item${c.count === 1 ? "" : "s"}</small></a>`}`).join("")}</div>`) : "",
        characters: () => { const l = CHARACTERS.filter(([, , q]) => PRODUCTS.some((p) => [p.name, p.description, p.brand, ...(p.tags || [])].join(" ").toLowerCase().includes(q))); return l.length < 3 ? "" : sec("Shop by character", "", `<div class="chars">${l.map(([slug, name, q]) => `
            <a class="char" href="shop.html?q=${encodeURIComponent(q)}" title="${esc(name)}"><span class="char-pic"><img src="assets/img/characters/${slug}.jpg" alt="${esc(name)}" loading="lazy" width="210" height="210"></span><span>${esc(name)}</span></a>`).join("")}</div>`); },
        featured: () => { const l = PRODUCTS.filter((p) => p.featured).slice(0, per); return l.length ? sec("Featured", "shop.html", grid(l)) : ""; },
        offers: () => OFFERS.length ? sec("Current offers", "shop.html?offers=1", `<div class="offer-strip">${OFFERS.map((o) => `<a class="offer-card" href="shop.html?offers=1"><b>${esc(o.name)}</b><span>${o.type === "percent" ? `${o.value}% OFF` : `${money(o.value)} OFF`}</span>${o.ends_at ? `<small>Ends ${new Date(o.ends_at.replace(" ", "T")).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small>` : ""}</a>`).join("")}</div>`) : "",
        bestsellers: () => { const l = PRODUCTS.filter((p) => p.bestseller).slice(0, per); return l.length ? sec("Bestsellers", "shop.html?sort=popular", grid(l)) : ""; },
        promos: () => promos.length ? `<section><div class="container promo">${promos.map((b, i) => `
            <div class="promo-card ${i % 2 ? "promo-b" : "promo-a"}" style="${b.image ? `background:${cssUrl(b.image)} center/cover` : b.bg_color ? `background:${esc(b.bg_color)}` : ""}">
              <h3>${esc(b.title)}</h3>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ""}${b.button_text ? `<a href="${esc(safeUrl(b.link_url))}" class="btn">${esc(b.button_text)}</a>` : ""}</div>`).join("")}</div></section>` : "",
        new: () => { const l = PRODUCTS.filter((p) => p.new).slice(0, per); return l.length ? sec("New arrivals", "shop.html", grid(l)) : ""; },
      };
      const order = (h.sections || []).slice();
      if (!order.some((x) => x.key === "characters")) { const at = order.findIndex((x) => x.key === "categories"); order.splice(at + 1, 0, { key: "characters", enabled: true }); }
      $("#home").innerHTML = (picHero.length && !window.SovaHero ? `<h1 class="sr-only">${esc(S.general.site_title || S.general.store_name)}</h1>` : "") + order.filter((s) => s.enabled && blocks[s.key]).map((s) => blocks[s.key]()).join("");
      startSlider();
      heroShader();
      if (window.SovaHero) window.SovaHero.mount();
    },

    shop() {
      const cat = params.get("cat");
      const q = (params.get("q") || "").trim().toLowerCase();
      const wishOnly = params.get("wishlist") === "1";
      const offersOnly = params.get("offers") === "1";
      const c = cat && catById(cat);
      const title = wishOnly ? "My Wishlist" : offersOnly ? "Offers & deals" : q ? `Results for “${params.get("q")}”` : c ? c.name : "All Products";
      $("#shopTitle").textContent = title;
      document.title = `${(c && c.seo.title) || title} — ${S.general.store_name}`;
      if (c && (c.seo.description || c.description)) setMeta("name", "description", c.seo.description || c.description);
      const catBanner = BANNERS.find((b) => b.placement === "category");
      if (catBanner && !wishOnly && !q) $("#shopBanner").innerHTML = `<div class="container"><div class="shop-banner" style="${catBanner.image ? `background:${cssUrl(catBanner.image)} center/cover` : `background:${esc(catBanner.bg_color || "var(--brand)")}`}"><b>${esc(catBanner.title)}</b>${catBanner.subtitle ? `<span>${esc(catBanner.subtitle)}</span>` : ""}${catBanner.button_text ? `<a class="btn btn-small" style="width:auto;background:#fff;color:#111" href="${esc(safeUrl(catBanner.link_url))}">${esc(catBanner.button_text)}</a>` : ""}</div></div>`;

      $("#catFilter").innerHTML = `<option value="">All categories</option>` +
        CATEGORIES.filter((x) => !x.parent && (x.count > 0 || x.id === cat)).map((p) => `<option value="${esc(p.id)}" ${p.id === cat ? "selected" : ""}>${esc(p.name)}</option>` +
          CATEGORIES.filter((x) => x.parent === p.id).map((x) => `<option value="${esc(x.id)}" ${x.id === cat ? "selected" : ""}>— ${esc(x.name)}</option>`).join("")).join("");
      // Price and stock controls only appear once they can change the list (products without a price are "on request").
      const priced = PRODUCTS.some((p) => !onRequest(p));
      $("#maxPrice").closest("label").hidden = !priced;
      $("#inStock").closest("label").hidden = !PRODUCTS.some((p) => !onRequest(p) && p.stock > 0);
      if (!priced) $$("#sort option").forEach((o) => { if (["low", "high", "discount"].includes(o.value)) o.remove(); });
      if (params.get("sort")) $("#sort").value = params.get("sort");
      if (!$("#sort").value) $("#sort").value = "popular";

      const PAGE = 48;                 // a phone shows 48 products at a time instead of all of them at once
      let shown = PAGE;
      const render = (more = false) => {
        const from = more ? shown : 0;
        shown = more ? shown + PAGE : PAGE;
        const sort = $("#sort").value;
        const cv = $("#catFilter").value;
        const max = Number($("#maxPrice").value);
        const inStock = $("#inStock").checked;
        $("#maxPriceLabel").textContent = money(max);
        let list = PRODUCTS.filter((p) =>
          (!cv || inCat(p, cv)) &&
          (!wishOnly || Wish.has(p.id)) &&
          (!offersOnly || p.offer || off(p) > 0) &&
          (!inStock || p.stock > 0) &&
          (onRequest(p) ? max >= Number($("#maxPrice").max) : p.price <= max) &&
          (!q || [p.name, p.description, p.brand, p.sku, ...(p.tags || []), (catById(p.category) || {}).name, (catById(p.subcategory) || {}).name].join(" ").toLowerCase().includes(q)));
        const sorters = {
          popular: (a, b) => (b.bestseller - a.bestseller) || (b.featured - a.featured),
          low: (a, b) => (onRequest(a) - onRequest(b)) || (a.price - b.price),
          high: (a, b) => b.price - a.price,
          discount: (a, b) => off(b) - off(a),
          name: (a, b) => a.name.localeCompare(b.name),
          new: (a, b) => b.new - a.new,
        };
        list = list.slice().sort(sorters[sort] || sorters.popular);
        $("#resultCount").textContent = `${list.length} product${list.length === 1 ? "" : "s"}`;
        const moreHtml = list.length > shown ? `<div class="show-more"><button class="btn btn-ghost" id="showMore">Show more products (${list.length - shown} more)</button></div>` : "";
        if (more) {   // add to the end, so the products already on screen stay still
          const g = $("#shopGrid .grid");
          g.insertAdjacentHTML("beforeend", list.slice(from, shown).map(card).join(""));
          $("#shopGrid .show-more").remove();
          g.insertAdjacentHTML("afterend", moreHtml);
          g.children[from].querySelector("a").focus({ preventScroll: true });
        } else $("#shopGrid").innerHTML = !list.length && q
          ? `<div class="empty"><p>No “${esc(params.get("q"))}” products are listed online yet — we may have them in the shop!</p><a class="btn" target="_blank" rel="noopener" href="https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(`Hi ${S.general.store_name}, do you have ${params.get("q")} items?`)}">${ic("chat")} Ask us on WhatsApp</a> <a href="shop.html" class="btn btn-ghost">Browse all products</a></div>`
          : `<h2 class="sr-only">Products</h2>${grid(list.slice(0, shown))}` + moreHtml;
        const moreBtn = $("#showMore");
        if (moreBtn) moreBtn.addEventListener("click", () => render(true));
      };
      // Round up to the slider's step: the browser would snap ₹999 down to ₹950 and hide the dearest products.
      const step = Number($("#maxPrice").step) || 1;
      const maxAll = Math.ceil(Math.max(100, ...PRODUCTS.map((p) => p.price)) / step) * step;
      $("#maxPrice").max = maxAll;
      $("#maxPrice").value = maxAll;
      ["#sort", "#catFilter", "#maxPrice", "#inStock"].forEach((s) => $(s).addEventListener("input", () => render()));
      render();
    },

    product() {
      const p = byId(params.get("id"));
      const el = $("#product");
      if (!p) {
        el.innerHTML = `<div class="empty"><p>Sorry, this product is not available right now.</p><a href="shop.html" class="btn">Back to shop</a></div>`;
        document.title = "Product not found — " + S.general.store_name;
        setMeta("name", "robots", "noindex");
        return;
      }
      const cat = catById(p.category) || { id: "", name: "Shop" };
      const sub = catById(p.subcategory);
      document.title = p.seo.title || `${p.name} — ${S.general.store_name}`;
      setSeo(p, cat);
      const imgs = p.images || [];
      const video = p.video ? (/youtu\.?be/.test(p.video) ? `<div class="video-wrap"><iframe src="https://www.youtube-nocookie.com/embed/${esc((p.video.match(/(?:v=|youtu\.be\/|embed\/)([\w-]{6,})/) || [])[1] || "")}" title="Product video" allowfullscreen loading="lazy"></iframe></div>` : /^https?:/.test(p.video) ? `<a class="wa-link" href="${esc(safeUrl(p.video))}" target="_blank" rel="noopener">▶ Watch product video</a>` : `<video class="video-wrap" src="${esc(asset(p.video))}" controls preload="metadata"></video>`) : "";
      el.innerHTML = `
        <nav class="crumbs"><a href="index.html">Home</a> › <a href="shop.html?cat=${esc(cat.id)}">${esc(cat.name)}</a>${sub ? ` › <a href="shop.html?cat=${esc(sub.id)}">${esc(sub.name)}</a>` : ""} › <span>${esc(p.name)}</span></nav>
        <div class="product-layout">
          <div class="gallery">
            <div id="mainImg">${visual(p, "large")}</div>
            ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((im, i) => `<button class="thumb-btn ${i === 0 ? "on" : ""}" data-img="${i}" aria-label="Photo ${i + 1}"><img src="${esc(asset(im.thumb))}" alt=""></button>`).join("")}</div>` : ""}
            ${video}
          </div>
          <div class="product-info">
            ${badges(p)}
            <h1>${esc(p.name)}</h1>
            ${p.brand ? `<p class="muted">Brand: ${esc(p.brand)}</p>` : ""}
            ${priceHtml(p)}
            ${off(p) ? `<p class="save">You save ${money(p.mrp - p.price)} (${off(p)}%)</p>` : ""}
            ${p.offer ? `<p class="offer-note">🔥 ${esc(p.offer.name)}${p.offer.ends_at ? ` — ends ${new Date(p.offer.ends_at.replace(" ", "T")).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</p>` : ""}
            ${onRequest(p) ? "" : `<p class="muted">Inclusive of all taxes</p>`}
            <div class="desc">${esc(p.description || "").replace(/\n/g, "<br>")}</div>
            <ul class="facts">
              <li><b>Category:</b> ${esc(cat.name)}${sub ? " › " + esc(sub.name) : ""}</li>
              ${p.age ? `<li><b>Suitable for:</b> ${esc(p.age)}</li>` : ""}
              ${p.weight ? `<li><b>Weight:</b> ${p.weight >= 1000 ? (p.weight / 1000).toFixed(2) + " kg" : p.weight + " g"}</li>` : ""}
              ${p.dimensions ? `<li><b>Size:</b> ${esc(p.dimensions)}</li>` : ""}
              <li><b>Availability:</b> ${onRequest(p) ? "Ask us on WhatsApp" : p.stock > 0 ? (p.stock < 5 ? `Only ${p.stock} left` : "In stock") : "Out of stock"}</li>
              <li><b>SKU:</b> ${esc(p.sku)}</li>
            </ul>
            <div class="buy-row">
              ${onRequest(p) ? askPrice(p, "btn") : `<div class="qty"><button type="button" id="qMinus" aria-label="Decrease">−</button><input id="qty" type="number" min="1" max="${p.stock}" value="1" aria-label="Quantity"><button type="button" id="qPlus" aria-label="Increase">+</button></div>
              <button class="btn" id="addBtn" ${p.stock <= 0 ? "disabled" : ""}>Add to cart</button>
              <button class="btn btn-alt" id="buyBtn" ${p.stock <= 0 ? "disabled" : ""}>Buy now</button>`}
              <button class="wish inline ${Wish.has(p.id) ? "on" : ""}" data-wish="${esc(p.id)}" aria-pressed="${Wish.has(p.id)}" aria-label="Save ${esc(p.name)} to wishlist">${heart(Wish.has(p.id))}</button>
            </div>
            <div class="perks">
              <span>${ic("truck")} Free delivery above ${money(S.shipping.free_above)}</span>
              ${PAY.cod ? `<span>${ic("cash")} Cash on Delivery</span>` : `<span>${ic("phone")} UPI payment</span>`}
              <span>${ic("gift")} Gift wrap on request</span>
              <span>${ic("returns")} Easy 7-day returns</span>
            </div>
            <a class="wa-link" target="_blank" rel="noopener" href="https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(`Hi ${S.general.store_name}, I have a question about "${p.name}" (${p.sku}).`)}">${ic("chat")} Ask about this product on WhatsApp</a>
          </div>
        </div>`;
      $$("[data-img]").forEach((b) => b.addEventListener("click", () => { $("#mainImg").innerHTML = visual(p, "large", Number(b.dataset.img)); $$("[data-img]").forEach((x) => x.classList.toggle("on", x === b)); }));
      if (!onRequest(p)) {
      const qty = $("#qty");
      const clamp = () => { qty.value = Math.max(1, Math.min(p.stock || 1, Number(qty.value) || 1)); };
      $("#qMinus").onclick = () => { qty.value = Number(qty.value) - 1; clamp(); };
      $("#qPlus").onclick = () => { qty.value = Number(qty.value) + 1; clamp(); };
      qty.onchange = clamp;
      $("#addBtn").onclick = () => { Cart.add(p.id, Number(qty.value)); track("add_to_cart", { currency: "INR", value: p.price * Number(qty.value) }); };
      $("#buyBtn").onclick = () => { Cart.add(p.id, Number(qty.value)); location.href = "checkout.html"; };
      }
      track("view_item", { currency: "INR", value: p.price, items: [{ item_id: p.sku, item_name: p.name }] });

      // Same subcategory first, then the main category. Starting after this product gives each page a different four.
      const at = PRODUCTS.indexOf(p), others = PRODUCTS.slice(at + 1).concat(PRODUCTS.slice(0, at));
      const near = others.filter((x) => p.subcategory && x.subcategory === p.subcategory);
      const related = near.concat(others.filter((x) => x.category === p.category && !near.includes(x))).slice(0, 4);
      $("#related").innerHTML = grid(related.length ? related : PRODUCTS.filter((x) => x.id !== p.id).slice(0, 4));
    },

    cart() {
      let coupon = loadCoupon();
      const render = async () => {
        const items = Cart.items();
        const el = $("#cart");
        if (!items.length) {
          el.innerHTML = `<div class="empty"><p>${ic("cart")} Your cart is empty.</p><a href="shop.html" class="btn">Start shopping</a></div>`;
          return;
        }
        const t = await serverTotals(coupon).catch((e) => { if (coupon) { toast(e.message); coupon = ""; saveCoupon(""); } return Cart.totals(); });
        el.innerHTML = `
          <div class="cart-layout">
            <div class="cart-lines">
              ${items.map((i) => { const p = byId(i.id); return `
                <div class="line">
                  <a href="product.html?id=${encodeURIComponent(p.id)}">${visual(p, "thumb")}</a>
                  <div class="line-info">
                    <a href="product.html?id=${encodeURIComponent(p.id)}"><b>${esc(p.name)}</b></a>
                    ${priceHtml(p)}
                    <div class="qty small">
                      <button data-q="${esc(p.id)}" data-d="-1" aria-label="Decrease">−</button>
                      <span>${i.qty}</span>
                      <button data-q="${esc(p.id)}" data-d="1" aria-label="Increase">+</button>
                    </div>
                  </div>
                  <div class="line-total">
                    <b>${money(p.price * i.qty)}</b>
                    <button class="link" data-remove="${esc(p.id)}">Remove</button>
                  </div>
                </div>`; }).join("")}
            </div>
            ${summary(t, `${couponBox(coupon)}<a href="checkout.html" class="btn btn-block">Proceed to checkout</a><a href="shop.html" class="btn btn-ghost btn-block">Continue shopping</a>`)}
          </div>`;
        bindCoupon((c) => { coupon = c; render(); });
      };
      $("#cart").addEventListener("click", (e) => {
        const q = e.target.closest("[data-q]");
        if (q) {
          const line = Cart.items().find((i) => i.id === q.dataset.q);
          Cart.setQty(q.dataset.q, line.qty + Number(q.dataset.d));
          render();
        }
        const r = e.target.closest("[data-remove]");
        if (r) { Cart.setQty(r.dataset.remove, 0); render(); }
      });
      render();
    },

    async checkout() {
      const items = Cart.items();
      if (!items.length) {
        $("#checkout").innerHTML = `<div class="empty"><p>Your cart is empty.</p><a href="shop.html" class="btn">Start shopping</a></div>`;
        return;
      }
      let coupon = loadCoupon();
      const pay = S.payment;
      const methods = [PAY.cod && ["Cash on Delivery", `${ic("cash")} Cash on Delivery`, "COD"], PAY.upi && ["UPI", `${ic("phone")} UPI (Google Pay, PhonePe, Paytm)`, "UPI"], PAY.online && ["ONLINE", `${ic("card")} Pay online`, "ONLINE"]].filter(Boolean);
      $("#payOptions").innerHTML = methods.map(([, label, val], i) => `<label class="pay-option"><input type="radio" name="payment" value="${val}" ${i === 0 ? "checked" : ""}> ${label}</label>`).join("") || `<p class="note">Online ordering is paused. Please contact us on WhatsApp.</p>`;
      $("#upiId").textContent = pay.upi_id;
      $("#upiName").textContent = pay.upi_name;
      if (pay.upi_qr) $("#upiQr").src = asset(pay.upi_qr); else $("#upiQr").hidden = true;
      const form = $("#checkoutForm");
      const upiBox = $("#upiBox");
      const syncPay = () => { upiBox.hidden = !form.payment || form.payment.value !== "UPI"; };
      form.addEventListener("change", syncPay); syncPay();

      const drawSummary = async () => {
        const t = await serverTotals(coupon).catch((e) => { if (coupon) { toast(e.message); coupon = ""; saveCoupon(""); } return Cart.totals(); });
        $("#orderSummary").innerHTML = summary(t, couponBox(coupon), Cart.items());
        bindCoupon((c) => { coupon = c; drawSummary(); });
      };
      await drawSummary();

      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const d = Object.fromEntries(new FormData(form));
        const btn = $("button[type=submit]", form);
        btn.disabled = true; btn.textContent = "Placing order…";
        try {
          const o = await api("/orders", { method: "POST", body: JSON.stringify({
            name: d.name, phone: d.phone, email: d.email || undefined, address: d.address, landmark: d.landmark || undefined, city: d.city, state: d.state,
            pincode: d.pincode, payment: d.payment, gift_wrap: !!d.giftwrap, notes: d.notes || undefined, coupon: coupon || undefined, items: Cart.payload() }) });
          const msg = [
            `🛍️ *New order ${o.order_no}* — ${S.general.store_name}`, "",
            ...o.lines.map((l) => `• ${l.name} × ${l.qty} = ${money(l.line_total)}`), "",
            `Subtotal: ${money(o.subtotal)}`,
            o.discount ? `Discount${o.coupon ? " (" + o.coupon + ")" : ""}: −${money(o.discount)}` : "",
            `Delivery: ${o.shipping ? money(o.shipping) : "FREE"}`,
            `*Total: ${money(o.total)}*`,
            `Payment: ${o.payment === "COD" ? "Cash on Delivery" : o.payment}`,
            d.giftwrap ? "🎀 Gift wrap requested" : "", "",
            `Name: ${d.name}`, `Phone: ${d.phone}`, d.email ? `Email: ${d.email}` : "",
            `Address: ${d.address}, ${d.city}, ${d.state} - ${d.pincode}`, d.landmark ? `Landmark: ${d.landmark}` : "", d.notes ? `Notes: ${d.notes}` : "",
          ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
          const url = `https://wa.me/${S.contact.whatsapp}?text=${encodeURIComponent(msg)}`;
          try { sessionStorage.setItem("sovamart_last_order", JSON.stringify({ orderId: o.order_no, total: o.total, payment: o.payment, url })); } catch (err) { /* ignore */ }
          track("purchase", { transaction_id: o.order_no, value: o.total, currency: "INR" });
          Cart.clear(); saveCoupon("");
          window.open(url, "_blank", "noopener");
          location.href = "order-success.html";
        } catch (err) {
          toast(err.message);
          if (err.data && err.data.unavailable) { await refreshStore(); drawSummary(); }
          if (err.data && err.data.errors) Object.keys(err.data.errors).forEach((k) => { const f = form.elements[k]; if (f) f.setCustomValidity(err.data.errors[k]), f.reportValidity(), f.addEventListener("input", () => f.setCustomValidity(""), { once: true }); });
          btn.disabled = false; btn.textContent = "Place order";
        }
      });
    },

    success() {
      let o = null;
      try { o = JSON.parse(sessionStorage.getItem("sovamart_last_order")); } catch (e) { /* ignore */ }
      if (!o) return;
      $("#orderInfo").innerHTML = `
        <p>Order number: <b>${esc(o.orderId)}</b></p>
        <p>Total: <b>${money(o.total)}</b> · Payment: <b>${esc(o.payment === "COD" ? "Cash on Delivery" : o.payment)}</b></p>
        ${o.payment === "UPI" ? upiPay(o) : ""}
        <p><a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener">${ic("chat")} Send order on WhatsApp</a></p>
        <p class="note">Your order is saved with us. Sending it on WhatsApp helps us confirm faster.</p>
        <div class="review-ask"><p>Happy with ${esc(S.general.store_name)}? A quick Google review helps other families in ${esc((S.contact.city || "").split(",")[0])} find us.</p>${reviewButton("Rate us on Google")}</div>`;
    },

    contact() {
      const form = $("#contactForm");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(form));
        const msg = `Hi ${S.general.store_name}, I'm ${d.name} (${d.phone}).\n${d.message}`;
        window.open(`https://wa.me/${S.contact.whatsapp}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
        form.reset();
        toast("Opening WhatsApp…");
      });
    },
  };

  /* ---------- server-side totals & coupons ---------- */
  const loadCoupon = () => { try { return sessionStorage.getItem("sovamart_coupon") || ""; } catch (e) { return ""; } };
  const saveCoupon = (c) => { try { c ? sessionStorage.setItem("sovamart_coupon", c) : sessionStorage.removeItem("sovamart_coupon"); } catch (e) { /* ignore */ } };
  async function serverTotals(coupon) {
    const r = await api("/cart/price", { method: "POST", body: JSON.stringify({ items: Cart.payload(), coupon: coupon || undefined }) });
    const local = Cart.totals();
    return { subtotal: r.subtotal, savings: Math.max(0, local.savings), shipping: r.shipping, discount: r.discount, total: r.total, coupon };
  }
  const couponBox = (c) => c
    ? `<div class="coupon-applied">🏷️ <b>${esc(c)}</b> applied <button class="link" data-coupon-remove>Remove</button></div>`
    : `<form class="coupon-form" data-coupon><input name="code" placeholder="Coupon code" aria-label="Coupon code" maxlength="40"><button class="btn btn-small" style="width:auto">Apply</button></form>`;
  function bindCoupon(onChange) {
    const f = $("[data-coupon]");
    if (f) f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const code = f.code.value.trim().toUpperCase();
      if (!code) return;
      try { await api("/coupons/validate", { method: "POST", body: JSON.stringify({ code, items: Cart.payload() }) }); saveCoupon(code); toast("Coupon applied!"); onChange(code); }
      catch (err) { toast(err.message); }
    });
    const r = $("[data-coupon-remove]");
    if (r) r.addEventListener("click", () => { saveCoupon(""); onChange(""); });
  }

  function upiPay(o) {
    const pay = S.payment;
    const link = "upi://pay?" + new URLSearchParams({ pa: pay.upi_id, pn: pay.upi_name, am: Number(o.total).toFixed(2), cu: "INR", tn: `${S.general.store_name} order ${o.orderId}` })
      .toString().replace(/\+/g, "%20").replace(/%40/g, "@");
    return `
      <div class="upi-pay">
        <h3>Pay ${money(o.total)} by UPI</h3>
        ${pay.upi_qr ? `<img src="${esc(asset(pay.upi_qr))}" alt="UPI QR code for ${esc(pay.upi_name)}" width="200" height="200">` : ""}
        <p><b>${esc(pay.upi_name)}</b><br>UPI ID: <b>${esc(pay.upi_id)}</b></p>
        <p><a class="btn btn-alt" href="${esc(link)}">${ic("phone")} Pay ${money(o.total)} in UPI app</a></p>
        <p class="note">Scan the QR from another phone, or tap the button on your phone. Enter <b>${money(o.total)}</b> if asked, then send the payment screenshot on WhatsApp.</p>
      </div>`;
  }

  function summary(t, actions, items) {
    return `
      <aside class="summary">
        <h3>Order summary</h3>
        ${items ? `<div class="mini-lines">${items.map((i) => { const p = byId(i.id); return `<div><span>${esc(p.name)} × ${i.qty}</span><span>${money(p.price * i.qty)}</span></div>`; }).join("")}</div>` : ""}
        <div><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        ${t.savings ? `<div class="save"><span>You save on MRP</span><span>− ${money(t.savings)}</span></div>` : ""}
        ${t.discount ? `<div class="save"><span>Coupon ${esc(t.coupon || "")}</span><span>− ${money(t.discount)}</span></div>` : ""}
        <div><span>Delivery</span><span>${t.shipping ? money(t.shipping) : "FREE"}</span></div>
        ${t.shipping ? `<p class="hint">Add ${money(Math.max(0, S.shipping.free_above - (t.subtotal - (t.discount || 0))))} more for free delivery</p>` : ""}
        <div class="total"><span>Total</span><span>${money(t.total)}</span></div>
        ${actions}
      </aside>`;
  }

  /* ---------- hero slider ---------- */
  // The built-in banners also exist in smaller sizes for phones (api/render.php preloads the first one).
  const bannerSizes = (src) => { const m = /^\/?(assets\/img\/banners\/sova-banner-[12])\.webp$/.exec(src || ""); return m ? `srcset="${m[1]}-800.webp 800w, ${m[1]}-1200.webp 1200w, ${m[1]}.webp 1820w" sizes="100vw"` : ""; };
  function slider(list, cls = "") {
    return `<section class="slider ${cls}" aria-roledescription="carousel"><div class="slides">${list.map((b, i) => b.pic ? `
      <a class="slide pic-slide ${i === 0 ? "on" : ""}" href="${esc(safeUrl(b.link_url))}"><img src="${esc(asset(b.image))}" ${bannerSizes(b.image)} alt="${esc(S.general.store_name)} offer ${i + 1}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}></a>` : b.brand ? brandSlide(i === 0) : isVideo(b.image) ? videoSlide(b, i === 0) : `
      <div class="slide ${i === 0 ? "on" : ""}" style="${b.image ? `background-image:${cssUrl(b.image)}` : `background:${esc(b.bg_color || "var(--brand)")}`}">
        ${b.image ? `<div class="slide-art" style="background-image:${cssUrl(b.image)}" aria-hidden="true"></div>` : ""}
        <div class="container slide-inner"><h1>${esc(b.title)}</h1>${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ""}${b.button_text ? `<a href="${esc(safeUrl(b.link_url))}" class="btn">${esc(b.button_text)}</a>` : ""}</div></div>`).join("")}</div>
      ${list.length > 1 ? `<div class="dots">${list.map((_, i) => `<button class="${i === 0 ? "on" : ""}" data-slide="${i}" aria-label="Slide ${i + 1}"></button>`).join("")}</div>` : ""}</section>`;
  }
  /* Animated logo slide: owl + SOVA MART wordmark with shine and sparkles (pure CSS animation). */
  function brandSlide(on) {
    const h = S.home;
    const stars = [[6, 18, 1.1, 0], [16, 78, .8, 1.2], [44, 8, .9, .6], [58, 86, 1.2, 2.1], [86, 22, .7, 1.6], [93, 70, 1, .3], [30, 92, .6, 2.6]]
      .map(([x, y, sc, d]) => `<i class="spark" style="left:${x}%;top:${y}%;--s:${sc};animation-delay:${d}s"></i>`).join("");
    return `
      <div class="slide brand-slide ${on ? "on" : ""}">
        <div class="container slide-inner brand-inner">
          <div class="brand-copy">
            <h1>${esc(h.hero_title)} <span>${esc(h.hero_highlight)}</span></h1>
            <p>${esc(h.hero_text)}</p>
            <a href="shop.html" class="btn">Shop now</a>
          </div>
          <div class="brand-art" aria-hidden="true">
            <div class="brand-glow"></div>${stars}
            <img class="brand-owl" src="assets/img/brand/owl.png" alt="" width="218" height="381">
            <div class="brand-word"><img src="assets/img/brand/wordmark.png" alt="" width="618" height="381"><span class="brand-shine"></span></div>
          </div>
        </div>
        <span class="sr-only">${esc(S.general.store_name)}</span>
      </div>`;
  }
  /* Video slides: an uploaded MP4/WebM (from a banner, or the homepage hero video setting). */
  const isVideo = (p) => /\.(mp4|webm)(\?|$)/i.test(p || "");
  function videoSlide(b, on) {
    const poster = b.poster || "";
    return `
      <div class="slide video-slide ${on ? "on" : ""}">
        <video class="slide-video" src="${esc(asset(b.image))}" ${poster ? `poster="${esc(asset(poster))}"` : ""} muted playsinline preload="${on ? "auto" : "metadata"}" aria-label="${esc(b.title || S.general.store_name + " video")}"></video>
        ${b.title || b.button_text ? `<div class="container slide-inner video-inner">${b.title ? `<h1>${esc(b.title)}</h1>` : ""}${b.subtitle ? `<p>${esc(b.subtitle)}</p>` : ""}${b.button_text ? `<a href="${esc(safeUrl(b.link_url))}" class="btn">${esc(b.button_text)}</a>` : ""}</div>` : ""}
      </div>`;
  }
  function startSlider() {
    const slides = $$(".slide"), dots = $$("[data-slide]");
    const calm = (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) || (navigator.connection && navigator.connection.saveData);
    let i = 0, timer = 0;
    // A video plays while its slide shows; the slider waits for it to finish (max 30 s) before moving on.
    const play = (s) => {
      const v = s && s.querySelector("video");
      $$(".slide video").forEach((x) => { if (x !== v) { x.pause(); } });
      if (!v || calm) return 0;
      try { v.currentTime = 0; } catch (e) { /* not loaded yet */ }
      const p = v.play(); if (p && p.catch) p.catch(() => {});
      return Math.min(30000, ((v.duration && isFinite(v.duration) ? v.duration : 14) * 1000) + 300);
    };
    const go = (n) => {
      if (!slides.length) return;
      i = (n + slides.length) % slides.length;
      slides.forEach((s, k) => s.classList.toggle("on", k === i)); dots.forEach((d, k) => d.classList.toggle("on", k === i));
      const wait = play(slides[i]) || 5000;
      clearTimeout(timer);
      if (slides.length > 1) timer = setTimeout(() => go(i + 1), wait);
    };
    dots.forEach((d) => d.addEventListener("click", () => go(Number(d.dataset.slide))));
    go(0);
  }

  /* Animated shader background behind the hero slider (assets/js/hero-shader.js). */
  function heroShader() {
    const host = $(".slider");
    if (!host || host.classList.contains("pic-hero") || !window.SovaHeroShader || params.get("shader") === "0") return;
    const d = S.design;
    const colors = themeOf(d) === "playful"
      ? { ink: "#6b4cff", brand: "#ff4f8b", accent: "#34c6ff", gold: "#ffc93c" }   // candy rainbow
      : { brand: d.brand_color, accent: d.accent_color, ink: d.ink_color, gold: "#f2b33d" };
    window.SovaHeroShader.mount(host, colors);
  }

  /* Character / brand tiles on the homepage. Each links to a shop search; tag products with the search word to list them. */
  const CHARACTERS = [
    ["barbie", "Barbie", "barbie"], ["frozen", "Frozen", "frozen"], ["disney-princess", "Disney Princess", "princess"], ["peppa-pig", "Peppa Pig", "peppa"],
    ["harry-potter", "Harry Potter", "harry potter"], ["avengers", "Avengers", "avengers"], ["spider-man", "Spider-Man", "spider"], ["batman", "Batman", "batman"],
    ["transformers", "Transformers", "transformers"], ["masha-and-the-bear", "Masha and the Bear", "masha"], ["jurassic-park", "Jurassic Park", "dinosaur"],
    ["star-wars", "Star Wars", "star wars"], ["cars", "Cars", "cars"], ["chhota-bheem", "Chhota Bheem", "bheem"], ["mickey-mouse", "Mickey Mouse", "mickey"],
    ["minnie-mouse", "Minnie Mouse", "minnie"], ["disney", "Disney", "disney"], ["minecraft", "Minecraft", "minecraft"],
  ];

  /* ---------- per-product SEO ---------- */
  function setSeo(p, cat) {
    const site = location.origin + location.pathname.replace(/[^/]*$/, "");
    const url = `${site}product.html?id=${encodeURIComponent(p.id)}`;
    const desc = (p.seo.description || `${p.name}${onRequest(p) ? "" : ` for ${money(p.price)}`} at ${S.general.store_name}, ${S.contact.city}. ${p.description || ""}`).slice(0, 300);
    const image = p.seo.image || (p.images[0] && p.images[0].src) || S.seo.og_image;
    setMeta("name", "description", desc);
    if (p.seo.keywords) setMeta("name", "keywords", p.seo.keywords);
    setMeta("property", "og:title", p.seo.title || `${p.name} — ${S.general.store_name}`);
    setMeta("property", "og:description", desc);
    setMeta("property", "og:url", url);
    if (image) setMeta("property", "og:image", site + asset(image));
    const canon = document.createElement("link"); canon.rel = "canonical"; canon.href = url; document.head.appendChild(canon);
    const ld = document.createElement("script"); ld.type = "application/ld+json";
    ld.textContent = JSON.stringify({ "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.sku, description: p.description, category: cat.name,
      image: image ? site + asset(image) : undefined, brand: { "@type": "Brand", name: p.brand || S.general.store_name },
      offers: onRequest(p) ? undefined : { "@type": "Offer", url, priceCurrency: "INR", price: p.price, availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: { "@type": "Organization", name: S.general.store_name } } });
    document.head.appendChild(ld);
  }

  /* ---------- static pages: fill contact/shipping values ---------- */
  function fillStatic() {
    const map = { address: S.contact.address, phone: S.contact.phone, email: S.contact.email, hours: S.contact.hours, store_name: S.general.store_name,
      free_above: money(S.shipping.free_above), shipping_fee: money(S.shipping.fee) };
    $$("[data-store]").forEach((el) => { if (map[el.dataset.store] !== undefined) el.textContent = map[el.dataset.store]; });
    if (!S.contact.email) $$("[data-email-only]").forEach((el) => { el.hidden = true; });
  }

  function visit() {
    if (PREVIEW) return;
    let vid = "";
    try { vid = localStorage.getItem("sovamart_vid") || ""; if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem("sovamart_vid", vid); } } catch (e) { vid = ""; }
    if (vid) fetch("api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vid }), keepalive: true }).catch(() => {});
  }

  function maintenance(d) {
    document.title = d.settings.general.store_name + " — back soon";
    document.body.innerHTML = `<main class="maintenance"><div class="logo-mark big">${esc(d.settings.general.store_name.slice(0, 1))}</div><h1>${esc(d.settings.general.store_name)}</h1><p>${esc(d.message)}</p>
      <p><a class="btn" href="https://wa.me/${esc(d.settings.contact.whatsapp)}" target="_blank" rel="noopener">${ic("chat")} WhatsApp us</a></p></main>`;
  }

  function useData(d) {
    S = d.settings; PRODUCTS = d.products; CATEGORIES = d.categories; BANNERS = d.banners; OFFERS = d.offers; PAY = d.payment;
  }
  async function refreshStore() { useData(await api("/store" + (PREVIEW ? "?preview=1" : ""), { headers: { Accept: "application/json" } })); updateBadges(); }

  /* ---------- boot ---------- */
  async function boot() {
    let d;
    try {
      d = await api("/store" + (PREVIEW ? "?preview=1&t=" + Date.now() : ""), { headers: { Accept: "application/json" } });
    } catch (e) {
      const main = $("main");
      if (main) main.innerHTML = `<div class="container empty" style="margin:40px auto"><p>We couldn't load the store right now. Please refresh the page in a moment.</p><button class="btn" onclick="location.reload()">Refresh</button></div>`;
      return;
    }
    if (d.maintenance) return maintenance(d);
    useData(d);
    applyDesign();
    $("#siteHeader").innerHTML = header();
    $("#siteFooter").innerHTML = footer();
    $("#menuBtn").addEventListener("click", () => $("#mainNav").classList.toggle("open"));
    fillStatic();
    updateBadges();
    const fn = pages[document.body.dataset.page];
    if (fn) await fn();
    floatAside();
    visit();
  }

  /* ---------- WebMCP: tools for AI agents working in the visitor's browser ---------- */
  function webmcp(ready) {
    const brief = (p) => ({ id: p.id, name: p.name, price_inr: onRequest(p) ? null : p.price, in_stock: p.stock > 0, category: (catById(p.category) || {}).name || null,
      url: new URL("product.html?id=" + encodeURIComponent(p.id), document.baseURI).href });
    const find = (id) => { const p = byId(id); if (!p) throw new Error("Product not found. Use search_products to find its id."); return p; };
    const id = { type: "string", description: "Product id from search_products" };
    const tools = [
      { name: "search_products", description: "Search this shop's toys, gifts, stationery and party supplies. Returns names, prices in INR, stock and links.",
        inputSchema: { type: "object", properties: { query: { type: "string", description: "Words to look for, e.g. rc car" }, max_price: { type: "number", description: "Highest price in INR" } }, required: ["query"] },
        annotations: { readOnlyHint: true },
        run({ query, max_price }) {
          const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
          const hits = PRODUCTS.filter((p) => {
            const text = [p.name, p.description, p.brand, ...(p.tags || []), (catById(p.category) || {}).name, (catById(p.subcategory) || {}).name].join(" ").toLowerCase();
            return words.every((w) => text.includes(w)) && (max_price == null || (!onRequest(p) && p.price <= max_price));
          });
          return { total: hits.length, products: hits.slice(0, 20).map(brief) };
        } },
      { name: "get_product", description: "Get one product's price, stock, description and suitable age.",
        inputSchema: { type: "object", properties: { id }, required: ["id"] }, annotations: { readOnlyHint: true },
        run(a) { const p = find(a.id); return { ...brief(p), sku: p.sku, description: p.description, age: p.age }; } },
      { name: "add_to_cart", description: "Add a product to the visitor's cart on this site. Does not place an order; the visitor checks out themselves.",
        inputSchema: { type: "object", properties: { id, quantity: { type: "integer", minimum: 1, maximum: 99, description: "How many to add (default 1)" } }, required: ["id"] },
        annotations: { readOnlyHint: false },
        run({ id: pid, quantity = 1 }) {
          const p = find(pid);
          if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) throw new Error("Quantity must be a whole number from 1 to 99.");
          if (onRequest(p)) throw new Error("This product's price is on request. Ask the shop on WhatsApp.");
          if (p.stock <= 0) throw new Error("This product is sold out.");
          Cart.add(p.id, quantity);
          return { id: p.id, quantity_in_cart: Cart.items().find((i) => i.id === p.id).qty, cart_url: new URL("cart.html", document.baseURI).href };
        } },
    ];
    // The API is moving from navigator to document; in browsers with both, they can be the same object.
    for (const ctx of new Set([document.modelContext, navigator.modelContext])) {
      if (!ctx || !ctx.registerTool) continue;
      for (const { run, ...tool } of tools) {
        const execute = async (args) => {
          await ready;
          if (!S) throw new Error("The store is not available right now.");
          return { content: [{ type: "text", text: JSON.stringify(run(args || {})) }] };
        };
        try { Promise.resolve(ctx.registerTool({ ...tool, execute })).catch(() => {}); } catch (e) { /* not supported in this browser */ }
      }
    }
  }

  const start = () => webmcp(boot());
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

  window.addEventListener("error", (e) => {
    if (!e.message || /Script error/.test(e.message)) return;
    fetch("api/client-error", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: String(e.message).slice(0, 480), source: (e.filename || "").slice(-250), line: e.lineno || 0, page: location.pathname }) }).catch(() => {});
  });
})();
