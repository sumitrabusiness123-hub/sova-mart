// Public storefront + customer account API.
import { HttpError, sendFile } from '../http.js';
import { getSettings, audit } from '../db.js';
import { hashPassword, verifyPassword, createSession, destroySession, destroyUserSessions, createThrottle } from '../auth.js';
import { listProducts, parseFilters, getProduct, suggest, quote, placeOrder, getOrder } from '../catalog.js';
import { invoicePdf } from '../pdf.js';
import { str, email, phone, pincode, int } from '../util.js';

const PUBLIC_SETTINGS = ['store_name', 'tagline', 'phone', 'whatsapp', 'email', 'address', 'announcement', 'shipping_fee', 'free_shipping_min',
  'cod_enabled', 'upi_enabled', 'upi_id', 'facebook', 'instagram', 'youtube', 'trust_1', 'trust_2', 'trust_3', 'trust_4'];

const publicUser = (u) => u && { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role };

export function registerStore(r, { loginSessionCookie, clearSessionCookie }) {
  const loginThrottle = createThrottle({ max: 8, windowMs: 15 * 60e3 }); // per IP + email
  const ipThrottle = createThrottle({ max: 60, windowMs: 15 * 60e3 }); // per IP, all emails
  const formThrottle = createThrottle({ max: 20, windowMs: 60 * 60e3 });

  r.get('/api/health', ({ db }) => ({ ok: true, products: db.prepare('SELECT COUNT(*) n FROM products').get().n }));

  r.get('/api/bootstrap', ({ db, user }) => {
    const all = getSettings(db);
    const settings = Object.fromEntries(PUBLIC_SETTINGS.map((k) => [k, all[k] ?? '']));
    return {
      settings,
      user: publicUser(user),
      categories: db.prepare('SELECT id, name, slug, image, parent_id FROM categories WHERE active = 1 ORDER BY sort, name').all(),
      brands: db.prepare('SELECT id, name, slug, image FROM brands WHERE active = 1 ORDER BY sort, name').all(),
      ages: db.prepare('SELECT id, name, slug, color FROM age_groups ORDER BY sort').all(),
      pages: db.prepare('SELECT slug, title, footer_group FROM pages ORDER BY footer_group, sort, title').all(),
    };
  });

  r.get('/api/home', ({ db }) => {
    const f = (extra) => listProducts(db, parseFilters(new URLSearchParams({ limit: '10', ...extra })), { facets: false }).items;
    return {
      banners: db.prepare('SELECT title, subtitle, button_text, link, image FROM banners WHERE active = 1 ORDER BY sort, id').all(),
      testimonials: db.prepare('SELECT name, place, text, rating FROM testimonials WHERE active = 1 ORDER BY id').all(),
      newArrivals: f({ sort: 'new' }),
      bestSellers: f({ sort: 'best' }),
      featured: f({ featured: '1' }),
      offers: f({ offers: '1', sort: 'discount' }),
      collectibles: f({ collectible: '1' }),
    };
  });

  r.get('/api/products', ({ db, query }) => listProducts(db, parseFilters(query)));

  r.get('/api/products/:slug', ({ db, params }) => {
    const p = getProduct(db, params.slug);
    if (!p) throw new HttpError(404, 'Product not found');
    return p;
  });

  r.get('/api/search/suggest', ({ db, query }) => {
    const q = (query.get('q') || '').trim().slice(0, 60);
    return q.length < 2 ? { products: [], categories: [], brands: [] } : suggest(db, q);
  });

  r.get('/api/pages/:slug', ({ db, params }) => {
    const page = db.prepare('SELECT slug, title, body, updated_at FROM pages WHERE slug = ?').get(params.slug);
    if (!page) throw new HttpError(404, 'Page not found');
    return page;
  });

  // ---- Cart & checkout ----
  r.post('/api/cart/quote', async ({ db, body }) => {
    const b = await body();
    return quote(db, getSettings(db), b.items || [], b.coupon || '');
  });

  r.post('/api/checkout', async ({ db, body, user }) => {
    const b = await body();
    const settings = getSettings(db);
    const c = b.customer || {};
    const customer = {
      name: str(c.name, 'Name', { required: true, min: 2, max: 80 }),
      email: email(c.email),
      phone: phone(c.phone),
      line1: str(c.line1, 'Address', { required: true, min: 5, max: 200, key: 'line1' }),
      line2: str(c.line2, 'Landmark', { max: 200, key: 'line2' }),
      city: str(c.city, 'City', { required: true, max: 80 }),
      state: str(c.state, 'State', { required: true, max: 80 }),
      pincode: pincode(c.pincode),
    };
    const method = b.paymentMethod;
    if (!['cod', 'upi'].includes(method)) throw new HttpError(400, 'Choose a payment method');
    if (method === 'cod' && settings.cod_enabled !== '1') throw new HttpError(400, 'Cash on Delivery is currently unavailable');
    if (method === 'upi' && settings.upi_enabled !== '1') throw new HttpError(400, 'UPI is currently unavailable');
    const result = placeOrder(db, settings, {
      items: b.items, coupon: b.coupon || '', customer, paymentMethod: method, notes: str(b.notes, 'Notes', { max: 500 }), userId: user?.id,
    });
    if (user && b.saveAddress) {
      const exists = db.prepare('SELECT 1 FROM addresses WHERE user_id = ? AND line1 = ? AND pincode = ?').get(user.id, customer.line1, customer.pincode);
      if (!exists) {
        const count = db.prepare('SELECT COUNT(*) n FROM addresses WHERE user_id = ?').get(user.id).n;
        db.prepare('INSERT INTO addresses(user_id, name, phone, line1, line2, city, state, pincode, is_default) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(user.id, customer.name, customer.phone, customer.line1, customer.line2, customer.city, customer.state, customer.pincode, count === 0 ? 1 : 0);
      }
    }
    return { ...result, phone: customer.phone };
  });

  // Guest-accessible order lookup requires order number + phone.
  const guestOrder = (db, orderNo, ph, user) => {
    const order = getOrder(db, String(orderNo || '').toUpperCase().trim());
    if (!order) throw new HttpError(404, 'We could not find an order with those details');
    const owner = user && (order.user_id === user.id || ['admin', 'staff'].includes(user.role));
    let phoneOk = false;
    try { phoneOk = !!ph && phone(ph) === order.phone; } catch { /* invalid phone -> not ok */ }
    if (!owner && !phoneOk) throw new HttpError(404, 'We could not find an order with those details');
    return order;
  };

  r.get('/api/orders/track', ({ db, query, user }) => {
    const o = guestOrder(db, query.get('orderNo'), query.get('phone'), user);
    const { user_id, ...rest } = o;
    return rest;
  });

  r.get('/api/orders/:orderNo/invoice.pdf', ({ db, params, query, user, res }) => {
    const o = guestOrder(db, params.orderNo, query.get('phone'), user);
    sendFile(res, 200, invoicePdf(o, o.items, getSettings(db)), 'application/pdf', `invoice-${o.order_no}.pdf`, query.get('inline') === '1');
  });

  // ---- Auth ----
  r.post('/api/auth/register', async ({ db, body, ip, res }) => {
    if (!formThrottle.check(`reg:${ip}`)) throw new HttpError(429, 'Too many attempts. Please try again later.');
    formThrottle.fail(`reg:${ip}`);
    const b = await body();
    const name = str(b.name, 'Name', { required: true, min: 2, max: 80 });
    const em = email(b.email);
    const ph = phone(b.phone, 'Phone', false);
    const password = str(b.password, 'Password', { required: true, min: 8, max: 128 });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(em)) throw new HttpError(409, 'An account with this email already exists. Please sign in.');
    const hash = await hashPassword(password);
    const id = Number(db.prepare('INSERT INTO users(email, name, phone, password_hash, role, created_at) VALUES(?,?,?,?,?,?)')
      .run(em, name, ph, hash, 'customer', Date.now()).lastInsertRowid);
    audit(db, id, 'user.register', em);
    loginSessionCookie(res, createSession(db, id));
    return { user: { id, name, email: em, phone: ph, role: 'customer' } };
  });

  r.post('/api/auth/login', async ({ db, body, ip, res }) => {
    const b = await body();
    const em = String(b.email || '').trim().toLowerCase();
    const key = `${ip}:${em}`;
    if (!loginThrottle.check(key) || !ipThrottle.check(ip)) throw new HttpError(429, 'Too many failed sign-in attempts. Please wait 15 minutes.');
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(em);
    const ok = row && row.active && (await verifyPassword(String(b.password || ''), row.password_hash));
    if (!ok) {
      loginThrottle.fail(key); ipThrottle.fail(ip);
      throw new HttpError(401, 'Incorrect email or password');
    }
    loginThrottle.reset(key);
    loginSessionCookie(res, createSession(db, row.id));
    audit(db, row.id, 'user.login', ip);
    return { user: publicUser(row) };
  });

  r.post('/api/auth/logout', ({ db, res, sessionToken }) => {
    destroySession(db, sessionToken);
    clearSessionCookie(res);
    return { ok: true };
  });

  // ---- Account ----
  const requireUser = (user) => { if (!user) throw new HttpError(401, 'Please sign in'); return user; };

  r.get('/api/me', ({ user }) => ({ user: publicUser(user) }));

  r.put('/api/me', async ({ db, user, body }) => {
    requireUser(user);
    const b = await body();
    const name = str(b.name, 'Name', { required: true, min: 2, max: 80 });
    const ph = phone(b.phone, 'Phone', false);
    db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, ph, user.id);
    return { user: { ...publicUser(user), name, phone: ph } };
  });

  r.put('/api/me/password', async ({ db, user, body, res }) => {
    requireUser(user);
    const b = await body();
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id);
    if (!(await verifyPassword(String(b.current || ''), row.password_hash))) throw new HttpError(400, 'Current password is incorrect', { field: 'current' });
    const next = str(b.password, 'New password', { required: true, min: 8, max: 128, key: 'password' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(next), user.id);
    destroyUserSessions(db, user.id);
    loginSessionCookie(res, createSession(db, user.id));
    audit(db, user.id, 'user.password', '');
    return { ok: true };
  });

  r.get('/api/me/orders', ({ db, user }) => {
    requireUser(user);
    return db.prepare(`SELECT o.order_no, o.total, o.status, o.payment_method, o.payment_status, o.created_at,
      (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) items FROM orders o WHERE o.user_id = ? ORDER BY o.id DESC`).all(user.id);
  });

  r.get('/api/me/addresses', ({ db, user }) => {
    requireUser(user);
    return db.prepare('SELECT * FROM addresses WHERE user_id = ? ORDER BY is_default DESC, id DESC').all(user.id);
  });

  r.delete('/api/me/addresses/:id', ({ db, user, params }) => {
    requireUser(user);
    db.prepare('DELETE FROM addresses WHERE id = ? AND user_id = ?').run(int(params.id, 'id'), user.id);
    return { ok: true };
  });

  r.get('/api/me/wishlist', ({ db, user }) => {
    requireUser(user);
    const ids = db.prepare('SELECT product_id FROM wishlist WHERE user_id = ? ORDER BY created_at DESC').all(user.id).map((x) => x.product_id);
    return { ids };
  });

  r.post('/api/me/wishlist', async ({ db, user, body }) => {
    requireUser(user);
    const b = await body();
    const ids = (Array.isArray(b.ids) ? b.ids : [b.productId]).map(Number).filter(Number.isInteger).slice(0, 200);
    for (const id of ids) {
      if (db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) {
        db.prepare('INSERT OR IGNORE INTO wishlist(user_id, product_id, created_at) VALUES(?,?,?)').run(user.id, id, Date.now());
      }
    }
    return { ok: true };
  });

  r.delete('/api/me/wishlist/:productId', ({ db, user, params }) => {
    requireUser(user);
    db.prepare('DELETE FROM wishlist WHERE user_id = ? AND product_id = ?').run(user.id, int(params.productId, 'productId'));
    return { ok: true };
  });

  // ---- Forms ----
  r.post('/api/newsletter', async ({ db, body, ip }) => {
    if (!formThrottle.check(`nl:${ip}`)) throw new HttpError(429, 'Too many requests');
    formThrottle.fail(`nl:${ip}`);
    const em = email((await body()).email);
    db.prepare('INSERT OR IGNORE INTO subscribers(email, created_at) VALUES(?,?)').run(em, Date.now());
    return { ok: true };
  });

  r.post('/api/contact', async ({ db, body, ip }) => {
    if (!formThrottle.check(`ct:${ip}`)) throw new HttpError(429, 'Too many messages. Please try again later.');
    formThrottle.fail(`ct:${ip}`);
    const b = await body();
    db.prepare('INSERT INTO messages(name, email, phone, message, created_at) VALUES(?,?,?,?,?)').run(
      str(b.name, 'Name', { required: true, max: 80 }), email(b.email), phone(b.phone, 'Phone', false),
      str(b.message, 'Message', { required: true, min: 5, max: 2000 }), Date.now());
    return { ok: true };
  });

  r.post('/api/stock-alerts', async ({ db, body, ip }) => {
    if (!formThrottle.check(`sa:${ip}`)) throw new HttpError(429, 'Too many requests');
    formThrottle.fail(`sa:${ip}`);
    const b = await body();
    const id = int(b.productId, 'productId', { min: 1 });
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) throw new HttpError(404, 'Product not found');
    db.prepare('INSERT OR IGNORE INTO stock_alerts(product_id, email, created_at) VALUES(?,?,?)').run(id, email(b.email), Date.now());
    return { ok: true };
  });
}
