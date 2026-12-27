/*
 * GSR Fireworks end-to-end test (Playwright).
 *   BASE_URL=http://127.0.0.1:8080 ADMIN_USER=gsradmin ADMIN_PASS=... node tools/e2e-test.js
 * Run against a fresh, throw-away database (php app/cli.php install): it creates test content
 * and expects none from earlier runs. Never run it against the live website.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8080';
const USER = process.env.ADMIN_USER;
const PASS = process.env.ADMIN_PASS;
const SHOTS = process.env.SHOTS_DIR || '';
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓ ' + msg); else { failures++; console.log('  ✗ ' + msg); } };

function makeTestJpeg(file, w, h, hue) {
  // Tiny valid JPEG via an SVG rendered in the browser is overkill; use a canvas page instead.
  return { file, w, h, hue };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => consoleErrors.push(e.message));

  // Make test images with a canvas.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gsr-e2e-'));
  const imgPage = await browser.newPage();
  async function makeImage(name, w, h, label, colors) {
    const data = await imgPage.evaluate(({ w, h, label, colors }) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 400; i++) { const a = Math.random() * 6.28, r = Math.random() * h * .35; x.fillStyle = 'rgba(255,220,120,.7)'; x.beginPath(); x.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 3, 0, 6.28); x.fill(); }
      x.globalCompositeOperation = 'source-over';
      x.fillStyle = '#fff'; x.font = `bold ${Math.round(h / 10)}px sans-serif`; x.textAlign = 'center'; x.fillText(label, w / 2, h - h / 8);
      return c.toDataURL('image/jpeg', .85).split(',')[1];
    }, { w, h, label, colors });
    const f = path.join(tmp, name); fs.writeFileSync(f, Buffer.from(data, 'base64')); return f;
  }
  const imgProduct = await makeImage('test-product.jpg', 1200, 1200, 'TEST PRODUCT', ['#3b0a45', '#0b1130']);
  const imgExtra = await makeImage('test-extra.jpg', 900, 900, 'EXTRA', ['#0b3045', '#0b1130']);
  const imgBanner = await makeImage('test-banner.jpg', 2000, 1100, 'TEST BANNER', ['#1a0b30', '#30150b']);
  const imgGallery = await makeImage('Kali Puja night.jpg', 1200, 800, 'GALLERY', ['#30200b', '#0b1130']);
  const fakeImg = path.join(tmp, 'evil.jpg'); fs.writeFileSync(fakeImg, '<?php echo "pwned"; ?>');

  console.log('Public pages');
  for (const p of ['/', '/about', '/products', '/categories', '/gallery', '/festivals', '/safety', '/legal', '/contact', '/faq', '/privacy-policy', '/terms']) {
    const r = await page.goto(BASE + p);
    ok(r.status() === 200, `${p} returns 200`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    ok(overflow <= 0, `${p} has no horizontal scroll at desktop width`);
  }
  const home = await page.goto(BASE + '/');
  ok((await page.locator('h1').innerText()).includes('LIGHT UP YOUR CELEBRATIONS'), 'Hero headline present');
  const heroSrc = await page.locator('video[data-hero-video] source').getAttribute('src');
  ok(/^\/assets\/video\/hero-[1-4]\.mp4/.test(heroSrc || ''), 'Hero background video present');
  const vid = await page.request.get(BASE + heroSrc);
  ok(vid.status() === 200 && vid.headers()['content-type'].includes('video/mp4'), 'Hero video file served');
  ok(await page.locator('a.wa-float[href^="https://wa.me/919332500230"]').count() === 1, 'Floating WhatsApp button links to 919332500230');
  ok(await page.locator('a[href="/products"]', { hasText: 'Explore Products' }).count() === 1, 'Explore Products button');
  ok(await page.locator('script[type="application/ld+json"]').count() >= 1, 'Structured data present');
  const csp = home.headers()['content-security-policy'] || '';
  ok(csp.includes("default-src 'self'") && csp.includes("frame-ancestors 'none'"), 'Content-Security-Policy header set');

  console.log('Enquiry form validation');
  await page.goto(BASE + '/contact');
  await page.click('#enquiry-form button[type="submit"]');
  ok(await page.locator('.field-error').count() >= 4, 'Client-side validation shows errors for empty form');

  console.log('Admin login');
  await page.goto(BASE + '/admin/login');
  await page.fill('input[name="username"]', USER);
  await page.fill('input[name="password"]', 'wrong-password-123');
  await page.click('button[type="submit"]');
  ok(await page.locator('.flash-error').count() === 1, 'Wrong password rejected');
  await page.fill('input[name="username"]', USER);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard');
  ok(true, 'Signed in and redirected to dashboard');
  ok(await page.locator('.stat').count() >= 5, 'Dashboard stats shown');

  console.log('Category photo');
  await page.goto(BASE + '/admin/categories');
  await page.click('a:has-text("Edit") >> nth=0');
  await page.setInputFiles('input[name="image"]', imgGallery);
  await page.click('button:has-text("Save")');
  ok(await page.locator('.flash-success').count() === 1, 'Category saved with photo');

  console.log('Products');
  await page.goto(BASE + '/admin/products/new');
  await page.fill('input[name="name"]', 'E2E Test Sparkler 30cm');
  await page.fill('input[name="short_description"]', 'Golden sparkles for family celebrations.');
  await page.fill('textarea[name="description"]', 'A test description.\n\n- Burns for about 60 seconds\n- Light at arm\'s length');
  await page.fill('input[name="pack_size"]', '10 pieces');
  await page.selectOption('select[name="category_id"]', { label: 'Sparklers' });
  await page.fill('input[name="price"]', '120');
  await page.fill('input[name="price_unit"]', 'box');
  await page.check('input[name="is_featured"]');
  await page.check('input[name="is_green"]');
  await page.setInputFiles('input[name="image"]', imgProduct);
  await page.setInputFiles('input[name="gallery_images[]"]', [imgExtra]);
  await page.click('button:has-text("Save product")');
  ok(await page.locator('.flash-success').count() === 1, 'Product created');
  const editUrl = page.url();
  ok(/\/admin\/products\/\d+$/.test(editUrl), 'Redirected to product edit page');
  ok(await page.locator('.img-tile').count() === 1, 'Extra photo stored');

  // Fake image must be rejected
  await page.setInputFiles('input[name="image"]', fakeImg);
  await page.click('button:has-text("Save product")');
  ok(await page.locator('.err').filter({ hasText: /Only JPG|not a valid image/ }).count() === 1, 'Non-image upload rejected');

  await page.goto(BASE + '/product/e2e-test-sparkler-30cm');
  ok((await page.locator('h1').innerText()).includes('E2E Test Sparkler'), 'Product page visible');
  ok(await page.locator('.pd-price').count() === 0, 'Price hidden while global "show prices" is off');
  ok(await page.locator('.tag-green').count() === 1, 'Green badge visible');
  const imgSrc = await page.locator('.pd-main img').getAttribute('src');
  ok(/^\/uploads\/products\/\d{4}\/\d{2}\/[a-f0-9]{20}\.webp$/.test(imgSrc), 'Photo converted to WebP with random name');
  const imgResp = await page.request.get(BASE + imgSrc);
  ok(imgResp.status() === 200 && imgResp.headers()['content-type'].includes('webp'), 'Uploaded photo served');

  // Turn on prices and check
  await page.goto(BASE + '/admin/content/catalogue');
  await page.check('input[name="show_prices"]');
  await page.click('button:has-text("Save")');
  await page.goto(BASE + '/admin/products/' + editUrl.split('/').pop());
  await page.check('input[name="show_price"]');
  await page.click('button:has-text("Save product")');
  await page.goto(BASE + '/product/e2e-test-sparkler-30cm');
  ok((await page.locator('.pd-price').innerText()).includes('₹120'), 'Price shown when both switches are on');
  await page.goto(BASE + '/');
  ok(await page.locator('.product-card', { hasText: 'E2E Test Sparkler' }).count() === 1, 'Featured product on homepage');

  console.log('Banner, gallery, content');
  await page.goto(BASE + '/admin/banners/new');
  await page.setInputFiles('input[name="image"]', imgBanner);
  await page.fill('input[name="title"]', 'Diwali enquiries open');
  await page.fill('input[name="button_text"]', 'See products');
  await page.fill('input[name="button_link"]', '/products');
  await page.click('button:has-text("Save")');
  ok(await page.locator('.flash-success').count() === 1, 'Banner created');
  await page.goto(BASE + '/admin/gallery');
  await page.setInputFiles('input[name="images[]"]', [imgGallery]);
  await page.fill('input[name="album"]', 'Celebrations');
  await page.click('button:has-text("Upload")');
  ok((await page.locator('.flash-success').innerText()).includes('1 photo'), 'Gallery photo uploaded');
  ok(await page.locator('input[value="Kali Puja night"]').count() === 1, 'File name used as caption');
  await page.goto(BASE + '/admin/content/general');
  await page.check('input[name="announcement_enabled"]');
  await page.fill('input[name="announcement_text"]', 'Test announcement: open for enquiries');
  await page.click('button:has-text("Save")');
  await page.goto(BASE + '/admin/content/social');
  await page.fill('input[name="social_facebook"]', 'javascript:alert(1)');
  await page.click('button:has-text("Save")');
  ok(await page.locator('.err').count() === 1, 'Unsafe social link rejected');
  await page.goto(BASE + '/');
  ok(await page.locator('.announce', { hasText: 'Test announcement' }).count() === 1, 'Announcement bar shows');
  ok(await page.locator('.promo', { hasText: 'Diwali enquiries open' }).count() === 1, 'Banner highlight text shown under hero');
  // With the hero video switched off, the banner photo takes its place.
  await page.goto(BASE + '/admin/content/home');
  await page.selectOption('select[name="hero_video"]', 'off');
  await page.click('button:has-text("Save")');
  await page.waitForSelector('.flash-success');
  await page.goto(BASE + '/');
  ok(await page.locator('.hero-slide img').count() === 1 && await page.locator('video[data-hero-video]').count() === 0, 'Banner photo in hero when video is off');
  await page.goto(BASE + '/admin/content/home');
  await page.selectOption('select[name="hero_video"]', '3');
  await page.click('button:has-text("Save")');
  await page.waitForSelector('.flash-success');
  await page.goto(BASE + '/');
  ok(((await page.locator('video[data-hero-video] source').getAttribute('src')) || '').includes('hero-3.mp4'), 'Admin can pick one hero video');
  await page.goto(BASE + '/gallery');
  ok(await page.locator('.gallery-item').count() >= 2, 'Gallery shows uploaded and product photos');

  console.log('Public enquiry (separate visitor)');
  const visitor = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const vp = await visitor.newPage();
  vp.on('pageerror', e => consoleErrors.push(e.message));
  await vp.goto(BASE + '/product/e2e-test-sparkler-30cm');
  await vp.waitForTimeout(3200); // the form rejects submissions faster than 3 seconds (bot trap)
  await vp.fill('#f-name', 'Test Customer');
  await vp.fill('#f-mobile', '9876543210');
  await vp.fill('#f-message', 'Please share details about this product for Kali Puja.');
  await vp.check('input[name="consent"]');
  await vp.click('#enquiry-form button[type="submit"]');
  await vp.waitForURL('**/thank-you');
  ok((await vp.locator('h1').innerText()).includes('Thank you'), 'Enquiry submitted, thank-you page shown');
  const overflowMobile = await vp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(overflowMobile <= 0, 'No horizontal scroll on mobile');
  // Server-side validation (bypassing client checks)
  await vp.goto(BASE + '/contact');
  await vp.waitForTimeout(3200);
  await vp.evaluate(() => document.querySelector('#enquiry-form').setAttribute('novalidate', ''));
  await vp.evaluate(() => { const f = document.querySelector('#enquiry-form'); f.removeAttribute('data-enquiry'); });
  await vp.fill('#f-name', '<script>x</script>');
  await vp.fill('#f-mobile', '12345');
  await vp.fill('#f-subject', 'Hi');
  await vp.fill('#f-message', 'short');
  await Promise.all([
    vp.waitForNavigation(),
    vp.evaluate(() => HTMLFormElement.prototype.submit.call(document.querySelector('#enquiry-form'))),
  ]);
  await vp.waitForLoadState('load');
  ok(await vp.locator('.field-error').count() >= 4, 'Server rejects invalid enquiry');
  // Mobile menu
  await vp.goto(BASE + '/');
  await vp.click('.nav-toggle');
  ok(await vp.locator('#site-nav.is-open').count() === 1, 'Mobile menu opens');
  if (SHOTS) {
    await vp.click('.nav-toggle');
    await vp.screenshot({ path: SHOTS + '/mobile-home.png' });
  }
  await visitor.close();

  console.log('Enquiry management');
  await page.goto(BASE + '/admin/enquiries');
  ok(await page.locator('td', { hasText: 'Test Customer' }).count() === 1, 'Enquiry listed in admin');
  await page.click('a:has-text("Open") >> nth=0');
  ok(await page.locator('text=E2E Test Sparkler').count() >= 1, 'Enquiry linked to product');
  await page.selectOption('select[name="status"]', 'closed');
  await page.fill('textarea[name="admin_note"]', 'Called back.');
  await page.click('button:has-text("Save")');
  ok(await page.locator('.flash-success').count() === 1, 'Enquiry status updated');
  const csv = await page.request.get(BASE + '/admin/enquiries/export?status=closed');
  ok(csv.status() === 200 && (await csv.text()).includes('Test Customer'), 'CSV export works');
  const bk = await page.request.post(BASE + '/admin/backup', { form: { what: 'database' } });
  ok(bk.status() === 419, 'Backup refuses POST without CSRF token');

  console.log('Security');
  const anon = await browser.newContext();
  const ap = await anon.newPage();
  const r1 = await ap.goto(BASE + '/admin/products');
  ok(ap.url().endsWith('/admin/login'), 'Admin pages need login');
  const r2 = await ap.request.post(BASE + '/admin/products/1/delete', { maxRedirects: 0 });
  ok([303, 302].includes(r2.status()) && (r2.headers()['location'] || '').includes('/admin/login'), 'Admin POST without login redirected to login');
  const r3 = await ap.request.get(BASE + '/app/.env');
  ok(r3.status() === 403, 'app/.env is blocked');
  await anon.close();

  console.log('Cleanup');
  await page.goto(editUrl);
  page.once('dialog', d => d.accept());
  await page.click('button:has-text("Delete product")');
  await page.waitForURL('**/admin/products');
  ok(await page.locator('table td', { hasText: 'E2E Test Sparkler' }).count() === 0, 'Product deleted');
  const gone = await page.request.get(BASE + imgSrc);
  ok(gone.status() === 404, 'Deleted product photo removed from disk');

  await page.goto(BASE + '/admin/dashboard');
  page.once('dialog', d => d.accept());
  await page.click('button:has-text("Sign out")');
  await page.waitForURL('**/admin/login');
  ok(true, 'Signed out');

  ok(consoleErrors.length === 0, 'No JavaScript errors' + (consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
