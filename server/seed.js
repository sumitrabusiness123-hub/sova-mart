// First-run seed data: settings, admin account, catalogue structure and sample products.
// All names, copy and images here are original placeholders – replace them from the admin dashboard.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword } from './auth.js';
import { tx, setSetting, getSettings } from './db.js';
import { slugify } from './util.js';

export const DEFAULT_SETTINGS = {
  store_name: 'Sova Mart',
  tagline: 'Gifts & Toys for every smile',
  phone: '+91 90000 00000',
  whatsapp: '919000000000',
  email: 'hello@sovamart.in',
  address: 'Main Road, Dhupguri, Jalpaiguri, West Bengal 735210',
  gstin: '',
  announcement: 'Free delivery on orders above Rs. 499 · Use code WELCOME10 for 10% off your first order',
  shipping_fee: '4900',
  free_shipping_min: '49900',
  cod_enabled: '1',
  upi_enabled: '1',
  upi_id: 'sovamart@upi',
  low_stock_threshold: '5',
  facebook: '', instagram: '', youtube: '',
  trust_1: 'Free delivery above Rs. 499',
  trust_2: '100% genuine products',
  trust_3: 'Cash on Delivery available',
  trust_4: 'Easy 7-day returns',
};

const AGE_GROUPS = [
  ['0 to 2 Years', '0-2-years', '#22c55e'], ['2 to 5 Years', '2-5-years', '#eab308'],
  ['5 to 9 Years', '5-9-years', '#f97316'], ['9+ Years', '9-plus-years', '#8b5cf6'],
];

const CATEGORIES = [
  ['Soft Toys', '🧸', '#fde2e4'], ['Collectibles', '🏎️', '#e0e7ff'], ['Active Play', '⚽', '#dcfce7'],
  ['Baby & Preschool', '🍼', '#fef9c3'], ['Learn With Fun', '🧩', '#e0f2fe'], ['School Supplies', '🎒', '#ffedd5'],
  ['Pretend Play', '👩‍🍳', '#fae8ff'], ['Party Supplies', '🎉', '#fee2e2'], ['Gifts & Hampers', '🎁', '#ede9fe'],
];

const BRANDS = ['PlayNest', 'BrightBlocks', 'Tiny Wheels Co.', 'Cuddle Cove', 'SketchStar', 'PartyPop', 'Little Scholar', 'GiftCraft'];

// [title, category index, brand index, mrp, price, stock, ages, emoji, collectible, featured]
const PRODUCTS = [
  ['Cuddly Elephant Plush – 30 cm', 0, 3, 899, 749, 25, [0, 1], '🐘', 0, 1],
  ['Rainbow Unicorn Soft Toy', 0, 3, 1199, 999, 12, [1, 2], '🦄', 0, 1],
  ['Sleepy Teddy Bear with Blanket', 0, 3, 1499, 1299, 4, [0, 1, 2], '🧸', 0, 0],
  ['Die-cast Racing Car Set of 5', 1, 2, 999, 849, 30, [2, 3], '🏎️', 1, 1],
  ['Vintage Truck Collector Model 1:43', 1, 2, 2499, 2199, 6, [3], '🚚', 1, 0],
  ['Monster Truck Glow Edition', 1, 2, 799, 799, 0, [2, 3], '🛻', 1, 0],
  ['Junior Football – Size 3', 2, 0, 699, 549, 40, [1, 2, 3], '⚽', 0, 0],
  ['Kids Badminton Set with Shuttles', 2, 0, 899, 699, 18, [2, 3], '🏸', 0, 1],
  ['Balance Scooter – 3 Wheel', 2, 0, 3499, 2799, 7, [1, 2], '🛴', 0, 0],
  ['Musical Activity Cube', 3, 1, 1299, 1099, 15, [0, 1], '🎵', 0, 1],
  ['Stacking Rings Rainbow', 3, 1, 499, 399, 50, [0], '🌈', 0, 0],
  ['Wooden Shape Sorter', 3, 1, 799, 649, 3, [0, 1], '🔷', 0, 0],
  ['100-Piece World Map Puzzle', 4, 6, 599, 499, 22, [2, 3], '🧩', 0, 1],
  ['Junior Science Lab Kit', 4, 6, 1799, 1499, 10, [2, 3], '🔬', 0, 1],
  ['Magnetic Alphabet Board', 4, 6, 999, 799, 14, [1, 2], '🔤', 0, 0],
  ['Space Theme School Backpack', 5, 4, 1499, 1199, 20, [2, 3], '🎒', 0, 0],
  ['Jumbo Crayons – 24 Colours', 5, 4, 299, 249, 60, [1, 2], '🖍️', 0, 0],
  ['Bento Lunch Box with Bottle', 5, 4, 899, 749, 16, [1, 2, 3], '🍱', 0, 0],
  ['Little Chef Kitchen Set', 6, 1, 2999, 2399, 5, [1, 2], '👩‍🍳', 0, 1],
  ['Doctor Play Kit – 15 Pieces', 6, 1, 899, 749, 19, [1, 2], '🩺', 0, 0],
  ['Birthday Balloon Party Pack (50)', 7, 5, 499, 399, 35, [1, 2, 3], '🎈', 0, 0],
  ['Party Hats & Blowers Combo', 7, 5, 349, 299, 28, [1, 2, 3], '🥳', 0, 0],
  ['Chocolate & Toy Gift Hamper', 8, 7, 1999, 1699, 9, [1, 2, 3], '🎁', 0, 1],
  ['Personalised Name Puzzle Gift', 8, 7, 1299, 1099, 11, [0, 1, 2], '🧒', 0, 0],
];

function svg(emoji, bg, label) {
  const safe = String(label).replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>
<rect width="800" height="800" fill="url(#g)"/><circle cx="400" cy="360" r="230" fill="#ffffff" opacity=".55"/>
<text x="400" y="440" font-size="260" text-anchor="middle" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">${emoji}</text>
<text x="400" y="700" font-size="40" text-anchor="middle" fill="#3b2a7a" font-family="Trebuchet MS,Verdana,sans-serif" font-weight="700">${safe}</text></svg>`;
}

function bannerSvg(emoji, from, to) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="640" viewBox="0 0 1600 640">
<defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>
<rect width="1600" height="640" fill="url(#b)"/><circle cx="1250" cy="320" r="250" fill="#fff" opacity=".25"/>
<circle cx="120" cy="560" r="140" fill="#fff" opacity=".15"/><circle cx="700" cy="60" r="90" fill="#fff" opacity=".18"/>
<text x="1250" y="410" font-size="280" text-anchor="middle" font-family="Apple Color Emoji,Segoe UI Emoji,Noto Color Emoji,sans-serif">${emoji}</text></svg>`;
}

const PAGES = [
  ['shipping-policy', 'Shipping Policy', 'policies', `We deliver across India.\n\nOrders are packed within 1–2 working days. Local delivery in and around Dhupguri usually takes 1–2 days; other locations take 3–7 working days depending on the courier.\n\nShipping is free on orders above the free-delivery amount shown at checkout; a flat delivery fee applies to smaller orders.`],
  ['returns-refunds', 'Returns & Refunds Policy', 'policies', `You can request a return within 7 days of delivery for unused products in original packaging.\n\nDamaged or wrong items: contact us within 48 hours of delivery with photos and we will arrange a replacement or refund.\n\nRefunds are processed to the original payment method (or bank/UPI for Cash on Delivery orders) within 5–7 working days after the return is received.`],
  ['payment-policy', 'Payment Policy', 'policies', `We accept Cash on Delivery and UPI.\n\nFor UPI orders, pay to the UPI ID shown on your order confirmation and share the transaction reference with us on WhatsApp or phone. Your order is dispatched once payment is confirmed.`],
  ['privacy-policy', 'Privacy Policy', 'policies', `We collect only the information needed to process your orders: name, contact details and delivery address.\n\nWe never sell your data. Passwords are stored using strong one-way hashing. You may ask us to delete your account at any time.`],
  ['terms-of-service', 'Terms of Service', 'policies', `By using this website you agree to these terms. Product images are for illustration; colours and packaging may vary slightly.\n\nPrices and availability may change without notice. We reserve the right to cancel orders in case of pricing errors or stock unavailability, with a full refund of any amount paid.`],
  ['about-us', 'About Us', 'information', `Sova Mart is a gift and toy store based in Dhupguri, West Bengal.\n\nWe hand-pick safe, fun and meaningful toys and gifts for children of every age — from soft toys for newborns to collectibles for young enthusiasts — and deliver them to your doorstep.`],
  ['faq', 'FAQ', 'information', `How long does delivery take?\nLocal orders: 1–2 days. Rest of India: 3–7 working days.\n\nDo you offer Cash on Delivery?\nYes, COD is available on all orders.\n\nCan I track my order?\nYes — use the Track Order page with your order number and mobile number.\n\nDo you gift-wrap?\nYes, mention it in the order notes at checkout.`],
];

const TESTIMONIALS = [
  ['Priya S.', 'Dhupguri', 'The elephant plush was a huge hit at my son\'s birthday. Delivered the next day!', 5],
  ['Arjun D.', 'Jalpaiguri', 'Genuine products and great packaging. COD made it easy to order.', 5],
  ['Moumita R.', 'Siliguri', 'Loved the gift hamper — beautifully packed and good value.', 4],
];

export async function seed(db, { uploadsDir, adminEmail, adminPassword, sampleData = true, log = console.log } = {}) {
  const existing = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  // Settings: fill in any missing keys (also runs on upgrades).
  const settings = getSettings(db);
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) if (!(k in settings)) setSetting(db, k, v);
  if (existing > 0) return { created: false };

  let password = adminPassword;
  let generated = false;
  if (!password) { password = crypto.randomBytes(9).toString('base64url'); generated = true; }
  const email = (adminEmail || 'admin@sovamart.in').toLowerCase();
  const hash = await hashPassword(password);

  fs.mkdirSync(uploadsDir, { recursive: true });
  const now = Date.now();
  tx(db, () => {
    db.prepare('INSERT INTO users(email, name, phone, password_hash, role, created_at) VALUES(?,?,?,?,?,?)')
      .run(email, 'Store Admin', '', hash, 'admin', now);

    AGE_GROUPS.forEach(([name, slug, color], i) => db.prepare('INSERT INTO age_groups(name, slug, color, sort) VALUES(?,?,?,?)').run(name, slug, color, i));
    PAGES.forEach(([slug, title, group, body], i) => db.prepare('INSERT INTO pages(slug, title, body, footer_group, sort, updated_at) VALUES(?,?,?,?,?,?)').run(slug, title, body, group, i, now));
    if (!sampleData) return;

    const catIds = CATEGORIES.map(([name, emoji, bg], i) => {
      const file = `category-${slugify(name)}.svg`;
      fs.writeFileSync(path.join(uploadsDir, file), svg(emoji, bg, ''));
      return Number(db.prepare('INSERT INTO categories(name, slug, image, sort) VALUES(?,?,?,?)').run(name, slugify(name), `/uploads/${file}`, i).lastInsertRowid);
    });
    const brandIds = BRANDS.map((name, i) => Number(db.prepare('INSERT INTO brands(name, slug, sort) VALUES(?,?,?)').run(name, slugify(name), i).lastInsertRowid));
    const ageIds = db.prepare('SELECT id FROM age_groups ORDER BY sort').all().map((r) => r.id);

    PRODUCTS.forEach(([title, c, b, mrp, price, stock, ages, emoji, collectible, featured], i) => {
      const slug = slugify(title);
      const created = now - (PRODUCTS.length - i) * 86400e3;
      const id = Number(db.prepare(`INSERT INTO products(title, slug, sku, brand_id, category_id, description, tags, mrp, price, stock, featured, collectible, sold_count, created_at, updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
        title, slug, `SM-${String(i + 1).padStart(4, '0')}`, brandIds[b], catIds[c],
        `${title} from ${BRANDS[b]}.\n\nMade with child-safe, non-toxic materials and designed for hours of imaginative play. A wonderful gift for birthdays and festivals.\n\nWhat's in the box: 1 × ${title}.`,
        `${CATEGORIES[c][0]}, ${BRANDS[b]}, gift`, mrp * 100, price * 100, stock, featured, collectible, (i * 7) % 23, created, created,
      ).lastInsertRowid);
      const file = `product-${slug}.svg`;
      fs.writeFileSync(path.join(uploadsDir, file), svg(emoji, CATEGORIES[c][2], title.split(' ').slice(0, 3).join(' ')));
      db.prepare('INSERT INTO product_images(product_id, url, sort) VALUES(?,?,0)').run(id, `/uploads/${file}`);
      for (const a of ages) db.prepare('INSERT INTO product_ages(product_id, age_group_id) VALUES(?,?)').run(id, ageIds[a]);
    });

    [['Winter Toy Fest', 'Up to 30% off on soft toys & gifts', '/offers', '🎄', '#5b3cc4', '#9f7aea'],
      ['Little Collectors Club', 'Die-cast cars, trucks & more', '/collectibles', '🏎️', '#0e7490', '#22d3ee'],
      ['Learn Through Play', 'Puzzles, science kits and activity toys', '/collections/learn-with-fun', '🧩', '#c2410c', '#fbbf24'],
    ].forEach(([title, subtitle, link, emoji, from, to], i) => {
      const file = `banner-${i + 1}.svg`;
      fs.writeFileSync(path.join(uploadsDir, file), bannerSvg(emoji, from, to));
      db.prepare('INSERT INTO banners(title, subtitle, link, image, sort) VALUES(?,?,?,?,?)').run(title, subtitle, link, `/uploads/${file}`, i);
    });

    TESTIMONIALS.forEach(([name, place, text, rating]) => db.prepare('INSERT INTO testimonials(name, place, text, rating) VALUES(?,?,?,?)').run(name, place, text, rating));
    db.prepare(`INSERT INTO coupons(code, description, type, value, min_order, max_discount) VALUES('WELCOME10','10% off your first order','percent',10,49900,20000)`).run();
    db.prepare(`INSERT INTO coupons(code, description, type, value, min_order) VALUES('FLAT100','Rs. 100 off on orders above Rs. 999','flat',10000,99900)`).run();
  });

  log(`\n  Admin account created: ${email}`);
  if (generated) log(`  Generated admin password: ${password}\n  (shown once – log in and change it, or set ADMIN_PASSWORD before first start)\n`);
  return { created: true, email, password: generated ? password : undefined };
}
