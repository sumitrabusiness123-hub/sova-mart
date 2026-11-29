/* Sova Mart — shared site logic: header, footer, cart and page rendering. */
(function () {
  "use strict";

  const S = window.STORE;
  const PRODUCTS = window.PRODUCTS;
  const CATEGORIES = window.CATEGORIES;
  const CART_KEY = "sovamart_cart";
  const WISH_KEY = "sovamart_wishlist";

  /* ---------- helpers ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const money = (n) => S.currency + Number(n).toLocaleString("en-IN");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = (id) => PRODUCTS.find((p) => p.id === id);
  const catById = (id) => CATEGORIES.find((c) => c.id === id);
  const params = new URLSearchParams(location.search);
  const off = (p) => (p.mrp && p.mrp > p.price ? Math.round((1 - p.price / p.mrp) * 100) : 0);

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch (e) { return []; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage unavailable */ }
  }

  /* ---------- cart ---------- */
  const Cart = {
    items() { return load(CART_KEY).filter((i) => byId(i.id)); },
    count() { return this.items().reduce((n, i) => n + i.qty, 0); },
    add(id, qty = 1) {
      const p = byId(id);
      if (!p || p.stock <= 0) return;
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
      if (qty <= 0) items = items.filter((i) => i.id !== id);
      else items.forEach((i) => { if (i.id === id) i.qty = Math.min(qty, p.stock); });
      save(CART_KEY, items);
      updateBadges();
    },
    clear() { save(CART_KEY, []); updateBadges(); },
    totals() {
      const subtotal = this.items().reduce((s, i) => s + byId(i.id).price * i.qty, 0);
      const mrpTotal = this.items().reduce((s, i) => { const p = byId(i.id); return s + (p.mrp || p.price) * i.qty; }, 0);
      const shipping = subtotal === 0 || subtotal >= S.freeShippingAbove ? 0 : S.shippingFee;
      return { subtotal, savings: mrpTotal - subtotal, shipping, total: subtotal + shipping };
    }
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
    }
  };

  /* ---------- layout ---------- */
  function header() {
    const page = document.body.dataset.page;
    const link = (href, label, key) => `<a href="${href}" class="${page === key ? "active" : ""}">${label}</a>`;
    return `
    <div class="topbar">🚚 Free delivery on orders above ${money(S.freeShippingAbove)} · Cash on Delivery available</div>
    <header class="site-header">
      <div class="container header-row">
        <button class="icon-btn menu-btn" aria-label="Open menu" id="menuBtn">☰</button>
        <a href="index.html" class="logo"><span class="logo-mark">S</span><span>Sova<b>Mart</b></span></a>
        <form class="search" action="shop.html" role="search">
          <input type="search" name="q" placeholder="Search toys, gifts, decor…" aria-label="Search products" value="${esc(params.get("q") || "")}">
          <button type="submit" aria-label="Search">🔍</button>
        </form>
        <nav class="header-actions">
          <a href="shop.html?wishlist=1" class="icon-btn" aria-label="Wishlist">♡<span class="badge" id="wishBadge"></span></a>
          <a href="cart.html" class="icon-btn" aria-label="Cart">🛒<span class="badge" id="cartBadge"></span></a>
        </nav>
      </div>
      <nav class="main-nav" id="mainNav">
        <div class="container">
          ${link("index.html", "Home", "home")}
          ${link("shop.html", "Shop All", "shop")}
          ${CATEGORIES.map((c) => `<a href="shop.html?cat=${c.id}" class="${params.get("cat") === c.id ? "active" : ""}">${c.name}</a>`).join("")}
          ${link("about.html", "About", "about")}
          ${link("contact.html", "Contact", "contact")}
        </div>
      </nav>
    </header>`;
  }

  function footer() {
    return `
    <footer class="site-footer">
      <div class="container footer-grid">
        <div>
          <a href="index.html" class="logo"><span class="logo-mark">S</span><span>Sova<b>Mart</b></span></a>
          <p>${esc(S.tagline)}. Proudly serving ${esc(S.city)} and delivering across India.</p>
          <div class="social">
            <a href="${S.social.instagram}" aria-label="Instagram">Instagram</a>
            <a href="${S.social.facebook}" aria-label="Facebook">Facebook</a>
            <a href="${S.social.youtube}" aria-label="YouTube">YouTube</a>
          </div>
        </div>
        <div>
          <h4>Shop</h4>
          ${CATEGORIES.map((c) => `<a href="shop.html?cat=${c.id}">${c.name}</a>`).join("")}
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
          <p>📍 ${esc(S.address)}</p>
          <p>📞 <a href="tel:${S.phone.replace(/\s/g, "")}">${esc(S.phone)}</a></p>
          <p>✉️ <a href="mailto:${S.email}">${esc(S.email)}</a></p>
          <p>💬 <a href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener">Chat on WhatsApp</a></p>
        </div>
      </div>
      <div class="container footer-bottom">© ${new Date().getFullYear()} ${esc(S.name)}. All rights reserved.</div>
    </footer>
    <a class="wa-float" href="https://wa.me/${S.whatsapp}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">💬</a>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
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
    toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
  }

  /* ---------- product UI ---------- */
  function visual(p, cls = "") {
    const cat = catById(p.category);
    if (p.image) return `<div class="pvisual ${cls}"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy"></div>`;
    return `<div class="pvisual ${cls}" style="background:${cat ? cat.color : "#f3f3f3"}"><span aria-hidden="true">${p.emoji || "🎁"}</span></div>`;
  }

  function badges(p) {
    const b = [];
    if (p.stock <= 0) b.push(`<span class="tag tag-out">Out of stock</span>`);
    else if (off(p)) b.push(`<span class="tag tag-off">${off(p)}% OFF</span>`);
    if (p.tags.includes("new")) b.push(`<span class="tag tag-new">New</span>`);
    if (p.tags.includes("bestseller")) b.push(`<span class="tag tag-best">Bestseller</span>`);
    return `<div class="tags">${b.join("")}</div>`;
  }

  function priceHtml(p) {
    return `<div class="price"><b>${money(p.price)}</b>${p.mrp && p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ""}</div>`;
  }

  function card(p) {
    return `
    <article class="card">
      <a href="product.html?id=${p.id}" class="card-link">
        ${visual(p)}
        ${badges(p)}
        <h3>${esc(p.name)}</h3>
      </a>
      <button class="wish ${Wish.has(p.id) ? "on" : ""}" data-wish="${p.id}" aria-label="Add to wishlist">${Wish.has(p.id) ? "♥" : "♡"}</button>
      ${priceHtml(p)}
      <button class="btn btn-small" data-add="${p.id}" ${p.stock <= 0 ? "disabled" : ""}>${p.stock <= 0 ? "Sold out" : "Add to cart"}</button>
    </article>`;
  }

  function grid(list) {
    return list.length
      ? `<div class="grid">${list.map(card).join("")}</div>`
      : `<div class="empty"><p>No products found.</p><a href="shop.html" class="btn">Browse all products</a></div>`;
  }

  // One click handler for add-to-cart and wishlist buttons everywhere.
  document.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) { Cart.add(add.dataset.add, Number(add.dataset.qty || 1)); return; }
    const wish = e.target.closest("[data-wish]");
    if (wish) {
      const on = Wish.toggle(wish.dataset.wish);
      wish.classList.toggle("on", on);
      wish.textContent = on ? "♥" : "♡";
      toast(on ? "Saved to wishlist" : "Removed from wishlist");
    }
  });

  /* ---------- pages ---------- */
  const pages = {
    home() {
      const best = PRODUCTS.filter((p) => p.tags.includes("bestseller"));
      const fresh = PRODUCTS.filter((p) => p.tags.includes("new"));
      $("#categories").innerHTML = CATEGORIES.map((c) => `
        <a class="cat" href="shop.html?cat=${c.id}" style="background:${c.color}">
          <span class="cat-emoji" aria-hidden="true">${c.emoji}</span>
          <span>${c.name}</span>
          <small>${PRODUCTS.filter((p) => p.category === c.id).length} items</small>
        </a>`).join("");
      $("#bestsellers").innerHTML = grid(best);
      $("#newArrivals").innerHTML = grid(fresh);
    },

    shop() {
      const cat = params.get("cat");
      const q = (params.get("q") || "").trim().toLowerCase();
      const wishOnly = params.get("wishlist") === "1";
      const title = wishOnly ? "My Wishlist" : q ? `Results for “${params.get("q")}”` : cat && catById(cat) ? catById(cat).name : "All Products";
      $("#shopTitle").textContent = title;
      document.title = `${title} — ${S.name}`;

      $("#catFilter").innerHTML = `<option value="">All categories</option>` +
        CATEGORIES.map((c) => `<option value="${c.id}" ${c.id === cat ? "selected" : ""}>${c.name}</option>`).join("");

      const render = () => {
        const sort = $("#sort").value;
        const c = $("#catFilter").value;
        const max = Number($("#maxPrice").value);
        const inStock = $("#inStock").checked;
        $("#maxPriceLabel").textContent = money(max);
        let list = PRODUCTS.filter((p) =>
          (!c || p.category === c) &&
          (!wishOnly || Wish.has(p.id)) &&
          (!inStock || p.stock > 0) &&
          p.price <= max &&
          (!q || [p.name, p.description, ...p.tags, catById(p.category).name].join(" ").toLowerCase().includes(q)));
        const sorters = {
          popular: (a, b) => b.tags.includes("bestseller") - a.tags.includes("bestseller"),
          low: (a, b) => a.price - b.price,
          high: (a, b) => b.price - a.price,
          discount: (a, b) => off(b) - off(a),
          name: (a, b) => a.name.localeCompare(b.name)
        };
        list = list.slice().sort(sorters[sort]);
        $("#resultCount").textContent = `${list.length} product${list.length === 1 ? "" : "s"}`;
        $("#shopGrid").innerHTML = grid(list);
      };

      const maxAll = Math.max(...PRODUCTS.map((p) => p.price));
      $("#maxPrice").max = maxAll;
      $("#maxPrice").value = maxAll;
      ["#sort", "#catFilter", "#maxPrice", "#inStock"].forEach((s) => $(s).addEventListener("input", render));
      render();
    },

    product() {
      const p = byId(params.get("id"));
      const el = $("#product");
      if (!p) {
        el.innerHTML = `<div class="empty"><p>Sorry, we couldn't find that product.</p><a href="shop.html" class="btn">Back to shop</a></div>`;
        return;
      }
      const cat = catById(p.category);
      document.title = `${p.name} — ${S.name}`;
      setSeo(p, cat);
      el.innerHTML = `
        <nav class="crumbs"><a href="index.html">Home</a> › <a href="shop.html?cat=${cat.id}">${cat.name}</a> › <span>${esc(p.name)}</span></nav>
        <div class="product-layout">
          ${visual(p, "large")}
          <div class="product-info">
            ${badges(p)}
            <h1>${esc(p.name)}</h1>
            ${priceHtml(p)}
            ${off(p) ? `<p class="save">You save ${money(p.mrp - p.price)} (${off(p)}%)</p>` : ""}
            <p class="muted">Inclusive of all taxes</p>
            <p>${esc(p.description)}</p>
            <ul class="facts">
              <li><b>Category:</b> ${cat.name}</li>
              ${p.age ? `<li><b>Suitable for:</b> ${esc(p.age)}</li>` : ""}
              <li><b>Availability:</b> ${p.stock > 0 ? (p.stock < 5 ? `Only ${p.stock} left` : "In stock") : "Out of stock"}</li>
            </ul>
            <div class="buy-row">
              <div class="qty"><button type="button" id="qMinus" aria-label="Decrease">−</button><input id="qty" type="number" min="1" max="${p.stock}" value="1" aria-label="Quantity"><button type="button" id="qPlus" aria-label="Increase">+</button></div>
              <button class="btn" id="addBtn" ${p.stock <= 0 ? "disabled" : ""}>Add to cart</button>
              <button class="btn btn-alt" id="buyBtn" ${p.stock <= 0 ? "disabled" : ""}>Buy now</button>
              <button class="wish inline ${Wish.has(p.id) ? "on" : ""}" data-wish="${p.id}" aria-label="Add to wishlist">${Wish.has(p.id) ? "♥" : "♡"}</button>
            </div>
            <div class="perks">
              <span>🚚 Free delivery above ${money(S.freeShippingAbove)}</span>
              <span>💵 Cash on Delivery</span>
              <span>🎀 Gift wrap on request</span>
              <span>↩️ Easy 7-day returns</span>
            </div>
            <a class="wa-link" target="_blank" rel="noopener" href="https://wa.me/${S.whatsapp}?text=${encodeURIComponent(`Hi ${S.name}, I have a question about "${p.name}".`)}">💬 Ask about this product on WhatsApp</a>
          </div>
        </div>`;
      const qty = $("#qty");
      const clamp = () => { qty.value = Math.max(1, Math.min(p.stock || 1, Number(qty.value) || 1)); };
      $("#qMinus").onclick = () => { qty.value = Number(qty.value) - 1; clamp(); };
      $("#qPlus").onclick = () => { qty.value = Number(qty.value) + 1; clamp(); };
      qty.onchange = clamp;
      $("#addBtn").onclick = () => Cart.add(p.id, Number(qty.value));
      $("#buyBtn").onclick = () => { Cart.add(p.id, Number(qty.value)); location.href = "checkout.html"; };

      const related = PRODUCTS.filter((x) => x.category === p.category && x.id !== p.id).slice(0, 4);
      $("#related").innerHTML = grid(related.length ? related : PRODUCTS.filter((x) => x.id !== p.id).slice(0, 4));
    },

    cart() {
      const render = () => {
        const items = Cart.items();
        const el = $("#cart");
        if (!items.length) {
          el.innerHTML = `<div class="empty"><p>🛒 Your cart is empty.</p><a href="shop.html" class="btn">Start shopping</a></div>`;
          return;
        }
        const t = Cart.totals();
        el.innerHTML = `
          <div class="cart-layout">
            <div class="cart-lines">
              ${items.map((i) => { const p = byId(i.id); return `
                <div class="line">
                  <a href="product.html?id=${p.id}">${visual(p, "thumb")}</a>
                  <div class="line-info">
                    <a href="product.html?id=${p.id}"><b>${esc(p.name)}</b></a>
                    ${priceHtml(p)}
                    <div class="qty small">
                      <button data-q="${p.id}" data-d="-1" aria-label="Decrease">−</button>
                      <span>${i.qty}</span>
                      <button data-q="${p.id}" data-d="1" aria-label="Increase">+</button>
                    </div>
                  </div>
                  <div class="line-total">
                    <b>${money(p.price * i.qty)}</b>
                    <button class="link" data-remove="${p.id}">Remove</button>
                  </div>
                </div>`; }).join("")}
            </div>
            ${summary(t, `<a href="checkout.html" class="btn btn-block">Proceed to checkout</a><a href="shop.html" class="btn btn-ghost btn-block">Continue shopping</a>`)}
          </div>`;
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

    checkout() {
      const items = Cart.items();
      if (!items.length) {
        $("#checkout").innerHTML = `<div class="empty"><p>Your cart is empty.</p><a href="shop.html" class="btn">Start shopping</a></div>`;
        return;
      }
      const t = Cart.totals();
      $("#orderSummary").innerHTML = summary(t, "", items);
      $("#upiId").textContent = S.upiId;
      $("#upiName").textContent = S.upiName;
      $("#upiQr").src = S.upiQr;

      const form = $("#checkoutForm");
      const upiBox = $("#upiBox");
      form.addEventListener("change", () => { upiBox.hidden = form.payment.value !== "UPI"; });

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!form.reportValidity()) return;
        const d = Object.fromEntries(new FormData(form));
        const orderId = "SM" + Date.now().toString().slice(-8);
        const lines = Cart.items().map((i) => { const p = byId(i.id); return `• ${p.name} × ${i.qty} = ${money(p.price * i.qty)}`; });
        const msg = [
          `🛍️ *New order ${orderId}* — ${S.name}`,
          "",
          ...lines,
          "",
          `Subtotal: ${money(t.subtotal)}`,
          `Delivery: ${t.shipping ? money(t.shipping) : "FREE"}`,
          `*Total: ${money(t.total)}*`,
          `Payment: ${d.payment}`,
          d.giftwrap ? "🎀 Gift wrap requested" : "",
          "",
          `Name: ${d.name}`,
          `Phone: ${d.phone}`,
          d.email ? `Email: ${d.email}` : "",
          `Address: ${d.address}, ${d.city}, ${d.state} - ${d.pincode}`,
          d.landmark ? `Landmark: ${d.landmark}` : "",
          d.notes ? `Notes: ${d.notes}` : ""
        ].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");

        const url = `https://wa.me/${S.whatsapp}?text=${encodeURIComponent(msg)}`;
        try { sessionStorage.setItem("sovamart_last_order", JSON.stringify({ orderId, total: t.total, payment: d.payment, url })); } catch (err) { /* ignore */ }
        Cart.clear();
        window.open(url, "_blank", "noopener");
        location.href = "order-success.html";
      });
    },

    success() {
      let o = null;
      try { o = JSON.parse(sessionStorage.getItem("sovamart_last_order")); } catch (e) { /* ignore */ }
      if (!o) return;
      $("#orderInfo").innerHTML = `
        <p>Order ID: <b>${esc(o.orderId)}</b></p>
        <p>Total: <b>${money(o.total)}</b> · Payment: <b>${esc(o.payment)}</b></p>
        ${o.payment === "UPI" ? upiPay(o) : ""}
        <p><a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener">💬 Send order on WhatsApp</a></p>
        <p class="note">Didn't see WhatsApp open? Tap the button above. Your order reaches us only after you press Send.</p>`;
    },

    contact() {
      const form = $("#contactForm");
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(form));
        const msg = `Hi ${S.name}, I'm ${d.name} (${d.phone}).\n${d.message}`;
        window.open(`https://wa.me/${S.whatsapp}?text=${encodeURIComponent(msg)}`, "_blank", "noopener");
        form.reset();
        toast("Opening WhatsApp…");
      });
    }
  };

  // Search-engine details for a product page: description, canonical URL and
  // Product structured data so Google can show price and stock.
  function setSeo(p, cat) {
    const site = "https://www.sovamart.in/";
    const url = `${site}product.html?id=${encodeURIComponent(p.id)}`;
    const meta = (attr, key, val) => {
      let el = document.head.querySelector(`meta[${attr}="${key}"]`);
      if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
      el.setAttribute("content", val);
    };
    const desc = `${p.name} for ${money(p.price)} at ${S.name}, ${S.city}. ${p.description}`.slice(0, 300);
    meta("name", "description", desc);
    meta("property", "og:title", `${p.name} — ${S.name}`);
    meta("property", "og:description", desc);
    meta("property", "og:url", url);
    const canon = document.createElement("link");
    canon.rel = "canonical"; canon.href = url; document.head.appendChild(canon);
    const ld = document.createElement("script");
    ld.type = "application/ld+json";
    ld.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "Product",
      name: p.name,
      description: p.description,
      category: cat.name,
      image: p.image ? site + p.image : site + "assets/img/og-image.png",
      brand: { "@type": "Brand", name: S.name },
      offers: {
        "@type": "Offer",
        url,
        priceCurrency: "INR",
        price: p.price,
        availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        seller: { "@type": "Organization", name: S.name }
      }
    });
    document.head.appendChild(ld);
  }

  // UPI payment block for the confirmation page: QR, UPI ID, and a button that
  // opens the customer's UPI app with the amount filled in (works on phones).
  function upiPay(o) {
    const link = "upi://pay?" + new URLSearchParams({
      pa: S.upiId, pn: S.upiName, am: Number(o.total).toFixed(2), cu: "INR", tn: `Sova Mart order ${o.orderId}`
    }).toString().replace(/\+/g, "%20").replace(/%40/g, "@");
    return `
      <div class="upi-pay">
        <h3>Pay ${money(o.total)} by UPI</h3>
        <img src="${esc(S.upiQr)}" alt="UPI QR code for ${esc(S.upiName)}" width="200" height="200">
        <p><b>${esc(S.upiName)}</b><br>UPI ID: <b>${esc(S.upiId)}</b></p>
        <p><a class="btn btn-alt" href="${esc(link)}">📱 Pay ${money(o.total)} in UPI app</a></p>
        <p class="note">Scan the QR from another phone, or tap the button on your phone. Enter <b>${money(o.total)}</b> if asked, then send the payment screenshot on WhatsApp.</p>
      </div>`;
  }

  function summary(t, actions, items) {
    return `
      <aside class="summary">
        <h3>Order summary</h3>
        ${items ? `<div class="mini-lines">${items.map((i) => { const p = byId(i.id); return `<div><span>${esc(p.name)} × ${i.qty}</span><span>${money(p.price * i.qty)}</span></div>`; }).join("")}</div>` : ""}
        <div><span>Subtotal</span><span>${money(t.subtotal)}</span></div>
        ${t.savings ? `<div class="save"><span>You save</span><span>− ${money(t.savings)}</span></div>` : ""}
        <div><span>Delivery</span><span>${t.shipping ? money(t.shipping) : "FREE"}</span></div>
        ${t.shipping ? `<p class="hint">Add ${money(S.freeShippingAbove - t.subtotal)} more for free delivery</p>` : ""}
        <div class="total"><span>Total</span><span>${money(t.total)}</span></div>
        ${actions}
      </aside>`;
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", () => {
    $("#siteHeader").innerHTML = header();
    $("#siteFooter").innerHTML = footer();
    $("#menuBtn").addEventListener("click", () => $("#mainNav").classList.toggle("open"));
    document.querySelectorAll("[data-store]").forEach((el) => { el.textContent = S[el.dataset.store]; });
    updateBadges();
    const fn = pages[document.body.dataset.page];
    if (fn) fn();
  });
})();
