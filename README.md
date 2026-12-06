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

## Sova Mart Business Management Software — version 6.0.0

`app/index.html` is the shop's management app (single file, published as a Claude artifact, where records are saved).

- **Full setup**: shop profile, GSTIN, UPI ID, bill number prefix, default GST, categories, expense types
- **New bill**: pick products, discount, GST, Cash / UPI / Card / Credit with part payment; stock comes down on save
- **Bills**: PDF / image / text copy, receive payments, delete returns stock
- **Products and stock**: buying and selling price, margin, low-stock warnings, CSV import and export
- **Purchases and suppliers**: stock in, buying price update, what you owe suppliers
- **Customers**: history and dues, receive payment across open bills
- **Expenses** and **Reports**: profit and loss, GST summary, payment split, top products, CSV export
- **Backup and restore** of all records as one JSON file
