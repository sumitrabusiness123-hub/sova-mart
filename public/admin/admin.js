// Sova Mart admin dashboard (hash-routed single-page app).
import { html, raw, mount, $, $$, money, date, dateTime, api, toast, formData, showError, debounce, esc } from '/lib.js';

const A = { user: null, perms: [], ref: { categories: [], brands: [], ages: [] } };
const app = $('#app');
const modal = $('#modal');
const can = (p) => A.perms.includes(p);

const NAV = [
  ['dashboard', '#/', '📊', 'Dashboard'],
  ['orders', '#/orders', '🧾', 'Orders'],
  ['catalog', '#/products', '🧸', 'Products'],
  ['catalog', '#/categories', '🗂️', 'Categories'],
  ['catalog', '#/brands', '🏷️', 'Brands'],
  ['catalog', '#/ages', '🎂', 'Age groups'],
  ['pricing', '#/pricing', '💸', 'Pricing & coupons'],
  ['users', '#/users', '👥', 'Users & roles'],
  ['reports', '#/reports', '📈', 'Reports'],
  ['content', '#/content', '🖼️', 'Website content'],
  ['messages', '#/messages', '✉️', 'Messages'],
  ['settings', '#/settings', '⚙️', 'Settings'],
  ['backup', '#/backup', '💾', 'Backup & restore'],
];

const ROUTES = [
  [/^\/$/, 'dashboard', viewDashboard],
  [/^\/products$/, 'catalog', viewProducts],
  [/^\/products\/(new|\d+)$/, 'catalog', viewProductEdit],
  [/^\/categories$/, 'catalog', () => viewCrud(CRUD.categories)],
  [/^\/brands$/, 'catalog', () => viewCrud(CRUD.brands)],
  [/^\/ages$/, 'catalog', () => viewCrud(CRUD.ages)],
  [/^\/orders$/, 'orders', viewOrders],
  [/^\/orders\/([A-Z0-9]+)$/, 'orders', viewOrder],
  [/^\/pricing$/, 'pricing', viewPricing],
  [/^\/users$/, 'users', viewUsers],
  [/^\/reports$/, 'reports', viewReports],
  [/^\/content$/, 'content', viewContent],
  [/^\/messages$/, 'messages', viewMessages],
  [/^\/settings$/, 'settings', viewSettings],
  [/^\/backup$/, 'backup', viewBackup],
];

// ------------------------------------------------------------------ shell & routing
function hashPath() { return (location.hash.slice(1) || '/').split('?')[0]; }
function hashQuery() { return new URLSearchParams(location.hash.split('?')[1] || ''); }
function setHashQuery(params) { const s = params.toString(); location.hash = hashPath() + (s ? `?${s}` : ''); }

function shell(title, actions = '') {
  const path = hashPath();
  mount(app, html`<div class="layout">
    <aside class="side" id="side"><a class="logo" href="#/"><span>🦉</span>Sova Mart</a>
      <nav>${NAV.filter(([p]) => can(p)).map(([, href, ic, label]) => {
        const target = href.slice(1);
        const active = target === '/' ? path === '/' : path.startsWith(target);
        return html`<a href="${href}" class="${active ? 'active' : ''}"><span>${ic}</span>${label}</a>`;
      })}
      <a href="/" target="_blank" rel="noopener"><span>🛍️</span>View store ↗</a></nav></aside>
    <div class="content">
      <div class="topbar"><div class="row"><button class="btn btn-ghost btn-sm menu-btn" id="menu-btn">☰</button><h1>${title}</h1></div>
        <div class="who">${actions}<span class="muted small">${A.user.name} · ${A.user.role}</span><button class="btn btn-ghost btn-sm" id="logout">Sign out</button></div></div>
      <div id="view"></div>
    </div></div>`);
  $('#logout').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); location.reload(); };
  $('#menu-btn').onclick = () => $('#side').classList.toggle('open');
  return $('#view');
}

async function route() {
  const path = hashPath();
  for (const [re, perm, view] of ROUTES) {
    const m = re.exec(path);
    if (!m) continue;
    if (!can(perm)) { mount(shell('Not allowed'), html`<div class="card empty">Your role (${A.user.role}) does not have access to this section.</div>`); return; }
    try { await view(m); } catch (e) {
      if (e.status === 401) { renderLogin(); return; }
      mount(shell('Error'), html`<div class="card empty"><p>${e.message}</p><a class="btn" href="#/">Back to dashboard</a></div>`);
    }
    window.scrollTo(0, 0);
    return;
  }
  location.hash = '#/';
}
window.addEventListener('hashchange', route);

function renderLogin(message = '') {
  mount(app, html`<div class="login card"><a class="logo" href="/">🦉 Sova Mart Admin</a>
    ${message ? html`<p class="bad">${message}</p>` : ''}
    <form id="login"><label>Email<input name="email" type="email" required autocomplete="username"></label>
    <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
    <button class="btn">Sign in</button></form><p class="small muted"><a href="/">← Back to store</a></p></div>`);
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: formData(e.target) });
      if (!['admin', 'staff'].includes(r.user.role)) { renderLogin('This account does not have admin access.'); return; }
      await start();
    } catch (err) { showError(err, e.target); }
  });
}

async function loadRef() {
  const [categories, brands, ages] = await Promise.all([api('/api/admin/categories'), api('/api/admin/brands'), api('/api/admin/age_groups')]);
  A.ref = { categories, brands, ages };
}

async function start() {
  try {
    const me = await api('/api/admin/me');
    A.user = me.user; A.perms = me.permissions;
  } catch (e) {
    renderLogin(e.status === 403 ? 'This account does not have admin access.' : '');
    return;
  }
  if (can('catalog')) await loadRef();
  route();
}

// ------------------------------------------------------------------ small UI helpers
const statusTag = (s) => html`<span class="status status-${s}">${s}</span>`;
const pager = (r) => r.pages > 1 ? html`<div class="pager"><span class="muted small">Page ${r.page} of ${r.pages} · ${r.total} total</span>
  <button class="btn btn-ghost btn-sm" data-page="${r.page - 1}" ${r.page <= 1 ? 'disabled' : ''}>‹ Prev</button>
  <button class="btn btn-ghost btn-sm" data-page="${r.page + 1}" ${r.page >= r.pages ? 'disabled' : ''}>Next ›</button></div>` : html`<p class="muted small right">${r.total} total</p>`;
function wirePager(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (!b || b.disabled) return;
    const q = hashQuery(); q.set('page', b.dataset.page); setHashQuery(q);
  });
}
const rupeeVal = (paise) => (paise ? (paise / 100).toFixed(2).replace(/\.00$/, '') : '');

function openModal(title, body, onSubmit) {
  mount(modal, html`<div class="modal-head"><h2>${title}</h2><button class="btn btn-ghost btn-sm" data-close>✕</button></div><div class="modal-body">${body}</div>`);
  modal.showModal();
  modal.querySelector('[data-close]').onclick = () => modal.close();
  const form = modal.querySelector('form');
  if (form && onSubmit) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = form.querySelector('button[type=submit], button:not([type])');
      if (btn) btn.disabled = true;
      try { await onSubmit(formData(form), form); modal.close(); } catch (err) { showError(err, form); } finally { if (btn) btn.disabled = false; }
    });
  }
  wireImageFields(modal);
  return modal;
}

/** Download a protected file (CSV/PDF/JSON) via fetch so cookies apply and errors are shown. */
async function download(url, open = false) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) { const d = await res.json().catch(() => ({})); toast(d.error || 'Download failed', 'error'); return; }
  const blob = await res.blob();
  const name = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'download';
  const href = URL.createObjectURL(blob);
  if (open) { window.open(href, '_blank'); setTimeout(() => URL.revokeObjectURL(href), 60e3); return; }
  const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10e3);
}
document.addEventListener('click', (e) => {
  const d = e.target.closest('[data-download]');
  if (d) { e.preventDefault(); download(d.dataset.download, d.hasAttribute('data-open')); }
  if (e.target.closest('[data-print]')) window.print();
});

async function uploadImage(file) {
  if (file.size > 5 * 1024 * 1024) throw new Error('Image must be smaller than 5 MB');
  const r = await api('/api/admin/uploads', { method: 'POST', rawBody: file, contentType: file.type });
  return r.url;
}

const imageField = (name, label, value) => html`<label>${label}<div class="img-field"><img src="${value || '/img/favicon.svg'}" alt="">
  <input type="text" name="${name}" value="${value || ''}" placeholder="/uploads/… or https://…"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-upload-for="${name}" style="max-width:190px"></div></label>`;

function wireImageFields(root) {
  $$('[data-upload-for]', root).forEach((input) => input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    const target = root.querySelector(`[name="${input.dataset.uploadFor}"]`);
    try {
      const url = await uploadImage(file);
      target.value = url;
      target.parentElement.querySelector('img').src = url;
      toast('Image uploaded', 'success');
    } catch (e) { showError(e); }
    input.value = '';
  }));
}

function svgBarChart(rows, valueKey, labelKey, fmt = (v) => v) {
  const W = 700, H = 220, pad = 28;
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  const bw = (W - pad) / Math.max(rows.length, 1);
  return raw(`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">
    ${rows.map((r, i) => {
      const h = Math.round(((H - 40) * r[valueKey]) / max);
      return `<g><rect x="${pad + i * bw + 3}" y="${H - 22 - h}" width="${Math.max(bw - 6, 2)}" height="${Math.max(h, r[valueKey] ? 2 : 0)}" rx="3"><title>${esc(r[labelKey])}: ${esc(fmt(r[valueKey]))}</title></rect>
        ${rows.length <= 31 && (rows.length <= 14 || i % 3 === 0) ? `<text x="${pad + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(String(r[labelKey]).slice(5))}</text>` : ''}</g>`;
    }).join('')}
    <text x="0" y="12">${esc(fmt(max))}</text></svg>`);
}

// ------------------------------------------------------------------ dashboard
async function viewDashboard() {
  const v = shell('Dashboard', html`<a class="btn btn-sm" href="#/products/new">+ Add product</a>`);
  const d = await api('/api/admin/dashboard');
  mount(v, html`<div class="kpis">
      <div class="kpi"><span>Today</span><b>${money(d.today.revenue)}</b><small>${d.today.orders} orders</small></div>
      <div class="kpi"><span>Last 7 days</span><b>${money(d.week.revenue)}</b><small>${d.week.orders} orders</small></div>
      <div class="kpi"><span>Last 30 days</span><b>${money(d.month.revenue)}</b><small>${d.month.orders} orders</small></div>
      <div class="kpi ${d.pendingOrders ? 'warn' : ''}"><span>Orders to process</span><b>${d.pendingOrders}</b><small><a href="#/orders?status=pending">View pending →</a></small></div>
      <div class="kpi"><span>Customers</span><b>${d.customers}</b><small>${d.products} active products</small></div>
      <div class="kpi ${d.outOfStock ? 'warn' : ''}"><span>Out of stock</span><b>${d.outOfStock}</b><small>${d.unreadMessages} unread messages</small></div>
    </div>
    <div class="grid3">
      <div class="card"><h2>Revenue – last 14 days</h2>${svgBarChart(d.daily, 'revenue', 'date', money)}</div>
      <div class="card"><h2>Orders by status</h2>${d.statusCounts.length ? html`<table>${d.statusCounts.map((s) => html`<tr><td>${statusTag(s.status)}</td><td class="num"><a href="#/orders?status=${s.status}">${s.n}</a></td></tr>`)}</table>` : html`<p class="muted">No orders yet.</p>`}</div>
    </div>
    <div class="grid2">
      <div class="card"><div class="row"><h2>Recent orders</h2><span class="spacer"></span><a href="#/orders">All orders →</a></div>
        ${d.recentOrders.length ? html`<div class="table-wrap"><table><tr><th>Order</th><th>Customer</th><th>Date</th><th class="num">Total</th><th>Status</th></tr>
        ${d.recentOrders.map((o) => html`<tr><td><a href="#/orders/${o.order_no}">${o.order_no}</a></td><td>${o.name}</td><td>${date(o.created_at)}</td><td class="num">${money(o.total)}</td><td>${statusTag(o.status)}</td></tr>`)}</table></div>` : html`<p class="muted">No orders yet.</p>`}</div>
      <div class="card"><div class="row"><h2>Low stock</h2><span class="spacer"></span><a href="#/products?status=low">View all →</a></div>
        ${d.lowStock.length ? html`<table><tr><th>Product</th><th>SKU</th><th class="num">Stock</th></tr>${d.lowStock.map((p) => html`<tr><td><a href="#/products/${p.id}">${p.title}</a></td><td>${p.sku}</td><td class="num ${p.stock ? '' : 'bad'}">${p.stock}</td></tr>`)}</table>` : html`<p class="muted">All products are well stocked.</p>`}</div>
    </div>`);
}

// ------------------------------------------------------------------ products
async function viewProducts() {
  const q = hashQuery();
  const v = shell('Products', html`<button class="btn btn-ghost btn-sm" data-download="/api/admin/products.csv?${q}">Export CSV</button><a class="btn btn-sm" href="#/products/new">+ Add product</a>`);
  const r = await api(`/api/admin/products?${q}`);
  mount(v, html`<div class="card">
    <form class="toolbar" id="filters">
      <input type="search" name="q" placeholder="Search title, SKU, tags" value="${q.get('q') || ''}">
      <select name="category"><option value="">All categories</option>${A.ref.categories.map((c) => html`<option value="${c.id}" ${q.get('category') == c.id ? 'selected' : ''}>${c.name}</option>`)}</select>
      <select name="brand"><option value="">All brands</option>${A.ref.brands.map((b) => html`<option value="${b.id}" ${q.get('brand') == b.id ? 'selected' : ''}>${b.name}</option>`)}</select>
      <select name="status">${[['', 'Any status'], ['active', 'Visible'], ['hidden', 'Hidden'], ['low', 'Low stock'], ['out', 'Out of stock']].map(([val, l]) => html`<option value="${val}" ${q.get('status') === val ? 'selected' : ''}>${l}</option>`)}</select>
      <select name="sort">${[['new', 'Newest'], ['title', 'Title A–Z'], ['stock', 'Stock (low first)'], ['price', 'Price (low first)'], ['sold', 'Best selling']].map(([val, l]) => html`<option value="${val}" ${q.get('sort') === val ? 'selected' : ''}>${l}</option>`)}</select>
      <button class="btn btn-ghost btn-sm">Filter</button>
    </form>
    <div class="toolbar"><span class="muted small">With selected:</span>${[['show', 'Show'], ['hide', 'Hide'], ['feature', 'Feature'], ['unfeature', 'Unfeature']].map(([a, l]) => html`<button class="btn btn-ghost btn-sm" data-bulk="${a}">${l}</button>`)}</div>
    <div class="table-wrap"><table><thead><tr><th><input type="checkbox" id="all" aria-label="Select all"></th><th></th><th>Product</th><th>Category</th><th class="num">MRP</th><th class="num">Price</th><th class="num">Stock</th><th class="num">Sold</th><th>Status</th></tr></thead>
    <tbody>${r.items.map((p) => html`<tr><td><input type="checkbox" class="sel" value="${p.id}" aria-label="Select ${p.title}"></td><td><img class="thumb" src="${p.image || '/img/favicon.svg'}" alt=""></td>
      <td><a href="#/products/${p.id}"><b>${p.title}</b></a><br><span class="muted small">${p.sku}${p.brand ? ` · ${p.brand}` : ''}${p.featured ? ' · ★ featured' : ''}</span></td>
      <td>${p.category || '—'}</td><td class="num">${money(p.mrp)}</td><td class="num">${money(p.price)}</td><td class="num ${p.stock ? '' : 'bad'}">${p.stock}</td><td class="num">${p.sold_count}</td>
      <td>${statusTag(p.active ? 'active' : 'hidden')}</td></tr>`)}</tbody></table></div>
    ${r.items.length ? '' : html`<p class="empty">No products found.</p>`}${pager(r)}</div>`);
  $('#filters').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = formData(e.target);
    setHashQuery(new URLSearchParams(Object.entries(d).filter(([, val]) => val)));
  });
  $('#filters').addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') e.target.form.requestSubmit(); });
  $('#all').onchange = (e) => $$('.sel').forEach((c) => { c.checked = e.target.checked; });
  $$('[data-bulk]').forEach((b) => b.addEventListener('click', async () => {
    const ids = $$('.sel:checked').map((c) => Number(c.value));
    if (!ids.length) { toast('Select some products first', 'error'); return; }
    try { const res = await api('/api/admin/products/bulk', { method: 'POST', body: { ids, action: b.dataset.bulk } }); toast(`${res.updated} product(s) updated`, 'success'); route(); } catch (err) { showError(err); }
  }));
  wirePager(v);
}

async function viewProductEdit(m) {
  const isNew = m[1] === 'new';
  const p = isNew ? { title: '', mrp: 0, price: 0, stock: 0, images: [], ages: [], active: 1 } : await api(`/api/admin/products/${m[1]}`);
  const v = shell(isNew ? 'Add product' : 'Edit product', !isNew && p.active ? html`<a class="btn btn-ghost btn-sm" href="/products/${p.slug}" target="_blank" rel="noopener">View in store ↗</a>` : '');
  let images = [...p.images];
  const renderImages = () => mount($('#images'), html`${images.map((u, i) => html`<figure><img src="${u}" alt=""><figcaption>
      <button type="button" data-move="${i}" data-dir="-1" title="Move left" ${i === 0 ? 'disabled' : ''}>←</button>
      <button type="button" data-remove-img="${i}" title="Remove">✕</button>
      <button type="button" data-move="${i}" data-dir="1" title="Move right" ${i === images.length - 1 ? 'disabled' : ''}>→</button></figcaption></figure>`)}
    ${images.length ? '' : html`<p class="muted">No images yet. The first image is used as the main photo.</p>`}`);
  mount(v, html`<form id="product-form"><div class="grid3">
    <div>
      <div class="card"><label>Title<input name="title" required maxlength="200" value="${p.title}"></label>
        <label>Description <small>(plain text; blank line = new paragraph)</small><textarea name="description" rows="9">${p.description || ''}</textarea></label>
        <label>Search tags <small>(comma separated)</small><input name="tags" value="${p.tags || ''}"></label></div>
      <div class="card"><h2>Images</h2><div class="images" id="images"></div>
        <div class="row" style="margin-top:12px"><label class="btn btn-ghost btn-sm" style="margin:0">Upload images<input type="file" id="img-upload" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden></label>
          <input id="img-url" placeholder="…or paste an https:// image URL" style="flex:1;min-width:200px;margin:0"><button type="button" class="btn btn-ghost btn-sm" id="img-add">Add URL</button></div></div>
      <div class="card"><h2>Pricing & inventory</h2><div class="form-grid">
        <label>MRP (₹)<input name="mrp" type="number" min="0" step="0.01" required value="${rupeeVal(p.mrp)}"></label>
        <label>Selling price (₹)<input name="price" type="number" min="0" step="0.01" required value="${rupeeVal(p.price)}"></label>
        <label>Stock quantity<input name="stock" type="number" min="0" step="1" required value="${p.stock}"></label>
        <label>SKU<input name="sku" maxlength="60" value="${p.sku || ''}"></label></div>
        <p class="muted small" id="discount-note"></p>${p.alerts ? html`<p class="small">🔔 ${p.alerts} customer(s) asked to be notified when this is back in stock (see Messages).</p>` : ''}</div>
    </div>
    <div>
      <div class="card"><h2>Visibility</h2>
        <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Visible in store</label>
        <label class="check"><input type="checkbox" name="featured" ${p.featured ? 'checked' : ''}> Featured on home page</label>
        <label class="check"><input type="checkbox" name="collectible" ${p.collectible ? 'checked' : ''}> Show in Collector's Corner</label></div>
      <div class="card"><h2>Organisation</h2>
        <label>Category<select name="category_id"><option value="">— None —</option>${A.ref.categories.map((c) => html`<option value="${c.id}" ${p.category_id === c.id ? 'selected' : ''}>${c.name}</option>`)}</select></label>
        <label>Brand<select name="brand_id"><option value="">— None —</option>${A.ref.brands.map((b) => html`<option value="${b.id}" ${p.brand_id === b.id ? 'selected' : ''}>${b.name}</option>`)}</select></label>
        <fieldset style="border:0;padding:0;margin:0"><legend><b>Age groups</b></legend>${A.ref.ages.map((a) => html`<label class="check"><input type="checkbox" name="ages" value="${a.id}" data-multi ${p.ages.includes(a.id) ? 'checked' : ''}> ${a.name}</label>`)}</fieldset>
        <label>URL slug <small>(optional)</small><input name="slug" value="${p.slug || ''}" placeholder="auto from title"></label></div>
      <div class="card row"><button class="btn" type="submit">${isNew ? 'Create product' : 'Save changes'}</button><a class="btn btn-ghost" href="#/products">Cancel</a>
        <span class="spacer"></span>${isNew ? '' : html`<button type="button" class="btn btn-danger" id="delete">Delete</button>`}</div>
    </div></div></form>`);
  renderImages();
  const form = $('#product-form');
  const note = () => {
    const mrp = Number(form.mrp.value), price = Number(form.price.value);
    $('#discount-note').textContent = mrp && price && price < mrp ? `Customers see ${Math.round((1 - price / mrp) * 100)}% off.` : price > mrp ? '⚠ Selling price is higher than MRP.' : '';
  };
  form.addEventListener('input', note); note();
  $('#images').addEventListener('click', (e) => {
    const mv = e.target.closest('[data-move]');
    const rm = e.target.closest('[data-remove-img]');
    if (mv) { const i = Number(mv.dataset.move), j = i + Number(mv.dataset.dir); [images[i], images[j]] = [images[j], images[i]]; renderImages(); }
    if (rm) { images.splice(Number(rm.dataset.removeImg), 1); renderImages(); }
  });
  $('#img-upload').addEventListener('change', async (e) => {
    for (const file of e.target.files) {
      try { images.push(await uploadImage(file)); renderImages(); } catch (err) { showError(err); }
    }
    e.target.value = '';
  });
  $('#img-add').onclick = () => {
    const u = $('#img-url').value.trim();
    if (!/^https:\/\//.test(u)) { toast('Image URL must start with https://', 'error'); return; }
    images.push(u); $('#img-url').value = ''; renderImages();
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(form);
    d.images = images;
    d.ages = (d.ages || []).map(Number);
    try {
      const r = await api(isNew ? '/api/admin/products' : `/api/admin/products/${p.id}`, { method: isNew ? 'POST' : 'PUT', body: d });
      toast(isNew ? 'Product created' : 'Product saved', 'success');
      if (isNew) location.hash = `#/products/${r.id}`; else route();
    } catch (err) { showError(err, form); }
  });
  $('#delete')?.addEventListener('click', async () => {
    if (!confirm(`Delete “${p.title}”? This cannot be undone.`)) return;
    try { const r = await api(`/api/admin/products/${p.id}`, { method: 'DELETE' }); toast(r.message || 'Product deleted', 'success'); location.hash = '#/products'; } catch (err) { showError(err); }
  });
}

// ------------------------------------------------------------------ generic CRUD (categories, brands, ages, coupons, banners…)
const CRUD = {
  categories: {
    title: 'Categories', endpoint: '/api/admin/categories', after: loadRef,
    columns: [['', (r) => html`<img class="thumb" src="${r.image || '/img/favicon.svg'}" alt="">`], ['Name', (r) => html`<b>${r.name}</b><br><span class="muted small">/collections/${r.slug}</span>`],
      ['Parent', (r) => A.ref.categories.find((c) => c.id === r.parent_id)?.name || '—'], ['Products', (r) => r.products], ['Order', (r) => r.sort], ['Status', (r) => statusTag(r.active ? 'active' : 'hidden')]],
    fields: () => [['name', 'Name', 'text', { required: true }], ['slug', 'URL slug (optional)', 'text'], ['parent_id', 'Parent category', 'select', { options: [['', '— None —'], ...A.ref.categories.map((c) => [c.id, c.name])] }],
      ['image', 'Image', 'image'], ['description', 'Description', 'textarea'], ['sort', 'Display order', 'number'], ['active', 'Visible in store', 'checkbox', { default: true }]],
  },
  brands: {
    title: 'Brands', endpoint: '/api/admin/brands', after: loadRef,
    columns: [['Name', (r) => html`<b>${r.name}</b><br><span class="muted small">/brands/${r.slug}</span>`], ['Products', (r) => r.products], ['Order', (r) => r.sort], ['Status', (r) => statusTag(r.active ? 'active' : 'hidden')]],
    fields: () => [['name', 'Name', 'text', { required: true }], ['slug', 'URL slug (optional)', 'text'], ['image', 'Logo', 'image'], ['sort', 'Display order', 'number'], ['active', 'Visible in store', 'checkbox', { default: true }]],
  },
  ages: {
    title: 'Age groups', endpoint: '/api/admin/age_groups', after: loadRef,
    columns: [['Name', (r) => html`<span class="status" style="background:${r.color};color:#fff">${r.name}</span>`], ['Slug', (r) => r.slug], ['Products', (r) => r.products], ['Order', (r) => r.sort]],
    fields: () => [['name', 'Name', 'text', { required: true }], ['slug', 'URL slug (optional)', 'text'], ['color', 'Colour', 'color'], ['sort', 'Display order', 'number']],
  },
  coupons: {
    title: 'Coupons', endpoint: '/api/admin/coupons', embedded: true,
    columns: [['Code', (r) => html`<b>${r.code}</b><br><span class="muted small">${r.description}</span>`], ['Discount', (r) => (r.type === 'percent' ? `${r.value}%${r.max_discount ? ` (max ${money(r.max_discount)})` : ''}` : money(r.value))],
      ['Min order', (r) => (r.min_order ? money(r.min_order) : '—')], ['Valid', (r) => `${r.starts_at ? date(r.starts_at) : 'now'} → ${r.ends_at ? date(r.ends_at) : 'no end'}`],
      ['Used', (r) => `${r.used_count}${r.usage_limit ? ` / ${r.usage_limit}` : ''}`], ['Status', (r) => statusTag(r.active ? 'active' : 'hidden')]],
    fields: () => [['code', 'Code', 'text', { required: true }], ['description', 'Description', 'text'], ['type', 'Type', 'select', { options: [['percent', 'Percentage off'], ['flat', 'Flat amount off (₹)']] }],
      ['value', 'Value (percent or ₹)', 'number', { required: true }], ['min_order', 'Minimum order (₹)', 'money'], ['max_discount', 'Maximum discount (₹, 0 = no cap)', 'money'],
      ['starts_at', 'Starts on', 'date'], ['ends_at', 'Ends on', 'date'], ['usage_limit', 'Total usage limit (0 = unlimited)', 'number'], ['active', 'Active', 'checkbox', { default: true }]],
    toForm: (r) => ({ ...r, value: r.type === 'flat' ? r.value / 100 : r.value }),
  },
  banners: {
    title: 'Home page banners', endpoint: '/api/admin/banners', embedded: true,
    columns: [['', (r) => html`<img class="thumb" style="width:90px" src="${r.image || '/img/favicon.svg'}" alt="">`], ['Title', (r) => html`<b>${r.title}</b><br><span class="muted small">${r.subtitle}</span>`],
      ['Link', (r) => r.link], ['Order', (r) => r.sort], ['Status', (r) => statusTag(r.active ? 'active' : 'hidden')]],
    fields: () => [['title', 'Heading', 'text', { required: true }], ['subtitle', 'Sub-heading', 'text'], ['button_text', 'Button text', 'text'], ['link', 'Button link (e.g. /offers)', 'text'],
      ['image', 'Background image (wide, about 1600×640)', 'image'], ['sort', 'Display order', 'number'], ['active', 'Show on home page', 'checkbox', { default: true }]],
  },
  pages: {
    title: 'Pages & policies', endpoint: '/api/admin/pages', embedded: true,
    columns: [['Title', (r) => html`<b>${r.title}</b><br><a class="small" href="/pages/${r.slug}" target="_blank" rel="noopener">/pages/${r.slug} ↗</a>`], ['Footer group', (r) => r.footer_group], ['Updated', (r) => date(r.updated_at)]],
    fields: () => [['title', 'Title', 'text', { required: true }], ['slug', 'URL slug (optional)', 'text'], ['footer_group', 'Show in footer under', 'select', { options: [['policies', 'Policies'], ['information', 'Information'], ['hidden', 'Do not show in footer']] }],
      ['body', 'Content (plain text; blank line = new paragraph)', 'textarea', { rows: 14 }], ['sort', 'Order', 'number']],
  },
  testimonials: {
    title: 'Testimonials', endpoint: '/api/admin/testimonials', embedded: true,
    columns: [['Name', (r) => html`<b>${r.name}</b><br><span class="muted small">${r.place}</span>`], ['Text', (r) => r.text], ['Rating', (r) => '★'.repeat(r.rating)], ['Status', (r) => statusTag(r.active ? 'active' : 'hidden')]],
    fields: () => [['name', 'Customer name', 'text', { required: true }], ['place', 'Town / city', 'text'], ['text', 'Review', 'textarea', { required: true }], ['rating', 'Rating (1–5)', 'number'], ['active', 'Show on home page', 'checkbox', { default: true }]],
  },
};

function fieldHtml([name, label, type, opt = {}], value) {
  const req = opt.required ? 'required' : '';
  if (type === 'textarea') return html`<label class="full">${label}<textarea name="${name}" rows="${opt.rows || 4}" ${req}>${value ?? ''}</textarea></label>`;
  if (type === 'select') return html`<label>${label}<select name="${name}">${opt.options.map(([v, l]) => html`<option value="${v}" ${String(value ?? '') === String(v) ? 'selected' : ''}>${l}</option>`)}</select></label>`;
  if (type === 'checkbox') return html`<label class="check full"><input type="checkbox" name="${name}" ${(value ?? opt.default) ? 'checked' : ''}> ${label}</label>`;
  if (type === 'image') return html`<div class="full">${imageField(name, label, value)}</div>`;
  if (type === 'color') return html`<label>${label}<input type="color" name="${name}" value="${value || '#5b3cc4'}"></label>`;
  if (type === 'date') return html`<label>${label}<input type="date" name="${name}" value="${value ? new Date(value + 5.5 * 3600e3).toISOString().slice(0, 10) : ''}"></label>`;
  if (type === 'money') return html`<label>${label}<input type="number" step="0.01" min="0" name="${name}" value="${rupeeVal(value)}"></label>`;
  if (type === 'number') return html`<label>${label}<input type="number" step="any" name="${name}" value="${value ?? ''}" ${req}></label>`;
  return html`<label>${label}<input name="${name}" value="${value ?? ''}" ${req}></label>`;
}

async function crudTable(cfg, container) {
  const rows = await api(cfg.endpoint);
  mount(container, html`<div class="card"><div class="row"><h2>${cfg.title}</h2><span class="spacer"></span><button class="btn btn-sm" data-add>+ Add</button></div>
    <div class="table-wrap"><table><thead><tr>${cfg.columns.map(([h]) => html`<th>${h}</th>`)}<th></th></tr></thead>
    <tbody>${rows.map((r) => html`<tr>${cfg.columns.map(([, f]) => html`<td>${f(r)}</td>`)}<td class="right" style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-edit="${r.id}">Edit</button> <button class="btn btn-danger btn-sm" data-del="${r.id}">Delete</button></td></tr>`)}</tbody></table></div>
    ${rows.length ? '' : html`<p class="empty">Nothing here yet.</p>`}</div>`);
  const edit = (r) => {
    const values = r ? (cfg.toForm ? cfg.toForm(r) : r) : {};
    openModal(r ? `Edit ${cfg.title.toLowerCase()}` : `Add to ${cfg.title.toLowerCase()}`, html`<form class="form-grid">${cfg.fields().map((f) => fieldHtml(f, values[f[0]]))}
      <div class="modal-foot full"><button type="button" class="btn btn-ghost" data-close-modal>Cancel</button><button class="btn" type="submit">Save</button></div></form>`,
    async (d) => {
      await api(r ? `${cfg.endpoint}/${r.id}` : cfg.endpoint, { method: r ? 'PUT' : 'POST', body: d });
      toast('Saved', 'success');
      if (cfg.after) await cfg.after();
      crudTable(cfg, container);
    });
    modal.querySelector('[data-close-modal]').onclick = () => modal.close();
  };
  container.onclick = async (e) => {
    if (e.target.closest('[data-add]')) edit(null);
    const ed = e.target.closest('[data-edit]');
    if (ed) edit(rows.find((x) => x.id === Number(ed.dataset.edit)));
    const del = e.target.closest('[data-del]');
    if (del && confirm('Delete this item? This cannot be undone.')) {
      try { await api(`${cfg.endpoint}/${del.dataset.del}`, { method: 'DELETE' }); toast('Deleted', 'success'); if (cfg.after) await cfg.after(); crudTable(cfg, container); } catch (err) { showError(err); }
    }
  };
}

async function viewCrud(cfg) {
  const v = shell(cfg.title);
  await crudTable(cfg, v);
}

// ------------------------------------------------------------------ orders
async function viewOrders() {
  const q = hashQuery();
  const v = shell('Orders', html`<button class="btn btn-ghost btn-sm" data-download="/api/admin/orders.csv?${q}">Export CSV</button>`);
  const r = await api(`/api/admin/orders?${q}`);
  const cur = q.get('status') || '';
  mount(v, html`<div class="card">
    <div class="tabs">${[['', 'All'], ...r.statuses.map((s) => [s, s[0].toUpperCase() + s.slice(1)])].map(([s, l]) => html`<a href="#/orders${s ? `?status=${s}` : ''}" class="${cur === s ? 'active' : ''}">${l}</a>`)}</div>
    <form class="toolbar" id="filters"><input type="hidden" name="status" value="${cur}">
      <input type="search" name="q" placeholder="Order no, name, phone, email" value="${q.get('q') || ''}">
      <label class="row" style="margin:0">From<input type="date" name="from" value="${q.get('from') || ''}"></label><label class="row" style="margin:0">To<input type="date" name="to" value="${q.get('to') || ''}"></label>
      <select name="payment"><option value="">Any payment</option>${['pending', 'paid', 'refunded'].map((p) => html`<option ${q.get('payment') === p ? 'selected' : ''}>${p}</option>`)}</select>
      <button class="btn btn-ghost btn-sm">Search</button></form>
    <div class="table-wrap"><table><thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>City</th><th class="num">Items</th><th class="num">Total</th><th>Payment</th><th>Status</th></tr></thead>
    <tbody>${r.items.map((o) => html`<tr><td><a href="#/orders/${o.order_no}"><b>${o.order_no}</b></a></td><td>${dateTime(o.created_at)}</td><td>${o.name}<br><span class="muted small">${o.phone}</span></td><td>${o.city}</td>
      <td class="num">${o.items}</td><td class="num">${money(o.total)}</td><td>${o.payment_method.toUpperCase()} ${statusTag(o.payment_status)}</td><td>${statusTag(o.status)}</td></tr>`)}</tbody></table></div>
    ${r.items.length ? '' : html`<p class="empty">No orders found.</p>`}${pager(r)}</div>`);
  $('#filters').addEventListener('submit', (e) => { e.preventDefault(); setHashQuery(new URLSearchParams(Object.entries(formData(e.target)).filter(([, val]) => val))); });
  wirePager(v);
}

async function viewOrder(m) {
  const o = await api(`/api/admin/orders/${m[1]}`);
  const v = shell(`Order ${o.order_no}`, html`<button class="btn btn-ghost btn-sm" data-download="/api/admin/orders/${o.order_no}/invoice.pdf?inline=1" data-open>View invoice PDF</button>
    <button class="btn btn-ghost btn-sm" data-download="/api/admin/orders/${o.order_no}/invoice.pdf">Download PDF</button><button class="btn btn-ghost btn-sm" data-print>Print packing slip</button>`);
  const STAT = ['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];
  mount(v, html`<p class="no-print"><a href="#/orders">← All orders</a></p>
    <div class="grid3"><div>
      <div class="card"><div class="row"><h2>Items</h2><span class="spacer"></span>${statusTag(o.status)} ${statusTag(o.payment_status)}</div>
        <div class="table-wrap"><table><tr><th>Product</th><th>SKU</th><th class="num">Price</th><th class="num">Qty</th><th class="num">Amount</th></tr>
        ${o.items.map((it) => html`<tr><td>${it.title}</td><td>${it.sku}</td><td class="num">${money(it.price)}</td><td class="num">${it.qty}</td><td class="num">${money(it.price * it.qty)}</td></tr>`)}
        <tr><td colspan="4" class="right">Subtotal</td><td class="num">${money(o.subtotal)}</td></tr>
        ${o.discount ? html`<tr><td colspan="4" class="right">Discount ${o.coupon_code}</td><td class="num">− ${money(o.discount)}</td></tr>` : ''}
        <tr><td colspan="4" class="right">Shipping</td><td class="num">${money(o.shipping)}</td></tr>
        <tr><td colspan="4" class="right"><b>Total</b></td><td class="num"><b>${money(o.total)}</b></td></tr></table></div>
        ${o.notes ? html`<p><b>Customer note:</b> ${o.notes}</p>` : ''}</div>
      <div class="card"><h2>History</h2><ul class="timeline">${o.events.map((e) => html`<li><b>${e.status}</b> · <span class="muted">${dateTime(e.created_at)}</span>${e.note ? html` — ${e.note}` : ''}</li>`)}</ul></div>
    </div><div>
      <div class="card"><h2>Customer</h2><p><b>${o.name}</b><br><a href="tel:${o.phone}">${o.phone}</a> · <a href="https://wa.me/91${o.phone}" target="_blank" rel="noopener">WhatsApp</a><br><a href="mailto:${o.email}">${o.email}</a></p>
        <h3>Ship to</h3><p>${o.line1}${o.line2 ? html`<br>${o.line2}` : ''}<br>${o.city}, ${o.state} – ${o.pincode}</p>
        <p class="muted small">Placed ${dateTime(o.created_at)} · ${o.payment_method === 'cod' ? 'Cash on Delivery' : 'UPI'}</p></div>
      <div class="card no-print"><h2>Update status</h2><form id="status-form"><label>Status<select name="status">${STAT.map((s) => html`<option ${o.status === s ? 'selected' : ''}>${s}</option>`)}</select></label>
        <label>Note <small>(optional, e.g. courier & tracking no.)</small><input name="note" maxlength="300"></label><button class="btn">Update status</button></form>
        <p class="muted small">Cancelling or marking returned puts the items back into stock.</p></div>
      <div class="card no-print"><h2>Payment</h2><form id="pay-form" class="row"><select name="payment_status" style="flex:1">${['pending', 'paid', 'refunded'].map((s) => html`<option ${o.payment_status === s ? 'selected' : ''}>${s}</option>`)}</select><button class="btn btn-ghost">Save</button></form></div>
    </div></div>`);
  $('#status-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api(`/api/admin/orders/${o.order_no}/status`, { method: 'PUT', body: formData(e.target) }); toast('Status updated', 'success'); route(); } catch (err) { showError(err, e.target); }
  });
  $('#pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api(`/api/admin/orders/${o.order_no}/payment`, { method: 'PUT', body: formData(e.target) }); toast('Payment status saved', 'success'); route(); } catch (err) { showError(err, e.target); }
  });
}

// ------------------------------------------------------------------ pricing
async function viewPricing() {
  const v = shell('Pricing & coupons');
  mount(v, html`<div class="card"><h2>Bulk price update</h2>
    <form id="bulk" class="form-grid">
      <label>Apply to<select name="scope"><option value="all">All visible products</option><option value="category">A category</option><option value="brand">A brand</option></select></label>
      <label>Which category / brand<select name="scopeId"><option value="">—</option><optgroup label="Categories">${A.ref.categories.map((c) => html`<option value="c${c.id}">${c.name}</option>`)}</optgroup><optgroup label="Brands">${A.ref.brands.map((b) => html`<option value="b${b.id}">${b.name}</option>`)}</optgroup></select></label>
      <label>Change<select name="field"><option value="price">Selling price</option><option value="mrp">MRP</option></select></label>
      <label>By percent <small>(e.g. -10 for 10% off, 5 for +5%)</small><input name="percent" type="number" step="0.1" required></label>
      <label class="check full"><input type="checkbox" name="round" checked> Round to friendly prices (e.g. ₹1,000 → ₹999)</label>
      <div class="full row"><button class="btn btn-ghost" name="mode" value="preview">Preview</button><button class="btn" name="mode" value="apply" type="submit">Apply changes</button></div>
    </form><div id="preview"></div></div><div id="coupons"></div>`);
  const form = $('#bulk');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const apply = e.submitter?.value === 'apply';
    const d = formData(form);
    const body = { scope: d.scope, field: d.field, percent: Number(d.percent), round: d.round, apply };
    if (d.scope !== 'all') {
      if (!d.scopeId || d.scopeId[0] !== d.scope[0]) { toast(`Choose a ${d.scope} in the second box`, 'error'); return; }
      body.scopeId = Number(d.scopeId.slice(1));
    }
    if (apply && !confirm('Apply these price changes now?')) return;
    try {
      const r = await api('/api/admin/pricing/bulk', { method: 'POST', body });
      if (apply) { toast(`${r.updated} product prices updated`, 'success'); $('#preview').innerHTML = ''; return; }
      mount($('#preview'), html`<h3>Preview (${r.count} products${r.count > 50 ? ', first 50 shown' : ''})</h3><div class="table-wrap"><table><tr><th>Product</th><th class="num">MRP</th><th class="num">Price</th></tr>
        ${r.preview.map((c) => html`<tr><td>${c.title}</td><td class="num">${c.oldMrp !== c.mrp ? html`<s class="muted">${money(c.oldMrp)}</s> ` : ''}${money(c.mrp)}</td><td class="num">${c.oldPrice !== c.price ? html`<s class="muted">${money(c.oldPrice)}</s> ` : ''}${money(c.price)}</td></tr>`)}</table></div>`);
    } catch (err) { showError(err, form); }
  });
  await crudTable(CRUD.coupons, $('#coupons'));
}

// ------------------------------------------------------------------ users
async function viewUsers() {
  const q = hashQuery();
  const v = shell('Users & roles', html`<button class="btn btn-sm" id="add-user">+ Add staff / admin</button>`);
  const [users, me] = await Promise.all([api(`/api/admin/users?${q}`), api('/api/admin/me')]);
  mount(v, html`<div class="card">
    <form class="toolbar" id="filters"><input type="search" name="q" placeholder="Name, email, phone" value="${q.get('q') || ''}">
      <select name="role"><option value="">All roles</option>${['admin', 'staff', 'customer'].map((r) => html`<option ${q.get('role') === r ? 'selected' : ''}>${r}</option>`)}</select><button class="btn btn-ghost btn-sm">Search</button></form>
    <div class="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th class="num">Orders</th><th class="num">Spent</th><th>Joined</th><th>Status</th><th></th></tr></thead>
    <tbody>${users.map((u) => html`<tr><td><b>${u.name}</b></td><td>${u.email}</td><td>${u.phone}</td><td>${statusTag(u.role)}</td><td class="num">${u.orders}</td><td class="num">${money(u.spent)}</td><td>${date(u.created_at)}</td>
      <td>${statusTag(u.active ? 'active' : 'hidden')}</td><td><button class="btn btn-ghost btn-sm" data-edit="${u.id}">Edit</button></td></tr>`)}</tbody></table></div></div>
    <div class="card"><h2>Role permissions</h2><div class="grid2">${['admin', 'staff'].map((role) => html`<div><h3>${role}</h3><ul class="perm-list">${Object.entries(me.allPermissions)
      .filter(([p]) => role === 'admin' || ['dashboard', 'catalog', 'orders', 'reports', 'content', 'messages'].includes(p)).map(([, label]) => html`<li>${label}</li>`)}</ul></div>`)}</div>
      <p class="muted small">Customers can only use the storefront. Staff cannot manage users, pricing, settings or backups.</p></div>
    <div class="card"><div class="row"><h2>Audit log</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" id="load-audit">Show recent activity</button></div><div id="audit"></div></div>`);
  $('#filters').addEventListener('submit', (e) => { e.preventDefault(); setHashQuery(new URLSearchParams(Object.entries(formData(e.target)).filter(([, val]) => val))); });
  const roleOptions = (cur) => ['customer', 'staff', 'admin'].map((r) => [r, r]).map(([val, l]) => html`<option value="${val}" ${cur === val ? 'selected' : ''}>${l}</option>`);
  $('#add-user').onclick = () => openModal('Add user', html`<form class="form-grid"><label>Name<input name="name" required></label><label>Email<input name="email" type="email" required></label>
    <label>Phone<input name="phone"></label><label>Role<select name="role">${roleOptions('staff')}</select></label><label class="full">Password <small>(min 8 characters – share it securely)</small><input name="password" type="password" minlength="8" required autocomplete="new-password"></label>
    <div class="modal-foot full"><button class="btn" type="submit">Create user</button></div></form>`,
  async (d) => { await api('/api/admin/users', { method: 'POST', body: d }); toast('User created', 'success'); route(); });
  v.addEventListener('click', (e) => {
    const b = e.target.closest('[data-edit]');
    if (!b) return;
    const u = users.find((x) => x.id === Number(b.dataset.edit));
    openModal(`Edit ${u.email}`, html`<form class="form-grid"><label>Name<input name="name" required value="${u.name}"></label><label>Phone<input name="phone" value="${u.phone}"></label>
      <label>Role<select name="role">${roleOptions(u.role)}</select></label><label class="check" style="margin-top:28px"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> Account active</label>
      <label class="full">Set new password <small>(leave blank to keep current; signs the user out everywhere)</small><input name="password" type="password" minlength="8" autocomplete="new-password"></label>
      <div class="modal-foot full"><button class="btn" type="submit">Save</button></div></form>`,
    async (d) => { if (!d.password) delete d.password; await api(`/api/admin/users/${u.id}`, { method: 'PUT', body: d }); toast('User updated', 'success'); route(); });
  });
  $('#load-audit').onclick = async () => {
    const rows = await api('/api/admin/audit');
    mount($('#audit'), html`<div class="table-wrap"><table><tr><th>When</th><th>User</th><th>Action</th><th>Detail</th></tr>${rows.map((r) => html`<tr><td>${dateTime(r.created_at)}</td><td>${r.email || '—'}</td><td>${r.action}</td><td class="small">${r.detail}</td></tr>`)}</table></div>`);
  };
}

// ------------------------------------------------------------------ reports
async function viewReports() {
  const q = hashQuery();
  const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() + 5.5 * 3600e3 - 29 * 86400e3).toISOString().slice(0, 10);
  if (!q.get('from')) q.set('from', monthAgo);
  if (!q.get('to')) q.set('to', today);
  const v = shell('Reports', html`<button class="btn btn-ghost btn-sm" data-download="/api/admin/reports/sales.csv?${q}">Sales CSV</button>
    <button class="btn btn-ghost btn-sm" data-download="/api/admin/reports/sales.pdf?${q}">Sales PDF</button>
    <button class="btn btn-ghost btn-sm" data-download="/api/admin/reports/inventory.csv">Inventory CSV</button><button class="btn btn-ghost btn-sm" data-print>Print</button>`);
  const r = await api(`/api/admin/reports/sales?${q}`);
  mount(v, html`<form class="toolbar card" id="range"><label class="row" style="margin:0">From<input type="date" name="from" value="${q.get('from')}"></label>
      <label class="row" style="margin:0">To<input type="date" name="to" value="${q.get('to')}"></label><button class="btn btn-sm">Update</button>
      ${[[7, 'Last 7 days'], [30, 'Last 30 days'], [90, 'Last 90 days']].map(([n, l]) => html`<button type="button" class="btn btn-ghost btn-sm" data-days="${n}">${l}</button>`)}</form>
    <p class="muted">Period ${r.from} to ${r.to}. Revenue excludes cancelled and returned orders.</p>
    <div class="kpis"><div class="kpi"><span>Revenue</span><b>${money(r.totals.revenue)}</b></div><div class="kpi"><span>Orders</span><b>${r.totals.orders}</b></div>
      <div class="kpi"><span>Items sold</span><b>${r.totals.items}</b></div><div class="kpi"><span>Average order</span><b>${money(r.totals.average)}</b></div><div class="kpi"><span>Discounts given</span><b>${money(r.totals.discount)}</b></div></div>
    <div class="card"><h2>Daily revenue</h2>${svgBarChart(r.daily, 'revenue', 'date', money)}</div>
    <div class="grid2">
      <div class="card"><h2>Top products</h2><table><tr><th>Product</th><th class="num">Qty</th><th class="num">Revenue</th></tr>${r.topProducts.map((p) => html`<tr><td>${p.title}</td><td class="num">${p.qty}</td><td class="num">${money(p.revenue)}</td></tr>`)}</table>${r.topProducts.length ? '' : html`<p class="muted">No sales in this period.</p>`}</div>
      <div><div class="card"><h2>By category</h2><table><tr><th>Category</th><th class="num">Qty</th><th class="num">Revenue</th></tr>${r.byCategory.map((c) => html`<tr><td>${c.name}</td><td class="num">${c.qty}</td><td class="num">${money(c.revenue)}</td></tr>`)}</table></div>
        <div class="card"><h2>By payment method</h2><table><tr><th>Method</th><th class="num">Orders</th><th class="num">Revenue</th></tr>${r.byPayment.map((p) => html`<tr><td>${p.method.toUpperCase()}</td><td class="num">${p.orders}</td><td class="num">${money(p.revenue)}</td></tr>`)}</table></div>
        <div class="card"><h2>Orders by status</h2><table>${r.byStatus.map((s) => html`<tr><td>${statusTag(s.status)}</td><td class="num">${s.orders}</td></tr>`)}</table></div></div>
    </div>
    <div class="card"><h2>Daily breakdown</h2><div class="table-wrap"><table><tr><th>Date</th><th class="num">Orders</th><th class="num">Items</th><th class="num">Revenue</th></tr>${r.daily.map((d) => html`<tr><td>${d.date}</td><td class="num">${d.orders}</td><td class="num">${d.items}</td><td class="num">${money(d.revenue)}</td></tr>`)}</table></div></div>`);
  $('#range').addEventListener('submit', (e) => { e.preventDefault(); setHashQuery(new URLSearchParams(formData(e.target))); });
  $$('[data-days]').forEach((b) => b.addEventListener('click', () => {
    const n = Number(b.dataset.days);
    setHashQuery(new URLSearchParams({ from: new Date(Date.now() + 5.5 * 3600e3 - (n - 1) * 86400e3).toISOString().slice(0, 10), to: today }));
  }));
}

// ------------------------------------------------------------------ content
async function viewContent() {
  const tab = hashQuery().get('tab') || 'banners';
  const v = shell('Website content');
  mount(v, html`<div class="tabs">${[['banners', 'Banners'], ['pages', 'Pages & policies'], ['testimonials', 'Testimonials']].map(([t, l]) => html`<a href="#/content?tab=${t}" class="${tab === t ? 'active' : ''}">${l}</a>`)}</div><div id="tab"></div>
    <p class="muted small">Announcement bar text, contact details and trust badges are edited in <a href="#/settings">Settings</a>.</p>`);
  await crudTable(CRUD[tab] || CRUD.banners, $('#tab'));
}

// ------------------------------------------------------------------ messages
async function viewMessages() {
  const tab = hashQuery().get('tab') || 'messages';
  const v = shell('Messages', tab === 'subscribers' ? html`<button class="btn btn-ghost btn-sm" data-download="/api/admin/subscribers.csv">Export CSV</button>` : '');
  const d = await api('/api/admin/messages');
  const unread = d.messages.filter((m) => !m.is_read).length;
  const pendingAlerts = d.alerts.filter((a) => !a.notified).length;
  mount(v, html`<div class="tabs">${[['messages', `Contact messages${unread ? ` (${unread})` : ''}`], ['alerts', `Back-in-stock requests${pendingAlerts ? ` (${pendingAlerts})` : ''}`], ['subscribers', `Newsletter (${d.subscribers.length})`]]
    .map(([t, l]) => html`<a href="#/messages?tab=${t}" class="${tab === t ? 'active' : ''}">${l}</a>`)}</div>
    <div class="card">${tab === 'messages' ? (d.messages.length ? html`<div class="table-wrap"><table><tr><th>Received</th><th>From</th><th>Message</th><th></th></tr>${d.messages.map((m) => html`<tr style="${m.is_read ? '' : 'font-weight:700'}">
        <td>${dateTime(m.created_at)}</td><td>${m.name}<br><a href="mailto:${m.email}">${m.email}</a>${m.phone ? html`<br>${m.phone}` : ''}</td><td style="white-space:pre-wrap;font-weight:400">${m.message}</td>
        <td style="white-space:nowrap"><button class="btn btn-ghost btn-sm" data-read="${m.id}" data-val="${m.is_read ? 0 : 1}">${m.is_read ? 'Mark unread' : 'Mark read'}</button> <button class="btn btn-danger btn-sm" data-del-msg="${m.id}">Delete</button></td></tr>`)}</table></div>` : html`<p class="empty">No messages.</p>`)
    : tab === 'alerts' ? (d.alerts.length ? html`<div class="table-wrap"><table><tr><th>Requested</th><th>Email</th><th>Product</th><th class="num">Stock now</th><th></th></tr>${d.alerts.map((a) => html`<tr>
        <td>${date(a.created_at)}</td><td><a href="mailto:${a.email}?subject=${encodeURIComponent(`${a.title} is back in stock`)}">${a.email}</a></td><td><a href="#/products/${a.product_id}">${a.title}</a></td>
        <td class="num ${a.stock ? 'ok' : 'bad'}">${a.stock}</td><td>${a.notified ? html`<span class="muted">Notified</span>` : html`<button class="btn btn-ghost btn-sm" data-notified="${a.id}">Mark notified</button>`}</td></tr>`)}</table></div>` : html`<p class="empty">No requests.</p>`)
    : (d.subscribers.length ? html`<table><tr><th>Email</th><th>Subscribed</th></tr>${d.subscribers.map((s) => html`<tr><td>${s.email}</td><td>${date(s.created_at)}</td></tr>`)}</table>` : html`<p class="empty">No subscribers yet.</p>`)}</div>`);
  v.addEventListener('click', async (e) => {
    const rd = e.target.closest('[data-read]');
    const del = e.target.closest('[data-del-msg]');
    const nt = e.target.closest('[data-notified]');
    try {
      if (rd) { await api(`/api/admin/messages/${rd.dataset.read}`, { method: 'PUT', body: { is_read: rd.dataset.val === '1' } }); route(); }
      if (del && confirm('Delete this message?')) { await api(`/api/admin/messages/${del.dataset.delMsg}`, { method: 'DELETE' }); route(); }
      if (nt) { await api(`/api/admin/stock-alerts/${nt.dataset.notified}`, { method: 'PUT' }); route(); }
    } catch (err) { showError(err); }
  });
}

// ------------------------------------------------------------------ settings
async function viewSettings() {
  const v = shell('Settings');
  const s = await api('/api/admin/settings');
  const text = (k, l, extra = '') => html`<label>${l}<input name="${k}" value="${s[k] || ''}" ${raw(extra)}></label>`;
  mount(v, html`<form id="settings">
    <div class="card"><h2>Store details</h2><div class="form-grid">${text('store_name', 'Store name', 'required')}${text('tagline', 'Tagline')}
      ${text('phone', 'Phone')}${text('whatsapp', 'WhatsApp number (with country code, digits only, e.g. 919800000000)')}${text('email', 'Email', 'type="email"')}${text('gstin', 'GSTIN (shown on invoices)')}
      <label class="full">Address<textarea name="address" rows="2">${s.address || ''}</textarea></label></div></div>
    <div class="card"><h2>Announcement & trust badges</h2><label>Announcement bar <small>(leave empty to hide)</small><input name="announcement" value="${s.announcement || ''}"></label>
      <div class="form-grid">${text('trust_1', 'Badge 1')}${text('trust_2', 'Badge 2')}${text('trust_3', 'Badge 3')}${text('trust_4', 'Badge 4')}</div></div>
    <div class="card"><h2>Shipping & payments</h2><div class="form-grid">
      <label>Delivery fee (₹)<input name="shipping_fee" type="number" min="0" step="0.01" value="${rupeeVal(Number(s.shipping_fee))}"></label>
      <label>Free delivery above (₹, 0 = always free)<input name="free_shipping_min" type="number" min="0" step="0.01" value="${rupeeVal(Number(s.free_shipping_min)) || 0}"></label>
      <label class="check"><input type="checkbox" name="cod_enabled" ${s.cod_enabled === '1' ? 'checked' : ''}> Cash on Delivery enabled</label>
      <label class="check"><input type="checkbox" name="upi_enabled" ${s.upi_enabled === '1' ? 'checked' : ''}> UPI (pay after ordering) enabled</label>
      ${text('upi_id', 'UPI ID')}<label>Low-stock warning at<input name="low_stock_threshold" type="number" min="0" value="${s.low_stock_threshold}"></label></div></div>
    <div class="card"><h2>Social links</h2><div class="form-grid">${text('facebook', 'Facebook URL')}${text('instagram', 'Instagram URL')}${text('youtube', 'YouTube URL')}</div></div>
    <button class="btn">Save settings</button></form>`);
  $('#settings').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/admin/settings', { method: 'PUT', body: formData(e.target) }); toast('Settings saved', 'success'); } catch (err) { showError(err, e.target); }
  });
}

// ------------------------------------------------------------------ backup
async function viewBackup() {
  const v = shell('Backup & restore');
  mount(v, html`<div class="grid2">
    <div class="card"><h2>Download a backup</h2><p>One JSON file containing all products, categories, orders, customers, settings, pages and uploaded images. Keep copies somewhere safe (e.g. Google Drive) and take one at least weekly.</p>
      <button class="btn" data-download="/api/admin/backup">Download backup</button></div>
    <div class="card"><h2>Restore from backup</h2><p class="bad"><b>Warning:</b> restoring replaces <u>all</u> current store data with the backup's contents. Everyone, including you, will be signed out.</p>
      <form id="restore"><label>Backup file (.json)<input type="file" name="file" accept="application/json,.json" required></label>
      <label class="check"><input type="checkbox" name="confirm" required> I understand that current data will be replaced</label><button class="btn btn-danger">Restore</button></form></div></div>`);
  $('#restore').addEventListener('submit', async (e) => {
    e.preventDefault();
    const file = e.target.file.files[0];
    if (!file) return;
    if (!confirm(`Restore “${file.name}”? This replaces everything.`)) return;
    try {
      const r = await api('/api/admin/restore', { method: 'POST', rawBody: file, contentType: 'application/json' });
      alert(`${r.message}\nRestored ${Object.values(r.tables).reduce((a, b) => a + b, 0)} records and ${r.files} images.`);
      location.reload();
    } catch (err) { showError(err, e.target); }
  });
}

start();
