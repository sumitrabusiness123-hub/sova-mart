# SOVAMART website
Static, mobile-first site for Sova Mart, a gift & toy shop in Dhupguri, Jalpaiguri, West Bengal.
No build step: `index.html`, `404.html`, `assets/` (CSS, JS, favicon), `robots.txt`, `sitemap.xml`, `.htaccess`.

Before going live, replace the placeholders: `[Street address]`, `[PIN code]`, `[Email address]`, `[Opening hours]`.
Preview locally: `python3 -m http.server 8080`, then open http://localhost:8080

## Sova Studio — AI video editor & social publishing

The [`video-studio/`](video-studio/) folder contains **Sova Studio**, a self-hosted AI video editing and social media publishing platform for Sova Mart's product videos. It handles auto-editing, Bengali/Hindi/English subtitles and voice-over, reels/shorts resizing, and YouTube/Facebook/Instagram/TikTok publishing. It runs separately from the static website and is not part of the website deployment.
See [video-studio/README.md](video-studio/README.md) to get started (Windows: [installation guide](video-studio/docs/WINDOWS_INSTALL.md)).
