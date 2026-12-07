'use strict';
/* Shobha Mart 5.0.0 — single-page front end. No inline scripts (strict CSP). */
(() => {
  // ---------- safe templating: every interpolated value is HTML-escaped ----------
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const val = (v) => (v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join('') : esc(v));
  const html = (strings, ...vals) => new Raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? val(vals[i]) : ''), ''));

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const app = $('#app');
  const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
  const money = (n) => inr.format(Number(n) || 0);
  const today = () => new Date().toISOString().slice(0, 10);
  const fmtDate = (d) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const fmtTime = (ms) => new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  const state = { status: null, csrf: null, user: null, settings: null };

  // ---------- API ----------
  async function api(path, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.csrf && method !== 'GET') headers['X-CSRF-Token'] = state.csrf;
    const res = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: 'same-origin' });
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (res.status === 401 && path !== '/login' && path !== '/unlock') { await boot(); throw new Error(data.error || 'Please log in.'); }
    if (res.status === 423 && path !== '/login') { showLock(); throw new Error(data.error || 'Locked'); }
    if (!res.ok) { const e = new Error(data.error || `Error ${res.status}`); e.data = data; throw e; }
    return data;
  }

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  // Logo from assets/logo.png; falls back to a monogram if the file is missing.
  function logo(cls = '') {
    return html`<img class="logo ${cls}" src="/assets/logo.png" alt="Shobha Mart logo" data-logo>`;
  }
  function wireLogos(root = document) {
    $$('img[data-logo]', root).forEach((img) => {
      const fallback = () => {
        const d = document.createElement('div');
        d.className = img.className.replace('logo', 'logo-mark');
        d.textContent = 'SM';
        d.setAttribute('aria-label', 'Shobha Mart');
        img.replaceWith(d);
      };
      if (img.complete && img.naturalWidth === 0) fallback(); else img.addEventListener('error', fallback, { once: true });
    });
  }
  function render(target, content) {
    target.innerHTML = val(content);
    wireLogos(target);
  }

  function formData(form) {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
    return o;
  }
  function showError(form, msg) {
    let box = $('.error', form);
    if (!box) { box = document.createElement('div'); box.className = 'error'; form.prepend(box); }
    box.textContent = msg;
  }
  // Handles submit with busy state + inline error.
  function onSubmit(form, fn) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', form);
      if (btn) btn.disabled = true;
      try { await fn(formData(form)); } catch (err) { showError(form, err.message); } finally { if (btn) btn.disabled = false; }
    });
  }

  // ---------- modal ----------
  function modal(title, body, { onOpen } = {}) {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = val(html`<div class="modal" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2>${body}</div>`);
    document.body.appendChild(bg);
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
    const first = $('input, select, textarea, button', bg);
    if (first) first.focus();
    if (onOpen) onOpen(bg, close);
    return { el: bg, close };
  }
  const confirmBox = (title, text, okLabel = 'Delete') => new Promise((resolve) => {
    modal(title, html`<p>${text}</p><div class="actions"><button class="ghost" data-close>Cancel</button><button class="red" data-ok>${okLabel}</button></div>`, {
      onOpen(el, close) { $('[data-ok]', el).addEventListener('click', () => { close(); resolve(true); }); el.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === el) resolve(false); }); },
    });
  });

  // ---------- icons ----------
  const icon = (d) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${new Raw(d)}</svg>`;
  const ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    khata: '<path d="M4 4h12a4 4 0 0 1 4 4v12H8a4 4 0 0 1-4-4z"/><path d="M8 9h8M8 13h6"/>',
    bill: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
    items: '<path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  };

  // ---------- boot / auth ----------
  async function boot() {
    const s = await fetch('/api/status', { credentials: 'same-origin' }).then((r) => r.json());
    state.status = s; state.csrf = s.csrf; state.user = s.user;
    document.title = `${s.shop.shop_name} ${s.version}`;
    if (s.setupNeeded) return showSetup();
    if (!s.user) return showLogin();
    if (s.locked) return showLock();
    startIdleTimer();
    route();
  }

  function authLayout(formHtml) {
    const s = state.status;
    render(app, html`<div class="auth">
      <div class="auth-brand">
        ${logo('logo-lg')}
        <h1>${s.shop.shop_name}</h1>
        <div>Business Management Software · v${s.version}</div>
        <ul>
          <li>Digital khata: track who owes you and whom you owe</li>
          <li>GST billing with printable invoices</li>
          <li>Stock with low-stock alerts</li>
          <li>Protected by password, PIN app lock and encrypted backups</li>
        </ul>
      </div>
      <div class="auth-form">${formHtml}</div>
    </div>`);
    return $('form', app);
  }

  function showSetup() {
    const form = authLayout(html`<form autocomplete="off">
      <h2>Set up Shobha Mart</h2>
      <p class="muted small">Create the owner account. You can add staff later.</p>
      <label>Shop name<input name="shopName" value="Shobha Mart" required maxlength="100"></label>
      <label>Your name<input name="name" required maxlength="100" autocomplete="name"></label>
      <label>Username<input name="username" required minlength="3" maxlength="40" autocomplete="username" pattern="[a-zA-Z0-9_.\\-]{3,40}"></label>
      <label>Password (8+ characters, letters and numbers)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <label>App-lock PIN (4–6 digits)<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" required class="pin-input" autocomplete="off"></label>
      <button type="submit" style="width:100%">Create account</button>
    </form>`);
    onSubmit(form, async (d) => { await api('/setup', { method: 'POST', body: d }); await boot(); location.hash = '#/home'; });
  }

  function showLogin() {
    const form = authLayout(html`<form>
      <h2>Log in</h2>
      <label>Username<input name="username" required autocomplete="username"></label>
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <button type="submit" style="width:100%">Log in</button>
      <p class="muted small" style="margin-bottom:0">Account locks for 15 minutes after 5 wrong attempts.</p>
    </form>`);
    onSubmit(form, async (d) => { await api('/login', { method: 'POST', body: d }); await boot(); });
  }

  function showLock() {
    stopIdleTimer();
    const form = authLayout(html`<form autocomplete="off">
      <div style="text-align:center">${icon(ICONS.lock)}</div>
      <h2 style="text-align:center">App locked</h2>
      <p class="muted small" style="text-align:center">Hi ${state.user ? state.user.name : ''}, enter your PIN to continue.</p>
      <label>PIN<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" required class="pin-input" autocomplete="off" autofocus></label>
      <button type="submit" style="width:100%">Unlock</button>
      <p style="text-align:center;margin-bottom:0"><button type="button" class="link" data-logout>Log out instead</button></p>
    </form>`);
    $('svg', form).style.cssText = 'width:36px;height:36px;color:var(--brand)';
    $('[data-logout]', form).addEventListener('click', logout);
    onSubmit(form, async (d) => {
      try {
        await api('/unlock', { method: 'POST', body: d });
        startIdleTimer(); route();
      } catch (e) {
        if (e.data && e.data.signedOut) { await boot(); return; }
        $('input', form).value = '';
        throw e;
      }
    });
  }

  async function logout() {
    try { await api('/logout', { method: 'POST' }); } catch { /* ignore */ }
    stopIdleTimer();
    state.user = null; state.csrf = null;
    location.hash = '';
    boot();
  }
  async function lockNow() {
    try { await api('/lock', { method: 'POST' }); } catch { /* ignore */ }
    showLock();
  }

  // Auto-lock after inactivity (configurable per device in Settings → Security).
  let idleTimer = null;
  const autoLockMins = () => { try { return Number(localStorage.getItem('sm_autolock')) || 5; } catch { return 5; } };
  const resetIdle = () => { clearTimeout(idleTimer); idleTimer = setTimeout(lockNow, autoLockMins() * 60000); };
  function startIdleTimer() {
    ['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, resetIdle, { passive: true }));
    resetIdle();
  }
  function stopIdleTimer() {
    clearTimeout(idleTimer);
    ['click', 'keydown', 'touchstart', 'scroll'].forEach((ev) => document.removeEventListener(ev, resetIdle));
  }

  // ---------- shell ----------
  const NAV = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'khata', label: 'Khata', icon: 'khata' },
    { id: 'billing', label: 'New bill', icon: 'bill' },
    { id: 'items', label: 'Items', icon: 'items' },
    { id: 'bills', label: 'Bills', icon: 'list' },
    { id: 'reports', label: 'Reports', icon: 'chart', owner: true },
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];
  const MOBILE_NAV = ['home', 'khata', 'billing', 'items', 'settings'];

  function shell(active, title) {
    const isOwner = state.user.role === 'owner';
    const items = NAV.filter((n) => !n.owner || isOwner);
    const link = (n) => html`<a href="#/${n.id}" class="${n.id === active ? 'active' : ''}">${icon(ICONS[n.icon])}<span>${n.label}</span></a>`;
    render(app, html`<div class="shell">
      <aside class="side">
        <div class="brandline">${logo()}<div><strong>${state.status.shop.shop_name}</strong><span class="muted small">v${state.status.version}</span></div></div>
        <nav class="nav">${items.map(link)}</nav>
        <div class="spacer"></div>
        <div class="muted small" style="padding:.5rem .75rem">Signed in as <strong>${state.user.name}</strong> (${state.user.role})</div>
      </aside>
      <div class="main">
        <header class="topbar">
          <h1>${title}</h1>
          <span class="who">${state.user.name}</span>
          <button type="button" data-lock title="Lock now">${icon(ICONS.lock)}<span>Lock</span></button>
          <button type="button" data-logout>Log out</button>
        </header>
        <main class="content" id="view"></main>
      </div>
      <nav class="bottomnav">${items.filter((n) => MOBILE_NAV.includes(n.id)).map(link)}</nav>
    </div>`);
    $$('.topbar svg', app).forEach((s) => { s.style.cssText = 'width:18px;height:18px'; });
    $('[data-lock]', app).addEventListener('click', lockNow);
    $('[data-logout]', app).addEventListener('click', logout);
    return $('#view', app);
  }

  // ---------- router ----------
  const ROUTES = {};
  async function route() {
    if (!state.user) return;
    const [name = 'home', arg] = location.hash.replace(/^#\/?/, '').split('/');
    const fn = ROUTES[name] || ROUTES.home;
    try { await fn(arg); } catch (e) { if (e.message !== 'Locked') toast(e.message); }
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  // ---------- Home ----------
  ROUTES.home = async () => {
    const view = shell('home', 'Home');
    const d = await api('/dashboard');
    render(view, html`
      <div class="tiles">
        <div class="tile brand"><div class="label">Today's sales</div><div class="value num">${money(d.today.total)}</div><div class="muted small">${d.today.bills} bill(s)</div></div>
        <div class="tile brand"><div class="label">This month</div><div class="value num">${money(d.month.total)}</div><div class="muted small">${d.month.bills} bill(s)</div></div>
        <div class="tile get"><div class="label">You will get</div><div class="value num get">${money(d.toGet)}</div><div class="muted small">from customers & suppliers</div></div>
        <div class="tile give"><div class="label">You will give</div><div class="value num give">${money(d.toGive)}</div><div class="muted small">to customers & suppliers</div></div>
      </div>
      <div class="row" style="margin-bottom:1rem">
        <a class="btn" href="#/billing">+ New bill</a>
        <a class="btn ghost" href="#/khata">Open khata</a>
        <a class="btn ghost" href="#/items">Manage items</a>
      </div>
      <div class="bill-grid">
        <div class="card">
          <div class="card-head"><h2>Recent bills</h2><a href="#/bills">See all</a></div>
          ${d.recent.length ? html`<div class="table-wrap"><table><thead><tr><th>Bill</th><th>Customer</th><th class="right">Total</th></tr></thead><tbody>
            ${d.recent.map((r) => html`<tr class="click" data-href="#/invoice/${r.id}"><td>${r.number}<div class="muted small">${fmtDate(r.date)}</div></td><td>${r.customer_name}${r.paid < r.total ? html` <span class="badge red">due</span>` : ''}</td><td class="right num">${money(r.total)}</td></tr>`)}
          </tbody></table></div>` : html`<div class="empty">No bills yet. <a href="#/billing">Make the first one</a>.</div>`}
        </div>
        <div class="card">
          <div class="card-head"><h2>Low stock</h2><a href="#/items">Items</a></div>
          ${d.lowStock.length ? d.lowStock.map((p) => html`<div class="party" data-href="#/items"><div class="grow"><div class="name">${p.name}</div><div class="muted small">Alert at ${p.min_stock}</div></div><span class="badge low">${p.stock} left</span></div>`)
            : html`<div class="empty">All items are well stocked.</div>`}
        </div>
      </div>`);
    linkRows(view);
  };
  function linkRows(root) {
    $$('[data-href]', root).forEach((el) => el.addEventListener('click', () => { location.hash = el.dataset.href; }));
  }

  // ---------- Khata ----------
  let khataKind = 'customer';
  ROUTES.khata = async (id) => {
    if (id) return partyView(Number(id));
    const view = shell('khata', 'Khata');
    render(view, html`
      <div class="tabs" role="tablist">
        <button type="button" data-kind="customer" class="${khataKind === 'customer' ? 'active' : ''}">Customers</button>
        <button type="button" data-kind="supplier" class="${khataKind === 'supplier' ? 'active' : ''}">Suppliers</button>
      </div>
      <div class="tiles" id="khata-tiles"></div>
      <div class="card">
        <div class="row" style="margin-bottom:.5rem"><input type="search" id="q" placeholder="Search name or phone" aria-label="Search"><button type="button" class="shrink" id="add">+ Add ${khataKind}</button></div>
        <div id="list"></div>
      </div>`);
    $$('[data-kind]', view).forEach((b) => b.addEventListener('click', () => { khataKind = b.dataset.kind; ROUTES.khata(); }));
    $('#add', view).addEventListener('click', () => partyForm({ kind: khataKind }));
    const load = async () => {
      const rows = await api(`/parties?kind=${khataKind}&q=${encodeURIComponent($('#q', view).value)}`);
      const get = rows.filter((r) => r.balance > 0).reduce((a, r) => a + r.balance, 0);
      const give = rows.filter((r) => r.balance < 0).reduce((a, r) => a - r.balance, 0);
      render($('#khata-tiles', view), html`
        <div class="tile get"><div class="label">You will get</div><div class="value num get">${money(get)}</div></div>
        <div class="tile give"><div class="label">You will give</div><div class="value num give">${money(give)}</div></div>`);
      render($('#list', view), rows.length ? rows.map((r) => html`
        <div class="party" data-href="#/khata/${r.id}">
          <div class="avatar">${initials(r.name)}</div>
          <div class="grow"><div class="name">${r.name}</div><div class="muted small">${r.phone || 'No phone'}${r.last_entry ? ` · ${fmtTime(r.last_entry)}` : ''}</div></div>
          <div class="amt">${r.balance === 0 ? html`<span class="muted">Settled</span>` : html`<div class="num ${r.balance > 0 ? 'get' : 'give'}">${money(Math.abs(r.balance))}</div><div class="muted small">${r.balance > 0 ? "You'll get" : "You'll give"}</div>`}</div>
        </div>`) : html`<div class="empty">No ${khataKind}s yet.</div>`);
      linkRows($('#list', view));
    };
    let t; $('#q', view).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
    await load();
  };

  function partyForm(p = {}, onDone) {
    const editing = !!p.id;
    modal(editing ? 'Edit details' : `Add ${p.kind || 'customer'}`, html`<form>
      <label>Name<input name="name" required maxlength="100" value="${p.name || ''}"></label>
      <label>Phone<input name="phone" type="tel" maxlength="20" value="${p.phone || ''}" placeholder="98XXXXXXXX"></label>
      <label>Type<select name="kind"><option value="customer" ${p.kind !== 'supplier' ? 'selected' : ''}>Customer</option><option value="supplier" ${p.kind === 'supplier' ? 'selected' : ''}>Supplier</option></select></label>
      <label>Address<textarea name="address" maxlength="300">${p.address || ''}</textarea></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Save</button></div>
    </form>`, {
      onOpen(el, close) {
        onSubmit($('form', el), async (d) => {
          const r = editing ? await api(`/parties/${p.id}`, { method: 'PUT', body: d }) : await api('/parties', { method: 'POST', body: d });
          close(); toast('Saved');
          if (onDone) onDone(r); else if (!editing) location.hash = `#/khata/${r.id}`; else route();
        });
      },
    });
  }

  async function partyView(id) {
    const view = shell('khata', 'Khata');
    const p = await api(`/parties/${id}`);
    const isOwner = state.user.role === 'owner';
    const reminder = p.balance > 0 && p.phone
      ? `https://wa.me/${p.phone.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}?text=${encodeURIComponent(`Namaskar ${p.name}, your pending balance at ${state.status.shop.shop_name} is ${money(p.balance)}. Please pay at your convenience. Thank you!`)}`
      : null;
    let running = p.balance;
    render(view, html`
      <p class="no-print"><a href="#/khata">← All ${p.kind}s</a></p>
      <div class="card">
        <div class="card-head">
          <div style="display:flex;gap:.75rem;align-items:center"><div class="avatar">${initials(p.name)}</div><div><h2>${p.name}</h2><div class="muted small">${p.phone || 'No phone'} · ${p.kind}</div></div></div>
          <div class="inline-actions">
            ${reminder ? html`<a class="btn ghost" href="${reminder}" target="_blank" rel="noopener noreferrer">Send reminder</a>` : ''}
            <button type="button" class="ghost" id="edit">Edit</button>
            ${isOwner ? html`<button type="button" class="danger" id="del">Delete</button>` : ''}
          </div>
        </div>
        <div class="tile ${p.balance >= 0 ? 'get' : 'give'}" style="box-shadow:none;background:var(--bg)">
          <div class="label">${p.balance > 0 ? 'You will get' : p.balance < 0 ? 'You will give' : 'Balance'}</div>
          <div class="value num ${p.balance > 0 ? 'get' : p.balance < 0 ? 'give' : ''}">${money(Math.abs(p.balance))}</div>
        </div>
      </div>
      <div class="card">
        <h2>Entries</h2>
        ${p.entries.length ? html`<div class="table-wrap"><table><thead><tr><th>Date / note</th><th class="right">You gave</th><th class="right">You got</th><th class="right">Balance</th>${isOwner ? html`<th></th>` : ''}</tr></thead><tbody>
          ${p.entries.map((e) => {
            const bal = running; running -= e.type === 'gave' ? e.amount : -e.amount;
            return html`<tr>
              <td>${fmtDate(e.date)}<div class="muted small">${e.note || (e.invoice_number ? `Bill ${e.invoice_number}` : '')}${e.by_name ? ` · by ${e.by_name}` : ''}</div></td>
              <td class="right num get">${e.type === 'gave' ? money(e.amount) : ''}</td>
              <td class="right num give">${e.type === 'got' ? money(e.amount) : ''}</td>
              <td class="right num muted small">${money(Math.abs(bal))} ${bal > 0 ? 'get' : bal < 0 ? 'give' : ''}</td>
              ${isOwner ? html`<td class="right">${e.invoice_id ? '' : html`<button type="button" class="link" data-del-entry="${e.id}" aria-label="Delete entry">✕</button>`}</td>` : ''}
            </tr>`;
          })}
        </tbody></table></div>` : html`<div class="empty">No entries yet. Use the buttons below.</div>`}
      </div>
      <div class="ledger-actions no-print">
        <button type="button" class="red" data-entry="gave">YOU GAVE ₹</button>
        <button type="button" class="green" data-entry="got">YOU GOT ₹</button>
      </div>`);
    $('#edit', view).addEventListener('click', () => partyForm(p));
    if ($('#del', view)) {
      $('#del', view).addEventListener('click', async () => {
        if (!(await confirmBox('Delete this party?', `${p.name} and all ${p.entries.length} khata entries will be deleted. Bills stay.`))) return;
        await api(`/parties/${id}`, { method: 'DELETE' }); toast('Deleted'); location.hash = '#/khata';
      });
    }
    $$('[data-del-entry]', view).forEach((b) => b.addEventListener('click', async () => {
      if (!(await confirmBox('Delete entry?', 'This entry will be removed from the khata. The action is recorded in the audit log.'))) return;
      await api(`/entries/${b.dataset.delEntry}`, { method: 'DELETE' }); toast('Entry deleted'); partyView(id);
    }));
    $$('[data-entry]', view).forEach((b) => b.addEventListener('click', () => {
      const type = b.dataset.entry;
      modal(type === 'gave' ? `You gave to ${p.name}` : `You got from ${p.name}`, html`<form>
        <label>Amount (₹)<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" required style="font-size:1.4rem"></label>
        <label>Note (optional)<input name="note" maxlength="200" placeholder="${type === 'gave' ? 'e.g. Goods on credit' : 'e.g. Cash received'}"></label>
        <label>Date<input name="date" type="date" value="${today()}" max="${today()}"></label>
        <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit" class="${type === 'gave' ? 'red' : 'green'}">Save</button></div>
      </form>`, {
        onOpen(el, close) {
          onSubmit($('form', el), async (d) => { await api(`/parties/${id}/entries`, { method: 'POST', body: { ...d, type } }); close(); toast('Entry saved'); partyView(id); });
        },
      });
    }));
  }

  // ---------- Items ----------
  ROUTES.items = async () => {
    const view = shell('items', 'Items & stock');
    const isOwner = state.user.role === 'owner';
    render(view, html`<div class="card">
      <div class="row" style="margin-bottom:.5rem"><input type="search" id="q" placeholder="Search by name, SKU or category" aria-label="Search"><button type="button" class="shrink" id="add">+ Add item</button></div>
      <div id="list" class="table-wrap"></div></div>`);
    const load = async () => {
      const rows = await api(`/products?q=${encodeURIComponent($('#q', view).value)}`);
      render($('#list', view), rows.length ? html`<table><thead><tr><th>Item</th><th class="right">Price (incl. GST)</th><th class="right">Stock</th><th></th></tr></thead><tbody>
        ${rows.map((p) => html`<tr>
          <td><strong>${p.name}</strong><div class="muted small">${[p.category, p.sku, `GST ${p.gst_rate}%`].filter(Boolean).join(' · ')}</div></td>
          <td class="right num">${money(p.price)}</td>
          <td class="right"><span class="badge ${p.stock <= p.min_stock ? 'low' : ''}">${p.stock}</span></td>
          <td class="right" style="white-space:nowrap"><button type="button" class="link" data-stock="${p.id}">Stock ±</button><button type="button" class="link" data-edit="${p.id}">Edit</button>${isOwner ? html`<button type="button" class="link" data-del="${p.id}">Delete</button>` : ''}</td>
        </tr>`)}</tbody></table>` : html`<div class="empty">No items found.</div>`);
      const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
      $$('[data-edit]', view).forEach((b) => b.addEventListener('click', () => productForm(byId[b.dataset.edit], load)));
      $$('[data-stock]', view).forEach((b) => b.addEventListener('click', () => stockForm(byId[b.dataset.stock], load)));
      $$('[data-del]', view).forEach((b) => b.addEventListener('click', async () => {
        const p = byId[b.dataset.del];
        if (!(await confirmBox('Delete item?', `"${p.name}" will be removed. Old bills keep their lines.`))) return;
        await api(`/products/${p.id}`, { method: 'DELETE' }); toast('Item deleted'); load();
      }));
    };
    $('#add', view).addEventListener('click', () => productForm({}, load));
    let t; $('#q', view).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
    await load();
  };

  function productForm(p, onDone) {
    const editing = !!p.id;
    const gst = [0, 5, 12, 18, 28];
    modal(editing ? 'Edit item' : 'Add item', html`<form>
      <label>Name<input name="name" required maxlength="120" value="${p.name || ''}"></label>
      <div class="row"><label>Category<input name="category" maxlength="60" value="${p.category || ''}" placeholder="Toys, Gifts…"></label><label>SKU / barcode<input name="sku" maxlength="60" value="${p.sku || ''}"></label></div>
      <div class="row"><label>Selling price ₹ (incl. GST)<input name="price" type="number" step="0.01" min="0" required value="${p.price ?? ''}"></label><label>Cost price ₹<input name="cost" type="number" step="0.01" min="0" value="${p.cost ?? ''}"></label></div>
      <div class="row"><label>GST %<select name="gst_rate">${gst.map((g) => html`<option value="${g}" ${Number(p.gst_rate || 0) === g ? 'selected' : ''}>${g}%</option>`)}</select></label>
      ${editing ? '' : html`<label>Opening stock<input name="stock" type="number" min="0" step="1" value="0"></label>`}
      <label>Low-stock alert at<input name="min_stock" type="number" min="0" step="1" value="${p.min_stock ?? 2}"></label></div>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Save</button></div>
    </form>`, {
      onOpen(el, close) {
        onSubmit($('form', el), async (d) => {
          await api(editing ? `/products/${p.id}` : '/products', { method: editing ? 'PUT' : 'POST', body: d });
          close(); toast('Item saved'); onDone();
        });
      },
    });
  }
  function stockForm(p, onDone) {
    modal(`Stock: ${p.name}`, html`<form>
      <p class="muted">Current stock: <strong>${p.stock}</strong></p>
      <label>Change<select name="dir"><option value="1">Add stock (purchase)</option><option value="-1">Remove stock (damage / return)</option></select></label>
      <label>Quantity<input name="qty" type="number" min="1" step="1" required></label>
      <label>Note<input name="note" maxlength="120" placeholder="e.g. Bought from supplier"></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Update stock</button></div>
    </form>`, {
      onOpen(el, close) {
        onSubmit($('form', el), async (d) => {
          await api(`/products/${p.id}/stock`, { method: 'POST', body: { delta: Number(d.dir) * Number(d.qty), note: d.note } });
          close(); toast('Stock updated'); onDone();
        });
      },
    });
  }

  // ---------- Billing ----------
  ROUTES.billing = async () => {
    const view = shell('billing', 'New bill');
    const [products, customers] = await Promise.all([api('/products'), api('/parties?kind=customer')]);
    const cart = [];
    render(view, html`<div class="bill-grid">
      <div class="card">
        <h2>Items</h2>
        <label>Search item or scan barcode<input id="find" type="search" autocomplete="off" placeholder="Type name or SKU, press Enter"></label>
        <div id="suggest"></div>
        <p class="small"><button type="button" class="link" id="custom">+ Add item not in list</button></p>
        <div class="table-wrap" id="cart"></div>
      </div>
      <form class="card" id="checkout">
        <h2>Customer & payment</h2>
        <label>Customer (needed for credit)<select name="party_id"><option value="">Walk-in customer</option>${customers.map((c) => html`<option value="${c.id}">${c.name}${c.phone ? ` (${c.phone})` : ''}</option>`)}</select></label>
        <p class="small" style="margin-top:-.5rem"><button type="button" class="link" id="newcust">+ New customer</button></p>
        <label id="walkin-wrap">Walk-in name (optional)<input name="customer_name" maxlength="100"></label>
        <div class="row"><label>Discount ₹<input name="discount" type="number" min="0" step="0.01" value="0"></label>
          <label>Payment<select name="payment_mode"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="credit">Credit (khata)</option></select></label></div>
        <label>Amount paid ₹<input name="paid" type="number" min="0" step="0.01"></label>
        <div class="totals" id="totals"></div>
        <button type="submit" style="width:100%;margin-top:.75rem;min-height:48px">Save bill</button>
      </form>
    </div>`);
    const form = $('#checkout', view);
    const find = $('#find', view);
    let paidTouched = false;
    form.paid.addEventListener('input', () => { paidTouched = true; });

    const totals = () => {
      let gross = 0; let gst = 0;
      cart.forEach((l) => { const a = l.price * l.qty; gross += a; gst += a * l.gst_rate / (100 + l.gst_rate); });
      const disc = Math.min(Number(form.discount.value) || 0, gross);
      return { gross, gst, disc, total: gross - disc };
    };
    const draw = () => {
      render($('#cart', view), cart.length ? html`<table><thead><tr><th>Item</th><th>Qty</th><th class="right">Amount</th><th></th></tr></thead><tbody>
        ${cart.map((l, i) => html`<tr><td>${l.name}<div class="muted small">${money(l.price)} · GST ${l.gst_rate}%</div></td>
          <td><input class="qty" type="number" min="1" step="1" max="${l.max ?? 100000}" value="${l.qty}" data-qty="${i}" aria-label="Quantity"></td>
          <td class="right num">${money(l.price * l.qty)}</td><td><button type="button" class="link" data-rm="${i}" aria-label="Remove">✕</button></td></tr>`)}
        </tbody></table>` : html`<div class="empty">No items yet. Search above to add.</div>`);
      $$('[data-qty]', view).forEach((inp) => inp.addEventListener('change', () => {
        const l = cart[inp.dataset.qty];
        l.qty = Math.max(1, Math.min(Number(inp.value) || 1, l.max ?? 100000));
        draw();
      }));
      $$('[data-rm]', view).forEach((b) => b.addEventListener('click', () => { cart.splice(Number(b.dataset.rm), 1); draw(); }));
      const t = totals();
      if (!paidTouched) form.paid.value = form.payment_mode.value === 'credit' ? 0 : t.total.toFixed(2);
      const due = Math.max(0, t.total - (Number(form.paid.value) || 0));
      render($('#totals', view), html`
        <div><span class="muted">Taxable value</span><span class="num">${money(t.gross - t.gst)}</span></div>
        <div><span class="muted">GST (included)</span><span class="num">${money(t.gst)}</span></div>
        <div><span class="muted">Discount</span><span class="num">− ${money(t.disc)}</span></div>
        <div class="grand"><span>Total</span><span class="num">${money(t.total)}</span></div>
        ${due > 0 ? html`<div class="get"><span>Due (to khata)</span><span class="num">${money(due)}</span></div>` : ''}`);
    };
    const add = (p) => {
      if (p.stock <= 0) return toast(`"${p.name}" is out of stock`);
      const line = cart.find((l) => l.product_id === p.id);
      if (line) { if (line.qty < p.stock) line.qty += 1; else toast(`Only ${p.stock} in stock`); } else cart.push({ product_id: p.id, name: p.name, price: p.price, gst_rate: p.gst_rate, qty: 1, max: p.stock });
      find.value = ''; render($('#suggest', view), ''); draw(); find.focus();
    };
    const matches = () => {
      const q = find.value.trim().toLowerCase();
      return q ? products.filter((p) => p.name.toLowerCase().includes(q) || (p.sku || '').toLowerCase() === q || (p.category || '').toLowerCase().includes(q)).slice(0, 8) : [];
    };
    find.addEventListener('input', () => {
      const m = matches();
      render($('#suggest', view), m.length ? html`<div class="suggest">${m.map((p) => html`<button type="button" data-pick="${p.id}"><span>${p.name}</span><span class="muted small">${money(p.price)} · ${p.stock} in stock</span></button>`)}</div>` : '');
      $$('[data-pick]', view).forEach((b) => b.addEventListener('click', () => add(products.find((p) => p.id === Number(b.dataset.pick)))));
    });
    find.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = find.value.trim().toLowerCase();
      const exact = products.find((p) => (p.sku || '').toLowerCase() === q);
      const m = exact ? [exact] : matches();
      if (m.length) add(m[0]);
    });
    $('#custom', view).addEventListener('click', () => modal('Add custom item', html`<form>
      <label>Name<input name="name" required maxlength="120"></label>
      <div class="row"><label>Price ₹ (incl. GST)<input name="price" type="number" min="0" step="0.01" required></label><label>Qty<input name="qty" type="number" min="1" step="1" value="1" required></label></div>
      <label>GST %<select name="gst_rate">${[0, 5, 12, 18, 28].map((g) => html`<option value="${g}">${g}%</option>`)}</select></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Add</button></div></form>`, {
      onOpen(el, close) { onSubmit($('form', el), async (d) => { cart.push({ product_id: null, name: d.name, price: Number(d.price), qty: Number(d.qty), gst_rate: Number(d.gst_rate) }); close(); draw(); }); },
    }));
    $('#newcust', view).addEventListener('click', () => partyForm({ kind: 'customer' }, (c) => {
      const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; form.party_id.appendChild(o); form.party_id.value = c.id; form.party_id.dispatchEvent(new Event('change'));
    }));
    form.party_id.addEventListener('change', () => { $('#walkin-wrap', view).classList.toggle('hidden', !!form.party_id.value); });
    form.payment_mode.addEventListener('change', () => { paidTouched = false; draw(); });
    form.discount.addEventListener('input', draw);
    form.paid.addEventListener('input', () => { const p = paidTouched; draw(); paidTouched = p; });
    onSubmit(form, async (d) => {
      if (!cart.length) throw new Error('Add at least one item.');
      const r = await api('/invoices', { method: 'POST', body: { ...d, date: today(), items: cart.map(({ product_id, name, price, qty, gst_rate }) => ({ product_id, name, price, qty, gst_rate })) } });
      toast('Bill saved'); location.hash = `#/invoice/${r.id}`;
    });
    draw(); find.focus();
  };

  // ---------- Bills list & invoice ----------
  ROUTES.bills = async () => {
    const view = shell('bills', 'Bills');
    const first = `${today().slice(0, 7)}-01`;
    render(view, html`<div class="card">
      <div class="row" style="margin-bottom:.5rem"><label>From<input type="date" id="from" value="${first}"></label><label>To<input type="date" id="to" value="${today()}"></label><label>Search<input type="search" id="q" placeholder="Bill no. or customer"></label></div>
      <div id="list" class="table-wrap"></div></div>`);
    const load = async () => {
      const rows = await api(`/invoices?from=${$('#from', view).value}&to=${$('#to', view).value}&q=${encodeURIComponent($('#q', view).value)}`);
      const total = rows.reduce((a, r) => a + r.total, 0);
      render($('#list', view), rows.length ? html`<p class="muted small">${rows.length} bill(s) · ${money(total)}</p><table><thead><tr><th>Bill</th><th>Customer</th><th>Mode</th><th class="right">Total</th></tr></thead><tbody>
        ${rows.map((r) => html`<tr class="click" data-href="#/invoice/${r.id}"><td>${r.number}<div class="muted small">${fmtDate(r.date)}</div></td><td>${r.customer_name}${r.paid < r.total ? html` <span class="badge red">due ${money(r.total - r.paid)}</span>` : ''}</td><td><span class="badge">${r.payment_mode}</span></td><td class="right num">${money(r.total)}</td></tr>`)}
      </tbody></table>` : html`<div class="empty">No bills in this period.</div>`);
      linkRows($('#list', view));
    };
    ['from', 'to'].forEach((k) => $(`#${k}`, view).addEventListener('change', load));
    let t; $('#q', view).addEventListener('input', () => { clearTimeout(t); t = setTimeout(load, 200); });
    await load();
  };

  ROUTES.invoice = async (id) => {
    const view = shell('bills', 'Bill');
    const inv = await api(`/invoices/${Number(id)}`);
    const s = inv.shop;
    render(view, html`
      <div class="row no-print" style="margin-bottom:1rem">
        <a class="btn ghost shrink" href="#/bills">← Bills</a>
        <button type="button" class="shrink" id="print">Print / Save PDF</button>
        <a class="btn ghost shrink" href="#/billing">+ New bill</a>
        ${state.user.role === 'owner' ? html`<button type="button" class="danger shrink" id="del">Delete bill</button>` : ''}
      </div>
      <div class="invoice">
        <div class="inv-head">
          <div class="shopname">${logo()}<div><h2 style="margin:0">${s.shop_name}</h2><div class="small">${s.shop_address}</div><div class="small">${s.shop_phone ? `Phone: ${s.shop_phone}` : ''}${s.shop_gstin ? ` · GSTIN: ${s.shop_gstin}` : ''}</div></div></div>
          <div class="right"><strong>TAX INVOICE</strong><div>${inv.number}</div><div class="small">${fmtDate(inv.date)}</div></div>
        </div>
        <p><strong>Bill to:</strong> ${inv.customer_name}${inv.party_phone ? ` · ${inv.party_phone}` : ''}${inv.party_address ? html`<br><span class="small">${inv.party_address}</span>` : ''}</p>
        <table><thead><tr><th>#</th><th>Item</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">GST</th><th class="right">Amount</th></tr></thead><tbody>
          ${inv.items.map((it, i) => html`<tr><td>${i + 1}</td><td>${it.name}</td><td class="right">${it.qty}</td><td class="right num">${money(it.price)}</td><td class="right">${it.gst_rate}%</td><td class="right num">${money(it.price * it.qty)}</td></tr>`)}
        </tbody></table>
        <div class="totals" style="margin-top:1rem">
          <div><span>Taxable value</span><span class="num">${money(inv.subtotal)}</span></div>
          <div><span>CGST</span><span class="num">${money(inv.gst / 2)}</span></div>
          <div><span>SGST</span><span class="num">${money(inv.gst / 2)}</span></div>
          ${inv.discount ? html`<div><span>Discount</span><span class="num">− ${money(inv.discount)}</span></div>` : ''}
          <div class="grand"><span>Total</span><span class="num">${money(inv.total)}</span></div>
          <div><span>Paid (${inv.payment_mode})</span><span class="num">${money(inv.paid)}</span></div>
          ${inv.paid < inv.total ? html`<div><strong>Balance due</strong><strong class="num">${money(inv.total - inv.paid)}</strong></div>` : ''}
        </div>
        <div class="foot">${s.invoice_footer || 'Thank you for shopping with us!'}<br>Billed by ${inv.by_name || '—'}</div>
      </div>`);
    $('#print', view).addEventListener('click', () => window.print());
    if ($('#del', view)) {
      $('#del', view).addEventListener('click', async () => {
        if (!(await confirmBox('Delete this bill?', `Bill ${inv.number} will be deleted, its items returned to stock and any khata due removed.`))) return;
        await api(`/invoices/${inv.id}`, { method: 'DELETE' }); toast('Bill deleted'); location.hash = '#/bills';
      });
    }
  };

  // ---------- Reports ----------
  ROUTES.reports = async () => {
    if (state.user.role !== 'owner') { location.hash = '#/home'; return; }
    const view = shell('reports', 'Reports');
    render(view, html`<div class="card no-print"><div class="row"><label>From<input type="date" id="from" value="${today().slice(0, 7)}-01"></label><label>To<input type="date" id="to" value="${today()}"></label><button type="button" class="shrink ghost" id="print">Print</button></div></div><div id="out"></div>`);
    const load = async () => {
      const r = await api(`/reports?from=${$('#from', view).value}&to=${$('#to', view).value}`);
      const max = Math.max(1, ...r.daily.map((d) => d.total));
      render($('#out', view), html`
        <div class="tiles">
          <div class="tile brand"><div class="label">Sales</div><div class="value num">${money(r.sales)}</div><div class="muted small">${r.bills} bill(s)</div></div>
          <div class="tile give"><div class="label">Gross profit</div><div class="value num">${money(r.grossProfit)}</div><div class="muted small">sales − GST − cost</div></div>
          <div class="tile"><div class="label">GST collected</div><div class="value num">${money(r.gst)}</div><div class="muted small">CGST ${money(r.gst / 2)} · SGST ${money(r.gst / 2)}</div></div>
          <div class="tile"><div class="label">Collected</div><div class="value num">${money(r.collected)}</div><div class="muted small">Discounts ${money(r.discount)}</div></div>
          <div class="tile"><div class="label">Stock value (cost)</div><div class="value num">${money(r.stockValue)}</div></div>
        </div>
        <div class="card"><h2>Daily sales</h2>
          ${r.daily.length ? html`<div class="bars">${r.daily.map((d) => html`<div style="height:${Math.round((d.total / max) * 100)}%" title="${fmtDate(d.date)}: ${money(d.total)} (${d.bills} bills)"></div>`)}</div>
          <div class="bars-label"><span>${fmtDate(r.daily[0].date)}</span><span>${fmtDate(r.daily[r.daily.length - 1].date)}</span></div>` : html`<div class="empty">No sales in this period.</div>`}
        </div>
        <div class="bill-grid">
          <div class="card"><h2>Top items</h2>${r.top.length ? html`<table><thead><tr><th>Item</th><th class="right">Qty</th><th class="right">Sales</th></tr></thead><tbody>${r.top.map((t) => html`<tr><td>${t.name}</td><td class="right">${t.qty}</td><td class="right num">${money(t.amount)}</td></tr>`)}</tbody></table>` : html`<div class="empty">—</div>`}</div>
          <div class="card"><h2>Payment modes</h2>${r.modes.length ? html`<table><tbody>${r.modes.map((m) => html`<tr><td><span class="badge">${m.payment_mode}</span></td><td>${m.bills} bill(s)</td><td class="right num">${money(m.total)}</td></tr>`)}</tbody></table>` : html`<div class="empty">—</div>`}</div>
        </div>`);
    };
    ['from', 'to'].forEach((k) => $(`#${k}`, view).addEventListener('change', load));
    $('#print', view).addEventListener('click', () => window.print());
    await load();
  };

  // ---------- Settings ----------
  ROUTES.settings = async () => {
    const view = shell('settings', 'Settings');
    const isOwner = state.user.role === 'owner';
    const [s, sessions] = await Promise.all([api('/settings'), api('/account/sessions')]);
    let theme = 'auto'; try { theme = localStorage.getItem('sm_theme') || 'auto'; } catch { /* ignore */ }
    render(view, html`
      ${isOwner ? html`<form class="card" id="shop"><h2>Shop details</h2>
        <div class="row"><label>Shop name<input name="shop_name" required maxlength="100" value="${s.shop_name}"></label><label>Phone<input name="shop_phone" maxlength="30" value="${s.shop_phone}"></label></div>
        <label>Address<textarea name="shop_address" maxlength="300">${s.shop_address}</textarea></label>
        <div class="row"><label>GSTIN<input name="shop_gstin" maxlength="15" value="${s.shop_gstin}"></label><label>Bill number prefix<input name="invoice_prefix" maxlength="8" value="${s.invoice_prefix}"></label></div>
        <label>Bill footer<input name="invoice_footer" maxlength="300" value="${s.invoice_footer}" placeholder="Thank you for shopping with us!"></label>
        <button type="submit">Save shop details</button></form>` : ''}

      <div class="card"><h2>Security</h2>
        <div class="row">
          <label>Auto-lock this device after<select id="autolock">${[1, 2, 5, 10, 15].map((m) => html`<option value="${m}" ${autoLockMins() === m ? 'selected' : ''}>${m} min of inactivity</option>`)}</select></label>
          <label>Theme<select id="theme"><option value="auto" ${theme === 'auto' ? 'selected' : ''}>Match device</option><option value="light" ${theme === 'light' ? 'selected' : ''}>Light</option><option value="dark" ${theme === 'dark' ? 'selected' : ''}>Dark</option></select></label>
        </div>
        <div class="row"><button type="button" class="ghost shrink" id="chpw">Change password</button><button type="button" class="ghost shrink" id="chpin">Change PIN</button></div>
        <h3 style="margin-top:1.25rem">Signed-in devices</h3>
        <div class="table-wrap"><table><tbody>${sessions.map((x) => html`<tr><td>${x.user_agent ? x.user_agent.slice(0, 70) : 'Unknown device'}${x.current ? html` <span class="badge green">this device</span>` : ''}<div class="muted small">${x.ip || ''} · last active ${fmtTime(x.last_seen)}</div></td></tr>`)}</tbody></table></div>
        ${sessions.length > 1 ? html`<button type="button" class="danger" id="others" style="margin-top:.75rem">Log out all other devices</button>` : ''}
      </div>

      ${isOwner ? html`
      <div class="card"><div class="card-head"><h2>Staff & users</h2><button type="button" id="adduser">+ Add user</button></div><div id="users" class="table-wrap"></div>
        <p class="muted small">Staff can bill, manage items and khata. Only owners can delete, see reports, change settings and make backups.</p></div>
      <div class="card"><h2>Backup & restore</h2>
        <p class="muted small">Backups are encrypted with AES-256 using a passphrase you choose. Keep the passphrase safe — without it the backup cannot be opened.</p>
        <div class="row"><button type="button" class="shrink" id="backup">Download encrypted backup</button><button type="button" class="ghost shrink" id="restore">Restore from backup…</button></div></div>
      <div class="card"><h2>Activity log</h2><div id="audit" class="table-wrap"></div></div>` : ''}

      <p class="muted small">Shobha Mart Business Management Software · v${state.status.version}</p>`);

    $('#autolock', view).addEventListener('change', (e) => { try { localStorage.setItem('sm_autolock', e.target.value); } catch { /* ignore */ } resetIdle(); toast('Auto-lock updated'); });
    $('#theme', view).addEventListener('change', (e) => { try { localStorage.setItem('sm_theme', e.target.value); } catch { /* ignore */ } applyTheme(); });
    $('#chpw', view).addEventListener('click', () => modal('Change password', html`<form>
      <label>Current password<input name="current" type="password" required autocomplete="current-password"></label>
      <label>New password<input name="next" type="password" required minlength="8" autocomplete="new-password"></label>
      <p class="muted small">Other devices will be logged out.</p>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Change</button></div></form>`, {
      onOpen(el, close) { onSubmit($('form', el), async (d) => { await api('/account/password', { method: 'POST', body: d }); close(); toast('Password changed'); route(); }); },
    }));
    $('#chpin', view).addEventListener('click', () => modal('Change PIN', html`<form autocomplete="off">
      <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
      <label>New PIN (4–6 digits)<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" required class="pin-input"></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Change</button></div></form>`, {
      onOpen(el, close) { onSubmit($('form', el), async (d) => { await api('/account/pin', { method: 'POST', body: d }); close(); toast('PIN changed'); }); },
    }));
    if ($('#others', view)) $('#others', view).addEventListener('click', async () => { const r = await api('/account/logout-others', { method: 'POST' }); toast(`${r.ended} device(s) logged out`); route(); });

    if (!isOwner) return;
    onSubmit($('#shop', view), async (d) => { await api('/settings', { method: 'PUT', body: d }); state.status.shop.shop_name = d.shop_name; toast('Saved'); route(); });

    const loadUsers = async () => {
      const users = await api('/users');
      render($('#users', view), html`<table><thead><tr><th>User</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
        ${users.map((u) => html`<tr><td>${u.name}<div class="muted small">@${u.username}</div></td><td><span class="badge">${u.role}</span></td>
          <td>${u.active ? (u.locked ? html`<span class="badge low">locked out</span>` : html`<span class="badge green">active</span>`) : html`<span class="badge red">disabled</span>`}</td>
          <td class="right" style="white-space:nowrap">${u.id === state.user.id ? html`<span class="muted small">you</span>` : html`
            ${u.locked ? html`<button type="button" class="link" data-unlock="${u.id}">Unlock</button>` : ''}
            <button type="button" class="link" data-reset="${u.id}">Reset password</button>
            <button type="button" class="link" data-toggle="${u.id}" data-active="${u.active}">${u.active ? 'Disable' : 'Enable'}</button>`}</td></tr>`)}
      </tbody></table>`);
      $$('[data-unlock]', view).forEach((b) => b.addEventListener('click', async () => { await api(`/users/${b.dataset.unlock}`, { method: 'PUT', body: { unlock: true } }); toast('Unlocked'); loadUsers(); }));
      $$('[data-toggle]', view).forEach((b) => b.addEventListener('click', async () => { await api(`/users/${b.dataset.toggle}`, { method: 'PUT', body: { active: b.dataset.active !== '1' } }); toast('Updated'); loadUsers(); }));
      $$('[data-reset]', view).forEach((b) => b.addEventListener('click', () => modal('Reset password', html`<form>
        <label>New password<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
        <p class="muted small">The user will be logged out everywhere.</p>
        <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Reset</button></div></form>`, {
        onOpen(el, close) { onSubmit($('form', el), async (d) => { await api(`/users/${b.dataset.reset}`, { method: 'PUT', body: d }); close(); toast('Password reset'); }); },
      })));
    };
    $('#adduser', view).addEventListener('click', () => modal('Add user', html`<form autocomplete="off">
      <label>Name<input name="name" required maxlength="100"></label>
      <label>Username<input name="username" required minlength="3" maxlength="40" pattern="[a-zA-Z0-9_.\\-]{3,40}" autocomplete="off"></label>
      <label>Role<select name="role"><option value="staff">Staff</option><option value="owner">Owner</option></select></label>
      <label>Password<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
      <label>PIN (4–6 digits)<input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" required class="pin-input"></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Add user</button></div></form>`, {
      onOpen(el, close) { onSubmit($('form', el), async (d) => { await api('/users', { method: 'POST', body: d }); close(); toast('User added'); loadUsers(); }); },
    }));

    $('#backup', view).addEventListener('click', () => modal('Encrypted backup', html`<form autocomplete="off">
      <label>Backup passphrase (10+ characters)<input name="passphrase" type="password" required minlength="10" autocomplete="new-password"></label>
      <label>Type it again<input name="again" type="password" required minlength="10" autocomplete="new-password"></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit">Download</button></div></form>`, {
      onOpen(el, close) {
        onSubmit($('form', el), async (d) => {
          if (d.passphrase !== d.again) throw new Error('Passphrases do not match.');
          const file = await api('/backup', { method: 'POST', body: { passphrase: d.passphrase } });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
          a.download = `shobha-mart-backup-${today()}.smbak`;
          a.click(); URL.revokeObjectURL(a.href);
          close(); toast('Backup downloaded');
        });
      },
    }));
    $('#restore', view).addEventListener('click', () => modal('Restore backup', html`<form autocomplete="off">
      <p class="note">Restoring replaces all items, khata, bills and shop settings with the backup. User accounts are kept.</p>
      <label>Backup file<input name="file" type="file" accept=".smbak,application/json" required></label>
      <label>Passphrase<input name="passphrase" type="password" required autocomplete="off"></label>
      <div class="actions"><button type="button" class="ghost" data-close>Cancel</button><button type="submit" class="red">Restore</button></div></form>`, {
      onOpen(el, close) {
        const form = $('form', el);
        onSubmit(form, async () => {
          const f = form.file.files[0];
          if (!f) throw new Error('Choose a backup file.');
          let file; try { file = JSON.parse(await f.text()); } catch { throw new Error('That file is not a Shobha Mart backup.'); }
          await api('/restore', { method: 'POST', body: { file, passphrase: form.passphrase.value } });
          close(); toast('Backup restored'); route();
        });
      },
    }));

    const audit = await api('/audit');
    render($('#audit', view), audit.length ? html`<table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>
      ${audit.slice(0, 100).map((a) => html`<tr><td class="small num">${fmtTime(a.at)}</td><td class="small">${a.username || '—'}</td><td class="small"><strong>${a.action.replace(/_/g, ' ')}</strong> ${a.detail}<div class="muted">${a.ip || ''}</div></td></tr>`)}
    </tbody></table>` : html`<div class="empty">No activity yet.</div>`);
    await loadUsers();
  };

  function applyTheme() {
    let t = 'auto'; try { t = localStorage.getItem('sm_theme') || 'auto'; } catch { /* ignore */ }
    if (t === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  }

  applyTheme();
  boot().catch(() => render(app, html`<div class="boot">Could not reach the server. Check your connection and reload.</div>`));
})();
