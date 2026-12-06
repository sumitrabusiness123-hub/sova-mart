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

## Online catalogue (`/catalogue/`)
A catalogue in the style of WhatsApp wholesale catalogues: a dark grid of catalogue tiles, product search, product photos, "Add to list", and orders sent to the shop on WhatsApp.
- **Catalogues** (admin → Catalogues): add, rename, reorder or hide. Tick **Phone required** to ask buyers for their mobile number before they can see the products. The server checks this, so the products are never sent before the number is given. Numbers are saved under **Leads**.
- **Products** (admin → Products): name, price, optional MRP (shows "% OFF"), description, stock, the catalogues the product appears in, and up to 10 photos. Photos are resized to 400 px and 1000 px (WebP) and stored in `sovamart-data/img/`, outside Git.
- **Orders** (admin → Orders): each order is saved with a number (SM-YYMMDD-XXXX) and opens WhatsApp with the item list for the buyer to send. Prices are always taken from the server. Both orders and leads download as CSV.
- Until you add your own products, the catalogue shows **demo products** with emoji pictures (`data/catalogue-demo.json`). Use **Remove demo products** in the admin panel when you are ready.
- The phone number is not checked by SMS OTP: that needs a paid SMS provider and can be added later.

## Sova Studio — AI video editor & social publishing

The [`video-studio/`](video-studio/) folder contains **Sova Studio**, a self-hosted AI video editing and social media publishing platform for Sova Mart's product videos. It handles auto-editing, Bengali/Hindi/English subtitles and voice-over, reels/shorts resizing, and YouTube/Facebook/Instagram/TikTok publishing. It runs separately from the static website and is not part of the website deployment.
See [video-studio/README.md](video-studio/README.md) to get started (Windows: [installation guide](video-studio/docs/WINDOWS_INSTALL.md)).
