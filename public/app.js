// Sova Mart storefront – a small single-page app on top of the JSON API.
import { html, raw, mount, $, $$, money, date, dateTime, api, toast, formData, showError, debounce, store, save, textBlocks } from './lib.js';

const S = {
  boot: null,
  user: null,
  cart: store('sova_cart', []), // [{productId, qty, title, price, mrp, image, slug, stock}]
  wish: new Set(store('sova_wish', [])),
  recent: store('sova_recent', []),
  coupon: store('sova_coupon', ''),
};

const main = $('#main');
const ICON = {
  search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.2C1 8.2 3.3 4.5 7 4.5c2 0 3.6 1.1 5 2.8 1.4-1.7 3-2.8 5-2.8 3.7 0 6 3.7 4.5 7.3C19.5 16.4 12 21 12 21z"/></svg>',
  cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.5L21 8H6.2"/><circle cx="10" cy="20.5" r="1.4"/><circle cx="17" cy="20.5" r="1.4"/></svg>',
  menu: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  truck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  cash: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
  filter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 8v6l-4-2v-4z"/></svg>',
};
const icon = (n) => raw(ICON[n]);

// ---------------------------------------------------------------- state helpers
function persistCart() { save('sova_cart', S.cart); renderCartCount(); }
const cartCount = () => S.cart.reduce((n, l) => n + l.qty, 0);

function addToCart(p, qty = 1) {
  if (p.stock <= 0) { toast('Sorry, this item is out of stock', 'error'); return false; }
  const line = S.cart.find((l) => l.productId === p.id);
  const current = line ? line.qty : 0;
  const next = Math.min(current + qty, p.stock, 99);
  if (next === current) { toast(`Only ${p.stock} available`, 'error'); return false; }
  if (line) Object.assign(line, { qty: next, price: p.price, mrp: p.mrp, stock: p.stock });
  else S.cart.push({ productId: p.id, qty: next, title: p.title, price: p.price, mrp: p.mrp, image: p.image || (p.images || [])[0], slug: p.slug, stock: p.stock });
  persistCart();
  return true;
}

function setQty(productId, qty) {
  const line = S.cart.find((l) => l.productId === productId);
  if (!line) return;
  if (qty <= 0) S.cart = S.cart.filter((l) => l.productId !== productId);
  else line.qty = Math.min(qty, line.stock || 99, 99);
  persistCart();
}

async function toggleWish(id) {
  const on = !S.wish.has(id);
  if (on) S.wish.add(id); else S.wish.delete(id);
  save('sova_wish', [...S.wish]);
  $$(`[data-wish="${id}"]`).forEach((b) => b.classList.toggle('on', on));
  toast(on ? 'Added to your wishlist' : 'Removed from wishlist');
  if (S.user) {
    try {
      if (on) await api('/api/me/wishlist', { method: 'POST', body: { productId: id } });
      else await api(`/api/me/wishlist/${id}`, { method: 'DELETE' });
    } catch (e) { showError(e); }
  }
}

async function syncWishlist() {
  if (!S.user) return;
  try {
    if (S.wish.size) await api('/api/me/wishlist', { method: 'POST', body: { ids: [...S.wish] } });
    const { ids } = await api('/api/me/wishlist');
    S.wish = new Set(ids);
    save('sova_wish', ids);
  } catch { /* non-fatal */ }
}

function remember(p) {
  S.recent = [p.id, ...S.recent.filter((id) => id !== p.id)].slice(0, 12);
  save('sova_recent', S.recent);
}

// ---------------------------------------------------------------- navigation
function go(url, { replace = false, keepDrawers = false } = {}) {
  if (replace) history.replaceState({}, '', url); else history.pushState({}, '', url);
  route({ keepDrawers });
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/admin') || url.pathname.startsWith('/uploads/')) return;
  e.preventDefault();
  closeDrawers();
  if (url.pathname + url.search !== location.pathname + location.search) go(url.pathname + url.search + url.hash);
  else if (url.hash) document.getElementById(url.hash.slice(1))?.scrollIntoView();
});
window.addEventListener('popstate', route);

const ROUTES = [
  [/^\/$/, viewHome],
  [/^\/collections\/all$/, (m, alive) => viewListing({ title: 'All Toys & Gifts' }, alive)],
  [/^\/collections\/([^/]+)$/, (m, alive) => viewListing({ fixed: { category: m[1] } }, alive)],
  [/^\/brands$/, viewBrands],
  [/^\/brands\/([^/]+)$/, (m, alive) => viewListing({ fixed: { brand: m[1] } }, alive)],
  [/^\/ages\/([^/]+)$/, (m, alive) => viewListing({ fixed: { age: m[1] } }, alive)],
  [/^\/offers$/, (m, alive) => viewListing({ title: 'Offers & Deals', fixed: { offers: '1' }, defaultSort: 'discount' }, alive)],
  [/^\/collectibles$/, (m, alive) => viewListing({ title: "Collector's Corner", fixed: { collectible: '1' } }, alive)],
  [/^\/new-arrivals$/, (m, alive) => viewListing({ title: 'New Arrivals', defaultSort: 'new' }, alive)],
  [/^\/search$/, (m, alive) => viewListing({ search: true }, alive)],
  [/^\/products\/([^/]+)$/, viewProduct],
  [/^\/cart$/, viewCart],
  [/^\/checkout$/, viewCheckout],
  [/^\/order\/([^/]+)$/, (m, alive) => viewOrder(m, { fresh: true }, alive)],
  [/^\/track$/, viewTrack],
  [/^\/account$/, viewAccount],
  [/^\/account\/orders\/([^/]+)$/, (m, alive) => viewOrder(m, { fresh: false }, alive)],
  [/^\/wishlist$/, viewWishlist],
  [/^\/pages\/([^/]+)$/, viewPage],
  [/^\/contact$/, viewContact],
];

let routeToken = 0;
async function route(opts = {}) {
  const token = ++routeToken;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (opts.keepDrawers !== true) closeDrawers();
  highlightNav(path);
  for (const [re, view] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    try {
      await view(m, () => token === routeToken);
    } catch (e) {
      if (token !== routeToken) return;
      mount(main, html`<section class="container empty"><h1>${e.status === 404 ? 'Not found' : 'Something went wrong'}</h1><p>${e.message}</p><a class="btn" href="/">Back to home</a></section>`);
    }
    if (token === routeToken && !location.hash) window.scrollTo({ top: 0 });
    return;
  }
  setTitle('Page not found');
  mount(main, html`<section class="container empty"><h1>Page not found</h1><p>The page you are looking for does not exist.</p><a class="btn" href="/">Continue shopping</a></section>`);
}

function setTitle(t) { document.title = t ? `${t} | ${S.boot?.settings.store_name || 'Sova Mart'}` : `${S.boot?.settings.store_name || 'Sova Mart'} – Gifts & Toys Online`; }

// ---------------------------------------------------------------- layout
function renderShell() {
  const s = S.boot.settings;
  const cats = S.boot.categories.filter((c) => !c.parent_id);
  mount($('#announce'), s.announcement ? html`<div class="marquee"><span>${s.announcement}</span><span aria-hidden="true">${s.announcement}</span></div>` : '');
  mount($('#header'), html`
    <div class="header-inner container">
      <button class="icon-btn only-mobile" data-open="menu" aria-label="Open menu">${icon('menu')}</button>
      <nav class="mainnav" aria-label="Main">
        <div class="navitem has-mega">
          <a href="/collections/all" data-nav="/collections">Shop by Category</a>
          <div class="mega">
            <div><h4>Categories</h4>${cats.map((c) => html`<a href="/collections/${c.slug}">${c.name}</a>`)}<a class="more" href="/collections/all">View all →</a></div>
            <div><h4>Shop by Age</h4>${S.boot.ages.map((a) => html`<a href="/ages/${a.slug}">${a.name}</a>`)}<h4>Quick links</h4><a href="/new-arrivals">New Arrivals</a><a href="/offers">Offers</a></div>
          </div>
        </div>
        <div class="navitem has-mega">
          <a href="/brands" data-nav="/brands">Shop by Brand</a>
          <div class="mega mega-small"><div>${S.boot.brands.map((b) => html`<a href="/brands/${b.slug}">${b.name}</a>`)}<a class="more" href="/brands">All brands →</a></div></div>
        </div>
        <div class="navitem"><a href="/collectibles" data-nav="/collectibles">Collector's Corner</a></div>
        <div class="navitem"><a href="/offers" data-nav="/offers">Offers</a></div>
      </nav>
      <a class="logo" href="/" aria-label="${s.store_name} home"><span class="logo-mark">🦉</span><span><b>${s.store_name}</b><small>${s.tagline}</small></span></a>
      <div class="header-actions">
        <a class="hdr-link only-desktop" href="/wishlist">${icon('heart')}<span>Wishlist</span></a>
        <a class="hdr-link" href="/account" aria-label="My account">${icon('user')}<span class="only-desktop">${S.user ? S.user.name.split(' ')[0] : 'Sign in'}</span></a>
        <button class="hdr-link" data-open="search" aria-label="Search">${icon('search')}<span class="only-desktop">Search</span></button>
        <button class="hdr-link cart-link" data-open="cart" aria-label="Cart">${icon('cart')}<span class="badge" id="cart-count">0</span></button>
      </div>
    </div>`);
  mount($('#bottomnav'), html`
    <a href="/" data-nav="/">${icon('home')}<span>Home</span></a>
    <button data-open="search">${icon('search')}<span>Search</span></button>
    <button data-open="menu">${icon('grid')}<span>Categories</span></button>
    <a href="/account" data-nav="/account">${icon('user')}<span>Account</span></a>
    <button data-open="cart">${icon('cart')}<span>Cart</span><span class="badge" id="cart-count-m">0</span></button>`);
  const pages = (g) => S.boot.pages.filter((p) => p.footer_group === g);
  mount($('#footer'), html`
    <section class="trust container">
      ${[['truck', s.trust_1], ['shield', s.trust_2], ['cash', s.trust_3], ['undo', s.trust_4]].filter(([, t]) => t).map(([i, t]) => html`<div>${icon(i)}<span>${t}</span></div>`)}
    </section>
    <section class="newsletter">
      <div class="container newsletter-inner">
        <div><h3>Join the Sova Mart club</h3><p>New arrivals, offers and gift ideas – no spam.</p></div>
        <form id="newsletter-form" class="inline-form"><label class="sr-only" for="nl-email">Email</label>
          <input id="nl-email" name="email" type="email" required placeholder="Your email address" autocomplete="email"><button class="btn btn-accent">Subscribe</button></form>
      </div>
    </section>
    <div class="container footer-cols">
      <div><h4>Shop by Category</h4>${cats.map((c) => html`<a href="/collections/${c.slug}">${c.name}</a>`)}</div>
      <div><h4>Account</h4><a href="/account">My account</a><a href="/account#orders">Orders</a><a href="/track">Track order</a><a href="/wishlist">Wishlist</a><a href="/cart">Cart</a></div>
      <div><h4>Information</h4>${pages('information').map((p) => html`<a href="/pages/${p.slug}">${p.title}</a>`)}<a href="/contact">Contact us</a></div>
      <div><h4>Policies</h4>${pages('policies').map((p) => html`<a href="/pages/${p.slug}">${p.title}</a>`)}</div>
      <div><h4>Get in touch</h4><p>${s.address}</p>
        ${s.phone ? html`<a href="tel:${s.phone.replace(/\s/g, '')}">📞 ${s.phone}</a>` : ''}
        ${s.whatsapp ? html`<a href="https://wa.me/${s.whatsapp}" target="_blank" rel="noopener">💬 WhatsApp us</a>` : ''}
        ${s.email ? html`<a href="mailto:${s.email}">✉️ ${s.email}</a>` : ''}
        <div class="social">${['facebook', 'instagram', 'youtube'].filter((k) => s[k]).map((k) => html`<a href="${s[k]}" target="_blank" rel="noopener">${k[0].toUpperCase() + k.slice(1)}</a>`)}</div>
      </div>
    </div>
    <div class="copyright">© ${new Date().getFullYear()} ${s.store_name}. All rights reserved.</div>`);
  renderCartCount();
}

function renderCartCount() {
  const n = cartCount();
  for (const id of ['cart-count', 'cart-count-m']) { const el = document.getElementById(id); if (el) { el.textContent = n; el.hidden = n === 0; } }
}

function highlightNav(path) {
  $$('[data-nav]').forEach((a) => {
    const p = a.dataset.nav;
    a.classList.toggle('active', p === '/' ? path === '/' : path.startsWith(p));
  });
}

document.addEventListener('click', (e) => {
  const opener = e.target.closest('[data-open]');
  if (opener) { e.preventDefault(); openDrawer(opener.dataset.open); return; }
  if (e.target.closest('[data-close]') || e.target.classList.contains('drawer-backdrop')) closeDrawers();
  const wish = e.target.closest('[data-wish]');
  if (wish) { e.preventDefault(); toggleWish(Number(wish.dataset.wish)); }
  const add = e.target.closest('[data-add]');
  if (add) {
    e.preventDefault();
    const p = JSON.parse(add.dataset.add);
    if (addToCart(p)) { toast(`Added “${p.title}” to cart`, 'success'); openDrawer('cart'); }
  }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawers(); });
document.addEventListener('submit', async (e) => {
  if (e.target.id !== 'newsletter-form') return;
  e.preventDefault();
  try { await api('/api/newsletter', { method: 'POST', body: formData(e.target) }); e.target.reset(); toast('Thanks for subscribing! 🎉', 'success'); }
  catch (err) { showError(err, e.target); }
});

// ---------------------------------------------------------------- drawers (menu, search, cart, filters)
function closeDrawers() {
  const root = $('#drawer-root');
  if (root.firstChild) { root.innerHTML = ''; document.body.classList.remove('no-scroll'); }
}

function drawer(side, title, body, cls = '') {
  const root = $('#drawer-root');
  mount(root, html`<div class="drawer-backdrop"></div>
    <aside class="drawer drawer-${side} ${cls}" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="drawer-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Close">${icon('close')}</button></header>
      <div class="drawer-body">${body}</div>
    </aside>`);
  document.body.classList.add('no-scroll');
  return root.querySelector('.drawer');
}

function openDrawer(kind) {
  if (kind === 'menu') {
    const cats = S.boot.categories.filter((c) => !c.parent_id);
    drawer('left', 'Menu', html`<nav class="mobile-menu">
      <a href="/">Home</a>
      <details open><summary>Shop by Category</summary>${cats.map((c) => html`<a href="/collections/${c.slug}">${c.name}</a>`)}<a href="/collections/all">All products</a></details>
      <details><summary>Shop by Age</summary>${S.boot.ages.map((a) => html`<a href="/ages/${a.slug}">${a.name}</a>`)}</details>
      <details><summary>Shop by Brand</summary>${S.boot.brands.map((b) => html`<a href="/brands/${b.slug}">${b.name}</a>`)}</details>
      <a href="/collectibles">Collector's Corner</a><a href="/offers">Offers</a><a href="/new-arrivals">New Arrivals</a>
      <hr><a href="/account">${S.user ? 'My account' : 'Sign in / Create account'}</a><a href="/wishlist">My wishlist</a><a href="/track">Track order</a><a href="/contact">Contact us</a>
    </nav>`);
  } else if (kind === 'search') openSearch();
  else if (kind === 'cart') openCart();
}

function openSearch() {
  const d = drawer('top', 'Search', html`<form class="search-form" role="search" action="/search">
      <input name="q" type="search" placeholder="Search toys, brands, categories…" autocomplete="off" aria-label="Search" required>
      <button class="btn">Search</button></form><div class="suggest" id="suggest"></div>`, 'drawer-search');
  const input = $('input', d);
  input.focus();
  $('form', d).addEventListener('submit', (e) => { e.preventDefault(); go(`/search?q=${encodeURIComponent(input.value.trim())}`); });
  const box = $('#suggest', d);
  input.addEventListener('input', debounce(async () => {
    const q = input.value.trim();
    if (q.length < 2) { box.innerHTML = ''; return; }
    try {
      const r = await api(`/api/search/suggest?q=${encodeURIComponent(q)}`);
      if (input.value.trim() !== q) return;
      const none = !r.products.length && !r.categories.length && !r.brands.length;
      mount(box, none ? html`<p class="muted">No matches for “${q}”.</p>` : html`
        ${r.categories.length || r.brands.length ? html`<div class="chips">${r.categories.map((c) => html`<a class="chip" href="/collections/${c.slug}">${c.name}</a>`)}${r.brands.map((b) => html`<a class="chip" href="/brands/${b.slug}">${b.name}</a>`)}</div>` : ''}
        <ul class="suggest-list">${r.products.map((p) => html`<li><a href="/products/${p.slug}"><img src="${p.image || '/img/favicon.svg'}" alt="" loading="lazy"><span>${p.title}<small>${money(p.price)}${p.stock <= 0 ? ' · Sold out' : ''}</small></span></a></li>`)}</ul>
        <a class="more" href="/search?q=${encodeURIComponent(q)}">See all results for “${q}” →</a>`);
    } catch { /* ignore suggestion errors */ }
  }, 200));
}

function freeShippingBar(subtotal) {
  const min = Number(S.boot.settings.free_shipping_min) || 0;
  if (!min) return '';
  const pct = Math.min(100, Math.round((subtotal / min) * 100));
  return html`<div class="ship-bar"><p>${subtotal >= min ? '🎉 You have unlocked FREE delivery!' : html`Add <b>${money(min - subtotal)}</b> more for FREE delivery`}</p><div><span style="width:${pct}%"></span></div></div>`;
}

function openCart() {
  const render = () => {
    const subtotal = S.cart.reduce((s, l) => s + l.price * l.qty, 0);
    return S.cart.length === 0
      ? html`<div class="empty small"><p>Your cart is empty.</p><a class="btn" href="/collections/all">Start shopping</a></div>`
      : html`${freeShippingBar(subtotal)}<ul class="cart-lines">${S.cart.map(cartLine)}</ul>
        <div class="drawer-foot"><div class="row"><span>Subtotal</span><b>${money(subtotal)}</b></div><p class="muted small">Shipping and coupons are applied at checkout.</p>
        <a class="btn btn-block" href="/checkout">Checkout</a><a class="btn btn-ghost btn-block" href="/cart">View cart</a></div>`;
  };
  const d = drawer('right', `Your cart (${cartCount()})`, render());
  const body = $('.drawer-body', d);
  body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-qty]');
    if (!b) return;
    const id = Number(b.dataset.id);
    const line = S.cart.find((l) => l.productId === id);
    setQty(id, b.dataset.qty === 'remove' ? 0 : line.qty + Number(b.dataset.qty));
    mount(body, render());
    $('.drawer-head h2', d).textContent = `Your cart (${cartCount()})`;
  });
}

const cartLine = (l) => html`<li class="cart-line">
  <a href="/products/${l.slug}"><img src="${l.image || '/img/favicon.svg'}" alt="" loading="lazy"></a>
  <div><a class="title" href="/products/${l.slug}">${l.title}</a>
    <div class="price-row"><b>${money(l.price)}</b>${l.mrp > l.price ? html`<s>${money(l.mrp)}</s>` : ''}</div>
    <div class="qty small-qty"><button data-qty="-1" data-id="${l.productId}" aria-label="Decrease">−</button><span>${l.qty}</span><button data-qty="1" data-id="${l.productId}" aria-label="Increase">+</button></div>
  </div>
  <button class="link-btn" data-qty="remove" data-id="${l.productId}" aria-label="Remove ${l.title}">Remove</button></li>`;

// ---------------------------------------------------------------- product card
function cardData(p) { return JSON.stringify({ id: p.id, title: p.title, price: p.price, mrp: p.mrp, image: p.image, slug: p.slug, stock: p.stock }); }

function productCard(p) {
  const off = p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;
  const isNew = Date.now() - p.created_at < 14 * 86400e3;
  return html`<article class="card">
    <a class="card-media" href="/products/${p.slug}">
      <img src="${p.image || '/img/favicon.svg'}" alt="${p.title}" loading="lazy">
      ${p.image2 ? html`<img class="alt" src="${p.image2}" alt="" loading="lazy">` : ''}
      <span class="badges">${p.stock <= 0 ? html`<span class="tag tag-grey">Sold out</span>` : ''}${off ? html`<span class="tag tag-sale">-${off}%</span>` : ''}${isNew && p.stock > 0 ? html`<span class="tag tag-new">New</span>` : ''}</span>
    </a>
    <button class="wish ${S.wish.has(p.id) ? 'on' : ''}" data-wish="${p.id}" aria-label="Add ${p.title} to wishlist">${icon('heart')}</button>
    <div class="card-body">
      ${p.brand_name ? html`<span class="brand">${p.brand_name}</span>` : ''}
      <a class="title" href="/products/${p.slug}">${p.title}</a>
      <div class="price-row"><b>${money(p.price)}</b>${off ? html`<s>${money(p.mrp)}</s>` : ''}</div>
      ${p.stock > 0 ? html`<button class="btn btn-sm btn-block" data-add="${cardData(p)}">Add to cart</button>` : html`<a class="btn btn-sm btn-block btn-ghost" href="/products/${p.slug}">Notify me</a>`}
    </div>
  </article>`;
}

const carousel = (title, items, link) => items.length ? html`<section class="section container">
  <div class="section-head"><h2>${title}</h2>${link ? html`<a href="${link}">View all →</a>` : ''}</div>
  <div class="carousel">${items.map(productCard)}</div></section>` : '';

// ---------------------------------------------------------------- views
async function viewHome(_m, alive) {
  setTitle('');
  const h = await api('/api/home');
  if (!alive()) return;
  const cats = S.boot.categories.filter((c) => !c.parent_id);
  mount(main, html`
    ${h.banners.length ? html`<section class="hero" aria-roledescription="carousel">
      <div class="slides">${h.banners.map((b, i) => html`<div class="slide ${i === 0 ? 'active' : ''}" style="background-image:url('${b.image}')">
        <div class="slide-card"><h2>${b.title}</h2>${b.subtitle ? html`<p>${b.subtitle}</p>` : ''}<a class="btn btn-dark" href="${b.link}">${b.button_text}</a></div></div>`)}</div>
      ${h.banners.length > 1 ? html`<button class="hero-nav prev" aria-label="Previous slide">‹</button><button class="hero-nav next" aria-label="Next slide">›</button>
      <div class="dots">${h.banners.map((_, i) => html`<button class="${i === 0 ? 'active' : ''}" data-slide="${i}" aria-label="Slide ${i + 1}"></button>`)}</div>` : ''}
    </section>` : ''}
    <section class="section container"><div class="section-head center"><h2>Shop by Age</h2></div>
      <div class="ages">${S.boot.ages.map((a) => html`<a class="age" href="/ages/${a.slug}" style="--c:${a.color}"><span class="age-num">${a.name.replace(/ Years?/, '')}</span><span>Years</span></a>`)}</div></section>
    <section class="section container"><div class="section-head center"><h2>Shop by Category</h2></div>
      <div class="cats">${cats.map((c) => html`<a class="cat" href="/collections/${c.slug}"><span class="cat-img"><img src="${c.image || '/img/favicon.svg'}" alt="" loading="lazy"></span><span>${c.name}</span></a>`)}</div></section>
    ${carousel('New Arrivals', h.newArrivals, '/new-arrivals')}
    <section class="section container"><div class="section-head center"><h2>Shop by Budget</h2></div>
      <div class="budget">${[['Under ₹499', '', '499'], ['₹500 – ₹999', '500', '999'], ['₹1,000 – ₹1,999', '1000', '1999'], ['₹2,000 & above', '2000', '']]
        .map(([label, min, max], i) => html`<a class="budget-${i}" href="/collections/all?${new URLSearchParams({ ...(min ? { min } : {}), ...(max ? { max } : {}) })}">${label}</a>`)}</div></section>
    ${carousel('Top Offers', h.offers, '/offers')}
    ${carousel('Best Sellers', h.bestSellers, '/collections/all?sort=best')}
    ${h.collectibles.length ? html`<section class="section collector"><div class="container"><div class="section-head"><h2>Collector's Corner</h2><a href="/collectibles">Explore →</a></div>
      <div class="carousel">${h.collectibles.map(productCard)}</div></div></section>` : ''}
    <section class="section container"><div class="section-head center"><h2>Shop by Brand</h2></div>
      <div class="brands">${S.boot.brands.map((b) => html`<a href="/brands/${b.slug}">${b.image ? html`<img src="${b.image}" alt="${b.name}">` : b.name}</a>`)}</div></section>
    ${h.testimonials.length ? html`<section class="section container"><div class="section-head center"><h2>Loved by kids, trusted by parents</h2></div>
      <div class="testimonials">${h.testimonials.map((t) => html`<figure><div class="stars" aria-label="${t.rating} out of 5">${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)}</div><blockquote>“${t.text}”</blockquote><figcaption>${t.name}${t.place ? `, ${t.place}` : ''}</figcaption></figure>`)}</div></section>` : ''}
  `);
  startHero();
}

let heroTimer;
function startHero() {
  clearInterval(heroTimer);
  const hero = $('.hero');
  if (!hero) return;
  const slides = $$('.slide', hero);
  const dots = $$('.dots button', hero);
  let i = 0;
  const show = (n) => {
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle('active', k === i));
    dots.forEach((d, k) => d.classList.toggle('active', k === i));
  };
  hero.addEventListener('click', (e) => {
    if (e.target.closest('.prev')) show(i - 1);
    else if (e.target.closest('.next')) show(i + 1);
    else if (e.target.dataset.slide) show(Number(e.target.dataset.slide));
    else return;
    clearInterval(heroTimer);
  });
  if (slides.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) heroTimer = setInterval(() => { if (document.contains(hero)) show(i + 1); else clearInterval(heroTimer); }, 5000);
}

const SORT_LABELS = [['featured', 'Featured'], ['best', 'Best selling'], ['new', 'Newest first'], ['discount', 'Biggest discount'], ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'], ['az', 'Alphabetically, A–Z'], ['za', 'Alphabetically, Z–A'], ['old', 'Date, old to new']];

async function viewListing({ title, fixed = {}, defaultSort = 'featured', search = false }, alive) {
  const qs = new URLSearchParams(location.search);
  const params = new URLSearchParams({ sort: defaultSort, limit: '24', ...Object.fromEntries(qs), ...fixed });
  if (search && !params.get('q')) {
    setTitle('Search');
    mount(main, html`<section class="container empty"><h1>Search</h1><form class="search-form big" action="/search"><input name="q" type="search" required placeholder="What are you looking for?"><button class="btn">Search</button></form></section>`);
    $('form', main).addEventListener('submit', (e) => { e.preventDefault(); go(`/search?q=${encodeURIComponent(e.target.q.value.trim())}`); });
    return;
  }
  const apiParams = new URLSearchParams(params);
  for (const k of ['min', 'max']) if (apiParams.get(k) === '') apiParams.delete(k);
  const r = await api(`/api/products?${apiParams}`);
  if (!alive()) return;
  let heading = title;
  let crumbs = [['/', 'Home']];
  if (fixed.category) {
    const c = S.boot.categories.find((x) => x.slug === fixed.category);
    if (!c) throw Object.assign(new Error('This category does not exist'), { status: 404 });
    heading = c.name; crumbs.push(['/collections/all', 'Shop']);
  } else if (fixed.brand) {
    const b = S.boot.brands.find((x) => x.slug === fixed.brand);
    if (!b) throw Object.assign(new Error('This brand does not exist'), { status: 404 });
    heading = b.name; crumbs.push(['/brands', 'Brands']);
  } else if (fixed.age) {
    const a = S.boot.ages.find((x) => x.slug === fixed.age);
    if (!a) throw Object.assign(new Error('This age group does not exist'), { status: 404 });
    heading = `Toys for ${a.name}`;
  } else if (search) heading = `Search results for “${params.get('q')}”`;
  setTitle(heading);
  const f = r.facets;
  const selected = (key, val) => (params.get(key) || '').split(',').includes(val);
  const facetGroup = (label, key, rows) => (rows.length && !fixed[key]) ? html`<details class="facet" open><summary>${label}</summary>
    ${rows.map((x) => html`<label class="check"><input type="checkbox" name="${key}" value="${x.slug}" ${selected(key, x.slug) ? 'checked' : ''}><span>${x.name}</span><small>${x.count}</small></label>`)}</details>` : '';
  const active = [];
  for (const key of ['category', 'brand', 'age']) {
    if (fixed[key]) continue;
    for (const v of (params.get(key) || '').split(',').filter(Boolean)) {
      const src = key === 'category' ? S.boot.categories : key === 'brand' ? S.boot.brands : S.boot.ages;
      active.push([key, v, src.find((x) => x.slug === v)?.name || v]);
    }
  }
  if (params.get('min') || params.get('max')) active.push(['price', '', `₹${params.get('min') || 0} – ${params.get('max') ? '₹' + params.get('max') : 'any'}`]);
  if (params.get('avail') === '1') active.push(['avail', '', 'In stock']);
  const filtersHtml = html`<form class="filters" id="filters">
    ${active.length ? html`<div class="refined"><div class="row"><b>Refined by</b><button type="button" class="link-btn" data-clear>Clear all</button></div>
      <div class="chips">${active.map(([k, v, label]) => html`<button type="button" class="chip chip-x" data-remove="${k}" data-value="${v}">${label} ✕</button>`)}</div></div>` : ''}
    <details class="facet" open><summary>Availability</summary><label class="check"><input type="checkbox" name="avail" value="1" ${params.get('avail') === '1' ? 'checked' : ''}><span>In stock only</span><small>${f.inStock}</small></label></details>
    ${facetGroup('Category', 'category', f.categories)}
    ${facetGroup('Age group', 'age', f.ages)}
    ${facetGroup('Brand', 'brand', f.brands)}
    <details class="facet" open><summary>Price (₹)</summary>
      <div class="price-inputs"><input type="number" name="min" min="0" placeholder="${Math.floor((f.price.min || 0) / 100)}" value="${params.get('min') || ''}" aria-label="Minimum price">
      <span>to</span><input type="number" name="max" min="0" placeholder="${Math.ceil((f.price.max || 0) / 100)}" value="${params.get('max') || ''}" aria-label="Maximum price"><button class="btn btn-sm">Go</button></div></details>
  </form>`;
  mount(main, html`<section class="container listing">
    <nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([u, t]) => html`<a href="${u}">${t}</a><span>›</span>`)}<span>${heading}</span></nav>
    <div class="listing-head"><h1>${heading}</h1><span class="muted">${r.total} product${r.total === 1 ? '' : 's'}</span></div>
    <div class="listing-grid">
      <aside class="sidebar only-desktop">${filtersHtml}</aside>
      <div>
        <div class="toolbar">
          <button class="btn btn-ghost btn-sm only-mobile" id="open-filters">${icon('filter')} Filters${active.length ? ` (${active.length})` : ''}</button>
          <label class="sort">Sort by <select id="sort">${SORT_LABELS.map(([v, l]) => html`<option value="${v}" ${params.get('sort') === v ? 'selected' : ''}>${l}</option>`)}</select></label>
        </div>
        ${r.items.length ? html`<div class="grid">${r.items.map(productCard)}</div>` : html`<div class="empty small"><p>No products match these filters.</p><button class="btn" data-clear>Clear filters</button></div>`}
        ${r.pages > 1 ? html`<nav class="pager" aria-label="Pages">${Array.from({ length: r.pages }, (_, i) => i + 1).map((n) => html`<button class="${n === r.page ? 'active' : ''}" data-page="${n}" ${n === r.page ? 'aria-current="page"' : ''}>${n}</button>`)}</nav>` : ''}
      </div>
    </div></section>`);

  const update = (mutate) => {
    const next = new URLSearchParams(location.search);
    mutate(next);
    for (const k of Object.keys(fixed)) next.delete(k);
    next.delete('limit');
    if (next.get('sort') === defaultSort) next.delete('sort');
    for (const [k, v] of [...next]) if (v === '') next.delete(k);
    const s = next.toString();
    go(location.pathname + (s ? `?${s}` : ''), { keepDrawers: true });
  };
  const readForm = (form) => update((n) => {
    for (const k of ['category', 'brand', 'age', 'avail', 'min', 'max', 'page']) n.delete(k);
    const d = formData(form);
    for (const k of ['category', 'brand', 'age']) {
      const vals = $$(`input[name="${k}"]:checked`, form).map((i) => i.value);
      if (vals.length) n.set(k, vals.join(','));
    }
    if (d.avail) n.set('avail', '1');
    if (d.min) n.set('min', d.min);
    if (d.max) n.set('max', d.max);
  });
  const wire = (root) => {
    const form = $('#filters', root);
    if (!form) return;
    form.addEventListener('change', (e) => { if (e.target.type === 'checkbox') readForm(form); });
    form.addEventListener('submit', (e) => { e.preventDefault(); readForm(form); });
  };
  wire(main);
  $('#sort', main).addEventListener('change', (e) => update((n) => { n.set('sort', e.target.value); n.delete('page'); }));
  main.addEventListener('click', (e) => {
    const pg = e.target.closest('[data-page]');
    if (pg) update((n) => n.set('page', pg.dataset.page));
  });
  const clearHandler = (e) => {
    if (e.target.closest('[data-clear]')) update((n) => { for (const k of ['category', 'brand', 'age', 'avail', 'min', 'max', 'page']) n.delete(k); });
    const rm = e.target.closest('[data-remove]');
    if (rm) update((n) => {
      const k = rm.dataset.remove;
      if (k === 'price') { n.delete('min'); n.delete('max'); }
      else if (k === 'avail') n.delete('avail');
      else { const rest = (n.get(k) || '').split(',').filter((v) => v && v !== rm.dataset.value); if (rest.length) n.set(k, rest.join(',')); else n.delete(k); }
      n.delete('page');
    });
  };
  main.addEventListener('click', clearHandler);
  $('#open-filters', main)?.addEventListener('click', () => {
    const d = drawer('left', 'Filters', filtersHtml);
    wire(d);
    d.addEventListener('click', clearHandler);
  });
}

async function viewBrands(_m, alive) {
  setTitle('Brands');
  if (!alive()) return;
  mount(main, html`<section class="container"><nav class="crumbs"><a href="/">Home</a><span>›</span><span>Brands</span></nav><h1>Shop by Brand</h1>
    <div class="brands big">${S.boot.brands.map((b) => html`<a href="/brands/${b.slug}">${b.image ? html`<img src="${b.image}" alt="">` : ''}<span>${b.name}</span></a>`)}</div></section>`);
}

async function viewProduct(m, alive) {
  const p = await api(`/api/products/${encodeURIComponent(m[1])}`);
  if (!alive()) return;
  remember(p);
  setTitle(p.title);
  const off = p.mrp > p.price ? Math.round(((p.mrp - p.price) / p.mrp) * 100) : 0;
  const imgs = p.images.length ? p.images : ['/img/favicon.svg'];
  const recentIds = S.recent.filter((id) => id !== p.id).slice(0, 8);
  const s = S.boot.settings;
  mount(main, html`<section class="container product">
    <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a><span>›</span>${p.category_slug ? html`<a href="/collections/${p.category_slug}">${p.category_name}</a><span>›</span>` : ''}<span>${p.title}</span></nav>
    <div class="product-grid">
      <div class="gallery">
        <div class="thumbs">${imgs.map((u, i) => html`<button class="${i === 0 ? 'active' : ''}" data-img="${u}" aria-label="Image ${i + 1}"><img src="${u}" alt=""></button>`)}</div>
        <div class="main-img"><img id="main-img" src="${imgs[0]}" alt="${p.title}">
          <span class="badges">${off ? html`<span class="tag tag-sale">Sale -${off}%</span>` : ''}${p.stock <= 0 ? html`<span class="tag tag-grey">Sold out</span>` : ''}</span></div>
      </div>
      <div class="info">
        ${p.brand_name ? html`<a class="brand" href="/brands/${p.brand_slug}">${p.brand_name}</a>` : ''}
        <h1>${p.title}</h1>
        <div class="price-row big"><b>${money(p.price)}</b>${off ? html`<s>${money(p.mrp)}</s><span class="save">You save ${money(p.mrp - p.price)} (${off}%)</span>` : ''}</div>
        <p class="muted small">Inclusive of all taxes</p>
        <dl class="facts">
          <dt>Availability</dt><dd class="${p.stock > 0 ? 'ok' : 'bad'}">${p.stock > 0 ? (p.stock <= 5 ? `Only ${p.stock} left – order soon` : 'In stock') : 'Out of stock'}</dd>
          ${p.sku ? html`<dt>SKU</dt><dd>${p.sku}</dd>` : ''}
          ${p.ages.length ? html`<dt>Age</dt><dd>${p.ages.map((a) => html`<a class="chip" href="/ages/${a.slug}">${a.name}</a>`)}</dd>` : ''}
        </dl>
        ${p.stock > 0 ? html`
          <div class="buy">
            <div class="qty"><button type="button" data-step="-1" aria-label="Decrease quantity">−</button><input id="qty" type="number" min="1" max="${Math.min(p.stock, 99)}" value="1" aria-label="Quantity"><button type="button" data-step="1" aria-label="Increase quantity">+</button></div>
            <p class="subtotal">Subtotal: <b id="subtotal">${money(p.price)}</b></p>
          </div>
          <div class="buy-actions"><button class="btn btn-lg" id="add">Add to cart</button><button class="btn btn-lg btn-accent" id="buy">Buy it now</button>
            <button class="icon-btn wish-lg ${S.wish.has(p.id) ? 'on' : ''}" data-wish="${p.id}" aria-label="Add to wishlist">${icon('heart')}</button></div>`
        : html`<form class="notify" id="notify"><p><b>Sold out.</b> Leave your email and we will tell you as soon as it is back in stock.</p>
            <div class="inline-form"><input name="email" type="email" required placeholder="Your email" value="${S.user?.email || ''}"><button class="btn">Notify me</button></div>
            <button type="button" class="link-btn" data-wish="${p.id}">♡ Save to wishlist</button></form>`}
        <ul class="perks"><li>${icon('undo')} Easy returns</li><li>${icon('shield')} Genuine products</li>${s.cod_enabled === '1' ? html`<li>${icon('cash')} COD available</li>` : ''}<li>${icon('truck')} Free delivery above ${money(Number(s.free_shipping_min))}</li></ul>
        <a class="share" href="https://wa.me/?text=${encodeURIComponent(`${p.title} – ${location.href}`)}" target="_blank" rel="noopener">Share on WhatsApp</a>
      </div>
    </div>
    <div class="tabs" role="tablist">
      <button role="tab" aria-selected="true" data-tab="desc">Description</button>
      <button role="tab" aria-selected="false" data-tab="ship">Shipping & Returns</button>
    </div>
    <div class="tab-panel" id="tab-desc">${textBlocks(p.description)}</div>
    <div class="tab-panel" id="tab-ship" hidden><p class="muted">Loading…</p></div>
  </section>
  ${carousel('Related products', p.related)}
  <div id="recent"></div>`);

  const qtyInput = $('#qty');
  const syncSubtotal = () => {
    const q = Math.max(1, Math.min(Number(qtyInput.value) || 1, p.stock, 99));
    qtyInput.value = q;
    $('#subtotal').textContent = money(p.price * q);
    return q;
  };
  if (qtyInput) {
    qtyInput.addEventListener('change', syncSubtotal);
    $$('[data-step]').forEach((b) => b.addEventListener('click', () => { qtyInput.value = Number(qtyInput.value) + Number(b.dataset.step); syncSubtotal(); }));
    const item = { id: p.id, title: p.title, price: p.price, mrp: p.mrp, image: imgs[0], slug: p.slug, stock: p.stock };
    $('#add').addEventListener('click', () => { if (addToCart(item, syncSubtotal())) { toast('Added to cart', 'success'); openDrawer('cart'); } });
    $('#buy').addEventListener('click', () => {
      const line = S.cart.find((l) => l.productId === p.id);
      if (!line) addToCart(item, syncSubtotal());
      go('/checkout');
    });
  }
  $('#notify')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/stock-alerts', { method: 'POST', body: { productId: p.id, email: e.target.email.value } }); mount(e.target, html`<p class="ok">✓ We will email you when it is back in stock.</p>`); }
    catch (err) { showError(err, e.target); }
  });
  $$('.thumbs button').forEach((b) => b.addEventListener('click', () => {
    $('#main-img').src = b.dataset.img;
    $$('.thumbs button').forEach((x) => x.classList.toggle('active', x === b));
  }));
  let shipLoaded = false;
  $$('[data-tab]').forEach((t) => t.addEventListener('click', async () => {
    $$('[data-tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
    $('#tab-desc').hidden = t.dataset.tab !== 'desc';
    $('#tab-ship').hidden = t.dataset.tab !== 'ship';
    if (t.dataset.tab === 'ship' && !shipLoaded) {
      shipLoaded = true;
      const [ship, ret] = await Promise.all(['shipping-policy', 'returns-refunds'].map((sl) => api(`/api/pages/${sl}`).catch(() => null)));
      mount($('#tab-ship'), html`${ship ? html`<h3>${ship.title}</h3>${textBlocks(ship.body)}` : ''}${ret ? html`<h3>${ret.title}</h3>${textBlocks(ret.body)}` : ''}`);
    }
  }));
  if (recentIds.length) {
    const r = await api(`/api/products?ids=${recentIds.join(',')}&limit=8`).catch(() => null);
    if (r && alive()) {
      const ordered = recentIds.map((id) => r.items.find((x) => x.id === id)).filter(Boolean);
      mount($('#recent'), carousel('Recently viewed', ordered));
    }
  }
}

async function refreshQuote() {
  const items = S.cart.map((l) => ({ productId: l.productId, qty: l.qty }));
  const q = await api('/api/cart/quote', { method: 'POST', body: { items, coupon: S.coupon } });
  // Sync local cart with authoritative server data.
  S.cart = S.cart.filter((l) => q.lines.some((x) => x.productId === l.productId)).map((l) => {
    const x = q.lines.find((y) => y.productId === l.productId);
    return { ...l, qty: x.qty, price: x.price, mrp: x.mrp, stock: x.stock, title: x.title, image: x.image, slug: x.slug };
  });
  persistCart();
  if (q.couponError) { toast(q.couponError, 'error'); S.coupon = ''; save('sova_coupon', ''); }
  return q;
}

function totalsBox(q) {
  return html`<dl class="totals">
    <dt>Subtotal</dt><dd>${money(q.subtotal)}</dd>
    ${q.discount ? html`<dt>Coupon ${q.coupon.code}</dt><dd class="ok">− ${money(q.discount)}</dd>` : ''}
    <dt>Delivery</dt><dd>${q.shipping ? money(q.shipping) : html`<span class="ok">FREE</span>`}</dd>
    <dt class="grand">Total</dt><dd class="grand">${money(q.total)}</dd>
  </dl>${q.savings ? html`<p class="ok small">You save ${money(q.savings)} on this order 🎉</p>` : ''}`;
}

function couponForm(q) {
  return html`<form class="coupon" id="coupon-form">
    ${q.coupon ? html`<p class="ok">✓ <b>${q.coupon.code}</b> applied ${q.coupon.description ? `– ${q.coupon.description}` : ''} <button type="button" class="link-btn" id="remove-coupon">Remove</button></p>`
      : html`<label for="coupon">Have a coupon?</label><div class="inline-form"><input id="coupon" name="coupon" placeholder="Enter code" autocomplete="off" style="text-transform:uppercase"><button class="btn btn-ghost">Apply</button></div>`}
  </form>`;
}

function wireCoupon(rerender) {
  $('#coupon-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = e.target.coupon.value.trim();
    if (!code) return;
    S.coupon = code; save('sova_coupon', code);
    const q = await refreshQuote();
    if (q.coupon) toast(`Coupon ${q.coupon.code} applied`, 'success');
    rerender();
  });
  $('#remove-coupon')?.addEventListener('click', () => { S.coupon = ''; save('sova_coupon', ''); rerender(); });
}

async function viewCart(_m, alive) {
  setTitle('Your cart');
  const render = async () => {
    const q = await refreshQuote();
    if (!alive()) return;
    if (!q.lines.length) {
      mount(main, html`<section class="container empty"><h1>Your cart is empty</h1><p>Looks like you have not added anything yet.</p><a class="btn" href="/collections/all">Continue shopping</a></section>`);
      return;
    }
    mount(main, html`<section class="container cart-page"><h1>Your cart</h1>
      ${q.issues.length ? html`<div class="alert">${q.issues.map((i) => html`<p>${i.message}</p>`)}</div>` : ''}
      <div class="cart-grid">
        <div><table class="cart-table"><thead><tr><th>Product</th><th>Price</th><th>Quantity</th><th>Total</th></tr></thead><tbody>
        ${q.lines.map((l) => html`<tr>
          <td><a class="cart-prod" href="/products/${l.slug}"><img src="${l.image || '/img/favicon.svg'}" alt=""><span>${l.title}</span></a></td>
          <td data-label="Price">${money(l.price)}${l.mrp > l.price ? html`<br><s class="muted">${money(l.mrp)}</s>` : ''}</td>
          <td data-label="Quantity"><div class="qty small-qty"><button data-q="-1" data-id="${l.productId}" aria-label="Decrease">−</button><span>${l.qty}</span><button data-q="1" data-id="${l.productId}" aria-label="Increase">+</button></div>
            <button class="link-btn" data-q="remove" data-id="${l.productId}">Remove</button></td>
          <td data-label="Total"><b>${money(l.lineTotal)}</b></td></tr>`)}
        </tbody></table><a href="/collections/all">← Continue shopping</a></div>
        <aside class="summary">${freeShippingBar(q.subtotal - q.discount)}${couponForm(q)}${totalsBox(q)}<a class="btn btn-lg btn-block" href="/checkout">Proceed to checkout</a></aside>
      </div></section>`);
    wireCoupon(render);
    $('.cart-table').addEventListener('click', (e) => {
      const b = e.target.closest('[data-q]');
      if (!b) return;
      const id = Number(b.dataset.id);
      const line = S.cart.find((l) => l.productId === id);
      setQty(id, b.dataset.q === 'remove' ? 0 : line.qty + Number(b.dataset.q));
      render();
    });
  };
  await render();
}

const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'];

async function viewCheckout(_m, alive) {
  setTitle('Checkout');
  const s = S.boot.settings;
  const addresses = S.user ? await api('/api/me/addresses').catch(() => []) : [];
  const draft = store('sova_checkout', {});
  const def = addresses[0] || {};
  const v = (k, fallback = '') => draft[k] ?? def[k] ?? fallback;
  const render = async () => {
    const q = await refreshQuote();
    if (!alive()) return;
    if (!q.lines.length) { go('/cart', { replace: true }); return; }
    mount(main, html`<section class="container checkout"><h1>Checkout</h1>
      ${q.issues.length ? html`<div class="alert">${q.issues.map((i) => html`<p>${i.message}</p>`)}</div>` : ''}
      <div class="cart-grid">
        <form id="checkout-form" class="card-box" novalidate>
          ${!S.user ? html`<p class="muted">Have an account? <a href="/account?next=/checkout">Sign in</a> for faster checkout. You can also check out as a guest.</p>` : ''}
          <h2>Contact</h2>
          <div class="fields two">
            <label>Full name<input name="name" required minlength="2" maxlength="80" autocomplete="name" value="${v('name', S.user?.name || '')}"></label>
            <label>Mobile number<input name="phone" required inputmode="tel" autocomplete="tel" placeholder="10-digit mobile" value="${v('phone', S.user?.phone || '')}"></label>
            <label class="span2">Email<input name="email" type="email" required autocomplete="email" value="${v('email', S.user?.email || '')}"></label>
          </div>
          <h2>Delivery address</h2>
          ${addresses.length > 1 ? html`<label>Saved addresses<select id="saved-address">${addresses.map((a, i) => html`<option value="${i}">${a.name} – ${a.line1}, ${a.city} ${a.pincode}</option>`)}</select></label>` : ''}
          <div class="fields two">
            <label class="span2">Address (house no., street, area)<input name="line1" required minlength="5" maxlength="200" autocomplete="address-line1" value="${v('line1')}"></label>
            <label class="span2">Landmark (optional)<input name="line2" maxlength="200" autocomplete="address-line2" value="${v('line2')}"></label>
            <label>City / Town<input name="city" required autocomplete="address-level2" value="${v('city', 'Dhupguri')}"></label>
            <label>PIN code<input name="pincode" required inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6" autocomplete="postal-code" value="${v('pincode')}"></label>
            <label class="span2">State<select name="state" required autocomplete="address-level1">${STATES.map((st) => html`<option ${v('state', 'West Bengal') === st ? 'selected' : ''}>${st}</option>`)}</select></label>
          </div>
          ${S.user ? html`<label class="check"><input type="checkbox" name="saveAddress" checked><span>Save this address to my account</span></label>` : ''}
          <h2>Payment</h2>
          <div class="pay-options">
            ${s.cod_enabled === '1' ? html`<label class="pay"><input type="radio" name="paymentMethod" value="cod" checked><span><b>Cash on Delivery</b><small>Pay in cash or UPI when your order arrives</small></span></label>` : ''}
            ${s.upi_enabled === '1' ? html`<label class="pay"><input type="radio" name="paymentMethod" value="upi" ${s.cod_enabled !== '1' ? 'checked' : ''}><span><b>UPI (pay now)</b><small>Pay to ${s.upi_id} after placing the order – we dispatch once payment is confirmed</small></span></label>` : ''}
          </div>
          <label>Order notes (optional)<textarea name="notes" maxlength="500" rows="2" placeholder="Gift wrap, delivery instructions…">${v('notes')}</textarea></label>
          <button class="btn btn-lg btn-block" id="place">Place order · ${money(q.total)}</button>
          <p class="muted small">By placing your order you agree to our <a href="/pages/terms-of-service">Terms</a> and <a href="/pages/returns-refunds">Returns policy</a>.</p>
        </form>
        <aside class="summary"><h2>Order summary</h2>
          <ul class="mini-lines">${q.lines.map((l) => html`<li><span class="mini-img"><img src="${l.image || '/img/favicon.svg'}" alt=""><i>${l.qty}</i></span><span>${l.title}</span><b>${money(l.lineTotal)}</b></li>`)}</ul>
          ${couponForm(q)}${totalsBox(q)}</aside>
      </div></section>`);
    wireCoupon(render);
    const form = $('#checkout-form');
    form.addEventListener('input', () => { const d = formData(form); delete d.saveAddress; save('sova_checkout', d); });
    $('#saved-address')?.addEventListener('change', (e) => {
      const a = addresses[Number(e.target.value)];
      for (const k of ['name', 'phone', 'line1', 'line2', 'city', 'pincode', 'state']) if (form[k]) form[k].value = a[k];
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.reportValidity()) return;
      const d = formData(form);
      const btn = $('#place');
      btn.disabled = true; btn.textContent = 'Placing order…';
      try {
        const r = await api('/api/checkout', { method: 'POST', body: {
          items: S.cart.map((l) => ({ productId: l.productId, qty: l.qty })), coupon: S.coupon,
          customer: { name: d.name, email: d.email, phone: d.phone, line1: d.line1, line2: d.line2, city: d.city, state: d.state, pincode: d.pincode },
          paymentMethod: d.paymentMethod, notes: d.notes, saveAddress: !!d.saveAddress,
        } });
        S.cart = []; persistCart(); S.coupon = ''; save('sova_coupon', '');
        save('sova_checkout', {});
        sessionStorage.setItem(`order:${r.orderNo}`, r.phone);
        go(`/order/${r.orderNo}`, { replace: true });
      } catch (err) {
        btn.disabled = false; btn.textContent = `Place order · ${money(q.total)}`;
        showError(err, form);
        if (err.status === 409) render();
      }
    });
  };
  await render();
}

const STATUS_STEPS = ['pending', 'confirmed', 'packed', 'shipped', 'delivered'];
const STATUS_LABEL = { pending: 'Order placed', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' };

function orderDetail(o, phoneNo) {
  const idx = STATUS_STEPS.indexOf(o.status);
  const invoice = `/api/orders/${o.order_no}/invoice.pdf${phoneNo ? `?phone=${encodeURIComponent(phoneNo)}` : ''}`;
  const s = S.boot.settings;
  return html`<div class="order-box">
    <div class="order-meta"><div><span class="muted">Order</span><b>${o.order_no}</b></div><div><span class="muted">Placed on</span><b>${date(o.created_at)}</b></div>
      <div><span class="muted">Total</span><b>${money(o.total)}</b></div><div><span class="muted">Payment</span><b>${o.payment_method === 'cod' ? 'Cash on Delivery' : 'UPI'} · ${o.payment_status}</b></div></div>
    ${['cancelled', 'returned'].includes(o.status) ? html`<p class="alert">This order was ${o.status}.</p>` : html`<ol class="steps">${STATUS_STEPS.map((st, i) => html`<li class="${i <= idx ? 'done' : ''}">${STATUS_LABEL[st]}</li>`)}</ol>`}
    ${o.payment_method === 'upi' && o.payment_status === 'pending' && !['cancelled', 'returned'].includes(o.status) ? html`<div class="upi-box"><b>Complete your UPI payment</b>
      <p>Pay <b>${money(o.total)}</b> to UPI ID <b>${s.upi_id}</b> and mention order <b>${o.order_no}</b>. ${s.whatsapp ? html`Then share the payment screenshot on <a href="https://wa.me/${s.whatsapp}?text=${encodeURIComponent(`Payment for order ${o.order_no}`)}" target="_blank" rel="noopener">WhatsApp</a>.` : ''}</p>
      <a class="btn btn-sm" href="upi://pay?pa=${encodeURIComponent(s.upi_id)}&pn=${encodeURIComponent(s.store_name)}&am=${(o.total / 100).toFixed(2)}&tn=${encodeURIComponent(o.order_no)}&cu=INR">Open UPI app</a></div>` : ''}
    <table class="cart-table compact"><tbody>${o.items.map((it) => html`<tr><td>${it.slug ? html`<a href="/products/${it.slug}">${it.title}</a>` : it.title}</td><td>× ${it.qty}</td><td>${money(it.price * it.qty)}</td></tr>`)}</tbody></table>
    <div class="cols-2"><div><h3>Delivery address</h3><p>${o.name}<br>${o.line1}${o.line2 ? html`<br>${o.line2}` : ''}<br>${o.city}, ${o.state} – ${o.pincode}<br>📞 ${o.phone}</p></div>
      <div>${totalsBox({ subtotal: o.subtotal, discount: o.discount, coupon: { code: o.coupon_code }, shipping: o.shipping, total: o.total })}</div></div>
    ${o.events?.length ? html`<h3>History</h3><ul class="timeline">${o.events.map((e) => html`<li><b>${STATUS_LABEL[e.status] || e.status.replace('payment:', 'Payment ')}</b> <span class="muted">${dateTime(e.created_at)}</span>${e.note ? html`<br><span>${e.note}</span>` : ''}</li>`)}</ul>` : ''}
    <div class="actions no-print"><a class="btn btn-ghost" href="${invoice}" download>Download invoice (PDF)</a><button class="btn btn-ghost" data-print>Print</button></div>
  </div>`;
}

async function viewOrder(m, { fresh }, alive) {
  const orderNo = m[1];
  const phoneNo = sessionStorage.getItem(`order:${orderNo}`) || '';
  setTitle(`Order ${orderNo}`);
  let o;
  try { o = await api(`/api/orders/track?orderNo=${encodeURIComponent(orderNo)}&phone=${encodeURIComponent(phoneNo)}`); }
  catch (e) { if (e.status === 404) { go(`/track?orderNo=${encodeURIComponent(orderNo)}`, { replace: true }); return; } throw e; }
  if (!alive()) return;
  mount(main, html`<section class="container narrow">
    ${fresh ? html`<div class="success"><div class="tick">✓</div><h1>Thank you, ${o.name.split(' ')[0]}!</h1><p>Your order <b>${o.order_no}</b> has been placed. We will call or message you on ${o.phone} to confirm.</p></div>`
      : html`<nav class="crumbs"><a href="/account">My account</a><span>›</span><span>Order ${o.order_no}</span></nav><h1>Order ${o.order_no}</h1>`}
    ${orderDetail(o, phoneNo)}
    <p class="no-print"><a href="/collections/all">← Continue shopping</a></p></section>`);
}

async function viewTrack() {
  setTitle('Track your order');
  const qs = new URLSearchParams(location.search);
  mount(main, html`<section class="container narrow"><h1>Track your order</h1>
    <form id="track-form" class="card-box"><div class="fields two">
      <label>Order number<input name="orderNo" required placeholder="e.g. SM2611301234" value="${qs.get('orderNo') || ''}" style="text-transform:uppercase"></label>
      <label>Mobile number used for the order<input name="phone" required inputmode="tel"></label></div>
      <button class="btn">Track order</button></form><div id="track-result"></div></section>`);
  $('#track-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    try {
      const o = await api(`/api/orders/track?orderNo=${encodeURIComponent(d.orderNo.trim())}&phone=${encodeURIComponent(d.phone)}`);
      sessionStorage.setItem(`order:${o.order_no}`, d.phone);
      mount($('#track-result'), orderDetail(o, d.phone));
    } catch (err) { mount($('#track-result'), html`<p class="alert">${err.message}</p>`); }
  });
}

async function afterLogin(user) {
  S.user = user;
  await syncWishlist();
  renderShell();
}

async function viewAccount(_m, alive) {
  const next = new URLSearchParams(location.search).get('next');
  if (!S.user) {
    setTitle('Sign in');
    mount(main, html`<section class="container auth">
      <div class="card-box"><h1>Sign in</h1>
        <form id="login-form"><label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn btn-block">Sign in</button></form>
        <p class="muted small">Forgot your password? Contact us on WhatsApp or phone and we will help you reset it.</p></div>
      <div class="card-box"><h2>New here? Create an account</h2>
        <form id="register-form"><label>Full name<input name="name" required minlength="2" autocomplete="name"></label>
        <label>Email<input name="email" type="email" required autocomplete="email"></label>
        <label>Mobile (optional)<input name="phone" inputmode="tel" autocomplete="tel"></label>
        <label>Password<input name="password" type="password" required minlength="8" autocomplete="new-password"><small class="muted">At least 8 characters</small></label>
        <button class="btn btn-accent btn-block">Create account</button></form>
        <p class="muted small">Track orders, save addresses and keep a wishlist across devices.</p></div>
      <p class="center span-all"><a href="/track">Track an order without signing in →</a></p></section>`);
    const done = async (r) => {
      await afterLogin(r.user);
      toast(`Welcome, ${r.user.name.split(' ')[0]}!`, 'success');
      if (['admin', 'staff'].includes(r.user.role) && !next) { location.href = '/admin'; return; }
      go(next && next.startsWith('/') && !next.startsWith('//') ? next : '/account', { replace: true });
    };
    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await done(await api('/api/auth/login', { method: 'POST', body: formData(e.target) })); } catch (err) { showError(err, e.target); }
    });
    $('#register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await done(await api('/api/auth/register', { method: 'POST', body: formData(e.target) })); } catch (err) { showError(err, e.target); }
    });
    return;
  }
  setTitle('My account');
  const [orders, addresses] = await Promise.all([api('/api/me/orders'), api('/api/me/addresses')]);
  if (!alive()) return;
  const u = S.user;
  mount(main, html`<section class="container account">
    <div class="account-head"><h1>Hello, ${u.name.split(' ')[0]} 👋</h1>
      <div>${['admin', 'staff'].includes(u.role) ? html`<a class="btn btn-accent" href="/admin">Open admin dashboard</a> ` : ''}<button class="btn btn-ghost" id="logout">Sign out</button></div></div>
    <div class="account-grid">
      <div class="card-box" id="orders"><h2>My orders</h2>
        ${orders.length ? html`<table class="cart-table compact"><thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th></tr></thead><tbody>
          ${orders.map((o) => html`<tr><td><a href="/account/orders/${o.order_no}">${o.order_no}</a></td><td>${date(o.created_at)}</td><td>${o.items}</td><td>${money(o.total)}</td><td><span class="status status-${o.status}">${STATUS_LABEL[o.status]}</span></td></tr>`)}
          </tbody></table>` : html`<p class="muted">No orders yet. <a href="/collections/all">Start shopping →</a></p>`}</div>
      <div class="card-box"><h2>Profile</h2>
        <form id="profile-form"><label>Name<input name="name" required value="${u.name}"></label><label>Email<input value="${u.email}" disabled></label>
        <label>Mobile<input name="phone" inputmode="tel" value="${u.phone}"></label><button class="btn btn-sm">Save profile</button></form>
        <h3>Change password</h3>
        <form id="password-form"><label>Current password<input name="current" type="password" required autocomplete="current-password"></label>
        <label>New password<input name="password" type="password" required minlength="8" autocomplete="new-password"></label><button class="btn btn-sm btn-ghost">Update password</button></form></div>
      <div class="card-box"><h2>Saved addresses</h2>
        ${addresses.length ? html`<ul class="addresses">${addresses.map((a) => html`<li><p><b>${a.name}</b> ${a.is_default ? html`<span class="chip">Default</span>` : ''}<br>${a.line1}${a.line2 ? `, ${a.line2}` : ''}<br>${a.city}, ${a.state} – ${a.pincode}<br>📞 ${a.phone}</p>
          <button class="link-btn" data-del-address="${a.id}">Delete</button></li>`)}</ul>` : html`<p class="muted">Addresses you use at checkout are saved here.</p>`}</div>
    </div></section>`);
  $('#logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    S.user = null; renderShell(); toast('Signed out'); go('/', { replace: true });
  });
  $('#profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const r = await api('/api/me', { method: 'PUT', body: formData(e.target) }); S.user = r.user; renderShell(); toast('Profile saved', 'success'); } catch (err) { showError(err, e.target); }
  });
  $('#password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/me/password', { method: 'PUT', body: formData(e.target) }); e.target.reset(); toast('Password updated', 'success'); } catch (err) { showError(err, e.target); }
  });
  main.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del-address]');
    if (!b || !confirm('Delete this address?')) return;
    await api(`/api/me/addresses/${b.dataset.delAddress}`, { method: 'DELETE' });
    route();
  });
}

async function viewWishlist(_m, alive) {
  setTitle('Wishlist');
  const ids = [...S.wish];
  const r = ids.length ? await api(`/api/products?ids=${ids.join(',')}&limit=48`) : { items: [] };
  if (!alive()) return;
  mount(main, html`<section class="container"><h1>My wishlist</h1>
    ${r.items.length ? html`<div class="grid">${r.items.map(productCard)}</div>` : html`<div class="empty small"><p>Your wishlist is empty. Tap ♡ on any product to save it here.</p><a class="btn" href="/collections/all">Browse products</a></div>`}
    ${!S.user && r.items.length ? html`<p class="muted"><a href="/account?next=/wishlist">Sign in</a> to keep your wishlist on all your devices.</p>` : ''}</section>`);
}

async function viewPage(m, alive) {
  const p = await api(`/api/pages/${encodeURIComponent(m[1])}`);
  if (!alive()) return;
  setTitle(p.title);
  mount(main, html`<section class="container narrow prose"><nav class="crumbs"><a href="/">Home</a><span>›</span><span>${p.title}</span></nav><h1>${p.title}</h1>${textBlocks(p.body)}
    <p class="muted small">Last updated ${date(p.updated_at)}</p></section>`);
}

async function viewContact() {
  setTitle('Contact us');
  const s = S.boot.settings;
  mount(main, html`<section class="container contact"><h1>Contact us</h1>
    <div class="cart-grid"><form id="contact-form" class="card-box">
      <div class="fields two"><label>Name<input name="name" required autocomplete="name" value="${S.user?.name || ''}"></label>
      <label>Mobile (optional)<input name="phone" inputmode="tel" value="${S.user?.phone || ''}"></label>
      <label class="span2">Email<input name="email" type="email" required value="${S.user?.email || ''}"></label>
      <label class="span2">Message<textarea name="message" required minlength="5" rows="5"></textarea></label></div>
      <button class="btn">Send message</button></form>
      <aside class="card-box"><h2>Visit or call</h2><p>${s.address}</p>${s.phone ? html`<p><a href="tel:${s.phone.replace(/\s/g, '')}">📞 ${s.phone}</a></p>` : ''}
        ${s.whatsapp ? html`<p><a href="https://wa.me/${s.whatsapp}" target="_blank" rel="noopener">💬 Chat on WhatsApp</a></p>` : ''}${s.email ? html`<p><a href="mailto:${s.email}">✉️ ${s.email}</a></p>` : ''}</aside></div></section>`);
  $('#contact-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/contact', { method: 'POST', body: formData(e.target) }); mount(e.target, html`<p class="ok">✓ Thank you! We will get back to you soon.</p>`); }
    catch (err) { showError(err, e.target); }
  });
}

// ---------------------------------------------------------------- boot
async function boot() {
  try {
    S.boot = await api('/api/bootstrap');
  } catch (e) {
    mount(main, html`<section class="container empty"><h1>We could not load the store</h1><p>${e.message}</p><a class="btn" href="/" data-reload>Try again</a></section>`);
    return;
  }
  S.user = S.boot.user;
  renderShell();
  await syncWishlist();
  route();
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-print]')) window.print();
  if (e.target.closest('[data-reload]')) { e.preventDefault(); location.reload(); }
});

boot();
