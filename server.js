'use strict';
const path = require('node:path');
const express = require('express');
const { db, tx, BACKUP_TABLES } = require('./db');
const sec = require('./security');
const pkg = require('./package.json');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY : 'loopback');

app.use(sec.securityHeaders);
app.use(express.json({ limit: '5mb' }));
app.use(sec.originGuard);
app.use('/api', sec.loadSession, sec.csrfGuard);

// ---------- helpers ----------
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);

class BadRequest extends Error {}
function str(v, field, { max = 200, required = false } = {}) {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (required && !s) throw new BadRequest(`${field} is required.`);
  if (s.length > max) throw new BadRequest(`${field} is too long.`);
  return s;
}
function num(v, field, { min = 0, max = 1e9, int = false } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw new BadRequest(`${field} must be a ${int ? 'whole ' : ''}number between ${min} and ${max}.`);
  }
  return n;
}
function dateStr(v, field) {
  const s = v ? String(v) : today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw new BadRequest(`${field} must be a date.`);
  return s;
}
function idParam(req) {
  return num(req.params.id, 'id', { min: 1, max: Number.MAX_SAFE_INTEGER, int: true });
}
const wrap = (fn) => (req, res, next) => {
  try { fn(req, res, next); } catch (err) { next(err); }
};
function getSetting(key, fallback = '') {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}
const SHOP_KEYS = ['shop_name', 'shop_address', 'shop_phone', 'shop_gstin', 'invoice_prefix', 'invoice_footer'];
function shopSettings() {
  const out = {};
  for (const k of SHOP_KEYS) out[k] = getSetting(k);
  if (!out.shop_name) out.shop_name = 'Shobha Mart';
  if (!out.invoice_prefix) out.invoice_prefix = 'SM';
  return out;
}
const userCount = () => db.prepare('SELECT COUNT(*) AS n FROM users').get().n;

// ---------- session / account ----------
app.get('/api/status', (req, res) => {
  res.json({
    app: 'Shobha Mart', version: pkg.version,
    setupNeeded: userCount() === 0,
    shop: { shop_name: shopSettings().shop_name },
    user: req.user || null,
    csrf: req.session ? req.session.csrf : null,
    locked: req.session ? req.session.locked : false,
    idleTimeoutMs: sec.IDLE_TIMEOUT_MS,
  });
});

const authLimiter = sec.rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

app.post('/api/setup', authLimiter, wrap((req, res) => {
  const b = req.body || {};
  const shopName = str(b.shopName, 'Shop name', { required: true, max: 100 });
  const name = str(b.name, 'Your name', { required: true, max: 100 });
  const username = str(b.username, 'Username', { required: true, max: 40 });
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new BadRequest('Username: 3–40 letters, numbers, . _ or -');
  const pwErr = sec.passwordProblem(b.password); if (pwErr) throw new BadRequest(pwErr);
  const pinErr = sec.pinProblem(b.pin); if (pinErr) throw new BadRequest(pinErr);
  const userId = tx(() => {
    if (userCount() > 0) throw new BadRequest('Setup has already been completed.');
    setSetting('shop_name', shopName);
    return db.prepare(`INSERT INTO users (username, name, role, pass_hash, pin_hash, created_at)
                       VALUES (?, ?, 'owner', ?, ?, ?)`)
      .run(username, name, sec.hashSecret(b.password), sec.hashSecret(b.pin), Date.now()).lastInsertRowid;
  });
  req.user = { id: Number(userId) };
  sec.audit(req, 'setup', `Owner account "${username}" created`);
  const csrf = sec.createSession(res, req, userId);
  res.json({ ok: true, csrf });
}));

app.post('/api/login', authLimiter, wrap((req, res) => {
  const username = str(req.body && req.body.username, 'Username', { required: true, max: 40 });
  const password = String((req.body && req.body.password) || '');
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  const now = Date.now();
  if (user && user.locked_until > now) {
    const mins = Math.ceil((user.locked_until - now) / 60000);
    return res.status(423).json({ error: `Account locked after too many wrong attempts. Try again in ${mins} min.` });
  }
  const ok = sec.verifySecret(password, user ? user.pass_hash : sec.DUMMY_HASH) && user && user.active;
  if (!ok) {
    if (user) {
      const fails = user.failed_logins + 1;
      const lock = fails >= sec.MAX_LOGIN_FAILURES ? now + sec.LOCKOUT_MS : 0;
      db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?')
        .run(lock ? 0 : fails, lock, user.id);
      req.user = { id: user.id };
      sec.audit(req, 'login_failed', lock ? 'Account locked for 15 minutes' : `Attempt ${fails}`);
    }
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?').run(user.id);
  req.user = { id: user.id };
  sec.audit(req, 'login', `from ${String(req.get('user-agent') || '').slice(0, 80)}`);
  const csrf = sec.createSession(res, req, user.id);
  res.json({ ok: true, csrf });
}));

app.post('/api/logout', (req, res) => {
  if (req.user) sec.audit(req, 'logout');
  sec.destroySession(req, res);
  res.json({ ok: true });
});

app.post('/api/lock', sec.requireAuth, (req, res) => {
  db.prepare('UPDATE sessions SET locked = 1 WHERE token_hash = ?').run(req.session.hash);
  res.json({ ok: true });
});

const pinLimiter = sec.rateLimit({ windowMs: 5 * 60 * 1000, max: 15 });
app.post('/api/unlock', sec.requireAuth, pinLimiter, wrap((req, res) => {
  const user = db.prepare('SELECT pin_hash FROM users WHERE id = ?').get(req.user.id);
  if (sec.verifySecret(String((req.body && req.body.pin) || ''), user.pin_hash)) {
    db.prepare('UPDATE sessions SET locked = 0, pin_failures = 0 WHERE token_hash = ?').run(req.session.hash);
    return res.json({ ok: true });
  }
  const fails = req.session.pinFailures + 1;
  if (fails >= sec.MAX_PIN_FAILURES) {
    sec.audit(req, 'pin_failed', 'Too many wrong PINs — signed out');
    sec.destroySession(req, res);
    return res.status(401).json({ error: 'Too many wrong PINs. You have been signed out.', signedOut: true });
  }
  db.prepare('UPDATE sessions SET pin_failures = ? WHERE token_hash = ?').run(fails, req.session.hash);
  sec.audit(req, 'pin_failed', `Attempt ${fails}`);
  res.status(401).json({ error: `Wrong PIN. ${sec.MAX_PIN_FAILURES - fails} attempt(s) left.` });
}));

const api = express.Router();
api.use(sec.requireAuth, sec.requireUnlocked);

api.post('/account/password', wrap((req, res) => {
  const user = db.prepare('SELECT pass_hash FROM users WHERE id = ?').get(req.user.id);
  if (!sec.verifySecret(String(req.body.current || ''), user.pass_hash)) throw new BadRequest('Current password is wrong.');
  const err = sec.passwordProblem(req.body.next); if (err) throw new BadRequest(err);
  db.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').run(sec.hashSecret(req.body.next), req.user.id);
  // Sign out every other device.
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(req.user.id, req.session.hash);
  sec.audit(req, 'password_changed');
  res.json({ ok: true });
}));

api.post('/account/pin', wrap((req, res) => {
  const user = db.prepare('SELECT pass_hash FROM users WHERE id = ?').get(req.user.id);
  if (!sec.verifySecret(String(req.body.password || ''), user.pass_hash)) throw new BadRequest('Password is wrong.');
  const err = sec.pinProblem(req.body.pin); if (err) throw new BadRequest(err);
  db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(sec.hashSecret(req.body.pin), req.user.id);
  sec.audit(req, 'pin_changed');
  res.json({ ok: true });
}));

api.get('/account/sessions', (req, res) => {
  const rows = db.prepare(`SELECT token_hash, created_at, last_seen, ip, user_agent FROM sessions
                           WHERE user_id = ? ORDER BY last_seen DESC`).all(req.user.id);
  res.json(rows.map((r) => ({ current: r.token_hash === req.session.hash, created_at: r.created_at,
    last_seen: r.last_seen, ip: r.ip, user_agent: r.user_agent })));
});

api.post('/account/logout-others', (req, res) => {
  const r = db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(req.user.id, req.session.hash);
  sec.audit(req, 'logout_others', `${r.changes} session(s) ended`);
  res.json({ ok: true, ended: r.changes });
});

// ---------- settings ----------
api.get('/settings', (req, res) => res.json(shopSettings()));
api.put('/settings', sec.requireOwner, wrap((req, res) => {
  const b = req.body || {};
  const vals = {
    shop_name: str(b.shop_name, 'Shop name', { required: true, max: 100 }),
    shop_address: str(b.shop_address, 'Address', { max: 300 }),
    shop_phone: str(b.shop_phone, 'Phone', { max: 30 }),
    shop_gstin: str(b.shop_gstin, 'GSTIN', { max: 15 }).toUpperCase(),
    invoice_prefix: str(b.invoice_prefix, 'Invoice prefix', { max: 8 }) || 'SM',
    invoice_footer: str(b.invoice_footer, 'Invoice footer', { max: 300 }),
  };
  if (vals.shop_gstin && !/^[0-9A-Z]{15}$/.test(vals.shop_gstin)) throw new BadRequest('GSTIN must be 15 letters/digits.');
  if (!/^[A-Za-z0-9-]+$/.test(vals.invoice_prefix)) throw new BadRequest('Invoice prefix: letters, digits or -');
  tx(() => { for (const [k, v] of Object.entries(vals)) setSetting(k, v); });
  sec.audit(req, 'settings_updated');
  res.json(shopSettings());
}));

// ---------- dashboard ----------
api.get('/dashboard', (req, res) => {
  const t = today();
  const month = t.slice(0, 7);
  const sales = (where, ...p) => db.prepare(`SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS total
                                             FROM invoices WHERE ${where}`).get(...p);
  const bal = db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN b > 0 THEN b END), 0) AS to_get,
      COALESCE(-SUM(CASE WHEN b < 0 THEN b END), 0) AS to_give
    FROM (SELECT SUM(CASE type WHEN 'gave' THEN amount ELSE -amount END) AS b FROM ledger GROUP BY party_id)`).get();
  res.json({
    today: sales('date = ?', t),
    month: sales("substr(date,1,7) = ?", month),
    toGet: r2(bal.to_get), toGive: r2(bal.to_give),
    lowStock: db.prepare(`SELECT id, name, stock, min_stock FROM products
                          WHERE stock <= min_stock ORDER BY stock ASC LIMIT 10`).all(),
    recent: db.prepare(`SELECT id, number, customer_name, date, total, paid FROM invoices
                        ORDER BY id DESC LIMIT 8`).all(),
  });
});

// ---------- products ----------
function productBody(b) {
  return {
    name: str(b.name, 'Name', { required: true, max: 120 }),
    sku: str(b.sku, 'SKU / barcode', { max: 60 }) || null,
    category: str(b.category, 'Category', { max: 60 }),
    price: r2(num(b.price, 'Selling price')),
    cost: r2(num(b.cost || 0, 'Cost price')),
    gst_rate: num(b.gst_rate || 0, 'GST %', { max: 28 }),
    min_stock: num(b.min_stock || 0, 'Low-stock alert', { max: 1e6, int: true }),
  };
}
api.get('/products', (req, res) => {
  const q = `%${String(req.query.q || '').slice(0, 60)}%`;
  res.json(db.prepare(`SELECT * FROM products WHERE name LIKE ? OR sku LIKE ? OR category LIKE ?
                       ORDER BY name COLLATE NOCASE LIMIT 500`).all(q, q, q));
});
api.post('/products', wrap((req, res) => {
  const p = productBody(req.body || {});
  const stock = num(req.body.stock || 0, 'Opening stock', { max: 1e6, int: true });
  try {
    const id = db.prepare(`INSERT INTO products (name, sku, category, price, cost, gst_rate, stock, min_stock, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(p.name, p.sku, p.category, p.price, p.cost, p.gst_rate, stock, p.min_stock, Date.now()).lastInsertRowid;
    sec.audit(req, 'product_added', p.name);
    res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new BadRequest('Another product already uses this SKU.');
    throw e;
  }
}));
api.put('/products/:id', wrap((req, res) => {
  const id = idParam(req);
  const p = productBody(req.body || {});
  try {
    const r = db.prepare(`UPDATE products SET name=?, sku=?, category=?, price=?, cost=?, gst_rate=?, min_stock=? WHERE id=?`)
      .run(p.name, p.sku, p.category, p.price, p.cost, p.gst_rate, p.min_stock, id);
    if (!r.changes) return res.status(404).json({ error: 'Product not found.' });
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new BadRequest('Another product already uses this SKU.');
    throw e;
  }
  sec.audit(req, 'product_updated', p.name);
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
}));
api.post('/products/:id/stock', wrap((req, res) => {
  const id = idParam(req);
  const delta = num(req.body.delta, 'Quantity', { min: -1e6, max: 1e6, int: true });
  if (delta === 0) throw new BadRequest('Quantity cannot be 0.');
  const note = str(req.body.note, 'Note', { max: 120 });
  const row = tx(() => {
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!p) throw new BadRequest('Product not found.');
    if (p.stock + delta < 0) throw new BadRequest(`Only ${p.stock} in stock.`);
    db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(delta, id);
    return p;
  });
  sec.audit(req, 'stock_adjusted', `${row.name}: ${delta > 0 ? '+' : ''}${delta}${note ? ` (${note})` : ''}`);
  res.json(db.prepare('SELECT * FROM products WHERE id = ?').get(id));
}));
api.delete('/products/:id', sec.requireOwner, wrap((req, res) => {
  const id = idParam(req);
  const p = db.prepare('SELECT name FROM products WHERE id = ?').get(id);
  if (!p) return res.status(404).json({ error: 'Product not found.' });
  db.prepare('DELETE FROM products WHERE id = ?').run(id);
  sec.audit(req, 'product_deleted', p.name);
  res.json({ ok: true });
}));

// ---------- parties & khata ----------
const BAL_SQL = `COALESCE((SELECT SUM(CASE type WHEN 'gave' THEN amount ELSE -amount END)
                          FROM ledger l WHERE l.party_id = p.id), 0)`;
function partyBody(b) {
  const kind = b.kind === 'supplier' ? 'supplier' : 'customer';
  const phone = str(b.phone, 'Phone', { max: 20 });
  if (phone && !/^[0-9+\- ]{6,20}$/.test(phone)) throw new BadRequest('Phone number looks wrong.');
  return { name: str(b.name, 'Name', { required: true, max: 100 }), phone, kind,
           address: str(b.address, 'Address', { max: 300 }) };
}
api.get('/parties', (req, res) => {
  const kind = req.query.kind === 'supplier' ? 'supplier' : req.query.kind === 'customer' ? 'customer' : null;
  const q = `%${String(req.query.q || '').slice(0, 60)}%`;
  const rows = db.prepare(`SELECT p.*, ${BAL_SQL} AS balance,
                             (SELECT MAX(created_at) FROM ledger l WHERE l.party_id = p.id) AS last_entry
                           FROM parties p WHERE (? IS NULL OR kind = ?) AND (name LIKE ? OR phone LIKE ?)
                           ORDER BY COALESCE(last_entry, p.created_at) DESC LIMIT 500`).all(kind, kind, q, q);
  res.json(rows.map((r) => ({ ...r, balance: r2(r.balance) })));
});
api.post('/parties', wrap((req, res) => {
  const p = partyBody(req.body || {});
  const id = db.prepare('INSERT INTO parties (name, phone, kind, address, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(p.name, p.phone, p.kind, p.address, Date.now()).lastInsertRowid;
  sec.audit(req, 'party_added', `${p.kind}: ${p.name}`);
  res.json(db.prepare('SELECT * FROM parties WHERE id = ?').get(id));
}));
api.get('/parties/:id', wrap((req, res) => {
  const id = idParam(req);
  const party = db.prepare(`SELECT p.*, ${BAL_SQL} AS balance FROM parties p WHERE id = ?`).get(id);
  if (!party) return res.status(404).json({ error: 'Not found.' });
  const entries = db.prepare(`SELECT l.*, u.name AS by_name, i.number AS invoice_number FROM ledger l
                              LEFT JOIN users u ON u.id = l.user_id LEFT JOIN invoices i ON i.id = l.invoice_id
                              WHERE l.party_id = ? ORDER BY l.date DESC, l.id DESC`).all(id);
  res.json({ ...party, balance: r2(party.balance), entries });
}));
api.put('/parties/:id', wrap((req, res) => {
  const id = idParam(req);
  const p = partyBody(req.body || {});
  const r = db.prepare('UPDATE parties SET name=?, phone=?, kind=?, address=? WHERE id=?')
    .run(p.name, p.phone, p.kind, p.address, id);
  if (!r.changes) return res.status(404).json({ error: 'Not found.' });
  sec.audit(req, 'party_updated', p.name);
  res.json({ ok: true });
}));
api.delete('/parties/:id', sec.requireOwner, wrap((req, res) => {
  const id = idParam(req);
  const p = db.prepare('SELECT name FROM parties WHERE id = ?').get(id);
  if (!p) return res.status(404).json({ error: 'Not found.' });
  db.prepare('DELETE FROM parties WHERE id = ?').run(id);
  sec.audit(req, 'party_deleted', p.name);
  res.json({ ok: true });
}));
api.post('/parties/:id/entries', wrap((req, res) => {
  const id = idParam(req);
  const party = db.prepare('SELECT name FROM parties WHERE id = ?').get(id);
  if (!party) return res.status(404).json({ error: 'Not found.' });
  const type = req.body.type === 'got' ? 'got' : req.body.type === 'gave' ? 'gave' : null;
  if (!type) throw new BadRequest('Choose "You gave" or "You got".');
  const amount = r2(num(req.body.amount, 'Amount', { min: 0.01, max: 1e8 }));
  const note = str(req.body.note, 'Note', { max: 200 });
  const date = dateStr(req.body.date, 'Date');
  db.prepare(`INSERT INTO ledger (party_id, type, amount, note, date, user_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, type, amount, note, date, req.user.id, Date.now());
  sec.audit(req, 'khata_entry', `${party.name}: ${type} ₹${amount}`);
  res.json({ ok: true });
}));
api.delete('/entries/:id', sec.requireOwner, wrap((req, res) => {
  const id = idParam(req);
  const e = db.prepare('SELECT l.*, p.name FROM ledger l JOIN parties p ON p.id = l.party_id WHERE l.id = ?').get(id);
  if (!e) return res.status(404).json({ error: 'Not found.' });
  if (e.invoice_id) throw new BadRequest('This entry belongs to a bill. Delete the bill instead.');
  db.prepare('DELETE FROM ledger WHERE id = ?').run(id);
  sec.audit(req, 'khata_entry_deleted', `${e.name}: ${e.type} ₹${e.amount} on ${e.date}`);
  res.json({ ok: true });
}));

// ---------- billing ----------
api.get('/invoices', wrap((req, res) => {
  const from = dateStr(req.query.from || '1970-01-01', 'From');
  const to = dateStr(req.query.to || '9999-12-31', 'To');
  const q = `%${String(req.query.q || '').slice(0, 60)}%`;
  res.json(db.prepare(`SELECT id, number, customer_name, date, total, paid, payment_mode FROM invoices
                       WHERE date BETWEEN ? AND ? AND (number LIKE ? OR customer_name LIKE ?)
                       ORDER BY id DESC LIMIT 500`).all(from, to, q, q));
}));
api.get('/invoices/:id', wrap((req, res) => {
  const id = idParam(req);
  const inv = db.prepare(`SELECT i.*, u.name AS by_name, p.phone AS party_phone, p.address AS party_address
                          FROM invoices i LEFT JOIN users u ON u.id = i.user_id
                          LEFT JOIN parties p ON p.id = i.party_id WHERE i.id = ?`).get(id);
  if (!inv) return res.status(404).json({ error: 'Bill not found.' });
  inv.items = db.prepare('SELECT * FROM invoice_items WHERE invoice_id = ?').all(id);
  inv.shop = shopSettings();
  res.json(inv);
}));
api.post('/invoices', wrap((req, res) => {
  const b = req.body || {};
  if (!Array.isArray(b.items) || b.items.length === 0) throw new BadRequest('Add at least one item.');
  if (b.items.length > 200) throw new BadRequest('Too many items in one bill.');
  const partyId = b.party_id ? num(b.party_id, 'Customer', { min: 1, max: Number.MAX_SAFE_INTEGER, int: true }) : null;
  const discount = r2(num(b.discount || 0, 'Discount', { max: 1e8 }));
  const mode = ['cash', 'upi', 'card', 'credit'].includes(b.payment_mode) ? b.payment_mode : 'cash';
  const date = dateStr(b.date, 'Date');

  const id = tx(() => {
    let party = null;
    if (partyId) {
      party = db.prepare('SELECT * FROM parties WHERE id = ?').get(partyId);
      if (!party) throw new BadRequest('Customer not found.');
    }
    const lines = b.items.map((it, i) => {
      const qty = num(it.qty, `Item ${i + 1} quantity`, { min: 1, max: 1e5, int: true });
      if (it.product_id) {
        const p = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(it.product_id));
        if (!p) throw new BadRequest(`Item ${i + 1}: product not found.`);
        if (p.stock < qty) throw new BadRequest(`Not enough stock for "${p.name}" (only ${p.stock}).`);
        return { product_id: p.id, name: p.name, qty, price: p.price, cost: p.cost, gst_rate: p.gst_rate };
      }
      return { product_id: null, name: str(it.name, `Item ${i + 1} name`, { required: true, max: 120 }), qty,
               price: r2(num(it.price, `Item ${i + 1} price`, { max: 1e7 })), cost: 0,
               gst_rate: num(it.gst_rate || 0, `Item ${i + 1} GST %`, { max: 28 }) };
    });
    // Prices are GST-inclusive (MRP); split out the tax part for the invoice.
    let gross = 0; let gst = 0;
    for (const l of lines) {
      const amt = l.price * l.qty;
      gross += amt;
      gst += amt * l.gst_rate / (100 + l.gst_rate);
    }
    gross = r2(gross); gst = r2(gst);
    if (discount > gross) throw new BadRequest('Discount is more than the bill amount.');
    const total = r2(gross - discount);
    const paid = mode === 'credit' ? 0 : r2(Math.min(num(b.paid ?? total, 'Amount paid', { max: 1e9 }), total));
    if (paid < total && !party) throw new BadRequest('Choose a customer to add the unpaid amount to their khata.');

    const prefix = shopSettings().invoice_prefix;
    const seq = Number(getSetting('invoice_seq', '0')) + 1;
    setSetting('invoice_seq', seq);
    const number = `${prefix}-${date.slice(0, 4)}${date.slice(5, 7)}-${String(seq).padStart(5, '0')}`;

    const invId = db.prepare(`INSERT INTO invoices (number, party_id, customer_name, date, subtotal, gst, discount, total,
                                paid, payment_mode, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(number, party ? party.id : null, party ? party.name : str(b.customer_name, 'Customer name', { max: 100 }) || 'Walk-in',
        date, r2(gross - gst), gst, discount, total, paid, mode, req.user.id, Date.now()).lastInsertRowid;
    const ins = db.prepare(`INSERT INTO invoice_items (invoice_id, product_id, name, qty, price, cost, gst_rate)
                            VALUES (?,?,?,?,?,?,?)`);
    const dec = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const l of lines) {
      ins.run(invId, l.product_id, l.name, l.qty, l.price, l.cost, l.gst_rate);
      if (l.product_id) dec.run(l.qty, l.product_id);
    }
    if (party && paid < total) {
      db.prepare(`INSERT INTO ledger (party_id, type, amount, note, date, invoice_id, user_id, created_at)
                  VALUES (?, 'gave', ?, ?, ?, ?, ?, ?)`)
        .run(party.id, r2(total - paid), `Bill ${number} (unpaid)`, date, invId, req.user.id, Date.now());
    }
    sec.audit(req, 'bill_created', `${number}: ₹${total}`);
    return invId;
  });
  res.json({ id: Number(id) });
}));
api.delete('/invoices/:id', sec.requireOwner, wrap((req, res) => {
  const id = idParam(req);
  const inv = tx(() => {
    const inv = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    if (!inv) throw new BadRequest('Bill not found.');
    for (const it of db.prepare('SELECT product_id, qty FROM invoice_items WHERE invoice_id = ?').all(id)) {
      if (it.product_id) db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(it.qty, it.product_id);
    }
    db.prepare('DELETE FROM ledger WHERE invoice_id = ?').run(id);
    db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
    return inv;
  });
  sec.audit(req, 'bill_deleted', `${inv.number}: ₹${inv.total} (stock returned)`);
  res.json({ ok: true });
}));

// ---------- reports (owner) ----------
api.get('/reports', sec.requireOwner, wrap((req, res) => {
  const to = dateStr(req.query.to, 'To');
  const from = dateStr(req.query.from || `${to.slice(0, 7)}-01`, 'From');
  const sum = db.prepare(`SELECT COUNT(*) AS bills, COALESCE(SUM(total),0) AS sales, COALESCE(SUM(gst),0) AS gst,
                            COALESCE(SUM(discount),0) AS discount, COALESCE(SUM(paid),0) AS collected
                          FROM invoices WHERE date BETWEEN ? AND ?`).get(from, to);
  const cost = db.prepare(`SELECT COALESCE(SUM(it.cost * it.qty),0) AS c FROM invoice_items it
                           JOIN invoices i ON i.id = it.invoice_id WHERE i.date BETWEEN ? AND ?`).get(from, to).c;
  const daily = db.prepare(`SELECT date, COUNT(*) AS bills, SUM(total) AS total FROM invoices
                            WHERE date BETWEEN ? AND ? GROUP BY date ORDER BY date`).all(from, to);
  const top = db.prepare(`SELECT it.name, SUM(it.qty) AS qty, SUM(it.qty * it.price) AS amount FROM invoice_items it
                          JOIN invoices i ON i.id = it.invoice_id WHERE i.date BETWEEN ? AND ?
                          GROUP BY it.name ORDER BY amount DESC LIMIT 10`).all(from, to);
  const modes = db.prepare(`SELECT payment_mode, COUNT(*) AS bills, SUM(total) AS total FROM invoices
                            WHERE date BETWEEN ? AND ? GROUP BY payment_mode`).all(from, to);
  const stockValue = db.prepare('SELECT COALESCE(SUM(stock * cost),0) AS v FROM products').get().v;
  const netSales = sum.sales - sum.gst;
  res.json({
    from, to, ...Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, r2(v)])),
    cost: r2(cost), grossProfit: r2(netSales - cost), stockValue: r2(stockValue),
    daily: daily.map((d) => ({ ...d, total: r2(d.total) })),
    top: top.map((t) => ({ ...t, amount: r2(t.amount) })), modes,
  });
}));

// ---------- users (owner) ----------
api.get('/users', sec.requireOwner, (req, res) => {
  res.json(db.prepare(`SELECT id, username, name, role, active, created_at,
                         CASE WHEN locked_until > ? THEN 1 ELSE 0 END AS locked FROM users ORDER BY id`).all(Date.now()));
});
api.post('/users', sec.requireOwner, wrap((req, res) => {
  const b = req.body || {};
  const name = str(b.name, 'Name', { required: true, max: 100 });
  const username = str(b.username, 'Username', { required: true, max: 40 });
  if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username)) throw new BadRequest('Username: 3–40 letters, numbers, . _ or -');
  const role = b.role === 'owner' ? 'owner' : 'staff';
  const pwErr = sec.passwordProblem(b.password); if (pwErr) throw new BadRequest(pwErr);
  const pinErr = sec.pinProblem(b.pin); if (pinErr) throw new BadRequest(pinErr);
  try {
    db.prepare(`INSERT INTO users (username, name, role, pass_hash, pin_hash, created_at) VALUES (?,?,?,?,?,?)`)
      .run(username, name, role, sec.hashSecret(b.password), sec.hashSecret(b.pin), Date.now());
  } catch (e) {
    if (/UNIQUE/.test(e.message)) throw new BadRequest('That username is taken.');
    throw e;
  }
  sec.audit(req, 'user_added', `${username} (${role})`);
  res.json({ ok: true });
}));
api.put('/users/:id', sec.requireOwner, wrap((req, res) => {
  const id = idParam(req);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const b = req.body || {};
  if (id === req.user.id && (b.active === false || b.role === 'staff')) {
    throw new BadRequest('You cannot disable or demote your own account.');
  }
  tx(() => {
    if (typeof b.active === 'boolean') {
      db.prepare('UPDATE users SET active = ? WHERE id = ?').run(b.active ? 1 : 0, id);
      if (!b.active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }
    if (b.role === 'owner' || b.role === 'staff') db.prepare('UPDATE users SET role = ? WHERE id = ?').run(b.role, id);
    if (b.password) {
      const err = sec.passwordProblem(b.password); if (err) throw new BadRequest(err);
      db.prepare('UPDATE users SET pass_hash = ?, failed_logins = 0, locked_until = 0 WHERE id = ?')
        .run(sec.hashSecret(b.password), id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    }
    if (b.unlock) db.prepare('UPDATE users SET failed_logins = 0, locked_until = 0 WHERE id = ?').run(id);
  });
  const changes = ['active', 'role', 'password', 'unlock'].filter((k) => b[k] !== undefined).join(', ');
  sec.audit(req, 'user_updated', `${u.username}: ${changes}`);
  res.json({ ok: true });
}));

api.get('/audit', sec.requireOwner, (req, res) => {
  res.json(db.prepare(`SELECT a.id, a.action, a.detail, a.ip, a.at, u.username FROM audit_log a
                       LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300`).all());
});

// ---------- encrypted backup / restore (owner) ----------
const backupLimiter = sec.rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
api.post('/backup', sec.requireOwner, backupLimiter, wrap((req, res) => {
  const pass = String(req.body.passphrase || '');
  if (pass.length < 10) throw new BadRequest('Backup passphrase must be at least 10 characters.');
  const data = { app: 'Shobha Mart', version: pkg.version, created: new Date().toISOString(), tables: {} };
  for (const t of BACKUP_TABLES) data.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  sec.audit(req, 'backup_downloaded');
  res.json(sec.encryptBackup(data, pass));
}));
api.post('/restore', sec.requireOwner, backupLimiter, wrap((req, res) => {
  let data;
  try { data = sec.decryptBackup(req.body.file, String(req.body.passphrase || '')); } catch (e) { throw new BadRequest(e.message); }
  if (!data.tables) throw new BadRequest('Backup has no data.');
  tx(() => {
    for (const t of [...BACKUP_TABLES].reverse()) db.exec(`DELETE FROM ${t}`);
    for (const t of BACKUP_TABLES) {
      const rows = Array.isArray(data.tables[t]) ? data.tables[t] : [];
      const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
      for (const row of rows) {
        const keys = cols.filter((c) => c in row);
        db.prepare(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`)
          .run(...keys.map((k) => row[k]));
      }
    }
  });
  sec.audit(req, 'backup_restored', `from backup made ${data.created}`);
  res.json({ ok: true });
}));

app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// ---------- static front end ----------
const { isSea, serveEmbedded } = require('./sea');
if (isSea) {
  // Desktop .exe: a logo.png placed in an "assets" folder next to the .exe overrides the built-in one.
  app.use('/assets', express.static(path.join(path.dirname(process.execPath), 'assets'), { maxAge: '1h', fallthrough: true }));
  app.use(serveEmbedded);
} else {
  app.use('/assets', express.static(path.join(__dirname, 'assets'), { maxAge: '7d', fallthrough: true }));
  app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));
}

// ---------- errors ----------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof BadRequest) return res.status(400).json({ error: err.message });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

if (require.main === module || isSea) {
  const port = Number(process.env.PORT) || 3000;
  // The desktop .exe only listens on this computer unless HOST is set.
  const host = process.env.HOST || (isSea ? '127.0.0.1' : undefined);
  const server = app.listen(port, host, () => {
    const url = `http://localhost:${port}`;
    console.log(`Shobha Mart ${pkg.version} running on ${url}`);
    if (isSea) {
      console.log(`Data file: ${require('./db').DB_FILE}`);
      console.log('Keep this window open while using Shobha Mart. Close it to stop the app.');
      if (process.platform === 'win32') require('node:child_process').exec(`start "" "${url}"`);
    }
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && isSea) {
      // Already running: just open the browser to the existing instance.
      console.log('Shobha Mart is already running. Opening it in your browser…');
      if (process.platform === 'win32') require('node:child_process').exec(`start "" "http://localhost:${port}"`);
      setTimeout(() => process.exit(0), 1500);
    } else {
      throw err;
    }
  });
}

module.exports = app;
