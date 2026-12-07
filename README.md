# Sova Mart

Online gift and toys store based in Dhupguri, West Bengal – storefront, checkout and a full admin dashboard in one small, dependency-free Node.js app.

- **Storefront:** shop by category / age / brand / budget, filters & sorting, predictive search, product pages with gallery, wishlist, back-in-stock alerts, cart with coupons, checkout with Cash on Delivery or UPI, order tracking, invoice PDFs, customer accounts. Mobile-first with a bottom navigation bar.
- **Admin (`/admin`):** dashboard, products (multi-image upload), categories, brands, age groups, bulk pricing, coupons, orders (status workflow, invoices, packing slips), users & roles, reports (CSV / PDF / print), website content, messages, settings, backup & restore.
- **No npm dependencies.** Uses Node's built-in HTTP server, crypto and SQLite (`node:sqlite`).

Docs: [REA investigation of the reference site](docs/REA-INVESTIGATION.md) · [Analysis, architecture, plan & test report](docs/REPORT.md)

---

## 1. Requirements
- **Node.js 22.5 or newer** (22 LTS or 24 recommended) – nothing else. Check with `node -v`.

## 2. Install & run locally

```bash
git clone https://github.com/sumitrabusiness123-hub/sova-mart.git
```

```bash
cd sova-mart
```

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='choose-a-strong-password' npm start
```

Open http://localhost:3000 for the shop and http://localhost:3000/admin for the dashboard.

On the **first start** the app creates `data/sova.db`, the admin account and a sample catalogue (24 products with placeholder images, policies, banners, two coupons: `WELCOME10`, `FLAT100`). If you don't set `ADMIN_PASSWORD`, a random password is printed once in the console. Set `SAMPLE_DATA=0` on the first start for an empty catalogue.

### Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address |
| `NODE_ENV` | – | Set to `production` for `Secure` cookies + HSTS (requires HTTPS) |
| `TRUST_PROXY` | – | Set to `1` behind a reverse proxy so login throttling sees real client IPs |
| `DB_FILE` | `data/sova.db` | SQLite database file |
| `UPLOADS_DIR` | `data/uploads` | Uploaded images |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | `admin@sovamart.in` / random | First admin account (first start only) |
| `SAMPLE_DATA` | `1` | `0` = don't create sample products on first start |
| `BACKUP_DIR` | `backups/` | Where `npm run backup` writes files |

## 3. Database setup
Nothing to do – the schema is created and migrated automatically on start (`server/db.js`, versioned with `PRAGMA user_version`). All data lives in **one file** (`data/sova.db`) plus `data/uploads/`.

Useful commands:

```bash
npm run create-admin -- owner@example.com "Owner Name"
```
Creates an admin, or promotes an existing user and resets their password (asks for the password).

```bash
npm run backup -- --keep 14
```
Writes `backups/sova-mart-backup-<time>.json` (all data + images) and keeps the newest 14.

```bash
npm run restore -- backups/<file>.json --yes
```
Stop the server first. Replaces all data with the backup.

Backups can also be downloaded and restored in **Admin → Backup & restore**.

## 4. First steps after installing
1. Sign in at `/admin`, open **Settings** and set the store phone, WhatsApp number, email, address, GSTIN, UPI ID, delivery fee and free-delivery amount.
2. **Website content:** replace the banners, edit the policy pages, testimonials.
3. **Products / Categories / Brands:** replace the sample catalogue with real products and photos (or hide the samples).
4. **Users & roles:** create *staff* accounts for shop employees (they can manage products and orders but not settings, users, pricing or backups).
5. Schedule a daily backup (see below).

## 5. Tests

```bash
npm test
```
21 API tests (auth, RBAC, checkout, stock, coupons, reports, PDFs, uploads, backup/restore, security headers). They use a temporary database.

End-to-end browser test (needs Playwright with Chromium installed globally):

```bash
NODE_PATH=$(npm root -g) node --disable-warning=ExperimentalWarning test/e2e/browser.mjs ./screenshots
```

## 6. Deployment

The app is a single Node process that needs a persistent disk for `data/`. Run it behind HTTPS.

### Option A – VPS (Ubuntu) with systemd + Caddy (recommended)
1. Install Node 22+ and copy the project to `/opt/sova-mart`.
2. Create `/etc/systemd/system/sova-mart.service`:
   ```ini
   [Unit]
   Description=Sova Mart
   After=network.target

   [Service]
   WorkingDirectory=/opt/sova-mart
   ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server/index.js
   Environment=NODE_ENV=production PORT=3000 HOST=127.0.0.1 TRUST_PROXY=1
   Restart=always
   User=sova

   [Install]
   WantedBy=multi-user.target
   ```
3. Create the first admin, then start the service:
   ```bash
   sudo -u sova npm run create-admin -- owner@example.com "Owner"
   ```
   ```bash
   sudo systemctl enable --now sova-mart
   ```
4. Caddy (automatic HTTPS) – `/etc/caddy/Caddyfile`:
   ```
   sovamart.in, www.sovamart.in {
     reverse_proxy 127.0.0.1:3000
   }
   ```
5. Daily backup at 2 am (crontab of user `sova`):
   ```
   0 2 * * * cd /opt/sova-mart && npm run backup -- --keep 30 >> backups/backup.log 2>&1
   ```
   Copy the `backups/` folder off the server regularly (e.g. rclone to Google Drive).

### Option B – Hostinger / cPanel "Node.js app" hosting
Choose Node 22+, set the start file to `server/index.js`, set the environment variables above (`NODE_ENV=production`, `TRUST_PROXY=1`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`), and make sure the `data/` folder is on persistent storage. Note: `node:sqlite` needs Node ≥ 22.5 – check the versions your plan offers.

### Option C – Docker
```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production PORT=3000 TRUST_PROXY=1
VOLUME /app/data
EXPOSE 3000
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
```

### Production checklist
- [ ] HTTPS in front of the app, `NODE_ENV=production`, `TRUST_PROXY=1`
- [ ] Strong admin password; staff get *staff* role only
- [ ] Real store details and UPI ID in Settings
- [ ] Daily backups copied off the server; test a restore once
- [ ] `data/` on persistent storage (not wiped on redeploy)

## 7. Project structure
```
server/            Node backend
  index.js         HTTP server, static files, CSRF, security headers
  db.js            SQLite schema, migrations, transactions
  auth.js          password hashing, sessions, roles, throttling
  catalog.js       product queries, cart pricing, orders, stock
  routes/store.js  storefront + customer API
  routes/admin.js  admin API (role-guarded)
  pdf.js           invoice & report PDF generator
  backup.js        backup / restore
  seed.js          first-run data
public/            storefront SPA (index.html, app.js, styles.css, lib.js)
public/admin/      admin SPA
scripts/           backup, restore, create-admin CLIs
test/              API tests + e2e browser test
docs/              investigation report, architecture & test report
```

## 8. Static SOVAMART website (repository root)

The repository root also contains a separate static, mobile-first marketing site from `main`:
`index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`. It has no build step.

Before going live, replace the placeholders `[Street address]`, `[PIN code]`, `[Email address]` and `[Opening hours]`.
Preview it locally with `python3 -m http.server 8080`, then open http://localhost:8080.

The Node.js app in `server/`, `public/` and `scripts/` is separate from this static site.

## Admin panel (`/admin/`)
Needs PHP (Hostinger shared hosting has it). Manage enquiries (mark done, delete, CSV export), shop details, product categories and the admin password.
- **First visit to `/admin/` creates the password.** It also asks for a one-time **setup code**, saved in `sovamart-data/setup-code.txt` (Hostinger → File Manager), so a stranger cannot claim the panel first.
- Data is stored in `sovamart-data/` *next to* `public_html` (outside the web root and Git), so auto-deploys never overwrite it.
- Forgot password: delete `sovamart-data/auth.json` in Hostinger File Manager, then visit `/admin/` and use the new setup code.
- Security: logins are limited per visitor and site-wide; browsers that logged in before keep their own allowance, so attackers cannot lock the owner out. Sessions end after 4 h idle / 24 h, and changing the password logs out other devices. Every admin change is listed under **Activity log**.
- Local test: `php -S 127.0.0.1:8090` then open http://127.0.0.1:8090/admin/
- Security tests (use a throw-away data folder, never the live one): start `PHP_CLI_SERVER_WORKERS=8 SOVAMART_DATA_DIR=/tmp/smtest php -S 127.0.0.1:8090`, then run `python3 tests/security_test.py http://127.0.0.1:8090 /tmp/smtest` and `SOVAMART_DATA_DIR=/tmp/smtest2 php tests/upload_test.php`.


### Online catalogue (`/catalogue/`, PHP)
Part of the static site above. A catalogue in the style of WhatsApp wholesale catalogues: catalogue tiles, product search, product photos, "Add to list", and orders sent to the shop on WhatsApp.
- **Catalogues** (admin → Catalogues): add, rename, reorder or hide. Tick **Phone required** to ask buyers for their mobile number before they can see products. The server enforces this, so products are never sent before the number is given. Numbers are saved under **Leads**.
- **Products** (admin → Products): name, price, optional MRP (shows "% OFF"), description, stock, catalogues, and up to 10 photos. Photos are resized to 400 px and 1000 px (WebP) and stored in `sovamart-data/img/`, outside Git.
- **Orders** (admin → Orders): each order gets a number (SM-YYMMDD-XXXX) and opens WhatsApp with the item list. Prices always come from the server. Orders and leads download as CSV.
- Until you add products, the catalogue shows **demo products** (`data/catalogue-demo.json`). Use **Remove demo products** in the admin panel when ready.
- **SMS OTP (optional):** admin → **SMS OTP**. Create a Firebase project (Blaze plan, SMS are paid per message), enable the Phone sign-in method, add the site domain under Authorized domains, set the SMS region policy to allow only India, Nepal, Bhutan and Bangladesh, then paste `apiKey`, `authDomain` and `projectId` and tick **Require SMS code**. The server only accepts numbers from a Google-signed Firebase token. Tests: `tests/otp_test.py` (server) and `tests/otp_ui_test.js` (browser).
