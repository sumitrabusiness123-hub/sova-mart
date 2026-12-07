import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, customer, ADMIN } from './helpers.js';
import { csv } from '../server/util.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

const productBySlug = async (c, slug) => (await c.get(`/api/products/${slug}`)).data;

test('health, bootstrap and home data', async () => {
  const c = app.client();
  const h = await c.get('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.data.products, 24);
  const b = await c.get('/api/bootstrap');
  assert.equal(b.data.settings.store_name, 'Sova Mart');
  assert.ok(b.data.categories.length >= 8);
  assert.equal(b.data.ages.length, 4);
  assert.equal(b.data.user, null);
  assert.ok(!('gstin' in b.data.settings), 'private settings are not exposed');
  const home = await c.get('/api/home');
  assert.equal(home.data.banners.length, 3);
  assert.ok(home.data.newArrivals.length > 0);
});

test('CSRF token is required for writes', async () => {
  const c = app.client();
  await c.get('/api/health');
  const r = await c.req('POST', '/api/newsletter', { body: { email: 'a@b.co' }, csrf: false });
  assert.equal(r.status, 403);
  const ok = await c.post('/api/newsletter', { email: 'a@b.co' });
  assert.equal(ok.status, 200);
});

test('catalogue filters, sorting, search and facets', async () => {
  const c = app.client();
  const soft = await c.get('/api/products?category=soft-toys');
  assert.equal(soft.data.total, 3);
  assert.ok(soft.data.items.every((p) => p.category_slug === 'soft-toys'));
  const cheap = await c.get('/api/products?sort=price_asc&limit=5');
  const prices = cheap.data.items.map((p) => p.price);
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
  const range = await c.get('/api/products?min=500&max=999');
  assert.ok(range.data.items.every((p) => p.price >= 50000 && p.price <= 99900));
  const inStock = await c.get('/api/products?avail=1&limit=48');
  assert.ok(inStock.data.items.every((p) => p.stock > 0));
  assert.equal(inStock.data.total, 23);
  const age = await c.get('/api/products?age=0-2-years&limit=48');
  assert.ok(age.data.total > 0);
  const brand = await c.get('/api/products?brand=tiny-wheels-co');
  assert.equal(brand.data.total, 3);
  const search = await c.get('/api/products?q=teddy');
  assert.equal(search.data.items[0].slug, 'sleepy-teddy-bear-with-blanket');
  const both = await c.get('/api/products?q=truck%20glow');
  assert.equal(both.data.total, 1);
  const weird = await c.get('/api/products?q=%25_%5C%27%22');
  assert.equal(weird.status, 200);
  assert.equal(weird.data.total, 0);
  assert.ok(soft.data.facets.brands.length > 0);
  assert.ok(soft.data.facets.categories.length > 1, 'category facet ignores its own filter');
  const offers = await c.get('/api/products?offers=1&limit=48');
  assert.ok(offers.data.items.every((p) => p.price < p.mrp));
  const page2 = await c.get('/api/products?limit=10&page=2');
  assert.equal(page2.data.page, 2);
  assert.equal(page2.data.items.length, 10);
  const sug = await c.get('/api/search/suggest?q=uni');
  assert.ok(sug.data.products.some((p) => p.slug === 'rainbow-unicorn-soft-toy'));
});

test('product detail and 404', async () => {
  const c = app.client();
  const p = await productBySlug(c, 'little-chef-kitchen-set');
  assert.equal(p.title, 'Little Chef Kitchen Set');
  assert.ok(p.images.length === 1 && p.ages.length === 2 && p.related.length > 0);
  assert.equal((await c.get('/api/products/does-not-exist')).status, 404);
  assert.equal((await c.get('/api/pages/shipping-policy')).data.title, 'Shipping Policy');
});

test('registration, login, profile, password change and logout', async () => {
  const c = app.client();
  const reg = await c.post('/api/auth/register', { name: 'Riya', email: 'Riya@Example.com', phone: '+91 98300 00000', password: 'secret123' });
  assert.equal(reg.status, 200);
  assert.equal(reg.data.user.email, 'riya@example.com');
  assert.equal(reg.data.user.phone, '9830000000');
  assert.equal((await c.get('/api/me')).data.user.name, 'Riya');
  const dup = await app.client().post('/api/auth/register', { name: 'Xyz', email: 'riya@example.com', password: 'secret123' });
  assert.equal(dup.status, 409);
  const weak = await app.client().post('/api/auth/register', { name: 'Xyz', email: 'x@example.com', password: 'short' });
  assert.equal(weak.status, 400);
  assert.equal(weak.data.field, 'password');
  const bad = await app.client().post('/api/auth/login', { email: 'riya@example.com', password: 'wrong-pass' });
  assert.equal(bad.status, 401);
  assert.equal((await c.put('/api/me', { name: 'Riya Sen', phone: '' })).data.user.name, 'Riya Sen');
  assert.equal((await c.put('/api/me/password', { current: 'nope', password: 'newsecret1' })).status, 400);
  assert.equal((await c.put('/api/me/password', { current: 'secret123', password: 'newsecret1' })).status, 200);
  await c.post('/api/auth/logout', {});
  assert.equal((await c.get('/api/me')).data.user, null);
  const c2 = app.client();
  await c2.login('riya@example.com', 'newsecret1');
  await c2.post('/api/me/wishlist', { productId: 1 });
  assert.deepEqual((await c2.get('/api/me/wishlist')).data.ids, [1]);
  await c2.del('/api/me/wishlist/1');
  assert.deepEqual((await c2.get('/api/me/wishlist')).data.ids, []);
});

test('login throttling blocks brute force', async () => {
  const c = app.client();
  let last;
  for (let i = 0; i < 9; i++) last = await c.post('/api/auth/login', { email: 'victim@example.com', password: `guess${i}` });
  assert.equal(last.status, 429);
  // Other accounts from the same IP are not locked out.
  await app.client().login();
});

test('cart quote: coupons, shipping and stock limits', async () => {
  const c = app.client();
  const plush = await productBySlug(c, 'cuddly-elephant-plush-30-cm'); // 749
  const crayons = await productBySlug(c, 'jumbo-crayons-24-colours'); // 249
  let q = (await c.post('/api/cart/quote', { items: [{ productId: crayons.id, qty: 1 }] })).data;
  assert.equal(q.subtotal, 24900);
  assert.equal(q.shipping, 4900);
  assert.equal(q.total, 29800);
  q = (await c.post('/api/cart/quote', { items: [{ productId: plush.id, qty: 1 }], coupon: 'welcome10' })).data;
  assert.equal(q.discount, 7490);
  assert.equal(q.shipping, 0);
  assert.equal(q.total, 74900 - 7490);
  q = (await c.post('/api/cart/quote', { items: [{ productId: crayons.id, qty: 1 }], coupon: 'WELCOME10' })).data;
  assert.match(q.couponError, /more to use/);
  q = (await c.post('/api/cart/quote', { items: [{ productId: crayons.id, qty: 1 }], coupon: 'NOPE' })).data;
  assert.match(q.couponError, /not valid/);
  const sorter = await productBySlug(c, 'wooden-shape-sorter'); // stock 3
  q = (await c.post('/api/cart/quote', { items: [{ productId: sorter.id, qty: 10 }] })).data;
  assert.equal(q.lines[0].qty, 3);
  assert.equal(q.issues.length, 1);
  const truck = await productBySlug(c, 'monster-truck-glow-edition'); // stock 0
  q = (await c.post('/api/cart/quote', { items: [{ productId: truck.id, qty: 1 }, { productId: 99999, qty: 1 }] })).data;
  assert.equal(q.lines.length, 0);
  assert.equal(q.issues.length, 2);
  const tampered = (await c.post('/api/cart/quote', { items: [{ productId: plush.id, qty: 1, price: 1 }] })).data;
  assert.equal(tampered.subtotal, 74900, 'client prices are ignored');
});

test('guest checkout, stock decrement, tracking and invoice PDF', async () => {
  const c = app.client();
  const p = await productBySlug(c, 'junior-science-lab-kit');
  const before = p.stock;
  const r = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 2 }], coupon: 'FLAT100', customer, paymentMethod: 'cod', notes: 'Gift wrap please' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.orderNo, /^SM\d{12}$/);
  assert.equal(r.data.total, 149900 * 2 - 10000);
  assert.equal((await productBySlug(c, p.slug)).stock, before - 2);
  const other = app.client();
  assert.equal((await other.get(`/api/orders/track?orderNo=${r.data.orderNo}&phone=9000000000`)).status, 404);
  const t = await other.get(`/api/orders/track?orderNo=${r.data.orderNo.toLowerCase()}&phone=+91${customer.phone}`);
  assert.equal(t.status, 200);
  assert.equal(t.data.items.length, 1);
  assert.equal(t.data.notes, 'Gift wrap please');
  assert.ok(!('user_id' in t.data));
  const pdf = await other.get(`/api/orders/${r.data.orderNo}/invoice.pdf?phone=${customer.phone}`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdf.data.subarray(-6).toString(), /%%EOF/);
  assert.equal((await other.get(`/api/orders/${r.data.orderNo}/invoice.pdf`)).status, 404);
});

test('checkout validation and out-of-stock protection', async () => {
  const c = app.client();
  const p = await productBySlug(c, 'vintage-truck-collector-model-1-43'); // stock 6
  const bad = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer: { ...customer, phone: '12345' }, paymentMethod: 'cod' });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.field, 'phone');
  const badPin = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer: { ...customer, pincode: '73521' }, paymentMethod: 'cod' });
  assert.equal(badPin.data.field, 'pincode');
  const noPay = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer, paymentMethod: 'card' });
  assert.equal(noPay.status, 400);
  const tooMany = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 7 }], customer, paymentMethod: 'upi' });
  assert.equal(tooMany.status, 409, JSON.stringify(tooMany.data).slice(0, 300));
  const empty = await c.post('/api/checkout', { items: [], customer, paymentMethod: 'cod' });
  assert.equal(empty.status, 400);
  const all = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 6 }], customer, paymentMethod: 'upi' });
  assert.equal(all.status, 200);
  const again = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer, paymentMethod: 'cod' });
  assert.equal(again.status, 409);
});

test('logged-in checkout saves address and lists orders', async () => {
  const c = app.client();
  await c.post('/api/auth/register', { name: 'Amit Roy', email: 'amit@example.com', password: 'password1' });
  const p = await productBySlug(c, 'kids-badminton-set-with-shuttles');
  const r = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer: { ...customer, email: 'amit@example.com' }, paymentMethod: 'cod', saveAddress: true });
  assert.equal(r.status, 200);
  const orders = (await c.get('/api/me/orders')).data;
  assert.equal(orders.length, 1);
  assert.equal(orders[0].items, 1);
  assert.equal((await c.get('/api/me/addresses')).data.length, 1);
  assert.equal((await c.get(`/api/orders/track?orderNo=${r.data.orderNo}`)).status, 200, 'owner can view without phone');
});

test('role-based access control', async () => {
  const anon = app.client();
  assert.equal((await anon.get('/api/admin/dashboard')).status, 401);
  const cust = app.client();
  await cust.post('/api/auth/register', { name: 'Cust', email: 'cust@example.com', password: 'password1' });
  assert.equal((await cust.get('/api/admin/dashboard')).status, 403);
  assert.equal((await cust.get('/api/admin/backup')).status, 403);
  const admin = app.client();
  await admin.login();
  const created = await admin.post('/api/admin/users', { name: 'Staff One', email: 'staff@example.com', password: 'staffpass1', role: 'staff' });
  assert.equal(created.status, 200);
  const staff = app.client();
  await staff.login('staff@example.com', 'staffpass1');
  assert.equal((await staff.get('/api/admin/products')).status, 200);
  assert.equal((await staff.get('/api/admin/orders')).status, 200);
  for (const url of ['/api/admin/settings', '/api/admin/users', '/api/admin/backup', '/api/admin/coupons', '/api/admin/audit']) {
    assert.equal((await staff.get(url)).status, 403, url);
  }
  assert.equal((await staff.post('/api/admin/pricing/bulk', { scope: 'all', percent: 10 })).status, 403);
  // Deactivating a user ends their sessions.
  await admin.put(`/api/admin/users/${created.data.id}`, { active: false });
  assert.equal((await staff.get('/api/admin/products')).status, 401);
  // Admin cannot demote themselves / remove last admin.
  const me = (await admin.get('/api/me')).data.user;
  assert.equal((await admin.put(`/api/admin/users/${me.id}`, { role: 'staff' })).status, 400);
});

test('admin product CRUD, bulk actions and CSV export', async () => {
  const a = app.client();
  await a.login();
  const cats = (await a.get('/api/admin/categories')).data;
  const bad = await a.post('/api/admin/products', { title: 'Bad', mrp: 100, price: 200, stock: 1 });
  assert.equal(bad.status, 400);
  const xss = await a.post('/api/admin/products', { title: 'Robot <script>alert(1)</script>', mrp: 999, price: 799.5, stock: 4, category_id: cats[0].id, images: ['javascript:alert(1)'] });
  assert.equal(xss.status, 400, 'non-upload, non-https image URLs are rejected');
  const ok = await a.post('/api/admin/products', { title: 'Robot Builder Kit', mrp: 999, price: 799.5, stock: 4, category_id: cats[0].id, ages: [1, 2], images: ['/uploads/x.png'], featured: true });
  assert.equal(ok.status, 200);
  const p = (await a.get(`/api/admin/products/${ok.data.id}`)).data;
  assert.equal(p.price, 79950);
  assert.deepEqual(p.ages.sort(), [1, 2]);
  const upd = await a.put(`/api/admin/products/${p.id}`, { ...p, mrp: 1099, price: 899, title: 'Robot Builder Kit Pro', images: [], ages: [] });
  assert.equal(upd.status, 200);
  assert.equal(upd.data.slug, 'robot-builder-kit', 'existing slug is kept so links do not break');
  const pub = await app.client().get('/api/products/robot-builder-kit');
  assert.equal(pub.data.price, 89900);
  const hide = await a.post('/api/admin/products/bulk', { ids: [p.id], action: 'hide' });
  assert.equal(hide.data.updated, 1);
  assert.equal((await app.client().get('/api/products/robot-builder-kit')).status, 404);
  const list = await a.get('/api/admin/products?status=hidden');
  assert.ok(list.data.items.some((x) => x.id === p.id));
  const exp = await a.get('/api/admin/products.csv');
  assert.match(exp.data.toString(), /Robot Builder Kit Pro/);
  assert.equal((await a.del(`/api/admin/products/${p.id}`)).data.ok, true);
  assert.equal((await a.get(`/api/admin/products/${p.id}`)).status, 404);
  // A product with orders is hidden instead of deleted.
  const sold = (await a.get('/api/admin/products?q=science')).data.items[0];
  const del = await a.del(`/api/admin/products/${sold.id}`);
  assert.equal(del.data.hidden, true);
  await a.post('/api/admin/products/bulk', { ids: [sold.id], action: 'show' });
});

test('categories, brands and age groups CRUD', async () => {
  const a = app.client();
  await a.login();
  const c = await a.post('/api/admin/categories', { name: 'Board Games', sort: 20 });
  assert.equal(c.status, 200);
  const list = (await a.get('/api/admin/categories')).data;
  assert.ok(list.some((x) => x.slug === 'board-games'));
  const used = list.find((x) => x.slug === 'soft-toys');
  assert.equal((await a.del(`/api/admin/categories/${used.id}`)).status, 409);
  assert.equal((await a.del(`/api/admin/categories/${c.data.id}`)).status, 200);
  const b = await a.post('/api/admin/brands', { name: 'Sova Originals' });
  assert.equal((await a.put(`/api/admin/brands/${b.data.id}`, { name: 'Sova Originals', active: false })).status, 200);
  assert.ok(!(await app.client().get('/api/bootstrap')).data.brands.some((x) => x.name === 'Sova Originals'));
  const ag = await a.post('/api/admin/age_groups', { name: '12+ Years', color: '#123456' });
  assert.equal(ag.status, 200);
});

test('order status workflow restocks on cancel', async () => {
  const c = app.client();
  const p = await productBySlug(c, 'doctor-play-kit-15-pieces');
  const r = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 3 }], customer, paymentMethod: 'cod' });
  const a = app.client();
  await a.login();
  const afterOrder = (await productBySlug(c, p.slug)).stock;
  assert.equal(afterOrder, p.stock - 3);
  let o = await a.put(`/api/admin/orders/${r.data.orderNo}/status`, { status: 'shipped', note: 'DTDC 123' });
  assert.equal(o.data.status, 'shipped');
  o = await a.put(`/api/admin/orders/${r.data.orderNo}/status`, { status: 'cancelled' });
  assert.equal((await productBySlug(c, p.slug)).stock, p.stock);
  o = await a.put(`/api/admin/orders/${r.data.orderNo}/status`, { status: 'confirmed' });
  assert.equal((await productBySlug(c, p.slug)).stock, p.stock - 3);
  assert.equal((await a.put(`/api/admin/orders/${r.data.orderNo}/status`, { status: 'teleported' })).status, 400);
  o = await a.put(`/api/admin/orders/${r.data.orderNo}/payment`, { payment_status: 'paid' });
  assert.equal(o.data.payment_status, 'paid');
  assert.ok(o.data.events.length >= 4);
  const list = await a.get('/api/admin/orders?status=confirmed');
  assert.ok(list.data.items.some((x) => x.order_no === r.data.orderNo));
  const search = await a.get(`/api/admin/orders?q=${customer.phone}`);
  assert.ok(search.data.total >= 1);
  const pdf = await a.get(`/api/admin/orders/${r.data.orderNo}/invoice.pdf`);
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
  const ocsv = await a.get('/api/admin/orders.csv');
  assert.match(ocsv.data.toString(), new RegExp(r.data.orderNo));
});

test('bulk pricing preview/apply and coupons', async () => {
  const a = app.client();
  await a.login();
  const cats = (await a.get('/api/admin/categories')).data;
  const party = cats.find((x) => x.slug === 'party-supplies');
  const prev = await a.post('/api/admin/pricing/bulk', { scope: 'category', scopeId: party.id, field: 'price', percent: -10, round: false });
  assert.equal(prev.data.count, 2);
  assert.ok(prev.data.preview.every((x) => x.price === Math.round(x.oldPrice * 0.9)));
  const before = await productBySlug(a, 'party-hats-and-blowers-combo');
  await a.post('/api/admin/pricing/bulk', { scope: 'category', scopeId: party.id, field: 'price', percent: -10, round: false, apply: true });
  assert.equal((await productBySlug(a, 'party-hats-and-blowers-combo')).price, Math.round(before.price * 0.9));
  assert.equal((await a.post('/api/admin/pricing/bulk', { scope: 'all', percent: 0 })).status, 400);
  const cp = await a.post('/api/admin/coupons', { code: 'diwali25', type: 'percent', value: 25, usage_limit: 1, min_order: 0 });
  assert.equal(cp.status, 200);
  assert.equal((await a.post('/api/admin/coupons', { code: 'DIWALI25', type: 'flat', value: 50 })).status, 409);
  const c = app.client();
  const p = await productBySlug(c, 'stacking-rings-rainbow');
  const o1 = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], coupon: 'DIWALI25', customer, paymentMethod: 'cod' });
  assert.equal(o1.status, 200);
  const q = (await c.post('/api/cart/quote', { items: [{ productId: p.id, qty: 1 }], coupon: 'DIWALI25' })).data;
  assert.match(q.couponError, /usage limit/);
  const expired = await a.post('/api/admin/coupons', { code: 'OLD', type: 'flat', value: 50, ends_at: '2020-01-01' });
  assert.equal(expired.status, 200);
  assert.match((await c.post('/api/cart/quote', { items: [{ productId: p.id, qty: 1 }], coupon: 'OLD' })).data.couponError, /expired/);
});

test('dashboard and reports (JSON, CSV, PDF)', async () => {
  const a = app.client();
  await a.login();
  const d = (await a.get('/api/admin/dashboard')).data;
  assert.ok(d.allTime.orders >= 4);
  assert.equal(d.daily.length, 14);
  const rep = (await a.get('/api/admin/reports/sales')).data;
  assert.ok(rep.totals.revenue > 0);
  assert.equal(rep.daily.length, 30);
  assert.ok(rep.topProducts.length > 0);
  assert.equal(rep.totals.revenue, rep.daily.reduce((s, x) => s + x.revenue, 0));
  const csvRes = await a.get('/api/admin/reports/sales.csv?from=2020-01-01&to=2030-01-01');
  assert.match(csvRes.headers.get('content-disposition'), /sales-2020-01-01-to-2030-01-01\.csv/);
  const pdf = await a.get('/api/admin/reports/sales.pdf');
  assert.equal(pdf.data.subarray(0, 5).toString(), '%PDF-');
  assert.equal((await a.get('/api/admin/reports/sales?from=2025-02-01&to=2025-01-01')).status, 400);
  assert.equal((await a.get('/api/admin/reports/inventory.csv')).status, 200);
});

test('settings, content and messages', async () => {
  const a = app.client();
  await a.login();
  const s = await a.put('/api/admin/settings', { store_name: 'Sova Mart Dhupguri', shipping_fee: 60, free_shipping_min: 999, cod_enabled: false, instagram: 'https://instagram.com/sovamart' });
  assert.equal(s.data.shipping_fee, '6000');
  assert.equal(s.data.cod_enabled, '0');
  assert.equal((await a.put('/api/admin/settings', { facebook: 'javascript:alert(1)' })).status, 400);
  const c = app.client();
  assert.equal((await c.get('/api/bootstrap')).data.settings.store_name, 'Sova Mart Dhupguri');
  const p = await productBySlug(c, 'stacking-rings-rainbow');
  const cod = await c.post('/api/checkout', { items: [{ productId: p.id, qty: 1 }], customer, paymentMethod: 'cod' });
  assert.equal(cod.status, 400, 'COD disabled');
  await a.put('/api/admin/settings', { cod_enabled: true, shipping_fee: 49, free_shipping_min: 499 });
  const ban = await a.post('/api/admin/banners', { title: 'Sale', link: 'https://evil.example' });
  assert.equal(ban.status, 400, 'banner links must be on-site');
  assert.equal((await a.post('/api/admin/banners', { title: 'Sale', link: '/offers' })).status, 200);
  const pg = await a.post('/api/admin/pages', { title: 'Gift Wrapping', body: 'We wrap gifts.', footer_group: 'information' });
  assert.equal((await c.get(`/api/pages/${pg.data.slug}`)).data.body, 'We wrap gifts.');
  await c.post('/api/contact', { name: 'Neha', email: 'neha@example.com', message: 'Do you have Lego sets?' });
  await c.post('/api/stock-alerts', { productId: (await a.get('/api/admin/products?status=out')).data.items[0].id, email: 'neha@example.com' });
  const m = (await a.get('/api/admin/messages')).data;
  assert.equal(m.messages[0].name, 'Neha');
  assert.ok(m.alerts.length >= 1);
  assert.ok(m.subscribers.length >= 1);
  assert.equal((await a.put(`/api/admin/messages/${m.messages[0].id}`, { is_read: true })).status, 200);
});

test('image uploads validate type and content', async () => {
  const a = app.client();
  await a.login();
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ad0000000049454e44ae426082', 'hex');
  const ok = await a.req('POST', '/api/admin/uploads', { rawBody: png, headers: { 'content-type': 'image/png' } });
  assert.equal(ok.status, 200);
  const img = await app.client().get(ok.data.url);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.match(img.headers.get('content-security-policy'), /sandbox/);
  const fake = await a.req('POST', '/api/admin/uploads', { rawBody: Buffer.from('<svg onload=alert(1)>'), headers: { 'content-type': 'image/png' } });
  assert.equal(fake.status, 400);
  const svg = await a.req('POST', '/api/admin/uploads', { rawBody: Buffer.from('<svg/>'), headers: { 'content-type': 'image/svg+xml' } });
  assert.equal(svg.status, 415);
});

test('static files, SPA fallback and security headers', async () => {
  const c = app.client();
  const home = await c.raw('GET', '/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.match(await home.text(), /<script src="\/app.js"/);
  const deep = await c.raw('GET', '/products/anything');
  assert.match(await deep.text(), /app\.js/);
  const admin = await c.raw('GET', '/admin/orders');
  assert.match(await admin.text(), /admin\.js/);
  const trav = await c.raw('GET', '/..%2f..%2fpackage.json');
  assert.notEqual(trav.status, 200);
  const trav2 = await c.raw('GET', '/uploads/..%2f..%2fserver%2findex.js');
  assert.equal(trav2.status, 404);
  assert.equal((await c.raw('GET', '/api/nope')).status, 404);
  assert.equal((await c.raw('DELETE', '/api/health')).status, 405);
});

test('backup and restore round-trip', async () => {
  const a = app.client();
  await a.login();
  const backup = await a.get('/api/admin/backup');
  assert.equal(backup.status, 200);
  const data = backup.data;
  assert.equal(data.app, 'sova-mart');
  assert.ok(data.tables.products.length >= 24);
  assert.ok(Object.keys(data.uploads).length > 0);
  assert.ok(!('sessions' in data.tables));
  const ordersBefore = data.tables.orders.length;
  // Change data, then restore.
  const cats = (await a.get('/api/admin/categories')).data;
  await a.post('/api/admin/products', { title: 'Temporary Item', mrp: 10, price: 10, stock: 1, category_id: cats[0].id });
  assert.equal((await app.client().get('/api/products/temporary-item')).status, 200);
  const bad = await a.req('POST', '/api/admin/restore', { rawBody: '{"hello":1}', headers: { 'content-type': 'application/json' } });
  assert.equal(bad.status, 400);
  const noAdmin = structuredClone(data);
  noAdmin.tables.users = noAdmin.tables.users.filter((u) => u.role !== 'admin');
  assert.equal((await a.req('POST', '/api/admin/restore', { rawBody: JSON.stringify(noAdmin), headers: { 'content-type': 'application/json' } })).status, 400);
  const r = await a.req('POST', '/api/admin/restore', { rawBody: JSON.stringify(data), headers: { 'content-type': 'application/json' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await app.client().get('/api/products/temporary-item')).status, 404);
  assert.equal((await a.get('/api/admin/dashboard')).status, 401, 'sessions are cleared by restore');
  await a.login(ADMIN.email, ADMIN.password);
  assert.equal((await a.get('/api/admin/orders')).data.total, ordersBefore);
});

test('CSV cells are protected against formula injection', () => {
  const out = csv([{ a: '=HYPERLINK("x")', b: 'plain, "quoted"' }], [{ label: 'A', key: 'a' }, { label: 'B', key: 'b' }]);
  assert.match(out, /'=HYPERLINK/);
  assert.match(out, /"plain, ""quoted"""/);
});
