# Testing

## Suites

| Suite | Command | What it covers |
|---|---|---|
| Type check | `npm run lint` | The whole code base (`tsc --noEmit`, strict mode) |
| Unit | `npm test` | The pricing engine, GST, money, IST dates, mobile normalisation, CSV injection guard, Markdown sanitising, password hashing, Razorpay signatures, RBAC defaults, financial year |
| End-to-end | `npm run test:e2e` | Storefront access control, private catalogues, CSRF, webhook signatures, checkout and order privacy, the admin panel in a real browser (Playwright), report exports, rate limiting |

### Running the end-to-end suite

The suite runs against a **running server with demo data**. It places real orders, so use a test database only.

1. Set up the database:

   ```bash
   npx prisma migrate deploy
   SEED_DEMO_DATA=true npm run db:seed
   ```

2. Start the server:

   ```bash
   npm run dev
   ```

3. Run the suite:

   ```bash
   E2E_RESET_RATE_LIMITS=true npm run test:e2e
   ```

These variables control the run:

| Variable | Purpose | Default |
|---|---|---|
| `BASE_URL` | Server to test | `http://localhost:3000` |
| `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` | Staff login | `SEED_ADMIN_*` |
| `E2E_BUYER_PASSWORD` | Demo buyers' password | `Buyer@1234`, from the demo seed |
| `E2E_RESET_RATE_LIMITS=true` | Clears rate-limit counters before the run, so back-to-back runs aren't locked out by the app's own login limits. Needs `DATABASE_URL`. **Test databases only.** | off |

## Latest results (5 Dec 2026, development server, demo seed)

### Type check

`tsc --noEmit` reports 0 errors.

### Unit tests (Vitest): 31 / 31 passed

- **`pricing.test.ts`**
  - Tier fallbacks, and tier-specific vs generic slabs.
  - Retail discount.
  - Rule precedence: customer, then group price, then group discount, then catalogue, then slab, then promotion.
  - Variant adjustments, and that the price never goes negative.
  - GST: exclusive and inclusive.
- **`utils.test.ts`**
  - Indian mobile normalisation.
  - IST date parsing and round-trip.
  - CSV quoting and formula-injection guard.
  - Paise parsing and formatting.
  - Markdown escapes `<script>` and `javascript:` links.
  - Password strength rules, hashing and verification.
- **`security.test.ts`**
  - Razorpay checkout and webhook HMAC: accepts good signatures, rejects tampered ones.
  - Default role permissions: sales reps can't manage users or see all customers; buyers have no permissions.
  - The financial year boundary on 1 April IST.

### End-to-end: 20 / 20 passed

**Pricing and access control**
- ✔ Guests see the retail price only, never wholesale. Cost price is never returned.
- ✔ A pending (unapproved) buyer does not get the wholesale price.
- ✔ An approved wholesaler gets their negotiated customer price (₹99 vs ₹120 wholesale).
- ✔ An approved buyer in another group gets the wholesale price.
- ✔ Wholesale prices are absent from the guest product page HTML.

**Private catalogues**
- ✔ A password catalogue is locked for guests: no products are listed.
- ✔ A wrong password is rejected (401); the right one unlocks the catalogue.
- ✔ A customer-specific catalogue is hidden from guests and from other buyers, and visible to its owner.
- ✔ A catalogue price can't be claimed by quoting with someone else's catalogue id.

**Security**
- ✔ A cross-site POST is blocked (CSRF, 403).
- ✔ Admin pages and the backup download require staff login; buyers are refused.
- ✔ The Razorpay webhook rejects unsigned requests.
- ✔ Login is rate-limited per mobile number (429).

**Ordering**
- ✔ An approved buyer places an order, and orders below the MOQ are refused.
- ✔ Another buyer can't open the order or its documents without the order's link token; the token link works.
- ✔ A guest can send a quote request.

**Admin panel (Chromium)**
- ✔ Staff login.
- ✔ The new order appears in the admin with the buyer's details.
- ✔ 16 admin pages render without errors: dashboard, products, catalogues, customers, orders, quotations, payments, inventory, pricing, reports, GST report, analytics, design, users, settings, audit.
- ✔ Report exports download as xlsx, csv and pdf.

### Flows verified by hand during development

These were checked against the database and are not yet automated:

- **Admin order lifecycle:**
  - Create the order and edit its items; the stock reservation is released and re-taken.
  - Accept it; GST invoice `INV/26-27/0002` is issued.
  - Record a partial payment; the payment status becomes partial.
  - Dispatch it; stock is deducted.
  - The invoice, proforma, challan and quotation PDFs open.
- **Quotations:** request → negotiate → send → convert to order.
- **Catalogues:** create, add a category's products, set catalogue prices, regenerate the share link, QR download, priced PDF.
- **Design:** save draft → preview on the storefront (staff only) → publish → discard.
- **Roles:** a custom role permission set, including an empty one, is honoured. Sales reps see only their assigned customers and orders.
- **Inventory:** stock entry, warehouse transfer, ledger, valuation.
- **All 18 reports** render, and each exports as xlsx, csv and pdf.
- **Scripts:** `npm run db:backup` produced a 97 KB dump plus an uploads archive. `npm run legacy:import` imported 6 categories and the shop contact details, skipping placeholders.

## Not covered by automated tests

- **Live delivery** through the WhatsApp Cloud API, MSG91 SMS and Razorpay. These need real credentials. The code paths are covered up to the HTTP call, and the signature verification is unit-tested.
- **Visual and layout regressions** across devices. They were checked by hand on a mobile viewport during development.
