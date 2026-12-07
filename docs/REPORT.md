# Sova Mart – analysis, architecture, development plan and test report

Companion documents: [`REA-INVESTIGATION.md`](REA-INVESTIGATION.md) (evidence from the reference site) and the root [`README.md`](../README.md) (installation and deployment).

---

## 1. Reference-site feature list → Sova Mart equivalent

✅ built · ➕ added beyond the reference · ⏳ not built (future work)

| Area | Reference site (verified) | Sova Mart |
|---|---|---|
| Header | Category mega-menu, brands, collector's corner, offers, wishlist, account, search, cart count | ✅ same structure, original design (owl logo, violet/yellow palette) |
| Announcement bar | Scrolling promo text | ✅ editable in Settings |
| Home | Hero slider, shop by age, by category, new arrivals, by discount, combos, brands, testimonials, newsletter | ✅ all, plus ➕ *Shop by budget*, *Best sellers*, *Top offers* rails; banners and testimonials editable |
| Listing | Category / age / availability / brand / price filters, "refined by", 9 sort options, pagination | ✅ all, with live facet counts; ➕ mobile filter drawer |
| Search | Predictive search | ✅ suggestions for products, categories and brands; multi-word search |
| Product page | Gallery, sale/sold-out badges, MRP + price, availability, qty + subtotal, wishlist, back-in-stock alert, perks, description / shipping tabs, related, recently viewed | ✅ all; ➕ "You save ₹…", WhatsApp share, low-stock nudge |
| Cart | Drawer + cart page | ✅ drawer + page, ➕ free-delivery progress bar, coupon codes |
| Checkout | Shopflo (3rd-party) | ✅ own checkout: guest or account, saved addresses, Indian phone/PIN validation, **COD** and **UPI (pay after order)**; stock reserved atomically |
| Orders | Shopify account pages | ✅ order confirmation, status timeline, **track by order no. + mobile**, **invoice PDF**, print |
| Accounts | Shopify customer accounts | ✅ register, sign in, profile, change password, order history, addresses, cross-device wishlist |
| Content pages | Policies, FAQ, about, contact | ✅ editable pages, contact form → admin inbox |
| Mobile | Bottom nav bar | ✅ bottom nav, slide-in menu, no horizontal scroll (tested at 390 px) |
| Admin | Shopify admin (not visible) | ✅ built from requirements – see §3 |
| Online card/netbanking payments | via Shopflo | ⏳ needs a payment-gateway account (e.g. Razorpay); hook point documented below |
| Email/SMS notifications | Not observed | ⏳ needs an email/SMS provider; admin sees stock-alert requests and messages in the dashboard meanwhile |
| Blog, reviews, buy-back | Links in footer | ⏳ blog/reviews can be done as Pages for now |

## 2. Technology analysis & choices

| Concern | Reference site | Sova Mart | Why |
|---|---|---|---|
| Platform | Shopify (hosted SaaS) + Halo theme + apps | Self-hosted **Node.js ≥ 22.5** | You own the code and data; no monthly app fees |
| Dependencies | Many (theme, jQuery, apps) | **Zero npm packages** | Nothing to install or patch; smaller attack surface |
| Database | Shopify (opaque) | **SQLite** via built-in `node:sqlite`, WAL mode, foreign keys, migrations | Single file, easy backup, fast for a single shop |
| Frontend | Liquid templates + jQuery | Vanilla JS single-page app (ES modules), one stylesheet | No build step; works on any static host + Node |
| PDF | n/a | Own minimal PDF writer (`server/pdf.js`) | Invoices & reports without a library |
| Auth | Shopify | scrypt password hashes, server-side sessions (HttpOnly cookie), CSRF double-submit token, login throttling, RBAC | Standard, library-free security |

## 3. Application architecture

```
Browser ──HTTPS──► Node HTTP server (server/index.js)
                    ├─ security headers, CSP, CSRF check, session lookup
                    ├─ /api/*        → router → routes/store.js (public + customer)
                    │                         → routes/admin.js (RBAC-guarded)
                    ├─ /uploads/*    → data/uploads (sandboxed CSP, images only)
                    ├─ /admin/*      → public/admin/index.html (admin SPA)
                    └─ everything else → public/ (storefront SPA, history fallback)
                    │
                    ▼
               server/catalog.js  (queries, cart pricing, order placement, status changes)
               server/db.js       (SQLite schema + migrations, transactions)
               server/pdf.js      (invoice + sales report PDFs)
               server/backup.js   (JSON backup/restore incl. images)
                    │
                    ▼
               data/sova.db  +  data/uploads/
```

**Key rules enforced on the server**
- Prices are always re-calculated server-side (`quote()`); client-sent prices are ignored.
- Order placement runs in one transaction: stock is decremented with `WHERE stock >= qty`, so two customers cannot buy the last item.
- Cancelling / returning an order restocks items; re-opening re-reserves stock.
- Money is stored as integer **paise**; prices are GST-inclusive.

### Database (21 tables)
`settings, users, sessions, addresses, categories (with parent), brands, age_groups, products, product_images, product_ages, wishlist, coupons, orders, order_items, order_events, banners, pages, testimonials, messages, subscribers, stock_alerts, audit_log`. Schema and migrations: `server/db.js`.

### Roles & permissions
| Permission | admin | staff | customer |
|---|---|---|---|
| Dashboard, products/categories/brands/uploads, orders, reports, website content, messages | ✅ | ✅ | – |
| Bulk pricing & coupons, users & roles, settings, backup/restore, audit log | ✅ | – | – |
| Storefront, own orders, wishlist, addresses | ✅ | ✅ | ✅ |

Safeguards: the last active admin cannot be demoted/disabled; disabling a user or changing their role ends their sessions.

## 4. Admin dashboard features
- **Dashboard:** today / 7-day / 30-day revenue, orders to process, customers, out-of-stock count, 14-day revenue chart, status breakdown, recent orders, low-stock list.
- **Products:** search, filter (category, brand, visible/hidden/low/out of stock), sort, pagination, bulk show/hide/feature, CSV export, full editor (multi-image upload with reordering, MRP/price with discount preview, stock, SKU, age groups, flags, slug).
- **Categories / brands / age groups:** CRUD with images, ordering, visibility; deletion blocked while products use them.
- **Pricing:** bulk % change by all/category/brand on price or MRP with preview and friendly rounding; **coupons** (percent/flat, minimum order, cap, dates, usage limit).
- **Orders:** status tabs, search, date range, payment filter, CSV export; detail page with status workflow + notes, payment status, history, **invoice PDF view/download**, **print packing slip**, call/WhatsApp links.
- **Users & roles:** list/search, create staff/admin, change role, deactivate, reset password, permissions matrix, audit log.
- **Reports:** any date range, KPIs, daily chart and table, top products, by category, by payment method, by status; **CSV, PDF, print**; inventory CSV.
- **Website content:** hero banners, pages/policies, testimonials (image upload in forms).
- **Messages:** contact form inbox (read/unread), back-in-stock requests, newsletter subscribers (+CSV).
- **Settings:** store details, GSTIN, announcement, trust badges, delivery fee & free-delivery threshold, COD/UPI toggles, UPI ID, low-stock threshold, social links.
- **Backup & restore:** one-click JSON backup (all data + images) and restore with safety checks.

## 5. Development plan (what was done, and next steps)

**Done (this delivery)**
1. Investigation with REA (see report) → feature matrix.
2. Data model + migrations, seed data (original sample catalogue with generated placeholder art).
3. Storefront API + SPA (catalogue, search, cart, checkout, accounts, tracking, PDFs).
4. Admin API + SPA with RBAC.
5. Backup/restore (UI + CLI), scheduled-backup script with retention.
6. Automated API tests (21) + end-to-end browser tests (desktop, mobile, admin, staff role).

**Recommended next steps**
1. Replace sample products, images, phone, email, UPI ID and policies with real ones (Admin → Products / Settings / Website content).
2. Online payments: add a Razorpay (or similar) integration – create the payment order in `routes/store.js` checkout, verify the signature in a webhook, then set `payment_status = 'paid'`.
3. Order emails/SMS/WhatsApp notifications (provider account needed).
4. Password-reset by email (needs an email provider); today an admin resets passwords from *Users & roles*.
5. Optional: product variants (size/colour), product reviews, sitemap.xml for SEO.

## 6. Testing report

### Automated API tests – `npm test` (node:test, 21 tests, all passing)
Covers: bootstrap/home data; CSRF enforcement; filters (category, brand, age, price, availability, offers), sorting, multi-word and special-character search, facets, pagination; product detail & 404; registration/login/profile/password change/logout; wishlist; **brute-force throttling without locking out other accounts**; cart pricing (coupons valid/invalid/minimum/usage limit/expired, delivery fee & free threshold, stock clamping, tampered prices ignored); guest checkout, stock decrement, tracking with phone, invoice PDF; validation errors mapped to form fields; overselling prevented; logged-in checkout with saved address; **RBAC** (anonymous 401, customer 403, staff blocked from settings/users/backup/pricing/audit, deactivation ends sessions, last-admin protection); product CRUD incl. price > MRP and unsafe image URL rejection; categories/brands/ages CRUD; order status workflow with restock; bulk pricing; reports JSON/CSV/PDF; settings incl. unsafe link rejection & COD toggle; image upload content checks (fake PNG and SVG rejected); static files, SPA fallback, path traversal, security headers; backup/restore round-trip incl. invalid files and no-admin backups; CSV formula-injection protection.

**Bugs found and fixed by the tests**
1. Validation errors returned a label ("Phone") instead of the form field name, so the UI could not highlight the field → errors now carry the input name.
2. The per-IP login limit (8) let one attacker lock out every user behind the same IP → split into per-account (8) and per-IP (60) limits.
3. Ordering an item that had just sold out said "Your cart is empty" → now returns the specific "out of stock" message (HTTP 409).

Bugs found by the browser tests and fixed:
4. Every category, brand, age, offers, collectibles, new-arrivals and search page crashed with "alive is not a function" (the router did not pass the navigation guard to listing pages). Fixed in `public/app.js`.
5. On a phone, choosing a filter closed the filter drawer, so several filters needed several re-opens. The drawer now stays open while filtering.
6. The header navigation wrapped "Offers" onto a second line at 1366 px. It now stays on one line.

### End-to-end browser tests – `test/e2e/browser.mjs` (Playwright, Chromium)
**29 of 29 UI checks pass**, with zero JavaScript or console errors, on a temporary database:
- Desktop storefront (1366 px): home and hero slider; mega menu; filters, refined-by chips and sorting; predictive search; product page (gallery, quantity, subtotal, tabs, add to cart); sold-out back-in-stock form; wishlist; cart coupon and quantity; checkout validation and COD order; invoice PDF download; order tracking; customer registration and sign-out; contact form and policy page; friendly 404.
- Admin: login and dashboard; order status and payment; product edit with image upload; product creation; category CRUD in a modal; bulk-pricing preview and coupon creation; reports and PDF export; content, messages and settings (announcement appears on the storefront); backup download; staff role cannot see settings, users, backup or pricing.
- Mobile (390 px, touch): home with bottom nav and no horizontal scroll; menu drawer and filter drawer; product, cart and checkout fit the screen; admin menu.

The browser logs some HTTP responses that the tests trigger on purpose (a 400 from the invalid-phone check, a 404 page, and 401 from the logged-out admin probe). These are listed separately and are not counted as errors. Each run fails on any failed step or any JavaScript error.

Run: `NODE_PATH=$(npm root -g) node --disable-warning=ExperimentalWarning test/e2e/browser.mjs ./screenshots`

### Not tested
- Real payment gateway (none integrated), real email delivery (none integrated).
- Storefront at phone widths other than 390 px, and tablet widths (only spot-checked).
- Browsers other than Chromium (Safari/Firefox) – the code uses standard APIs only (`<dialog>`, CSS `:has()` is used only for a cosmetic highlight).
- Load testing beyond a single shop's expected traffic.
