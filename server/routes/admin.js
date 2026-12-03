// Admin dashboard API. Every route checks a role permission (see auth.js ROLE_PERMISSIONS).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError, sendFile, readBody } from '../http.js';
import { getSettings, setSetting, tx, audit } from '../db.js';
import { can, hashPassword, destroyUserSessions, PERMISSIONS, ROLE_PERMISSIONS } from '../auth.js';
import { getOrder, setOrderStatus, ORDER_STATUSES } from '../catalog.js';
import { invoicePdf, salesReportPdf } from '../pdf.js';
import { createBackup, restoreBackup } from '../backup.js';
import { DEFAULT_SETTINGS } from '../seed.js';
import { str, int, rupees, bool, email, phone, uniqueSlug, likeEscape, csv, dateRange, istDate } from '../util.js';

const IMAGE_TYPES = {
  'image/png': { ext: 'png', magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/jpeg': { ext: 'jpg', magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: 'webp', magic: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'image/gif': { ext: 'gif', magic: (b) => b.toString('ascii', 0, 3) === 'GIF' },
};

const imageUrl = (v) => {
  const s = str(v, 'Image', { max: 300 });
  if (s && !/^\/uploads\/[a-z0-9._-]+$/i.test(s) && !/^https:\/\/[^\s"'<>]+$/i.test(s)) throw new HttpError(400, 'Image must be an uploaded file or an https:// URL');
  return s;
};

const linkUrl = (v) => {
  const s = str(v, 'Link', { max: 300 }) || '/';
  if (!s.startsWith('/') || s.startsWith('//')) throw new HttpError(400, 'Link must be a path on this site, e.g. /collections/soft-toys');
  return s;
};

export function registerAdmin(r, { uploadsDir }) {
  const guard = (perm) => (ctx) => {
    if (!ctx.user) throw new HttpError(401, 'Please sign in');
    if (!can(ctx.user, perm)) throw new HttpError(403, 'You do not have permission for this action');
  };
  const G = (perm) => guard(perm);

  r.get('/api/admin/me', G('dashboard'), ({ user }) => ({ user, permissions: ROLE_PERMISSIONS[user.role], allPermissions: PERMISSIONS }));

  // ---------- Dashboard ----------
  r.get('/api/admin/dashboard', G('dashboard'), ({ db }) => {
    const settings = getSettings(db);
    const now = Date.now();
    const today = Date.parse(`${istDate(now)}T00:00:00+05:30`);
    const open = "status NOT IN ('cancelled','returned')";
    const sum = (from) => db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) revenue FROM orders WHERE ${open} AND created_at >= ?`).get(from);
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const start = today - i * 86400e3;
      const row = db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) revenue FROM orders WHERE ${open} AND created_at >= ? AND created_at < ?`).get(start, start + 86400e3);
      days.push({ date: istDate(start), ...row });
    }
    const low = Number(settings.low_stock_threshold) || 5;
    return {
      today: sum(today),
      week: sum(today - 6 * 86400e3),
      month: sum(today - 29 * 86400e3),
      allTime: db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(total),0) revenue FROM orders WHERE ${open}`).get(),
      pendingOrders: db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('pending','confirmed','packed')").get().n,
      customers: db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'customer'").get().n,
      products: db.prepare('SELECT COUNT(*) n FROM products WHERE active = 1').get().n,
      outOfStock: db.prepare('SELECT COUNT(*) n FROM products WHERE active = 1 AND stock = 0').get().n,
      unreadMessages: db.prepare('SELECT COUNT(*) n FROM messages WHERE is_read = 0').get().n,
      lowStock: db.prepare('SELECT id, title, sku, stock FROM products WHERE active = 1 AND stock <= ? ORDER BY stock, title LIMIT 10').all(low),
      recentOrders: db.prepare('SELECT order_no, name, total, status, payment_method, created_at FROM orders ORDER BY id DESC LIMIT 8').all(),
      daily: days,
      statusCounts: db.prepare('SELECT status, COUNT(*) n FROM orders GROUP BY status').all(),
    };
  });

  // ---------- Products ----------
  const productBody = (db, b, id = null) => {
    const title = str(b.title, 'Title', { required: true, min: 2, max: 200 });
    const mrp = rupees(b.mrp, 'MRP');
    const price = rupees(b.price, 'Selling price', { key: 'price' });
    if (price > mrp) throw new HttpError(400, 'Selling price cannot be more than MRP', { field: 'price' });
    const brandId = b.brand_id ? int(b.brand_id, 'Brand', { min: 1, key: 'brand_id' }) : null;
    const categoryId = b.category_id ? int(b.category_id, 'Category', { min: 1, key: 'category_id' }) : null;
    if (brandId && !db.prepare('SELECT 1 FROM brands WHERE id = ?').get(brandId)) throw new HttpError(400, 'Unknown brand');
    if (categoryId && !db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) throw new HttpError(400, 'Unknown category');
    const slugBase = str(b.slug, 'Slug', { max: 100 }) || title;
    return {
      title, slug: uniqueSlug(db, 'products', slugBase, id), sku: str(b.sku, 'SKU', { max: 60 }),
      brand_id: brandId, category_id: categoryId,
      description: str(b.description, 'Description', { max: 20000 }), tags: str(b.tags, 'Tags', { max: 500 }),
      mrp, price, stock: int(b.stock, 'Stock', { min: 0, max: 1_000_000, fallback: 0 }),
      featured: bool(b.featured), collectible: bool(b.collectible), active: b.active === undefined ? 1 : bool(b.active),
      images: (Array.isArray(b.images) ? b.images : []).slice(0, 12).map(imageUrl).filter(Boolean),
      ages: (Array.isArray(b.ages) ? b.ages : []).map(Number).filter(Number.isInteger),
    };
  };

  const saveRelations = (db, id, p) => {
    db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
    p.images.forEach((url, i) => db.prepare('INSERT INTO product_images(product_id, url, sort) VALUES(?,?,?)').run(id, url, i));
    db.prepare('DELETE FROM product_ages WHERE product_id = ?').run(id);
    for (const a of p.ages) db.prepare('INSERT OR IGNORE INTO product_ages(product_id, age_group_id) SELECT ?, id FROM age_groups WHERE id = ?').run(id, a);
  };

  const productQuery = (query, settings) => {
    const parts = ['1=1'];
    const args = [];
    const q = (query.get('q') || '').trim();
    if (q) { const l = `%${likeEscape(q)}%`; parts.push("(p.title LIKE ? ESCAPE '\\' OR p.sku LIKE ? ESCAPE '\\' OR p.tags LIKE ? ESCAPE '\\')"); args.push(l, l, l); }
    if (query.get('category')) { parts.push('p.category_id = ?'); args.push(Number(query.get('category'))); }
    if (query.get('brand')) { parts.push('p.brand_id = ?'); args.push(Number(query.get('brand'))); }
    const status = query.get('status');
    if (status === 'active') parts.push('p.active = 1');
    if (status === 'hidden') parts.push('p.active = 0');
    if (status === 'out') parts.push('p.stock = 0');
    if (status === 'low') { parts.push('p.stock <= ?'); args.push(Number(settings.low_stock_threshold) || 5); }
    return { sql: parts.join(' AND '), args };
  };

  r.get('/api/admin/products', G('catalog'), ({ db, query }) => {
    const w = productQuery(query, getSettings(db));
    const limit = 25;
    const total = db.prepare(`SELECT COUNT(*) n FROM products p WHERE ${w.sql}`).get(...w.args).n;
    const page = Math.min(Math.max(1, Number(query.get('page')) || 1), Math.max(1, Math.ceil(total / limit)));
    const sort = { title: 'p.title COLLATE NOCASE', stock: 'p.stock', price: 'p.price', new: 'p.id DESC', sold: 'p.sold_count DESC' }[query.get('sort')] || 'p.id DESC';
    const items = db.prepare(`SELECT p.id, p.title, p.slug, p.sku, p.mrp, p.price, p.stock, p.active, p.featured, p.sold_count, b.name brand, c.name category,
      (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort LIMIT 1) image
      FROM products p LEFT JOIN brands b ON b.id = p.brand_id LEFT JOIN categories c ON c.id = p.category_id
      WHERE ${w.sql} ORDER BY ${sort} LIMIT ? OFFSET ?`).all(...w.args, limit, (page - 1) * limit);
    return { items, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
  });

  r.get('/api/admin/products.csv', G('catalog'), ({ db, query, res }) => {
    const w = productQuery(query, getSettings(db));
    const rows = db.prepare(`SELECT p.*, b.name brand, c.name category FROM products p LEFT JOIN brands b ON b.id = p.brand_id
      LEFT JOIN categories c ON c.id = p.category_id WHERE ${w.sql} ORDER BY p.id`).all(...w.args);
    const body = csv(rows, [
      { label: 'ID', key: 'id' }, { label: 'SKU', key: 'sku' }, { label: 'Title', key: 'title' }, { label: 'Brand', key: 'brand' },
      { label: 'Category', key: 'category' }, { label: 'MRP', value: (r) => (r.mrp / 100).toFixed(2) }, { label: 'Price', value: (r) => (r.price / 100).toFixed(2) },
      { label: 'Stock', key: 'stock' }, { label: 'Sold', key: 'sold_count' }, { label: 'Active', key: 'active' }, { label: 'URL slug', key: 'slug' },
    ]);
    sendFile(res, 200, Buffer.from(body), 'text/csv; charset=utf-8', `products-${istDate(Date.now())}.csv`);
  });

  r.get('/api/admin/products/:id', G('catalog'), ({ db, params }) => {
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(int(params.id, 'id'));
    if (!p) throw new HttpError(404, 'Product not found');
    p.images = db.prepare('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort, id').all(p.id).map((x) => x.url);
    p.ages = db.prepare('SELECT age_group_id FROM product_ages WHERE product_id = ?').all(p.id).map((x) => x.age_group_id);
    p.alerts = db.prepare('SELECT COUNT(*) n FROM stock_alerts WHERE product_id = ? AND notified = 0').get(p.id).n;
    return p;
  });

  r.post('/api/admin/products', G('catalog'), async ({ db, body, user }) => {
    const p = productBody(db, await body());
    const now = Date.now();
    const id = tx(db, () => {
      const newId = Number(db.prepare(`INSERT INTO products(title, slug, sku, brand_id, category_id, description, tags, mrp, price, stock, featured, collectible, active, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(p.title, p.slug, p.sku, p.brand_id, p.category_id, p.description, p.tags, p.mrp, p.price, p.stock,
        p.featured, p.collectible, p.active, now, now).lastInsertRowid);
      saveRelations(db, newId, p);
      audit(db, user.id, 'product.create', `${newId} ${p.title}`);
      return newId;
    });
    return { id, slug: p.slug };
  });

  r.put('/api/admin/products/:id', G('catalog'), async ({ db, body, params, user }) => {
    const id = int(params.id, 'id');
    if (!db.prepare('SELECT 1 FROM products WHERE id = ?').get(id)) throw new HttpError(404, 'Product not found');
    const p = productBody(db, await body(), id);
    tx(db, () => {
      db.prepare(`UPDATE products SET title=?, slug=?, sku=?, brand_id=?, category_id=?, description=?, tags=?, mrp=?, price=?, stock=?, featured=?, collectible=?, active=?, updated_at=? WHERE id=?`)
        .run(p.title, p.slug, p.sku, p.brand_id, p.category_id, p.description, p.tags, p.mrp, p.price, p.stock, p.featured, p.collectible, p.active, Date.now(), id);
      saveRelations(db, id, p);
      audit(db, user.id, 'product.update', `${id} ${p.title}`);
    });
    return { id, slug: p.slug };
  });

  r.delete('/api/admin/products/:id', G('catalog'), ({ db, params, user }) => {
    const id = int(params.id, 'id');
    const used = db.prepare('SELECT 1 FROM order_items WHERE product_id = ? LIMIT 1').get(id);
    if (used) {
      db.prepare('UPDATE products SET active = 0, updated_at = ? WHERE id = ?').run(Date.now(), id);
      audit(db, user.id, 'product.hide', String(id));
      return { ok: true, hidden: true, message: 'Product has orders, so it was hidden instead of deleted' };
    }
    db.prepare('DELETE FROM products WHERE id = ?').run(id);
    audit(db, user.id, 'product.delete', String(id));
    return { ok: true };
  });

  r.post('/api/admin/products/bulk', G('catalog'), async ({ db, body, user }) => {
    const b = await body();
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger).slice(0, 500);
    if (!ids.length) throw new HttpError(400, 'Select at least one product');
    const ph = ids.map(() => '?').join(',');
    const actions = { show: 'active = 1', hide: 'active = 0', feature: 'featured = 1', unfeature: 'featured = 0' };
    if (!actions[b.action]) throw new HttpError(400, 'Unknown bulk action');
    const n = db.prepare(`UPDATE products SET ${actions[b.action]}, updated_at = ? WHERE id IN (${ph})`).run(Date.now(), ...ids).changes;
    audit(db, user.id, `product.bulk.${b.action}`, ids.join(','));
    return { updated: n };
  });

  // ---------- Categories / brands / age groups ----------
  const simpleCrud = (table, perm, fields) => {
    r.get(`/api/admin/${table}`, G(perm), ({ db }) => {
      const countCol = table === 'categories' ? 'category_id' : table === 'brands' ? 'brand_id' : null;
      return countCol
        ? db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM products WHERE ${countCol} = t.id) products FROM ${table} t ORDER BY t.sort, t.name`).all()
        : db.prepare(`SELECT t.*, (SELECT COUNT(*) FROM product_ages WHERE age_group_id = t.id) products FROM ${table} t ORDER BY t.sort, t.name`).all();
    });
    const read = (db, b, id) => {
      const name = str(b.name, 'Name', { required: true, max: 80 });
      const out = { name, slug: uniqueSlug(db, table, str(b.slug, 'Slug', { max: 80 }) || name, id), sort: int(b.sort, 'Sort', { fallback: 0, min: -9999, max: 9999 }) };
      if (fields.includes('image')) out.image = imageUrl(b.image);
      if (fields.includes('active')) out.active = b.active === undefined ? 1 : bool(b.active);
      if (fields.includes('description')) out.description = str(b.description, 'Description', { max: 1000 });
      if (fields.includes('color')) out.color = /^#[0-9a-f]{6}$/i.test(b.color || '') ? b.color : '#5b3cc4';
      if (fields.includes('parent_id')) {
        out.parent_id = b.parent_id ? int(b.parent_id, 'Parent', { min: 1 }) : null;
        if (out.parent_id && out.parent_id === id) throw new HttpError(400, 'A category cannot be its own parent');
      }
      return out;
    };
    r.post(`/api/admin/${table}`, G(perm), async ({ db, body, user }) => {
      const v = read(db, await body(), null);
      const keys = Object.keys(v);
      const id = Number(db.prepare(`INSERT INTO ${table}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`).run(...keys.map((k) => v[k])).lastInsertRowid);
      audit(db, user.id, `${table}.create`, v.name);
      return { id };
    });
    r.put(`/api/admin/${table}/:id`, G(perm), async ({ db, body, params, user }) => {
      const id = int(params.id, 'id');
      if (!db.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id)) throw new HttpError(404, 'Not found');
      const v = read(db, await body(), id);
      const keys = Object.keys(v);
      db.prepare(`UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => v[k]), id);
      audit(db, user.id, `${table}.update`, v.name);
      return { id };
    });
    r.delete(`/api/admin/${table}/:id`, G(perm), ({ db, params, user }) => {
      const id = int(params.id, 'id');
      if (table !== 'age_groups') {
        const col = table === 'categories' ? 'category_id' : 'brand_id';
        const n = db.prepare(`SELECT COUNT(*) n FROM products WHERE ${col} = ?`).get(id).n;
        if (n) throw new HttpError(409, `Move or delete the ${n} product(s) in it first`);
      }
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      audit(db, user.id, `${table}.delete`, String(id));
      return { ok: true };
    });
  };
  simpleCrud('categories', 'catalog', ['image', 'active', 'description', 'parent_id']);
  simpleCrud('brands', 'catalog', ['image', 'active']);
  simpleCrud('age_groups', 'catalog', ['color']);

  // ---------- Uploads ----------
  r.post('/api/admin/uploads', G('catalog'), async ({ req, user, db }) => {
    const type = String(req.headers['content-type'] || '').split(';')[0].trim();
    const kind = IMAGE_TYPES[type];
    if (!kind) throw new HttpError(415, 'Upload a PNG, JPEG, WebP or GIF image');
    const buf = await readBody(req, 5 * 1024 * 1024);
    if (buf.length < 12 || !kind.magic(buf)) throw new HttpError(400, 'The file content does not match its image type');
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}.${kind.ext}`;
    fs.mkdirSync(uploadsDir, { recursive: true });
    fs.writeFileSync(path.join(uploadsDir, name), buf);
    audit(db, user.id, 'upload', name);
    return { url: `/uploads/${name}`, size: buf.length };
  });

  // ---------- Pricing & coupons ----------
  r.post('/api/admin/pricing/bulk', G('pricing'), async ({ db, body, user }) => {
    const b = await body();
    const scope = b.scope;
    let whereSql = 'active = 1';
    const args = [];
    if (scope === 'category') { whereSql += ' AND category_id = ?'; args.push(int(b.scopeId, 'Category', { min: 1 })); }
    else if (scope === 'brand') { whereSql += ' AND brand_id = ?'; args.push(int(b.scopeId, 'Brand', { min: 1 })); }
    else if (scope !== 'all') throw new HttpError(400, 'Choose what to update');
    const pct = Number(b.percent);
    if (!Number.isFinite(pct) || pct < -90 || pct > 300 || pct === 0) throw new HttpError(400, 'Percentage must be between -90 and 300 (not 0)');
    const field = b.field === 'mrp' ? 'mrp' : 'price';
    const round = b.round !== false;
    const rows = db.prepare(`SELECT id, title, mrp, price FROM products WHERE ${whereSql}`).all(...args);
    const changes = rows.map((r0) => {
      let next = Math.round(r0[field] * (1 + pct / 100));
      if (round) next = Math.max(100, Math.round(next / 100) * 100 - (next >= 10000 ? 100 : 0)); // e.g. 1,000 -> 999
      const mrp = field === 'mrp' ? next : r0.mrp;
      const price = field === 'price' ? Math.min(next, mrp) : Math.min(r0.price, next);
      return { id: r0.id, title: r0.title, oldMrp: r0.mrp, oldPrice: r0.price, mrp, price };
    });
    if (!b.apply) return { preview: changes.slice(0, 50), count: changes.length };
    tx(db, () => {
      for (const c of changes) db.prepare('UPDATE products SET mrp = ?, price = ?, updated_at = ? WHERE id = ?').run(c.mrp, c.price, Date.now(), c.id);
      audit(db, user.id, 'pricing.bulk', `${scope} ${b.scopeId || ''} ${field} ${pct}% (${changes.length})`);
    });
    return { updated: changes.length };
  });

  r.get('/api/admin/coupons', G('pricing'), ({ db }) => db.prepare('SELECT * FROM coupons ORDER BY id DESC').all());

  const couponBody = (b) => {
    const code = str(b.code, 'Code', { required: true, min: 3, max: 30 }).toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(code)) throw new HttpError(400, 'Code can only contain letters, numbers, - and _');
    const type = b.type === 'flat' ? 'flat' : 'percent';
    const value = type === 'percent' ? int(b.value, 'Percent', { min: 1, max: 100 }) : rupees(b.value, 'Amount', { min: 1 });
    const date = (v, end) => (v ? Date.parse(`${v}T${end ? '23:59:59' : '00:00:00'}+05:30`) || null : null);
    return {
      code, type, value, description: str(b.description, 'Description', { max: 200 }),
      min_order: rupees(b.min_order || 0, 'Minimum order'), max_discount: rupees(b.max_discount || 0, 'Maximum discount'),
      starts_at: date(b.starts_at, false), ends_at: date(b.ends_at, true), usage_limit: int(b.usage_limit, 'Usage limit', { min: 0, fallback: 0 }),
      active: b.active === undefined ? 1 : bool(b.active),
    };
  };
  r.post('/api/admin/coupons', G('pricing'), async ({ db, body, user }) => {
    const c = couponBody(await body());
    if (db.prepare('SELECT 1 FROM coupons WHERE code = ?').get(c.code)) throw new HttpError(409, 'A coupon with this code already exists');
    const keys = Object.keys(c);
    const id = Number(db.prepare(`INSERT INTO coupons(${keys}) VALUES(${keys.map(() => '?')})`).run(...keys.map((k) => c[k])).lastInsertRowid);
    audit(db, user.id, 'coupon.create', c.code);
    return { id };
  });
  r.put('/api/admin/coupons/:id', G('pricing'), async ({ db, body, params, user }) => {
    const id = int(params.id, 'id');
    const c = couponBody(await body());
    const clash = db.prepare('SELECT id FROM coupons WHERE code = ?').get(c.code);
    if (clash && clash.id !== id) throw new HttpError(409, 'A coupon with this code already exists');
    const keys = Object.keys(c);
    db.prepare(`UPDATE coupons SET ${keys.map((k) => `${k} = ?`)} WHERE id = ?`).run(...keys.map((k) => c[k]), id);
    audit(db, user.id, 'coupon.update', c.code);
    return { id };
  });
  r.delete('/api/admin/coupons/:id', G('pricing'), ({ db, params, user }) => {
    db.prepare('DELETE FROM coupons WHERE id = ?').run(int(params.id, 'id'));
    audit(db, user.id, 'coupon.delete', params.id);
    return { ok: true };
  });

  // ---------- Orders ----------
  const orderQuery = (query) => {
    const parts = ['1=1'];
    const args = [];
    const status = query.get('status');
    if (status && ORDER_STATUSES.includes(status)) { parts.push('status = ?'); args.push(status); }
    if (query.get('payment')) { parts.push('payment_status = ?'); args.push(query.get('payment')); }
    const q = (query.get('q') || '').trim();
    if (q) { const l = `%${likeEscape(q)}%`; parts.push("(order_no LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\' OR phone LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\')"); args.push(l, l, l, l); }
    if (query.get('from') || query.get('to')) { const d = dateRange(query); parts.push('created_at BETWEEN ? AND ?'); args.push(d.from, d.to); }
    return { sql: parts.join(' AND '), args };
  };

  r.get('/api/admin/orders', G('orders'), ({ db, query }) => {
    const w = orderQuery(query);
    const limit = 25;
    const total = db.prepare(`SELECT COUNT(*) n FROM orders WHERE ${w.sql}`).get(...w.args).n;
    const pages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, Number(query.get('page')) || 1), pages);
    const items = db.prepare(`SELECT order_no, name, phone, city, total, status, payment_method, payment_status, created_at,
      (SELECT SUM(qty) FROM order_items WHERE order_id = orders.id) items FROM orders WHERE ${w.sql} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...w.args, limit, (page - 1) * limit);
    return { items, total, page, pages, statuses: ORDER_STATUSES };
  });

  r.get('/api/admin/orders.csv', G('orders'), ({ db, query, res }) => {
    const w = orderQuery(query);
    const rows = db.prepare(`SELECT * FROM orders WHERE ${w.sql} ORDER BY id DESC`).all(...w.args);
    const body = csv(rows, [
      { label: 'Order No', key: 'order_no' }, { label: 'Date', value: (o) => istDate(o.created_at) }, { label: 'Customer', key: 'name' },
      { label: 'Phone', key: 'phone' }, { label: 'Email', key: 'email' }, { label: 'City', key: 'city' }, { label: 'PIN', key: 'pincode' },
      { label: 'Subtotal', value: (o) => (o.subtotal / 100).toFixed(2) }, { label: 'Discount', value: (o) => (o.discount / 100).toFixed(2) },
      { label: 'Shipping', value: (o) => (o.shipping / 100).toFixed(2) }, { label: 'Total', value: (o) => (o.total / 100).toFixed(2) },
      { label: 'Coupon', key: 'coupon_code' }, { label: 'Payment', key: 'payment_method' }, { label: 'Payment status', key: 'payment_status' }, { label: 'Status', key: 'status' },
    ]);
    sendFile(res, 200, Buffer.from(body), 'text/csv; charset=utf-8', `orders-${istDate(Date.now())}.csv`);
  });

  r.get('/api/admin/orders/:orderNo', G('orders'), ({ db, params }) => {
    const o = getOrder(db, params.orderNo);
    if (!o) throw new HttpError(404, 'Order not found');
    return o;
  });

  r.get('/api/admin/orders/:orderNo/invoice.pdf', G('orders'), ({ db, params, res, query }) => {
    const o = getOrder(db, params.orderNo);
    if (!o) throw new HttpError(404, 'Order not found');
    sendFile(res, 200, invoicePdf(o, o.items, getSettings(db)), 'application/pdf', `invoice-${o.order_no}.pdf`, query.get('inline') === '1');
  });

  r.put('/api/admin/orders/:orderNo/status', G('orders'), async ({ db, body, params, user }) => {
    const b = await body();
    setOrderStatus(db, params.orderNo, b.status, str(b.note, 'Note', { max: 300 }), user.id);
    return getOrder(db, params.orderNo);
  });

  r.put('/api/admin/orders/:orderNo/payment', G('orders'), async ({ db, body, params, user }) => {
    const b = await body();
    if (!['pending', 'paid', 'refunded'].includes(b.payment_status)) throw new HttpError(400, 'Unknown payment status');
    const o = db.prepare('SELECT id FROM orders WHERE order_no = ?').get(params.orderNo);
    if (!o) throw new HttpError(404, 'Order not found');
    db.prepare('UPDATE orders SET payment_status = ?, updated_at = ? WHERE id = ?').run(b.payment_status, Date.now(), o.id);
    db.prepare('INSERT INTO order_events(order_id, status, note, user_id, created_at) VALUES(?,?,?,?,?)').run(o.id, `payment:${b.payment_status}`, str(b.note, 'Note', { max: 300 }), user.id, Date.now());
    audit(db, user.id, 'order.payment', `${params.orderNo} ${b.payment_status}`);
    return getOrder(db, params.orderNo);
  });

  // ---------- Users ----------
  r.get('/api/admin/users', G('users'), ({ db, query }) => {
    const parts = ['1=1'];
    const args = [];
    if (['admin', 'staff', 'customer'].includes(query.get('role'))) { parts.push('u.role = ?'); args.push(query.get('role')); }
    const q = (query.get('q') || '').trim();
    if (q) { const l = `%${likeEscape(q)}%`; parts.push("(u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR u.phone LIKE ? ESCAPE '\\')"); args.push(l, l, l); }
    return db.prepare(`SELECT u.id, u.email, u.name, u.phone, u.role, u.active, u.created_at,
      (SELECT COUNT(*) FROM orders WHERE user_id = u.id) orders, (SELECT COALESCE(SUM(total),0) FROM orders WHERE user_id = u.id AND status NOT IN ('cancelled','returned')) spent
      FROM users u WHERE ${parts.join(' AND ')} ORDER BY u.id DESC LIMIT 500`).all(...args);
  });

  r.post('/api/admin/users', G('users'), async ({ db, body, user }) => {
    const b = await body();
    const em = email(b.email);
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(em)) throw new HttpError(409, 'A user with this email already exists');
    const role = ['admin', 'staff', 'customer'].includes(b.role) ? b.role : 'staff';
    const id = Number(db.prepare('INSERT INTO users(email, name, phone, password_hash, role, created_at) VALUES(?,?,?,?,?,?)').run(
      em, str(b.name, 'Name', { required: true, max: 80 }), phone(b.phone, 'Phone', false),
      await hashPassword(str(b.password, 'Password', { required: true, min: 8, max: 128 })), role, Date.now()).lastInsertRowid);
    audit(db, user.id, 'user.create', `${em} ${role}`);
    return { id };
  });

  r.put('/api/admin/users/:id', G('users'), async ({ db, body, params, user }) => {
    const id = int(params.id, 'id');
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) throw new HttpError(404, 'User not found');
    const b = await body();
    const role = ['admin', 'staff', 'customer'].includes(b.role) ? b.role : target.role;
    const active = b.active === undefined ? target.active : bool(b.active);
    if (id === user.id && (role !== 'admin' || !active)) throw new HttpError(400, 'You cannot remove your own admin access');
    if (target.role === 'admin' && (role !== 'admin' || !active)) {
      const admins = db.prepare("SELECT COUNT(*) n FROM users WHERE role = 'admin' AND active = 1").get().n;
      if (admins <= 1) throw new HttpError(400, 'There must be at least one active admin');
    }
    tx(db, () => {
      db.prepare('UPDATE users SET name = ?, phone = ?, role = ?, active = ? WHERE id = ?')
        .run(str(b.name ?? target.name, 'Name', { required: true, max: 80 }), phone(b.phone ?? target.phone, 'Phone', false), role, active, id);
      if (!active || role !== target.role) destroyUserSessions(db, id);
      audit(db, user.id, 'user.update', `${target.email} role=${role} active=${active}`);
    });
    if (b.password) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(str(b.password, 'Password', { min: 8, max: 128 })), id);
      destroyUserSessions(db, id);
    }
    return { id };
  });

  // ---------- Reports ----------
  const salesReport = (db, query) => {
    const { from, to } = dateRange(query);
    const open = "o.status NOT IN ('cancelled','returned')";
    const orders = db.prepare(`SELECT o.id, o.total, o.discount, o.created_at, (SELECT SUM(qty) FROM order_items WHERE order_id = o.id) items
      FROM orders o WHERE ${open} AND o.created_at BETWEEN ? AND ?`).all(from, to);
    const byDay = new Map();
    for (let t = from; t <= to; t += 86400e3) byDay.set(istDate(t), { date: istDate(t), orders: 0, items: 0, revenue: 0 });
    const totals = { orders: 0, items: 0, revenue: 0, discount: 0, average: 0 };
    for (const o of orders) {
      const d = byDay.get(istDate(o.created_at)) || byDay.set(istDate(o.created_at), { date: istDate(o.created_at), orders: 0, items: 0, revenue: 0 }).get(istDate(o.created_at));
      d.orders++; d.items += o.items || 0; d.revenue += o.total;
      totals.orders++; totals.items += o.items || 0; totals.revenue += o.total; totals.discount += o.discount;
    }
    totals.average = totals.orders ? Math.round(totals.revenue / totals.orders) : 0;
    const itemsSql = `FROM order_items oi JOIN orders o ON o.id = oi.order_id LEFT JOIN products p ON p.id = oi.product_id LEFT JOIN categories c ON c.id = p.category_id
      WHERE ${open} AND o.created_at BETWEEN ? AND ?`;
    return {
      from: istDate(from), to: istDate(to), totals,
      daily: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topProducts: db.prepare(`SELECT oi.title, SUM(oi.qty) qty, SUM(oi.qty * oi.price) revenue ${itemsSql} GROUP BY COALESCE(oi.product_id, oi.title) ORDER BY revenue DESC LIMIT 15`).all(from, to),
      byCategory: db.prepare(`SELECT COALESCE(c.name, 'Uncategorised') name, SUM(oi.qty) qty, SUM(oi.qty * oi.price) revenue ${itemsSql} GROUP BY c.id ORDER BY revenue DESC`).all(from, to),
      byPayment: db.prepare(`SELECT o.payment_method method, COUNT(*) orders, SUM(o.total) revenue FROM orders o WHERE ${open} AND o.created_at BETWEEN ? AND ? GROUP BY o.payment_method`).all(from, to),
      byStatus: db.prepare('SELECT status, COUNT(*) orders FROM orders WHERE created_at BETWEEN ? AND ? GROUP BY status').all(from, to),
    };
  };

  r.get('/api/admin/reports/sales', G('reports'), ({ db, query }) => salesReport(db, query));

  r.get('/api/admin/reports/sales.csv', G('reports'), ({ db, query, res }) => {
    const rep = salesReport(db, query);
    const body = csv(rep.daily, [{ label: 'Date', key: 'date' }, { label: 'Orders', key: 'orders' }, { label: 'Items', key: 'items' }, { label: 'Revenue (Rs.)', value: (d) => (d.revenue / 100).toFixed(2) }]);
    sendFile(res, 200, Buffer.from(body), 'text/csv; charset=utf-8', `sales-${rep.from}-to-${rep.to}.csv`);
  });

  r.get('/api/admin/reports/sales.pdf', G('reports'), ({ db, query, res }) => {
    const rep = salesReport(db, query);
    sendFile(res, 200, salesReportPdf(rep, getSettings(db)), 'application/pdf', `sales-${rep.from}-to-${rep.to}.pdf`, query.get('inline') === '1');
  });

  r.get('/api/admin/reports/inventory.csv', G('reports'), ({ db, res }) => {
    const rows = db.prepare('SELECT p.sku, p.title, p.stock, p.price, p.mrp, p.sold_count, p.active, c.name category FROM products p LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.stock, p.title').all();
    const body = csv(rows, [{ label: 'SKU', key: 'sku' }, { label: 'Title', key: 'title' }, { label: 'Category', key: 'category' }, { label: 'Stock', key: 'stock' },
      { label: 'Price', value: (p) => (p.price / 100).toFixed(2) }, { label: 'Stock value', value: (p) => ((p.price * p.stock) / 100).toFixed(2) }, { label: 'Sold', key: 'sold_count' }, { label: 'Active', key: 'active' }]);
    sendFile(res, 200, Buffer.from(body), 'text/csv; charset=utf-8', `inventory-${istDate(Date.now())}.csv`);
  });

  // ---------- Content: banners, pages, testimonials ----------
  r.get('/api/admin/banners', G('content'), ({ db }) => db.prepare('SELECT * FROM banners ORDER BY sort, id').all());
  const bannerBody = (b) => ({
    title: str(b.title, 'Title', { required: true, max: 120 }), subtitle: str(b.subtitle, 'Subtitle', { max: 200 }),
    button_text: str(b.button_text, 'Button text', { max: 40 }) || 'Shop Now', link: linkUrl(b.link), image: imageUrl(b.image),
    sort: int(b.sort, 'Sort', { fallback: 0, min: -999, max: 999 }), active: b.active === undefined ? 1 : bool(b.active),
  });
  r.post('/api/admin/banners', G('content'), async ({ db, body, user }) => {
    const v = bannerBody(await body()); const k = Object.keys(v);
    const id = Number(db.prepare(`INSERT INTO banners(${k}) VALUES(${k.map(() => '?')})`).run(...k.map((x) => v[x])).lastInsertRowid);
    audit(db, user.id, 'banner.create', v.title); return { id };
  });
  r.put('/api/admin/banners/:id', G('content'), async ({ db, body, params, user }) => {
    const v = bannerBody(await body()); const k = Object.keys(v);
    db.prepare(`UPDATE banners SET ${k.map((x) => `${x} = ?`)} WHERE id = ?`).run(...k.map((x) => v[x]), int(params.id, 'id'));
    audit(db, user.id, 'banner.update', v.title); return { ok: true };
  });
  r.delete('/api/admin/banners/:id', G('content'), ({ db, params, user }) => {
    db.prepare('DELETE FROM banners WHERE id = ?').run(int(params.id, 'id')); audit(db, user.id, 'banner.delete', params.id); return { ok: true };
  });

  r.get('/api/admin/pages', G('content'), ({ db }) => db.prepare('SELECT * FROM pages ORDER BY footer_group, sort, title').all());
  const pageBody = (db, b, id) => ({
    title: str(b.title, 'Title', { required: true, max: 120 }),
    slug: uniqueSlug(db, 'pages', str(b.slug, 'Slug', { max: 80 }) || b.title, id),
    body: str(b.body, 'Content', { max: 50000 }),
    footer_group: ['policies', 'information', 'hidden'].includes(b.footer_group) ? b.footer_group : 'information',
    sort: int(b.sort, 'Sort', { fallback: 0, min: -999, max: 999 }), updated_at: Date.now(),
  });
  r.post('/api/admin/pages', G('content'), async ({ db, body, user }) => {
    const v = pageBody(db, await body(), null); const k = Object.keys(v);
    const id = Number(db.prepare(`INSERT INTO pages(${k}) VALUES(${k.map(() => '?')})`).run(...k.map((x) => v[x])).lastInsertRowid);
    audit(db, user.id, 'page.create', v.slug); return { id, slug: v.slug };
  });
  r.put('/api/admin/pages/:id', G('content'), async ({ db, body, params, user }) => {
    const id = int(params.id, 'id');
    const v = pageBody(db, await body(), id); const k = Object.keys(v);
    db.prepare(`UPDATE pages SET ${k.map((x) => `${x} = ?`)} WHERE id = ?`).run(...k.map((x) => v[x]), id);
    audit(db, user.id, 'page.update', v.slug); return { id, slug: v.slug };
  });
  r.delete('/api/admin/pages/:id', G('content'), ({ db, params, user }) => {
    db.prepare('DELETE FROM pages WHERE id = ?').run(int(params.id, 'id')); audit(db, user.id, 'page.delete', params.id); return { ok: true };
  });

  r.get('/api/admin/testimonials', G('content'), ({ db }) => db.prepare('SELECT * FROM testimonials ORDER BY id DESC').all());
  const tBody = (b) => ({ name: str(b.name, 'Name', { required: true, max: 60 }), place: str(b.place, 'Place', { max: 60 }), text: str(b.text, 'Text', { required: true, max: 500 }),
    rating: int(b.rating, 'Rating', { min: 1, max: 5, fallback: 5 }), active: b.active === undefined ? 1 : bool(b.active) });
  r.post('/api/admin/testimonials', G('content'), async ({ db, body }) => {
    const v = tBody(await body()); const k = Object.keys(v);
    return { id: Number(db.prepare(`INSERT INTO testimonials(${k}) VALUES(${k.map(() => '?')})`).run(...k.map((x) => v[x])).lastInsertRowid) };
  });
  r.put('/api/admin/testimonials/:id', G('content'), async ({ db, body, params }) => {
    const v = tBody(await body()); const k = Object.keys(v);
    db.prepare(`UPDATE testimonials SET ${k.map((x) => `${x} = ?`)} WHERE id = ?`).run(...k.map((x) => v[x]), int(params.id, 'id')); return { ok: true };
  });
  r.delete('/api/admin/testimonials/:id', G('content'), ({ db, params }) => { db.prepare('DELETE FROM testimonials WHERE id = ?').run(int(params.id, 'id')); return { ok: true }; });

  // ---------- Messages, subscribers, stock alerts ----------
  r.get('/api/admin/messages', G('messages'), ({ db }) => ({
    messages: db.prepare('SELECT * FROM messages ORDER BY id DESC LIMIT 500').all(),
    subscribers: db.prepare('SELECT * FROM subscribers ORDER BY created_at DESC').all(),
    alerts: db.prepare(`SELECT s.id, s.email, s.created_at, s.notified, p.title, p.stock, p.id product_id FROM stock_alerts s JOIN products p ON p.id = s.product_id
      ORDER BY s.notified, p.stock DESC, s.id DESC LIMIT 500`).all(),
  }));
  r.put('/api/admin/messages/:id', G('messages'), async ({ db, params, body }) => {
    db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(bool((await body()).is_read), int(params.id, 'id')); return { ok: true };
  });
  r.delete('/api/admin/messages/:id', G('messages'), ({ db, params }) => { db.prepare('DELETE FROM messages WHERE id = ?').run(int(params.id, 'id')); return { ok: true }; });
  r.put('/api/admin/stock-alerts/:id', G('messages'), ({ db, params }) => { db.prepare('UPDATE stock_alerts SET notified = 1 WHERE id = ?').run(int(params.id, 'id')); return { ok: true }; });
  r.get('/api/admin/subscribers.csv', G('messages'), ({ db, res }) => {
    const body = csv(db.prepare('SELECT * FROM subscribers ORDER BY created_at').all(), [{ label: 'Email', key: 'email' }, { label: 'Subscribed', value: (s) => istDate(s.created_at) }]);
    sendFile(res, 200, Buffer.from(body), 'text/csv; charset=utf-8', 'subscribers.csv');
  });

  // ---------- Settings ----------
  r.get('/api/admin/settings', G('settings'), ({ db }) => getSettings(db));
  r.put('/api/admin/settings', G('settings'), async ({ db, body, user }) => {
    const b = await body();
    const money = new Set(['shipping_fee', 'free_shipping_min']);
    const flags = new Set(['cod_enabled', 'upi_enabled']);
    tx(db, () => {
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (!(key in b)) continue;
        let v;
        if (money.has(key)) v = String(rupees(b[key], key));
        else if (flags.has(key)) v = String(bool(b[key]));
        else if (key === 'low_stock_threshold') v = String(int(b[key], 'Low stock threshold', { min: 0, max: 10000 }));
        else if (key === 'email') v = email(b[key], 'Store email', false);
        else if (['facebook', 'instagram', 'youtube'].includes(key)) {
          v = str(b[key], key, { max: 200 });
          if (v && !/^https:\/\//.test(v)) throw new HttpError(400, `${key} link must start with https://`);
        } else v = str(b[key], key, { max: key === 'announcement' ? 300 : 200 });
        setSetting(db, key, v);
      }
      audit(db, user.id, 'settings.update', Object.keys(b).join(','));
    });
    return getSettings(db);
  });

  // ---------- Backup & restore ----------
  r.get('/api/admin/backup', G('backup'), ({ db, res, user }) => {
    const data = createBackup(db, uploadsDir);
    audit(db, user.id, 'backup.download', '');
    sendFile(res, 200, Buffer.from(JSON.stringify(data)), 'application/json', `sova-mart-backup-${istDate(Date.now())}.json`);
  });

  r.post('/api/admin/restore', G('backup'), async ({ db, req, user }) => {
    const buf = await readBody(req, 300 * 1024 * 1024);
    let data;
    try { data = JSON.parse(buf.toString('utf8')); } catch { throw new HttpError(400, 'Backup file is not valid JSON'); }
    const result = restoreBackup(db, uploadsDir, data);
    audit(db, user.id, 'backup.restore', JSON.stringify(result.tables));
    return { ...result, message: 'Restore complete. Please sign in again.' };
  });

  r.get('/api/admin/audit', G('users'), ({ db }) => db.prepare(`SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300`).all());

}
