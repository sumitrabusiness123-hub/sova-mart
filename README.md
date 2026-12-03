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

## Sova Studio — AI video editor & social publishing

The [`video-studio/`](video-studio/) folder contains **Sova Studio**, a self-hosted AI video editing and social media publishing platform for Sova Mart's product videos. It handles auto-editing, Bengali/Hindi/English subtitles and voice-over, reels/shorts resizing, and YouTube/Facebook/Instagram/TikTok publishing. It runs separately from the static website and is not part of the website deployment.
See [video-studio/README.md](video-studio/README.md) to get started (Windows: [installation guide](video-studio/docs/WINDOWS_INSTALL.md)).
