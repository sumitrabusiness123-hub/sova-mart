// End-to-end UI test with Playwright (not an npm dependency – uses a globally installed playwright).
// Run: NODE_PATH=$(npm root -g) node --disable-warning=ExperimentalWarning test/e2e/browser.mjs [screenshotDir]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { startApp, ADMIN } from '../helpers.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const shots = process.argv[2];
if (shots) fs.mkdirSync(shots, { recursive: true });

const app = await startApp();
const browser = await chromium.launch();
const errors = [];
const notes = []; // expected HTTP error responses the browser logs (400 validation, 404 page, 401 logged-out probe)
const results = [];
const step = async (name, fn) => {
  process.stderr.write(`> ${name}\n`);
  try { await fn(); results.push(['PASS', name]); process.stderr.write('  ok\n'); } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]); process.stderr.write(`  FAIL ${e.message.split('\n')[0]}\n`); }
};
const watch = (page) => {
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (m.text().startsWith('Failed to load resource')) notes.push(`${page.url()}: ${m.text()}`);
    else errors.push(`${page.url()} console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`${page.url()} pageerror: ${e.message}`));
};
const snap = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
const noHorizontalScroll = async (page) => {
  const { sw, iw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  assert.ok(sw <= iw + 1, `page is ${sw}px wide in a ${iw}px viewport`);
};

try {
  // ---------------- Desktop storefront
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, acceptDownloads: true });
  const page = await ctx.newPage();
  watch(page);
  let orderNo;

  await step('home page renders hero, ages, categories and products', async () => {
    await page.goto(app.base + '/');
    await page.waitForSelector('.hero .slide.active');
    assert.equal(await page.locator('.age').count(), 4);
    assert.ok(await page.locator('.cat').count() >= 8);
    assert.ok(await page.locator('.card').count() >= 10);
    assert.match(await page.title(), /Sova Mart/);
    await snap(page, 'desktop-home');
  });

  await step('hero slider next button changes slide', async () => {
    const first = await page.locator('.slide.active h2').textContent();
    await page.click('.hero-nav.next');
    await page.waitForTimeout(100);
    assert.notEqual(await page.locator('.slide.active h2').textContent(), first);
  });

  await step('mega menu category link opens filtered listing', async () => {
    await page.hover('.navitem.has-mega >> nth=0');
    await page.click('.mega a[href="/collections/soft-toys"]');
    await page.waitForSelector('.listing h1:has-text("Soft Toys")');
    assert.equal(await page.locator('.grid .card').count(), 3);
  });

  await step('filters, refined-by chips and sorting work', async () => {
    await page.goto(app.base + '/collections/all');
    await page.waitForSelector('.listing .grid .card');
    await page.locator('.sidebar input[name="brand"][value="tiny-wheels-co"]').check();
    await page.waitForURL(/brand=tiny-wheels-co/);
    await page.waitForSelector('.refined .chip');
    assert.equal(await page.locator('.grid .card').count(), 3);
    await page.selectOption('#sort', 'price_asc');
    await page.waitForURL(/sort=price_asc/);
    await page.waitForSelector('.grid .card');
    const prices = await page.$$eval('.grid .card .price-row b', (els) => els.map((e) => Number(e.textContent.replace(/[^\d]/g, ''))));
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    await page.locator('.refined [data-clear]').click();
    await page.waitForURL((u) => !u.search.includes('brand='));
    await snap(page, 'desktop-listing');
  });

  await step('predictive search shows suggestions and full results', async () => {
    await page.click('.header-actions [data-open="search"]');
    await page.fill('.drawer-search input[name=q]', 'unicorn');
    await page.waitForSelector('.suggest-list li');
    await page.press('.drawer-search input[name=q]', 'Enter');
    await page.waitForSelector('.listing h1:has-text("unicorn")');
    assert.equal(await page.locator('.grid .card').count(), 1);
  });

  await step('product page: gallery, qty, subtotal, tabs, add to cart', async () => {
    await page.goto(app.base + '/products/little-chef-kitchen-set');
    await page.waitForSelector('.info h1');
    await page.click('[data-step="1"]');
    assert.equal(await page.inputValue('#qty'), '2');
    assert.match(await page.textContent('#subtotal'), /4,798/);
    await page.click('[data-tab="ship"]');
    await page.waitForSelector('#tab-ship h3');
    await snap(page, 'desktop-product');
    await page.click('#add');
    await page.waitForSelector('.drawer-right .cart-line');
    assert.equal(await page.textContent('#cart-count'), '2');
  });

  await step('sold-out product shows back-in-stock form', async () => {
    await page.goto(app.base + '/products/monster-truck-glow-edition');
    await page.fill('#notify input[name=email]', 'notify@example.com');
    await page.click('#notify button.btn');
    await page.waitForSelector('#notify .ok');
  });

  await step('wishlist toggles and persists', async () => {
    await page.goto(app.base + '/collections/all');
    await page.waitForSelector('.card .wish');
    await page.locator('.card .wish').first().click();
    await page.goto(app.base + '/wishlist');
    await page.waitForSelector('.grid .card');
    assert.equal(await page.locator('.grid .card').count(), 1);
  });

  await step('cart page applies coupon and updates quantity', async () => {
    await page.goto(app.base + '/cart');
    await page.waitForSelector('.cart-table');
    await page.fill('#coupon', 'welcome10');
    await page.click('#coupon-form button');
    await page.waitForSelector('.coupon .ok');
    assert.match(await page.textContent('.totals'), /WELCOME10/);
    await page.click('.cart-table [data-q="-1"]');
    await page.waitForFunction(() => document.querySelector('.cart-table .small-qty span')?.textContent === '1');
  });

  await step('checkout validates and places a COD order', async () => {
    await page.goto(app.base + '/checkout');
    await page.waitForSelector('#checkout-form');
    await page.fill('[name=name]', 'Puja Sarkar');
    await page.fill('[name=phone]', '12345');
    await page.fill('[name=email]', 'puja@example.com');
    await page.fill('[name=line1]', 'Ward 7, College Para');
    await page.fill('[name=pincode]', '735210');
    await page.click('#place');
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.querySelector('[name=phone]').validationMessage.length > 0), true, 'invalid phone is flagged on the field');
    await page.fill('[name=phone]', '9832012345');
    await page.click('#place');
    await page.waitForSelector('.success h1');
    orderNo = (await page.textContent('.order-meta b')).trim();
    assert.match(orderNo, /^SM\d+/);
    assert.equal(await page.textContent('#cart-count'), '0');
    await snap(page, 'desktop-order-success');
  });

  await step('invoice PDF downloads from the order page', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('a[href*="invoice.pdf"]')]);
    const file = await dl.path();
    assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
  });

  await step('track order page finds the order by number + phone', async () => {
    const p2 = await ctx.newPage();
    watch(p2);
    await p2.goto(app.base + '/track');
    await p2.evaluate(() => sessionStorage.clear());
    await p2.fill('[name=orderNo]', orderNo);
    await p2.fill('[name=phone]', '9832012345');
    await p2.click('#track-form button');
    await p2.waitForSelector('.steps');
    await p2.close();
  });

  await step('customer registers, sees account, signs out', async () => {
    await page.goto(app.base + '/account');
    await page.fill('#register-form [name=name]', 'Puja Sarkar');
    await page.fill('#register-form [name=email]', 'puja@example.com');
    await page.fill('#register-form [name=password]', 'pujapass1');
    await page.click('#register-form button');
    await page.waitForSelector('.account-head h1');
    assert.match(await page.textContent('.account-head h1'), /Puja/);
    await page.click('#logout');
    await page.waitForSelector('.hero');
  });

  await step('contact form and static policy page', async () => {
    await page.goto(app.base + '/contact');
    await page.fill('#contact-form [name=name]', 'Ravi');
    await page.fill('#contact-form [name=email]', 'ravi@example.com');
    await page.fill('#contact-form [name=message]', 'Do you deliver to Mal Bazar?');
    await page.click('#contact-form button');
    await page.waitForSelector('#contact-form .ok');
    await page.goto(app.base + '/pages/returns-refunds');
    await page.waitForSelector('.prose h1:has-text("Returns")');
  });

  await step('unknown routes show a friendly 404', async () => {
    await page.goto(app.base + '/products/no-such-toy');
    await page.waitForSelector('.empty h1:has-text("Not found")');
  });

  // ---------------- Admin
  const admin = await ctx.newPage();
  watch(admin);
  await step('admin login and dashboard', async () => {
    await admin.goto(app.base + '/admin');
    await admin.fill('#login [name=email]', ADMIN.email);
    await admin.fill('#login [name=password]', ADMIN.password);
    await admin.click('#login button');
    await admin.waitForSelector('.kpis .kpi');
    assert.ok(await admin.locator('.chart rect').count() === 14);
    await snap(admin, 'admin-dashboard');
  });

  await step('admin order: status update and payment', async () => {
    await admin.goto(app.base + '/admin#/orders');
    await admin.waitForSelector(`a:has-text("${orderNo}")`);
    await admin.click(`a:has-text("${orderNo}")`);
    await admin.waitForSelector('#status-form');
    await admin.selectOption('#status-form [name=status]', 'confirmed');
    await admin.fill('#status-form [name=note]', 'Called customer');
    await admin.click('#status-form button');
    await admin.waitForSelector('.timeline li:has-text("Called customer")');
    await admin.selectOption('#pay-form select', 'paid');
    await admin.click('#pay-form button');
    await admin.waitForSelector('.timeline li:has-text("payment:paid")');
    await snap(admin, 'admin-order');
  });

  await step('admin product edit with image upload', async () => {
    await admin.goto(app.base + '/admin#/products');
    await admin.waitForSelector('table tbody tr');
    await admin.fill('#filters [name=q]', 'kitchen');
    await admin.press('#filters [name=q]', 'Enter');
    await admin.waitForURL(/q=kitchen/);
    await admin.click('table tbody tr a');
    await admin.waitForSelector('#product-form');
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4ad0000000049454e44ae426082', 'hex');
    await admin.setInputFiles('#img-upload', { name: 'photo.png', mimeType: 'image/png', buffer: png });
    await admin.waitForFunction(() => document.querySelectorAll('#images figure').length === 2);
    await admin.fill('[name=price]', '2199');
    await admin.click('#product-form button[type=submit]');
    await admin.waitForSelector('.toast-success');
    const r = await (await fetch(app.base + '/api/products/little-chef-kitchen-set')).json();
    assert.equal(r.price, 219900);
    assert.equal(r.images.length, 2);
    await snap(admin, 'admin-product');
  });

  await step('admin creates a product from scratch', async () => {
    await admin.goto(app.base + '/admin#/products/new');
    await admin.waitForSelector('#product-form');
    await admin.fill('[name=title]', 'Wooden Train Set');
    await admin.fill('[name=mrp]', '1499');
    await admin.fill('[name=price]', '1199');
    await admin.fill('[name=stock]', '8');
    await admin.selectOption('[name=category_id]', { label: 'Pretend Play' });
    await admin.locator('[name=ages]').first().check();
    await admin.click('#product-form button[type=submit]');
    await admin.waitForURL(/#\/products\/\d+$/);
    const r = await (await fetch(app.base + '/api/products/wooden-train-set')).json();
    assert.equal(r.category_slug, 'pretend-play');
  });

  await step('admin category CRUD via modal', async () => {
    await admin.goto(app.base + '/admin#/categories');
    await admin.click('[data-add]');
    await admin.fill('dialog [name=name]', 'Board Games');
    await admin.click('dialog button[type=submit]');
    await admin.waitForSelector('td:has-text("Board Games")');
  });

  await step('admin pricing preview and coupon creation', async () => {
    await admin.goto(app.base + '/admin#/pricing');
    await admin.fill('#bulk [name=percent]', '-5');
    await admin.click('#bulk button[value=preview]');
    await admin.waitForSelector('#preview table');
    await admin.click('#coupons [data-add]');
    await admin.fill('dialog [name=code]', 'PUJA15');
    await admin.fill('dialog [name=value]', '15');
    await admin.click('dialog button[type=submit]');
    await admin.waitForSelector('td:has-text("PUJA15")');
  });

  await step('admin reports render and export PDF', async () => {
    await admin.goto(app.base + '/admin#/reports');
    await admin.waitForSelector('.kpis');
    const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-download*="sales.pdf"]')]);
    assert.match(dl.suggestedFilename(), /^sales-.*\.pdf$/);
    await snap(admin, 'admin-reports');
  });

  await step('admin content, messages and settings', async () => {
    await admin.goto(app.base + '/admin#/content?tab=pages');
    await admin.waitForSelector('td:has-text("Shipping Policy")');
    await admin.goto(app.base + '/admin#/messages');
    await admin.waitForSelector('td:has-text("Mal Bazar")');
    await admin.goto(app.base + '/admin#/settings');
    await admin.fill('[name=announcement]', 'Puja special: free gift wrap on all orders');
    await admin.click('#settings > button');
    await admin.waitForSelector('.toast-success');
    await page.goto(app.base + '/');
    await page.waitForSelector('.marquee:has-text("Puja special")');
  });

  await step('admin backup download', async () => {
    await admin.goto(app.base + '/admin#/backup');
    const [dl] = await Promise.all([admin.waitForEvent('download'), admin.click('[data-download="/api/admin/backup"]')]);
    const data = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.equal(data.app, 'sova-mart');
  });

  await step('staff user cannot see admin-only sections', async () => {
    await fetch(app.base + '/api/health');
    const c = app.client();
    await c.login();
    await c.post('/api/admin/users', { name: 'Shop Staff', email: 'staff@example.com', password: 'staffpass1', role: 'staff' });
    const sctx = await browser.newContext();
    const sp = await sctx.newPage();
    watch(sp);
    await sp.goto(app.base + '/admin');
    await sp.fill('#login [name=email]', 'staff@example.com');
    await sp.fill('#login [name=password]', 'staffpass1');
    await sp.click('#login button');
    await sp.waitForSelector('.side nav');
    const links = await sp.$$eval('.side nav a', (as) => as.map((a) => a.textContent));
    assert.ok(!links.some((t) => /Settings|Backup|Users|Pricing/.test(t)), links.join(','));
    await sp.goto(app.base + '/admin#/settings');
    await sp.waitForSelector('.empty:has-text("does not have access")');
    await sctx.close();
  });

  // ---------------- Mobile
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: require('playwright').devices['iPhone 13'].userAgent });
  const m = await mctx.newPage();
  watch(m);
  await step('mobile home: bottom nav, no horizontal scroll', async () => {
    await m.goto(app.base + '/');
    await m.waitForSelector('.hero');
    assert.ok(await m.locator('.bottomnav').isVisible());
    assert.ok(!(await m.locator('.mainnav').isVisible()));
    await noHorizontalScroll(m);
    await snap(m, 'mobile-home');
  });
  await step('mobile menu drawer and filters drawer', async () => {
    await m.click('.bottomnav [data-open="menu"]');
    await m.waitForSelector('.drawer-left .mobile-menu');
    await m.click('.drawer-left a[href="/collections/learn-with-fun"]');
    await m.waitForSelector('.listing h1:has-text("Learn With Fun")');
    await noHorizontalScroll(m);
    await m.click('#open-filters');
    await m.waitForSelector('.drawer-left .filters');
    await m.locator('.drawer-left input[name="avail"]').check();
    await m.waitForURL(/avail=1/);
    assert.ok(await m.locator('.drawer-left').isVisible(), 'filter drawer stays open while filtering');
    await snap(m, 'mobile-listing');
  });
  await step('mobile product, cart and checkout fit the screen', async () => {
    await m.goto(app.base + '/products/rainbow-unicorn-soft-toy');
    await m.waitForSelector('#add');
    await noHorizontalScroll(m);
    await snap(m, 'mobile-product');
    await m.click('#add');
    await m.waitForSelector('.drawer-right .cart-line');
    await m.goto(app.base + '/cart');
    await m.waitForSelector('.cart-table');
    await noHorizontalScroll(m);
    await m.goto(app.base + '/checkout');
    await m.waitForSelector('#checkout-form');
    await noHorizontalScroll(m);
    await snap(m, 'mobile-checkout');
  });
  await step('mobile admin is usable', async () => {
    await m.goto(app.base + '/admin');
    await m.fill('#login [name=email]', ADMIN.email);
    await m.fill('#login [name=password]', ADMIN.password);
    await m.click('#login button');
    await m.waitForSelector('.kpis');
    await m.click('#menu-btn');
    await m.waitForSelector('.side.open');
    await snap(m, 'mobile-admin');
  });
} finally {
  await browser.close();
  await app.close();
}

for (const r of results) console.log(r.join('  '));
if (notes.length) console.log('\nExpected HTTP responses logged by the browser (not JavaScript errors):\n' + notes.join('\n'));
if (errors.length) console.log('\nBrowser errors:\n' + errors.join('\n'));
const failed = results.filter((r) => r[0] === 'FAIL').length;
console.log(`\n${results.length - failed}/${results.length} UI checks passed, ${errors.length} JavaScript/console errors`);
process.exit(failed || errors.length ? 1 : 0);
