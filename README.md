# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

## Admin panel (`/admin/`)
Needs PHP (Hostinger shared hosting has it). Manage enquiries (mark done, delete, CSV export), shop details, product categories and the admin password.
- **First visit to `/admin/` creates the password.** It also asks for a one-time **setup code**, saved in `sovamart-data/setup-code.txt` (Hostinger → File Manager), so a stranger cannot claim the panel first.
- Data is stored in `sovamart-data/` *next to* `public_html` (outside the web root and Git), so auto-deploys never overwrite it.
- Forgot password: delete `sovamart-data/auth.json` in Hostinger File Manager, then visit `/admin/` and use the new setup code.
- Security: logins are limited per visitor and site-wide; browsers that logged in before keep their own allowance, so attackers cannot lock the owner out. Sessions end after 4 h idle / 24 h, and changing the password logs out other devices. Every admin change is listed under **Activity log**.
- Local test: `php -S 127.0.0.1:8090` then open http://127.0.0.1:8090/admin/
- Security tests (use a throw-away data folder, never the live one): start `PHP_CLI_SERVER_WORKERS=8 SOVAMART_DATA_DIR=/tmp/smtest php -S 127.0.0.1:8090`, then run `python3 tests/security_test.py http://127.0.0.1:8090 /tmp/smtest` and `SOVAMART_DATA_DIR=/tmp/smtest2 php tests/upload_test.php`.

## Online catalogue (`/catalogue/`)
A catalogue in the style of WhatsApp wholesale catalogues: a dark grid of catalogue tiles, product search, product photos, "Add to list", and orders sent to the shop on WhatsApp.
- **Catalogues** (admin → Catalogues): add, rename, reorder or hide. Tick **Phone required** to ask buyers for their mobile number before they can see the products. The server checks this, so the products are never sent before the number is given. Numbers are saved under **Leads**.
- **Products** (admin → Products): name, price, optional MRP (shows "% OFF"), description, stock, the catalogues the product appears in, and up to 10 photos. Photos are resized to 400 px and 1000 px (WebP) and stored in `sovamart-data/img/`, outside Git.
- **Orders** (admin → Orders): each order is saved with a number (SM-YYMMDD-XXXX) and opens WhatsApp with the item list for the buyer to send. Prices are always taken from the server. Both orders and leads download as CSV.
- Until you add your own products, the catalogue shows **demo products** with emoji pictures (`data/catalogue-demo.json`). Use **Remove demo products** in the admin panel when you are ready.
- **SMS OTP (optional):** admin → **SMS OTP**. Create a Firebase project (Blaze plan, SMS are paid per message), enable the Phone sign-in method, add the site domain under Authorized domains, set the SMS region policy to allow only India, Nepal, Bhutan and Bangladesh, then paste `apiKey`, `authDomain` and `projectId` and tick **Require SMS code**. The server only accepts numbers from a Google-signed Firebase token. Tests: `tests/otp_test.py` (server) and `tests/otp_ui_test.js` (browser).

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
