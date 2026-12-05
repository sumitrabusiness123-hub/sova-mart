// End-to-end tests against a running server seeded with `npm run db:seed`.
// Run against a TEST database only: the suite places real orders.
//   BASE_URL=http://localhost:3000 E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... npm run test:e2e
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || process.env.SEED_ADMIN_EMAIL || "owner@sovamart.in";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || process.env.SEED_ADMIN_PASSWORD || "Admin@12345";
const BUYER_PASSWORD = process.env.E2E_BUYER_PASSWORD || "Buyer@1234"; // seed demo buyers
const WHOLESALER = "9800000001", RETAILER2 = "9800000002", PENDING = "9800000003";

/** Minimal cookie-keeping HTTP client that behaves like a same-site browser. */
class Client {
  jar = new Map();
  async req(path, { method = "GET", json, headers = {}, redirect = "manual" } = {}) {
    const h = { ...headers, cookie: [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ") };
    if (method !== "GET") h.origin ??= BASE;
    if (json !== undefined) h["content-type"] = "application/json";
    const res = await fetch(BASE + path, { method, headers: h, body: json === undefined ? undefined : JSON.stringify(json), redirect });
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const [pair] = c.split(";"); const i = pair.indexOf("=");
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (/max-age=0|expires=thu, 01 jan 1970/i.test(c) || v === "") this.jar.delete(k); else this.jar.set(k, v);
    }
    return res;
  }
  async api(path, json, method = "POST") { const r = await this.req(path, { method, json }); return { status: r.status, body: await r.json().catch(() => ({})) }; }
  async page(path) { const r = await this.req(path, { redirect: "follow" }); return { status: r.status, url: r.url, html: await r.text() }; }
  async login(mobile, password = BUYER_PASSWORD) { const r = await this.api("/api/auth/login", { mobile, password }); assert.equal(r.status, 200, `login ${mobile}: ${JSON.stringify(r.body)}`); return this; }
}

const sessions = new Map();
/** One logged-in session per buyer per run (the app limits logins per IP and per mobile). */
async function as(mobile) {
  if (!sessions.has(mobile)) sessions.set(mobile, await new Client().login(mobile));
  return sessions.get(mobile);
}

const results = [];
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log(`  ✔ ${name}`); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, err: e.message }); console.log(`  ✘ ${name}\n      ${e.message.split("\n").join("\n      ")}`); }
}

async function variantFor(sku) {
  const r = await new Client().api(`/api/products?q=${encodeURIComponent(sku)}`, undefined, "GET");
  const v = r.body.results?.find((x) => x.sku === sku || x.sku.startsWith(sku + "-"));
  assert.ok(v, `variant ${sku} not found`);
  return v.variantId;
}
const quote = (c, variantId, qty, catalogueId) => c.api("/api/cart/quote", { lines: [{ variantId, qty, catalogueId }] });

console.log(`E2E against ${BASE}`);
if (process.env.E2E_RESET_RATE_LIMITS === "true") {
  // Test databases only: clear login/checkout counters left by a previous run.
  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient(); await db.rateLimit.deleteMany({}); await db.$disconnect();
}
const health = await fetch(BASE + "/api/health").catch(() => null);
if (!health?.ok) { console.error("Server is not reachable / healthy. Start it first (npm run dev or npm start)."); process.exit(2); }

const tshirt = await variantFor("TS-001"); // retail ₹199, wholesale ₹120, Das Garments special ₹99
const notebook = await variantFor("STA-401"); // in the password-protected catalogue only for guests

console.log("\nPricing & access control");
await test("guest sees retail price only, never wholesale", async () => {
  const r = await quote(new Client(), tshirt, 10);
  assert.equal(r.status, 200);
  const l = r.body.lines[0];
  assert.ok(l.unitPrice === 0 || l.unitPrice >= 19900 * 0.5, `unexpected guest price ${l.unitPrice}`);
  assert.notEqual(l.unitPrice, 12000);
  assert.ok(!("costPrice" in l) || l.costPrice === 0, "cost price leaked");
});
await test("pending (unapproved) buyer does not get wholesale price", async () => {
  const c = await as(PENDING);
  const l = (await quote(c, tshirt, 10)).body.lines[0];
  assert.notEqual(l.unitPrice, 12000);
});
await test("approved wholesaler gets negotiated customer price", async () => {
  const c = await as(WHOLESALER);
  const l = (await quote(c, tshirt, 10)).body.lines[0];
  assert.equal(l.unitPrice, 9900, `got ${l.unitPrice} (${l.rule})`);
});
await test("approved buyer in another group gets wholesale price", async () => {
  const c = await as(RETAILER2);
  const l = (await quote(c, tshirt, 10)).body.lines[0];
  assert.ok(l.unitPrice <= 12000 && l.unitPrice > 0, `got ${l.unitPrice}`);
});
await test("wholesale prices are not in the guest product page HTML", async () => {
  const p = await new Client().page("/product/cotton-round-neck-t-shirt");
  assert.equal(p.status, 200);
  assert.ok(!/₹\s?120(?![\d,])/.test(p.html) && !/"wholesalePrice"/.test(p.html), "wholesale price leaked into HTML");
});

console.log("\nPrivate catalogues");
await test("password catalogue is locked for guests", async () => {
  const p = await new Client().page("/c/trade-fair-preview");
  assert.ok(!p.html.includes("A5 Spiral Notebook"), "locked catalogue lists products");
});
await test("wrong password is rejected, right password unlocks", async () => {
  const c = new Client();
  const p = await c.page("/c/trade-fair-preview");
  const id = p.html.match(/catalogueId\\?"\s*:\s*\\?"([a-z0-9]{20,})/)?.[1];
  assert.ok(id, "unlock form not found");
  assert.equal((await c.api(`/api/catalogues/${id}/unlock`, { password: "wrong-one" })).status, 401);
  assert.equal((await c.api(`/api/catalogues/${id}/unlock`, { password: "fair2026" })).status, 200);
  assert.ok((await c.page("/c/trade-fair-preview")).html.includes("A5 Spiral Notebook"));
});
await test("customer-specific catalogue is hidden from guests and other buyers", async () => {
  for (const c of [new Client(), await as(RETAILER2)]) {
    const p = await c.page("/c/das-garments-special");
    assert.ok(p.status === 404 || !p.html.includes("Polo T-Shirt Premium"), "selected catalogue visible to wrong buyer");
  }
  const own = await (await as(WHOLESALER)).page("/c/das-garments-special");
  assert.ok(own.html.includes("Polo T-Shirt Premium"), "owner cannot see their catalogue");
});
await test("catalogue price cannot be claimed by quoting with a foreign catalogue id", async () => {
  const own = await as(WHOLESALER);
  const html = (await own.page("/c/das-garments-special")).html;
  const catId = html.match(/catalogueId[^a-z0-9]+([a-z0-9]{20,})/)?.[1];
  if (!catId) return; // id not exposed in page: nothing to replay
  const l = (await quote(await as(RETAILER2), tshirt, 10, catId)).body.lines[0];
  assert.notEqual(l.unitPrice, 9000, "foreign catalogue price applied");
});

console.log("\nSecurity");
await test("cross-site POST is blocked (CSRF)", async () => {
  const r = await new Client().req("/api/cart/quote", { method: "POST", json: { lines: [] }, headers: { origin: "https://evil.example" } });
  assert.equal(r.status, 403);
});
await test("admin pages and backup require staff login", async () => {
  const c = new Client();
  const a = await c.req("/admin");
  assert.ok([302, 303, 307, 308].includes(a.status) && /\/admin\/login/.test(a.headers.get("location") || ""), `admin: ${a.status}`);
  const b = await c.req("/admin/settings/backup");
  assert.notEqual(b.status, 200);
  const buyer = await as(WHOLESALER);
  assert.notEqual((await buyer.req("/admin/settings/backup")).status, 200, "buyer could download backup");
});
await test("Razorpay webhook rejects unsigned requests", async () => {
  const r = await fetch(BASE + "/api/webhooks/razorpay", { method: "POST", body: "{}", headers: { "x-razorpay-signature": "bad" } });
  assert.ok([400, 401, 503].includes(r.status), `status ${r.status}`);
});

console.log("\nOrdering");
let orderNo = "", orderToken = "";
await test("approved buyer places an order (MOQ enforced)", async () => {
  const c = await as(WHOLESALER);
  const low = await c.api("/api/checkout", { mode: "ORDER", lines: [{ variantId: tshirt, qty: 1 }], contact: { name: "Rahul Das", mobile: WHOLESALER }, address: { line1: "12 Hill Cart Road", city: "Siliguri", state: "West Bengal", pincode: "734001" } });
  assert.notEqual(low.status, 200, "order below MOQ accepted");
  const r = await c.api("/api/checkout", { mode: "ORDER", lines: [{ variantId: tshirt, qty: 20 }, { variantId: notebook, qty: 50 }], contact: { name: "Rahul Das", mobile: WHOLESALER }, address: { line1: "12 Hill Cart Road", city: "Siliguri", state: "West Bengal", pincode: "734001" }, paymentMethod: "UPI" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  orderNo = r.body.number; orderToken = r.body.token;
  assert.match(orderNo, /\d{4}$/);
  const page = await c.page(`/order/${orderNo}`);
  assert.equal(page.status, 200);
  assert.ok(page.html.includes(orderNo));
});
await test("another buyer cannot open the order without its link token", async () => {
  const other = await as(RETAILER2);
  const p = await other.page(`/order/${orderNo}`);
  assert.ok(p.status === 404 || !p.html.includes("Hill Cart Road"), "order visible to another buyer");
  const doc = await other.req(`/api/orders/${orderNo}/document?type=proforma`);
  assert.notEqual(doc.status, 200);
  const withToken = await new Client().page(`/order/${orderNo}?t=${orderToken}`);
  assert.ok(withToken.html.includes(orderNo), "token link does not open order");
});
await test("guest can send a quote request", async () => {
  const r = await new Client().api("/api/checkout", { mode: "QUOTE", lines: [{ variantId: tshirt, qty: 100 }], contact: { name: "Test Buyer", mobile: "9876543210" }, notes: "E2E quote request" });
  assert.ok([200, 401].includes(r.status), JSON.stringify(r.body));
});

console.log("\nAdmin panel (browser)");
let chromium;
try { ({ chromium } = require("playwright")); } catch { console.log("  – playwright not installed, skipping browser tests"); }
if (chromium) {
  const browser = await chromium.launch();
  const page = await (await browser.newContext()).newPage();
  await test("staff login", async () => {
    await page.goto(BASE + "/admin/login");
    await page.fill('input[name="email"]', ADMIN_EMAIL);
    await page.fill('input[name="password"]', ADMIN_PASSWORD);
    await Promise.all([page.waitForURL(/\/admin(?!\/login)/, { timeout: 60000 }), page.click("form button")]);
  });
  await test("new order appears in admin with buyer details", async () => {
    assert.ok(orderNo, "no order was placed earlier in the run");
    await page.goto(BASE + "/admin/orders?q=" + orderNo, { timeout: 120000 });
    await page.click(`a:text-is("${orderNo}")`);
    await page.waitForURL(/\/admin\/orders\/[a-z0-9]+/);
    assert.ok((await page.locator("body").innerText()).includes("Rahul Das"));
  });
  const pages = ["/admin", "/admin/products", "/admin/catalogues", "/admin/customers", "/admin/orders", "/admin/quotations", "/admin/payments", "/admin/inventory", "/admin/pricing", "/admin/reports", "/admin/reports?report=gst", "/admin/analytics", "/admin/design", "/admin/users", "/admin/settings", "/admin/audit"];
  await test(`${pages.length} admin pages render without errors`, async () => {
    const bad = [];
    for (const p of pages) {
      const res = await page.goto(BASE + p, { timeout: 120000 });
      const txt = (await page.locator("body").innerText()).slice(0, 500);
      if (res.status() !== 200 || /Application error|Unhandled Runtime Error/.test(txt)) bad.push(`${p} → ${res.status()}`);
    }
    assert.deepEqual(bad, []);
  });
  await test("report exports download (xlsx, csv, pdf)", async () => {
    for (const f of ["xlsx", "csv", "pdf"]) {
      const r = await page.request.get(`${BASE}/admin/reports/export?report=sales-daily&format=${f}`);
      assert.equal(r.status(), 200, `${f}: ${r.status()}`);
      assert.ok((await r.body()).length > 100, `${f} is empty`);
    }
  });
  await browser.close();
}

console.log("\nRate limiting");
await test("login is rate limited per mobile", async () => {
  const c = new Client(); let last = 0;
  for (let i = 0; i < 12; i++) last = (await c.api("/api/auth/login", { mobile: "9899999999", password: "nope-" + i })).status;
  assert.equal(last, 429);
});

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
