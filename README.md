# Sova Mart — wholesale catalogue commerce platform

Sova Mart (www.sovamart.in) is a mobile-first B2B / B2C catalogue commerce platform for Indian wholesale businesses.
Sellers build shareable catalogues and run tiered wholesale pricing.
Buyers order in bulk from those catalogues by size × colour, on the web or over WhatsApp.
Prices are in INR with GST.

- **Storefront:** home, categories, search, product pages and catalogue pages.
- **Ordering:** bulk size × colour grid, quick order by SKU, repeat order, and a cart with MOQ / MOA / pack-rule checks.
- **Checkout modes:** order, quote request, WhatsApp order, draft, or enquiry.
- **Customer account:** orders, payments, addresses, wishlist and a reseller area.
- **Catalogues:**
  - 13 types.
  - Visibility can be public, password, OTP, approved buyers only, selected customers, or blocked.
  - Optional validity dates and catalogue prices or discounts.
  - Each catalogue gets a share link, QR code, PDF, and WhatsApp share.
- **Pricing engine:**
  - Five price tiers: retail, wholesale, distributor, dealer, reseller.
  - Quantity slabs, customer-specific prices, group prices and discounts, catalogue prices, and promotions.
  - Wholesale prices are calculated **only on the server**. Guests and unapproved buyers never receive them.
- **Admin panel (`/admin`):**
  - Covers the dashboard, products (variants, Excel/CSV import and export), catalogues, categories and brands, customers (CRM and approvals), pricing, orders, and quotations.
  - Also covers enquiries, payments and ledger, inventory (warehouses, stock ledger, transfers), 18 reports (Excel/CSV/PDF), buyer analytics, resellers, WhatsApp, website design (draft, preview, publish), pages, SEO, users and roles (9 roles), settings and backup, and audit / error logs.
- **Documents:** GST tax invoice, quotation, proforma invoice and delivery challan, all as PDFs.
- **Payments:**
  - UPI, bank transfer, COD and credit, with a ledger, refunds and reconciliation.
  - Razorpay is optional; when it is configured, buyers can pay online.
- **Security:**
  - scrypt password hashing and OTP.
  - Per-IP and per-account rate limits, and a CSRF origin check.
  - Role-based permissions, plus an audit log and error log.

## Quick start (development)

```bash
cp .env.example .env            # fill DATABASE_URL, APP_SECRET, SEED_ADMIN_*
npm install
npx prisma migrate deploy
SEED_DEMO_DATA=true npm run db:seed   # optional demo catalogue (never in production)
npm run dev                      # http://localhost:3000, admin at /admin
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js development / production build / production server |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:seed` | Create the first Super Admin (+ demo data with `SEED_DEMO_DATA=true`) |
| `npm run db:backup` | `pg_dump` the database (and local uploads) into `backups/` |
| `npm run legacy:import` | Import categories and shop contact details from the old site's `legacy/data/*.json` |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests against a running, seeded server |
| `npm run lint` | TypeScript type check |

## Documentation

- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): server setup, environment variables, and third-party integrations with their credentials and limitations.
- [docs/ADMIN_MANUAL.md](docs/ADMIN_MANUAL.md): day-to-day use of the admin panel.
- [docs/API.md](docs/API.md): the HTTP API.
- [docs/BACKUP.md](docs/BACKUP.md): backup and restore.
- [docs/TESTING.md](docs/TESTING.md): test suites and the latest results.

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router, server actions) with React 19 and TypeScript |
| Database | PostgreSQL through Prisma |
| Styling | Tailwind CSS 4 |
| Spreadsheets | ExcelJS |
| PDFs | PDFKit |
| QR codes | qrcode |
| Images | sharp |
| Tests | Vitest and Playwright |

Money is stored as integer paise, and times are shown in IST.

## Integrations that need credentials

None of these is required. Each has a working fallback; [DEPLOYMENT.md](docs/DEPLOYMENT.md#integrations) explains what changes when one is configured.

| Integration | Without credentials |
|---|---|
| WhatsApp Cloud API | Messages open as click-to-chat (`wa.me`) links that staff or buyers send themselves. **Nothing is sent automatically.** |
| SMS OTP (MSG91) | OTP login, registration and catalogue unlocking are unavailable. Password login still works. |
| Razorpay | Buyers pay by UPI or bank transfer and submit the reference; staff confirm the payment. |
| S3 storage | Uploads are stored on the server's disk (`UPLOAD_DIR`). |
