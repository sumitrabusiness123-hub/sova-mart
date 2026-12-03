# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

## Admin panel (`/admin/`)
Needs PHP (Hostinger shared hosting has it). Manage enquiries (mark done, delete, CSV export), shop details, product categories and the admin password.
- **First visit to `/admin/` creates the password** — open it right after the first deploy.
- Data is stored in `sovamart-data/` *next to* `public_html` (outside the web root and Git), so auto-deploys never overwrite it.
- Forgot password: delete `sovamart-data/auth.json` in Hostinger File Manager, then visit `/admin/` to set a new one.
- Local test: `php -S 127.0.0.1:8090` then open http://127.0.0.1:8090/admin/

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
