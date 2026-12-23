# Sova Mart

Online gift and toys store based in Dhupguri, West Bengal — **www.sovamart.in**

The public website and the **Sova Mart Control Centre** (admin dashboard at `/admin/`) share one PHP API and one MySQL database. Every change made in the admin — products, prices, stock, images, categories, banners, offers, design, SEO — is live on the website as soon as it is saved.

## What's included

| Area | Highlights |
| --- | --- |
| Dashboard | Sales (total, today, month), orders, products, stock alerts, customers, visitors, inventory value; daily/weekly/monthly/yearly sales & profit chart; recent orders, top sellers, recently updated products |
| Products | Add/edit/duplicate/delete, draft/publish/unpublish, scheduled publishing, featured/bestseller/new, bulk actions, spreadsheet-style bulk edit, Excel/CSV import & export, full history |
| Media | Drag-and-drop uploads, automatic resizing & compression, thumbnails, folders, reorder product images, primary image, replace, video (MP4 or YouTube) |
| Pricing | Purchase cost, expenses, landed cost, MRP, selling price, discount, profit, margin, markup; percentage/markup/MRP-discount/rounding bulk updates with preview; scheduled price changes; price history |
| Categories | Unlimited categories and subcategories, images, emoji, colours, drag-to-reorder, menu visibility, SEO |
| Inventory | Opening stock, purchase entries, stock in/out, damaged, returns, adjustments, stock audit, valuation, movement history; automatic deduction on order confirmation and restore on cancel/return |
| Orders | 8-step status workflow, bulk status, invoices (print & PDF), payments with UTR references, password-authorised refunds, internal notes, WhatsApp link |
| Customers | Auto-created from orders, order history, total spend, block/unblock, export; contact details hidden from roles without permission |
| Website design | Logo, favicon, colours, font, announcement bar, menu links, footer, homepage section order, hero text, contact & WhatsApp, social links — draft → live preview (desktop/tablet/mobile) → publish |
| Banners | Homepage slider, promotional and shop banners with schedules |
| Offers & coupons | Festival, flash, campaign, category and product offers with start/end dates and badges; coupon codes with limits |
| Payments | COD / UPI / online gateway switches, UPI ID & QR, delivery charges, payment ledger and reconciliation |
| SEO & marketing | Site & product SEO, slugs, Open Graph image, live sitemap.xml & robots.txt, Google Analytics 4, Meta Pixel, Search Console verification |
| Reports | Daily/monthly/annual sales, product & category sales, profit, inventory, low stock, orders, customers, discounts, payments, stock movements — export to Excel, CSV, PDF |
| Team & security | Roles (Super Admin, Product, Inventory, Order, Content Manager, Accountant + custom) with per-permission control; Argon2id passwords; optional two-factor codes; CSRF protection; rate limiting & lockout; audit log of every change; login activity; error monitor; health checks; backups & restore; maintenance mode |

## Project layout

```
index.html, shop.html, product.html, …   Public website (reads /api/store)
assets/                                   Website CSS, JS and images
catalogue/                                Visual catalogue by price and type (reads /api/store, shares the cart)
admin/                                    Admin dashboard (single-page app)
api/index.php                             API entry point (all /api/* requests)
api/lib/                                  Core, auth & security, business logic, media, backups, installer
api/routes/                               Public and admin endpoints by module
api/migrations/                           Database schema (applied by the installer)
api/install.php, api/cron.php             Installer/upgrader and scheduled jobs
uploads/                                  Uploaded media (scripts can never run here)
storage/                                  Private cache & backups (never served)
docs/                                     Deployment, backup & admin guides
dev/                                      Local development router and automated tests (not deployed)
```

## Documentation

- [Deployment](docs/DEPLOYMENT.md): install on Hostinger, configure, upgrade, cron
- [Backup & recovery](docs/BACKUP-AND-RECOVERY.md)
- [Admin guide](docs/ADMIN-GUIDE.md): everyday tasks for the shop team

## Local development

Requires PHP 8.1+ (pdo_mysql, gd, fileinfo, zlib) and MySQL/MariaDB.

```bash
cp api/config.sample.php api/config.php        # fill in local DB details, set cookie_secure => false
php api/install.php --name="Your Name" --email=you@example.com
php -S 127.0.0.1:8800 -t . dev/router.php
```

Website: http://127.0.0.1:8800 · Admin: http://127.0.0.1:8800/admin/

Automated tests (fresh database):

```bash
python3 dev/api_test.py http://127.0.0.1:8800 you@example.com 'YourTempPassword1'
```

---

# Shobha Mart 5.0.0 (business management app)

Business Management Software for **Shobha Mart**, an online gift and toy store based in Dhupguri, West Bengal.

- **Khata (digital credit ledger)**: customers and suppliers, "You gave / You got" entries, running balance, WhatsApp payment reminders
- **Billing**: GST-inclusive bills with CGST/SGST split, barcode/SKU search, discounts, cash/UPI/card/credit, printable tax invoices (Print → Save as PDF). Unpaid amounts go to the customer's khata automatically.
- **Items & stock**: stock levels, low-stock alerts, stock adjustments; selling a bill reduces stock, and deleting a bill returns it
- **Reports** (owner only): sales, GST collected, gross profit, daily sales chart, top items, payment modes, stock value
- **Users**: owner and staff roles

## Security

| Layer | What it does |
|---|---|
| Passwords & PINs | Hashed with scrypt and a random salt. Passwords need 8+ characters with letters and digits; easy PINs (1234, 1111) are refused. |
| App lock (PIN) | The app locks after inactivity (1–15 min, set per device) or with the **Lock** button. Locking is enforced by the server: every data request returns `423` until the PIN is entered. 5 wrong PINs sign the device out. |
| Login protection | The account locks for 15 minutes after 5 wrong passwords; logins are rate-limited per IP; username checks take the same time whether or not the user exists. |
| Sessions | Random 256-bit token in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` in production); only its SHA-256 hash is stored. Sessions expire after 30 min idle or 12 h total. You can see signed-in devices and log out all others; changing a password logs out other devices. |
| CSRF & cross-site | A per-session CSRF token is required on every write, and requests from other origins are rejected. |
| Browser hardening | Strict Content-Security-Policy (no inline scripts), `X-Frame-Options: DENY`, `nosniff`, `no-referrer`, HSTS over HTTPS. All user text is HTML-escaped. |
| Permissions | Staff can bill and manage items and khata. Only owners can delete, view reports, change settings, manage users and make backups. |
| Audit log | Logins, failed attempts, bills, khata entries, deletions, stock changes and settings changes are recorded with user and IP. |
| Encrypted backups | Owners can download an AES-256-GCM encrypted backup protected by a passphrase, and restore from it. |

## Run it

Requires **Node.js 22.13 or newer**. It uses Node's built-in SQLite, so nothing native needs compiling.

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000. The first visit asks you to create the owner account and PIN.

Settings (environment variables):

- `PORT`: default `3000`
- `DB_FILE`: default `data/shobha-mart.db`. Back this file up, or use the encrypted backup in Settings.
- `NODE_ENV=production`: always send cookies as `Secure` (use HTTPS)
- `TRUST_PROXY`: number of reverse-proxy hops to trust, when hosted behind one

Run the tests:

```bash
npm test
```

## Windows desktop app (.exe)

`ShobhaMart-5.0.0-win-x64.exe` is a single file that contains everything. Nothing else needs installing.

1. Double-click the .exe. A console window opens and the app opens in your browser at http://localhost:3000.
2. Keep the console window open while you work. Closing it stops the app.
3. Data is saved in `%LOCALAPPDATA%\ShobhaMart\shobha-mart.db` and stays when you replace the .exe with a newer version.
4. Custom logo: put `logo.png` inside an `assets` folder next to the .exe.

The .exe only accepts connections from the same computer. Windows SmartScreen may warn because the file isn't code-signed: click **More info → Run anyway**.

Build it (Linux/macOS, Node 22.13+):

```bash
./scripts/build-exe.sh
```

The output goes to `dist/`.

## Logo & theme

- Put the shop logo at **`assets/logo.png`** (square, at least 256×256). Until it exists, an "SM" monogram is shown.
- Colors are CSS variables at the top of `public/styles.css` (`--brand` is the primary red). Fonts are Noto Sans and Noto Sans Bengali from Google Fonts. There's a light/dark theme switch in Settings.
