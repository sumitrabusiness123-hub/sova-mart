// Catalogue queries, cart pricing (quote) and order placement.
import { HttpError } from './http.js';
import { tx, audit } from './db.js';
import { likeEscape, newOrderNo } from './util.js';

const SORTS = {
  featured: 'p.featured DESC, p.sold_count DESC, p.id DESC',
  relevance: 'p.featured DESC, p.id DESC',
  best: 'p.sold_count DESC, p.id DESC',
  az: 'p.title COLLATE NOCASE ASC',
  za: 'p.title COLLATE NOCASE DESC',
  price_asc: 'p.price ASC, p.id DESC',
  price_desc: 'p.price DESC, p.id DESC',
  old: 'p.created_at ASC',
  new: 'p.created_at DESC',
  discount: 'CAST(p.mrp - p.price AS REAL) / MAX(p.mrp, 1) DESC, p.id DESC',
};
export const SORT_KEYS = Object.keys(SORTS);

const BASE = `
  FROM products p
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN categories c ON c.id = p.category_id`;

const COLUMNS = `p.id, p.title, p.slug, p.sku, p.mrp, p.price, p.stock, p.featured, p.collectible, p.created_at,
  b.name AS brand_name, b.slug AS brand_slug, c.name AS category_name, c.slug AS category_slug,
  (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort, id LIMIT 1) AS image,
  (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort, id LIMIT 1 OFFSET 1) AS image2`;

const list = (v) => (v ? String(v).split(',').map((s) => s.trim()).filter(Boolean).slice(0, 20) : []);

export function parseFilters(q) {
  return {
    q: (q.get('q') || '').trim().slice(0, 100),
    categories: list(q.get('category')),
    brands: list(q.get('brand')),
    ages: list(q.get('age')),
    min: q.get('min') ? Math.max(0, Math.round(Number(q.get('min')) * 100)) || 0 : null,
    max: q.get('max') ? Math.max(0, Math.round(Number(q.get('max')) * 100)) || null : null,
    inStock: q.get('avail') === '1',
    offers: q.get('offers') === '1',
    collectible: q.get('collectible') === '1',
    featured: q.get('featured') === '1',
    ids: list(q.get('ids')).map(Number).filter(Number.isInteger),
    sort: SORTS[q.get('sort')] ? q.get('sort') : 'featured',
    page: Math.max(1, Number.parseInt(q.get('page'), 10) || 1),
    limit: Math.min(48, Math.max(1, Number.parseInt(q.get('limit'), 10) || 24)),
  };
}

function where(f, omit = '') {
  const parts = ['p.active = 1'];
  const args = [];
  if (f.q) {
    for (const term of f.q.split(/\s+/).slice(0, 6)) {
      const like = `%${likeEscape(term)}%`;
      parts.push(`(p.title LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')`);
      args.push(like, like, like, like, like);
    }
  }
  if (f.categories.length && omit !== 'category') {
    const ph = f.categories.map(() => '?').join(',');
    parts.push(`(c.slug IN (${ph}) OR c.parent_id IN (SELECT id FROM categories WHERE slug IN (${ph})))`);
    args.push(...f.categories, ...f.categories);
  }
  if (f.brands.length && omit !== 'brand') {
    parts.push(`b.slug IN (${f.brands.map(() => '?').join(',')})`);
    args.push(...f.brands);
  }
  if (f.ages.length && omit !== 'age') {
    parts.push(`EXISTS (SELECT 1 FROM product_ages pa JOIN age_groups a ON a.id = pa.age_group_id WHERE pa.product_id = p.id AND a.slug IN (${f.ages.map(() => '?').join(',')}))`);
    args.push(...f.ages);
  }
  if (omit !== 'price') {
    if (f.min !== null) { parts.push('p.price >= ?'); args.push(f.min); }
    if (f.max !== null) { parts.push('p.price <= ?'); args.push(f.max); }
  }
  if (f.inStock && omit !== 'avail') parts.push('p.stock > 0');
  if (f.offers) parts.push('p.price < p.mrp');
  if (f.collectible) parts.push('p.collectible = 1');
  if (f.featured) parts.push('p.featured = 1');
  if (f.ids.length) { parts.push(`p.id IN (${f.ids.map(() => '?').join(',')})`); args.push(...f.ids); }
  return { sql: `WHERE ${parts.join(' AND ')}`, args };
}

export function listProducts(db, f, { facets = true } = {}) {
  const w = where(f);
  const total = db.prepare(`SELECT COUNT(*) n ${BASE} ${w.sql}`).get(...w.args).n;
  const pages = Math.max(1, Math.ceil(total / f.limit));
  const page = Math.min(f.page, pages);
  const items = db.prepare(`SELECT ${COLUMNS} ${BASE} ${w.sql} ORDER BY ${SORTS[f.sort]} LIMIT ? OFFSET ?`)
    .all(...w.args, f.limit, (page - 1) * f.limit);
  const result = { items, total, page, pages };
  if (facets) {
    const wb = where(f, 'brand');
    const wc = where(f, 'category');
    const wa = where(f, 'age');
    const wp = where(f, 'price');
    const ws = where(f, 'avail');
    result.facets = {
      brands: db.prepare(`SELECT b.slug, b.name, COUNT(*) count ${BASE} ${wb.sql} AND b.id IS NOT NULL GROUP BY b.id ORDER BY b.name`).all(...wb.args),
      categories: db.prepare(`SELECT c.slug, c.name, COUNT(*) count ${BASE} ${wc.sql} AND c.id IS NOT NULL GROUP BY c.id ORDER BY c.sort, c.name`).all(...wc.args),
      ages: db.prepare(`SELECT a.slug, a.name, COUNT(*) count ${BASE} JOIN product_ages pa ON pa.product_id = p.id JOIN age_groups a ON a.id = pa.age_group_id ${wa.sql} GROUP BY a.id ORDER BY a.sort`).all(...wa.args),
      price: db.prepare(`SELECT MIN(p.price) min, MAX(p.price) max ${BASE} ${wp.sql}`).get(...wp.args),
      inStock: db.prepare(`SELECT COUNT(*) n ${BASE} ${ws.sql} AND p.stock > 0`).get(...ws.args).n,
    };
  }
  return result;
}

export function getProduct(db, slug) {
  const p = db.prepare(`SELECT ${COLUMNS}, p.description, p.tags, p.category_id, p.brand_id ${BASE} WHERE p.slug = ? AND p.active = 1`).get(slug);
  if (!p) return null;
  p.images = db.prepare('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id').all(p.id).map((r) => r.url);
  p.ages = db.prepare('SELECT a.name, a.slug FROM product_ages pa JOIN age_groups a ON a.id = pa.age_group_id WHERE pa.product_id = ? ORDER BY a.sort').all(p.id);
  p.related = db.prepare(`SELECT ${COLUMNS} ${BASE} WHERE p.active = 1 AND p.id != ? AND (p.category_id = ? OR p.brand_id = ?)
    ORDER BY (p.category_id = ?) DESC, p.stock > 0 DESC, p.sold_count DESC LIMIT 8`).all(p.id, p.category_id, p.brand_id, p.category_id);
  return p;
}

export function suggest(db, q) {
  const term = `%${likeEscape(q)}%`;
  return {
    products: db.prepare(`SELECT ${COLUMNS} ${BASE} WHERE p.active = 1 AND (p.title LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\' OR b.name LIKE ? ESCAPE '\\')
      ORDER BY p.stock > 0 DESC, p.sold_count DESC LIMIT 6`).all(term, term, term),
    categories: db.prepare(`SELECT name, slug FROM categories WHERE active = 1 AND name LIKE ? ESCAPE '\\' LIMIT 4`).all(term),
    brands: db.prepare(`SELECT name, slug FROM brands WHERE active = 1 AND name LIKE ? ESCAPE '\\' LIMIT 4`).all(term),
  };
}

/** Validate a coupon against a subtotal; returns {coupon, discount} or throws HttpError(400). */
export function applyCoupon(db, code, subtotal, now = Date.now()) {
  const c = db.prepare('SELECT * FROM coupons WHERE code = ?').get(String(code).trim());
  if (!c || !c.active) throw new HttpError(400, 'This coupon code is not valid');
  if (c.starts_at && now < c.starts_at) throw new HttpError(400, 'This coupon is not active yet');
  if (c.ends_at && now > c.ends_at) throw new HttpError(400, 'This coupon has expired');
  if (c.usage_limit && c.used_count >= c.usage_limit) throw new HttpError(400, 'This coupon has reached its usage limit');
  if (subtotal < c.min_order) throw new HttpError(400, `Add items worth Rs. ${((c.min_order - subtotal) / 100).toFixed(2)} more to use ${c.code}`);
  let discount = c.type === 'percent' ? Math.floor((subtotal * c.value) / 100) : c.value;
  if (c.max_discount) discount = Math.min(discount, c.max_discount);
  return { coupon: c, discount: Math.min(discount, subtotal) };
}

/** Server-side pricing of a cart. Never trusts client prices. */
export function quote(db, settings, rawItems, couponCode) {
  if (!Array.isArray(rawItems)) throw new HttpError(400, 'Cart items must be a list');
  const merged = new Map();
  for (const it of rawItems.slice(0, 100)) {
    const id = Number(it?.productId);
    const qty = Number(it?.qty);
    if (!Number.isInteger(id) || !Number.isInteger(qty) || qty < 1) continue;
    merged.set(id, Math.min(99, (merged.get(id) || 0) + qty));
  }
  const lines = [];
  const issues = [];
  for (const [id, qty] of merged) {
    const p = db.prepare(`SELECT ${COLUMNS}, p.active ${BASE} WHERE p.id = ?`).get(id);
    if (!p || !p.active) { issues.push({ productId: id, message: 'This product is no longer available' }); continue; }
    if (p.stock <= 0) { issues.push({ productId: id, message: `${p.title} is out of stock` }); continue; }
    let q = qty;
    if (qty > p.stock) { q = p.stock; issues.push({ productId: id, message: `Only ${p.stock} of ${p.title} available` }); }
    lines.push({ productId: p.id, title: p.title, slug: p.slug, sku: p.sku, image: p.image, price: p.price, mrp: p.mrp, qty: q, stock: p.stock, lineTotal: p.price * q });
  }
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  let discount = 0;
  let coupon = null;
  let couponError = null;
  if (couponCode && String(couponCode).trim()) {
    try {
      const r = applyCoupon(db, couponCode, subtotal);
      discount = r.discount;
      coupon = { code: r.coupon.code, description: r.coupon.description };
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      couponError = e.message;
    }
  }
  const afterDiscount = subtotal - discount;
  const fee = Number(settings.shipping_fee) || 0;
  const freeMin = Number(settings.free_shipping_min) || 0;
  const shipping = lines.length === 0 || afterDiscount >= freeMin ? 0 : fee;
  const savings = lines.reduce((s, l) => s + (l.mrp - l.price) * l.qty, 0) + discount;
  return { lines, issues, subtotal, discount, coupon, couponError, shipping, total: afterDiscount + shipping, savings, freeShippingMin: freeMin };
}

export function placeOrder(db, settings, { items, coupon, customer, paymentMethod, notes, userId }) {
  return tx(db, () => {
    const q = quote(db, settings, items, coupon);
    if (q.issues.length) throw new HttpError(409, q.issues.map((i) => i.message).join('. '), { quote: q });
    if (!q.lines.length) throw new HttpError(400, 'Your cart is empty');
    if (coupon && q.couponError) throw new HttpError(400, q.couponError);
    const now = Date.now();
    for (const l of q.lines) {
      const r = db.prepare('UPDATE products SET stock = stock - ?, sold_count = sold_count + ? WHERE id = ? AND stock >= ?').run(l.qty, l.qty, l.productId, l.qty);
      if (r.changes !== 1) throw new HttpError(409, `${l.title} just went out of stock`);
    }
    let orderNo;
    do { orderNo = newOrderNo(); } while (db.prepare('SELECT 1 FROM orders WHERE order_no = ?').get(orderNo));
    const orderId = Number(db.prepare(`INSERT INTO orders(order_no, user_id, name, email, phone, line1, line2, city, state, pincode, subtotal, discount, shipping, total,
      coupon_code, payment_method, notes, created_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
      orderNo, userId ?? null, customer.name, customer.email, customer.phone, customer.line1, customer.line2, customer.city, customer.state, customer.pincode,
      q.subtotal, q.discount, q.shipping, q.total, q.coupon?.code || '', paymentMethod, notes, now, now,
    ).lastInsertRowid);
    const ins = db.prepare('INSERT INTO order_items(order_id, product_id, title, sku, price, mrp, qty) VALUES(?,?,?,?,?,?,?)');
    for (const l of q.lines) ins.run(orderId, l.productId, l.title, l.sku, l.price, l.mrp, l.qty);
    if (q.coupon) db.prepare('UPDATE coupons SET used_count = used_count + 1 WHERE code = ?').run(q.coupon.code);
    db.prepare('INSERT INTO order_events(order_id, status, note, user_id, created_at) VALUES(?,?,?,?,?)').run(orderId, 'pending', 'Order placed', userId ?? null, now);
    audit(db, userId, 'order.placed', orderNo);
    return { orderNo, total: q.total };
  });
}

export const ORDER_STATUSES = ['pending', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled', 'returned'];

export function getOrder(db, orderNo) {
  const order = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
  if (!order) return null;
  order.items = db.prepare(`SELECT oi.*, p.slug, (SELECT url FROM product_images WHERE product_id = oi.product_id ORDER BY sort, id LIMIT 1) image
    FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ? ORDER BY oi.id`).all(order.id);
  order.events = db.prepare('SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id').all(order.id);
  return order;
}

/** Change order status, restocking when an order is cancelled or returned. */
export function setOrderStatus(db, orderNo, status, note, userId) {
  if (!ORDER_STATUSES.includes(status)) throw new HttpError(400, 'Unknown order status');
  return tx(db, () => {
    const order = db.prepare('SELECT * FROM orders WHERE order_no = ?').get(orderNo);
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.status === status) return order;
    const wasOpen = !['cancelled', 'returned'].includes(order.status);
    const nowClosed = ['cancelled', 'returned'].includes(status);
    if (wasOpen && nowClosed) {
      for (const it of db.prepare('SELECT product_id, qty FROM order_items WHERE order_id = ?').all(order.id)) {
        if (it.product_id) db.prepare('UPDATE products SET stock = stock + ?, sold_count = MAX(sold_count - ?, 0) WHERE id = ?').run(it.qty, it.qty, it.product_id);
      }
    } else if (!wasOpen && !nowClosed) {
      for (const it of db.prepare('SELECT product_id, qty, title FROM order_items WHERE order_id = ?').all(order.id)) {
        if (!it.product_id) continue;
        const r = db.prepare('UPDATE products SET stock = stock - ?, sold_count = sold_count + ? WHERE id = ? AND stock >= ?').run(it.qty, it.qty, it.product_id, it.qty);
        if (r.changes !== 1) throw new HttpError(409, `Not enough stock of ${it.title} to reopen this order`);
      }
    }
    const now = Date.now();
    db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, now, order.id);
    db.prepare('INSERT INTO order_events(order_id, status, note, user_id, created_at) VALUES(?,?,?,?,?)').run(order.id, status, note || '', userId ?? null, now);
    audit(db, userId, 'order.status', `${orderNo} ${order.status} -> ${status}`);
    return { ...order, status };
  });
}
