# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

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
