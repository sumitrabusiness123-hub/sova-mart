/* Sova Mart catalogue. Uses the shop's own data (/api/store) and the same cart as the shop,
 * so products, prices and stock are managed once, in the admin.
 * Addresses: /catalogue/  ·  ?c=<catalogue>  ·  ?q=<search>  ·  &p=<product> */
(function () {
  "use strict";
  const CART_KEY = "sovamart_cart"; // shared with assets/js/app.js
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const url = (p) => (!p ? "" : /^https?:\/\//.test(p) ? p : "/" + p.replace(/^\/+/, ""));
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const BACK = icon("M20 12H5M11 5l-7 7 7 7"), SHARE = icon("M12 15V3M7 8l5-5 5 5M5 13v7h14v-7");

  const CHAT = icon("M4 20l1.2-4A8.5 8.5 0 1 1 8.5 19z"), CALL = icon("M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z");
  const PREMIUM = document.documentElement.classList.contains("premium"); // Siliguri Toys look: see siliguri.css and api/page.php

  let S, PRODUCTS = [], GROUPS = [], byId = new Map(), backStack = 0;
  let REQUESTS = null; // order requests (requests.js), when the shop has turned them on
  const money = (n) => (S.general.currency || "₹") + Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 });

  // No selling price yet: ask on WhatsApp instead of adding to the list (same rule as assets/js/app.js).
  const onRequest = (p) => !(p.regular_price > 0);

  /* ---------- catalogues ---------- */
  function buildGroups(cats) {
    const price = [
      ["toys-below-200", "Below ₹200", (p) => p.price < 200],
      ["toys-200-500", "₹200 – ₹500", (p) => p.price >= 200 && p.price <= 500],
      ["toys-500-1000", "₹500 – ₹1000", (p) => p.price > 500 && p.price <= 1000],
      ["toys-above-1000", "Above ₹1000", (p) => p.price > 1000],
      ["new", "New arrivals", (p) => p.new],
    ];
    const list = price.map(([id, title, fn]) => ({ id, title, items: PRODUCTS.filter((p) => (id === "new" || !onRequest(p)) && fn(p)) }));
    const add = (c) => list.push({ id: c.id, title: c.name, emoji: c.emoji, image: c.image, items: PRODUCTS.filter((p) => p.category === c.id || p.subcategory === c.id) });
    cats.filter((c) => !c.parent).forEach((c) => {
      add(c);
      cats.filter((s) => s.parent === c.id && s.count >= 5).forEach(add); // small subcategories stay inside their parent
    });
    // Each tile gets a different product photo where possible.
    const used = new Set();
    GROUPS = list.filter((g) => g.items.length);
    GROUPS.forEach((g) => {
      const withPhoto = g.items.filter((p) => p.images.length);
      const pick = withPhoto.find((p) => !used.has(p.id)) || withPhoto[0];
      if (pick) used.add(pick.id);
      g.cover = pick ? pick.images[0].thumb || pick.images[0].src : g.image;
      g.emoji = g.emoji || g.items[0].emoji;
    });
  }

  /* ---------- list (the shop's cart) ---------- */
  const read = () => { try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch (e) { return []; } };
  const lines = () => read().filter((i) => byId.has(i.id) && (REQUESTS || !onRequest(byId.get(i.id))));
  const most = (p) => (!REQUESTS ? p.stock : onRequest(p) ? 99 : Math.min(99, p.stock));
  const qtyOf = (id) => (lines().find((i) => i.id === id) || { qty: 0 }).qty;
  function setQty(id, qty) {
    const p = byId.get(id), rows = lines(), row = rows.find((i) => i.id === id);
    qty = Math.max(0, Math.min(qty, most(p)));
    if (row) row.qty = qty; else rows.push({ id, qty });
    save(rows.filter((i) => i.qty > 0));
    refreshList();
  }
  function save(rows) { try { localStorage.setItem(CART_KEY, JSON.stringify(rows)); } catch (e) { toast("Your browser is blocking storage, so the list can't be saved."); } }
  const total = () => lines().reduce((n, i) => n + byId.get(i.id).price * i.qty, 0);

  const waAsk = (p, text) => `https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(`Hi ${S.general.store_name}, ${text}\n${location.origin}${link({ p: p.id })}`)}`;
  const action = (p) => {
    const n = qtyOf(p.id), name = esc(p.name);
    if (onRequest(p) && !REQUESTS) return `<a class="btn wa" href="${waAsk(p, `what is the price of "${p.name}" (${p.sku})?`)}" target="_blank" rel="noopener" aria-label="Ask price of ${name} on WhatsApp">${PREMIUM ? CHAT : ""}Ask price</a>`;
    if (most(p) <= 0) return `<button class="btn" disabled>Out of stock</button>`;
    if (!n) return `<button class="btn" data-qty="1" aria-label="Add ${name} to list">Add to list</button>`;
    return `<div class="step"><button data-qty="${n - 1}" aria-label="One less ${name}">−</button><b>${n}</b><button data-qty="${n + 1}" ${n >= most(p) ? "disabled" : ""} aria-label="One more ${name}">+</button></div>`;
  };
  function refreshList() {
    document.querySelectorAll("[data-act]").forEach((el) => {
      const had = el.contains(document.activeElement);
      el.innerHTML = action(byId.get(el.dataset.act));
      if (had) (el.querySelector("button:last-child:not(:disabled)") || el.querySelector("button, a")).focus();
    });
    const n = lines().reduce((t, i) => t + i.qty, 0);
    $("#listBar").hidden = !n;
    const sum = total() || !REQUESTS ? ` · ${money(total())}` : "";
    $("#listBar").innerHTML = `<span>${plural(n, "item")}${sum}${lines().some((i) => onRequest(byId.get(i.id))) ? " · price to confirm" : ""}</span><b>View list</b>`;
    if ($("#list").open) drawList();
  }

  /* ---------- views ---------- */
  const picture = (src, emoji, eager) => `<div class="pic">${src ? `<img src="${esc(url(src))}" alt="" ${eager ? "" : 'loading="lazy"'} decoding="async">` : `<span aria-hidden="true">${esc(emoji || "🎁")}</span>`}</div>`;
  const priceHtml = (p) => onRequest(p) ? `<p class="price ask">Price on request</p>` : `<p class="price">${money(p.price)}${p.mrp > p.price ? `<s>${money(p.mrp)}</s>` : ""}</p>`;
  const state = () => new URLSearchParams(location.search);
  const link = (o) => { const u = new URLSearchParams(o); return "/catalogue/" + (String(u) ? "?" + u : ""); };

  function card(p, i) {
    const here = Object.fromEntries(state()); delete here.p;
    const img = p.images[0];
    return `<article class="tile">${picture(img && (img.thumb || img.src), p.emoji, i < 6)}<div class="item"><a href="${esc(link({ ...here, p: p.id }))}" data-nav>${esc(p.name)}</a>${priceHtml(p)}<div class="act" data-act="${esc(p.id)}">${action(p)}</div></div></article>`;
  }

  /* ---------- Siliguri Toys look ---------- */
  const groupTile = (g, i) => `<a class="tile" href="${esc(link({ c: g.id }))}" data-nav>${picture(g.cover, g.emoji, i < 6)}<div class="group"><b>${esc(g.title)}</b><span>${plural(g.items.length, "item")}</span></div></a>`;
  const tel = () => `tel:${esc(S.contact.phone.replace(/[^\d+]/g, ""))}`;
  const hero = () => `<div class="hero"><img src="${esc(url(S.design.logo || S.design.favicon))}" alt="" width="116" height="116"><div><h1>${esc(S.general.store_name)}</h1><p>${esc(S.general.tagline)}</p></div>
    <div class="reach"><a class="btn" href="https://wa.me/${esc(S.contact.whatsapp)}" target="_blank" rel="noopener">${CHAT}WhatsApp</a><a class="btn ghost" href="${tel()}">${CALL}Call us</a></div></div>`;
  const premiumHome = () => {
    const fresh = GROUPS.find((g) => g.id === "new"), rest = GROUPS.filter((g) => g !== fresh);
    return (fresh ? `<section><div class="head"><h2>${esc(fresh.title)}</h2><a href="${link({ c: "new" })}" data-nav>See all ${fresh.items.length}</a></div><div class="strip">${fresh.items.slice(0, 12).map(card).join("")}</div></section>` : "")
      + `<section><div class="head"><h2>Shop by category</h2></div><div class="grid">${rest.map(groupTile).join("")}</div></section>`;
  };
  const chips = (c) => `<nav class="chips" aria-label="Categories">${GROUPS.map((g) => `<a href="${esc(link({ c: g.id }))}" data-nav ${g.id === c ? 'aria-current="page"' : ""}>${esc(g.title)}</a>`).join("")}</nav>`;
  function related(p) {
    const same = PRODUCTS.filter((x) => (p.subcategory ? x.subcategory === p.subcategory : x.category === p.category)), at = same.indexOf(p);
    const list = [...same.slice(at + 1), ...same.slice(0, at)].slice(0, 8), here = Object.fromEntries(state());
    return list.length ? `<div class="more"><h3>You may also like</h3><div class="strip">${list.map((x) => `<a href="${esc(link({ ...here, p: x.id }))}" data-nav>${picture(x.images[0] && (x.images[0].thumb || x.images[0].src), x.emoji)}${esc(x.name)}</a>`).join("")}</div></div>` : "";
  }
  const thumbs = (p) => p.images.length > 1 ? `<div class="thumbs">${p.images.map((m, n) => `<button type="button" data-shot="${n}" aria-label="Photo ${n + 1} of ${p.images.length}" ${n ? "" : 'aria-current="true"'}><img src="${esc(url(m.thumb || m.src))}" alt=""></button>`).join("")}</div>` : "";
  document.addEventListener("scroll", (e) => {
    if (!PREMIUM || !e.target.classList || !e.target.classList.contains("shots")) return;
    const n = Math.round(e.target.scrollLeft / e.target.clientWidth);
    document.querySelectorAll("#product [data-shot]").forEach((b, i) => (i === n ? b.setAttribute("aria-current", "true") : b.removeAttribute("aria-current")));
  }, true);

  let drawn = null, listTitle = "";
  function render() {
    const s = state(), c = s.get("c"), q = (s.get("q") || "").trim(), key = `${c || ""}|${q}`;
    if (key !== drawn) {
      drawn = key;
      const group = GROUPS.find((g) => g.id === c);
      const store = S.general.store_name;
      if (document.activeElement !== $("#q")) $("#q").value = q;
      let title = store, items = null;
      if (q) {
        const words = q.toLowerCase().split(/\s+/);
        items = PRODUCTS.filter((p) => { const t = [p.name, p.sku, p.brand, p.description, ...(p.tags || [])].join(" ").toLowerCase(); return words.every((w) => t.includes(w)); });
        title = `Results for “${q}”`;
      } else if (group) { items = group.items; title = group.title; }

      listTitle = items ? `${title} — ${store} catalogue` : `${store} catalogue — toys & gifts, ${(S.contact.city || "").split(",")[0]}`;
      $("#top").innerHTML = items
        ? `<div class="bar"><a class="round" href="/catalogue/" data-nav aria-label="All catalogues">${BACK}</a><div><h1>${esc(title)}</h1><p>${plural(items.length, "item")}</p></div><button class="round" data-share aria-label="Share this catalogue">${SHARE}</button></div>`
        : PREMIUM ? hero() : `<div class="company">${S.design.logo ? `<img src="${esc(url(S.design.logo))}" alt="">` : `<img src="${esc(url(S.design.favicon || "assets/img/brand/sova-logo.png"))}" alt="">`}<h1>${esc(store)}</h1><p>${plural(GROUPS.length, "catalogue")}</p></div>`;
      const wa = `https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(`Hi ${store}, do you have ${q} items?`)}`;
      $("#view").innerHTML = (PREMIUM && items ? chips(q ? "" : c) : "") + (!items
        ? (PREMIUM ? premiumHome() : `<div class="grid">${GROUPS.map(groupTile).join("")}</div>`)
        : items.length ? `<div class="grid items">${[...items].sort((a, b) => (b.stock > 0 || onRequest(b)) - (a.stock > 0 || onRequest(a))).map(card).join("")}</div>`
        : `<div class="status">No products match “${esc(q)}”. The shop may still have it.<br><a class="btn wa" href="${wa}" target="_blank" rel="noopener">Ask on WhatsApp</a></div>`);
      const on = $(".chips [aria-current]");
      if (on) on.parentElement.scrollLeft = on.offsetLeft - (innerWidth - on.offsetWidth) / 2;
    }
    const p = byId.get(s.get("p")), dlg = $("#product");
    document.title = p ? `${p.name} — ${S.general.store_name}` : listTitle;
    if (p) { drawProduct(p); if (!dlg.open) dlg.showModal(); else $(".x", dlg).focus(); dlg.scrollTop = 0; } else if (dlg.open) dlg.close();
  }
  function go(href, replace) {
    const before = `${state().get("c")}|${state().get("q")}`;
    if (replace) history.replaceState(history.state, "", href); else { history.pushState({ in: 1 }, "", href); backStack++; }
    render();
    if (!replace && before !== `${state().get("c")}|${state().get("q")}`) scrollTo(0, 0);
  }

  function drawProduct(p) {
    const shots = p.images.length ? p.images.map((i, n) => `<img src="${esc(url(i.src))}" alt="${esc(p.name)}${n ? `, photo ${n + 1}` : ""}">`).join("") : `<div class="emoji" aria-hidden="true">${esc(p.emoji || "🎁")}</div>`;
    const ask = waAsk(p, onRequest(p) ? `what is the price of "${p.name}" (${p.sku})?` : `I have a question about "${p.name}" (${p.sku}).`);
    $("#product").innerHTML = `<button class="x" data-close aria-label="Close">×</button>${PREMIUM ? '<div class="gal">' : ""}<div class="shots" ${p.images.length > 1 ? 'tabindex="0"' : ""}>${shots}</div>${PREMIUM ? thumbs(p) + "</div>" : ""}<div class="in"><h2>${esc(p.name)}</h2>${priceHtml(p)}
      <p class="muted">${esc([p.sku, p.age, p.images.length > 1 && `${p.images.length} photos${PREMIUM ? "" : ", swipe to see"}`].filter(Boolean).join(" · "))}</p><p class="desc">${esc(p.description)}</p>
      <div class="stack"><div data-act="${esc(p.id)}">${action(p)}</div><div class="two">${onRequest(p) && !REQUESTS ? "" : `<a class="btn wa" href="${ask}" target="_blank" rel="noopener">Ask on WhatsApp</a>`}<button class="btn line" data-share>Share</button></div></div></div>${PREMIUM ? related(p) : ""}`;
  }
  function closeProduct() {
    if (!state().get("p")) return;
    if (backStack > 0) return history.back();
    const s = state(); s.delete("p"); go(link(s), true); // opened from a shared link: nothing to go back to
  }

  function drawList() {
    if (REQUESTS) return REQUESTS.draw();
    const rows = lines(), st = $("#list").scrollTop, ship = S.shipping, sum = total();
    if (!rows.length) { $("#list").close(); return; }
    const text = `Hello ${S.general.store_name}! I'd like to order:\n\n` + rows.map((i, n) => { const p = byId.get(i.id); return `${n + 1}. ${p.name} (${p.sku}) × ${i.qty} = ${money(p.price * i.qty)}`; }).join("\n") + `\n\nItems total: ${money(sum)}`;
    $("#list").innerHTML = `<button class="x" data-close aria-label="Close">×</button><div class="in"><h2>My list</h2>
      ${rows.map((i) => { const p = byId.get(i.id), m = p.images[0]; return `<div class="row">${picture(m && (m.thumb || m.src), p.emoji)}<p><b>${esc(p.name)}</b>${money(p.price)} each</p><div data-act="${esc(p.id)}">${action(p)}</div></div>`; }).join("")}
      <p class="sum"><span>Items total</span><span>${money(sum)}</span></p>
      <p class="muted">${sum >= ship.free_above ? "Free delivery on this order." : `Delivery ${money(ship.fee)}. Free from ${money(ship.free_above)}.`}</p>
      <div class="stack"><a class="btn wa" href="https://wa.me/${esc(S.contact.whatsapp)}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">Send list on WhatsApp</a><a class="btn line" href="/checkout.html">Order on the website</a></div></div>`;
    $("#list").scrollTop = st;
  }

  /* ---------- share, toast ---------- */
  async function share() {
    const s = state(), p = byId.get(s.get("p"));
    const data = { title: p ? p.name : document.title, url: location.origin + (p ? link({ p: p.id }) : link(s)) };
    if (navigator.share) { try { await navigator.share(data); } catch (e) { /* closed by the visitor */ } return; }
    try { await navigator.clipboard.writeText(data.url); toast("Link copied"); } catch (e) { prompt("Copy this link", data.url); }
  }
  let timer;
  function toast(t) { const el = $("#toast"); el.textContent = t; el.classList.add("on"); clearTimeout(timer); timer = setTimeout(() => el.classList.remove("on"), 2600); }

  /* ---------- events ---------- */
  document.addEventListener("click", (e) => {
    const nav = e.target.closest("[data-nav]");
    if (nav && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0) { e.preventDefault(); return go(nav.getAttribute("href"), !!nav.closest("#product")); } // a related product takes the place of the open one, so closing returns to the list
    const qty = e.target.closest("[data-qty]");
    if (qty) return setQty(qty.closest("[data-act]").dataset.act, Number(qty.dataset.qty));
    if (e.target.closest("[data-share]")) return share();
    const shot = e.target.closest("[data-shot]");
    if (shot) { const box = $("#product .shots"); box.scrollLeft = box.clientWidth * Number(shot.dataset.shot); return; }
    const dlg = e.target.closest("dialog");
    if (dlg && (e.target === dlg || e.target.closest("[data-close]"))) return dlg.id === "product" ? closeProduct() : dlg.close();
    if (e.target.closest("#listBar")) { drawList(); $("#list").showModal(); }
  });
  $("#product").addEventListener("cancel", (e) => { e.preventDefault(); closeProduct(); });
  addEventListener("popstate", () => { if (backStack > 0) backStack--; if (S) render(); });
  addEventListener("storage", (e) => { if (e.key === CART_KEY && S) refreshList(); });
  let typing;
  const search = () => {
    const q = $("#q").value.trim();
    if (!S || q === (state().get("q") || "")) return;
    go(q ? link({ q }) : "/catalogue/", !!state().get("q"));
  };
  $("#q").addEventListener("input", () => { clearTimeout(typing); typing = setTimeout(search, 250); });
  $("#search").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); search(); $("#q").blur(); });

  /* ---------- start ---------- */
  async function loadStore(fresh) {
    const res = await fetch("/api/store", { credentials: "same-origin", ...(fresh ? { cache: "reload" } : {}) });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }
  function useStore(d) {
    S = d.settings; PRODUCTS = d.products; byId = new Map(PRODUCTS.map((p) => [p.id, p]));
    buildGroups(d.categories);
  }
  /* If requests.js can't be loaded, the list still goes to WhatsApp as before. */
  const loadRequests = () => new Promise((resolve) => {
    const el = document.createElement("script");
    el.src = "/catalogue/requests.js?v=1";
    el.onload = () => { REQUESTS = window.CatalogueRequests({
      $, esc, money, picture, action, plural, toast, lines, setQty, settings: () => S, product: (id) => byId.get(id), byPid: (pid) => PRODUCTS.find((p) => p.pid === pid),
      setNote(id, note) { const rows = lines(), row = rows.find((i) => i.id === id); if (row) { row.note = note; save(rows); } },
      clear() { save([]); refreshList(); },
      async reload() { const d = await loadStore(true); if (d.maintenance) throw new Error("maintenance"); useStore(d); drawn = null; render(); refreshList(); },
    }); resolve(); };
    el.onerror = resolve;
    document.head.append(el);
  });
  async function start() {
    const view = $("#view");
    try {
      const d = await loadStore();
      if (d.maintenance) { view.innerHTML = `<p class="status">${esc(d.message)}</p>`; return; }
      useStore(d);
      if (d.order_requests) await loadRequests();
      if (!S.seo.robots_index) document.head.insertAdjacentHTML("beforeend", '<meta name="robots" content="noindex">');
      const c = S.contact;
      $("#foot").innerHTML = PREMIUM ? `<div class="foot"><div><h2>Visit the shop</h2><p>${esc(c.address)}</p><p>${esc(c.hours)}</p></div>
        <div><h2>Talk to us</h2><a href="${tel()}">${esc(c.phone)}</a><a href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a></div>
        <div><h2>Information</h2><a href="/about.html">About us</a><a href="/contact.html">Contact</a><a href="/policies.html">Shipping and returns</a></div></div>` : `<span>${esc(S.general.store_name)}, ${esc(c.address)}</span><a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a><a href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a><a href="/">Main website</a>`;
      render(); refreshList();
    } catch (e) {
      view.innerHTML = `<div class="status">The catalogue could not be loaded.<br><button class="btn" type="button" onclick="location.reload()">Try again</button></div>`;
    } finally { view.removeAttribute("aria-busy"); }
  }
  start();
})();
