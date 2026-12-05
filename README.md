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

## Videos (CapCut)
Show short videos (e.g. CapCut exports) in a "Watch & shop" section; it stays hidden until a video is added.
- **YouTube / Shorts / Instagram reel:** paste the link in `/admin/` → Videos.
- **MP4 file:** export from CapCut (1080×1920, MP4), commit it to `assets/videos/` (keep it under ~25 MB), then enter the file name in `/admin/` → Videos.
