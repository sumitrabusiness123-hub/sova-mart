'use strict';
process.env.DB_FILE = ':memory:';
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');

let server; let base;
test.before(async () => {
  server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

function client() {
  let cookie = ''; let csrf = '';
  return {
    get csrf() { return csrf; },
    set csrf(v) { csrf = v; },
    async call(path, { method = 'GET', body, noCsrf, headers = {} } = {}) {
      const h = { ...headers };
      if (cookie) h.cookie = cookie;
      if (body !== undefined) h['content-type'] = 'application/json';
      if (csrf && method !== 'GET' && !noCsrf) h['x-csrf-token'] = csrf;
      const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
      const data = await res.json().catch(() => ({}));
      if (data.csrf) csrf = data.csrf;
      return { status: res.status, data, headers: res.headers };
    },
  };
}

const owner = client();
const OWNER = { shopName: 'Shobha Mart', name: 'Owner', username: 'owner', password: 'secret123', pin: '4826' };

test('security headers are set', async () => {
  const r = await owner.call('/api/status');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.data.setupNeeded, true);
  assert.equal(r.data.version, '5.0.0');
});

test('setup rejects weak password and weak PIN', async () => {
  assert.equal((await client().call('/api/setup', { method: 'POST', body: { ...OWNER, password: 'short' } })).status, 400);
  assert.equal((await client().call('/api/setup', { method: 'POST', body: { ...OWNER, pin: '1234' } })).status, 400);
});

test('setup creates owner once', async () => {
  const r = await owner.call('/api/setup', { method: 'POST', body: OWNER });
  assert.equal(r.status, 200);
  assert.equal((await client().call('/api/setup', { method: 'POST', body: { ...OWNER, username: 'x2' } })).status, 400);
});

test('data endpoints need login', async () => {
  assert.equal((await client().call('/api/products')).status, 401);
});

test('CSRF token is required for writes', async () => {
  const r = await owner.call('/api/products', { method: 'POST', body: { name: 'Teddy', price: 499 }, noCsrf: true });
  assert.equal(r.status, 403);
});

test('cross-site origin is blocked', async () => {
  const r = await client().call('/api/login', { method: 'POST', body: { username: 'owner', password: 'x' }, headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

let productId; let partyId;
test('products, billing with credit, khata balance and stock', async () => {
  let r = await owner.call('/api/products', { method: 'POST', body: { name: 'Teddy Bear', sku: 'TB1', price: 590, cost: 300, gst_rate: 18, stock: 5, min_stock: 2 } });
  assert.equal(r.status, 200); productId = r.data.id;
  r = await owner.call('/api/parties', { method: 'POST', body: { name: 'Rina Das', phone: '9800000000', kind: 'customer' } });
  partyId = r.data.id;

  r = await owner.call('/api/invoices', { method: 'POST', body: { items: [{ product_id: productId, qty: 2 }], party_id: partyId, payment_mode: 'cash', paid: 1000, discount: 0 } });
  assert.equal(r.status, 200);
  const inv = (await owner.call(`/api/invoices/${r.data.id}`)).data;
  assert.equal(inv.total, 1180);
  assert.equal(inv.gst, 180);
  assert.match(inv.number, /^SM-\d{6}-00001$/);

  const party = (await owner.call(`/api/parties/${partyId}`)).data;
  assert.equal(party.balance, 180); // unpaid part went to khata

  const p = (await owner.call('/api/products')).data.find((x) => x.id === productId);
  assert.equal(p.stock, 3);

  r = await owner.call('/api/invoices', { method: 'POST', body: { items: [{ product_id: productId, qty: 10 }] } });
  assert.equal(r.status, 400); // not enough stock

  r = await owner.call(`/api/parties/${partyId}/entries`, { method: 'POST', body: { type: 'got', amount: 180 } });
  assert.equal((await owner.call(`/api/parties/${partyId}`)).data.balance, 0);

  const rep = (await owner.call('/api/reports')).data;
  assert.equal(rep.sales, 1180);
  assert.equal(rep.grossProfit, 400);
});

test('credit without a customer is refused', async () => {
  const r = await owner.call('/api/invoices', { method: 'POST', body: { items: [{ name: 'Gift wrap', price: 20, qty: 1 }], payment_mode: 'credit' } });
  assert.equal(r.status, 400);
});

test('app lock blocks data until the right PIN', async () => {
  await owner.call('/api/lock', { method: 'POST' });
  assert.equal((await owner.call('/api/products')).status, 423);
  assert.equal((await owner.call('/api/unlock', { method: 'POST', body: { pin: '0000' } })).status, 401);
  assert.equal((await owner.call('/api/unlock', { method: 'POST', body: { pin: '4826' } })).status, 200);
  assert.equal((await owner.call('/api/products')).status, 200);
});

test('staff cannot delete or view reports', async () => {
  await owner.call('/api/users', { method: 'POST', body: { name: 'Staff', username: 'staff1', role: 'staff', password: 'staffpass1', pin: '5937' } });
  const staff = client();
  assert.equal((await staff.call('/api/login', { method: 'POST', body: { username: 'staff1', password: 'staffpass1' } })).status, 200);
  assert.equal((await staff.call('/api/reports')).status, 403);
  assert.equal((await staff.call(`/api/products/${productId}`, { method: 'DELETE' })).status, 403);
  assert.equal((await staff.call('/api/products')).status, 200);
});

test('account locks after 5 wrong passwords', async () => {
  const c = client();
  for (let i = 0; i < 5; i++) assert.equal((await c.call('/api/login', { method: 'POST', body: { username: 'staff1', password: 'wrong' } })).status, 401);
  const r = await c.call('/api/login', { method: 'POST', body: { username: 'staff1', password: 'staffpass1' } });
  assert.equal(r.status, 423);
});

test('encrypted backup round-trips and rejects the wrong passphrase', async () => {
  const file = (await owner.call('/api/backup', { method: 'POST', body: { passphrase: 'long passphrase 1' } })).data;
  assert.equal(file.format, 'shobha-mart-backup');
  assert.ok(!JSON.stringify(file).includes('Teddy'));
  await owner.call(`/api/products/${productId}`, { method: 'DELETE' });
  assert.equal((await owner.call('/api/restore', { method: 'POST', body: { file, passphrase: 'wrong passphrase' } })).status, 400);
  assert.equal((await owner.call('/api/restore', { method: 'POST', body: { file, passphrase: 'long passphrase 1' } })).status, 200);
  assert.ok((await owner.call('/api/products')).data.some((p) => p.name === 'Teddy Bear'));
});

test('audit log records actions', async () => {
  const a = (await owner.call('/api/audit')).data.map((x) => x.action);
  for (const k of ['setup', 'bill_created', 'login_failed', 'backup_restored']) assert.ok(a.includes(k), k);
});
