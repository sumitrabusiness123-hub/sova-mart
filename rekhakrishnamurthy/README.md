# rekhakrishnamurthy.com: full site copy

A complete offline copy of https://rekhakrishnamurthy.com/, downloaded on 29 Nov 2026.

## What's included (`site/`)

- All 149 pages from the sitemap, as pre-rendered HTML (home, services, academy, portfolio, contact, legal pages and 80 blog posts)
- The built React app: every JS chunk and CSS file from `asset-manifest.json`
- Fonts, logo, favicons, hero poster and every image in every size (480/800/1000/1200 px)
- Images uploaded through the site's admin (blog covers, hero slides, reels, feed, portfolio) under `site/api/files/`
- Saved backend data the pages load at runtime (`site/api/**.json`): blog list, pricing, reels, feed, portfolio, studio showcase, course batches, availability

## Run it

```bash
node server.js 8080
```

Then open http://localhost:8080. `server.js` serves clean URLs (`/about-us` → `about-us.html`), returns the saved JSON for `/api/...` requests, and lets the React app handle any other route.

## Limits

- **No backend.** Booking/contact forms, availability and the `/admin` panel need the original server. In this copy, form POSTs are accepted and discarded, and availability is a snapshot (empty).
- **Six images are broken on the live site too**, returning 404 there (for example `api/files/rekha-makeup/portfolio/imported.webp`).
- **External links stay external:** Instagram reels, WhatsApp, phone, Facebook, Google Tag Manager/Analytics (`GTM-WL72CXFB`, `G-HV3VD6PDDH`).
- Absolute links and canonical tags still point to `https://rekhakrishnamurthy.com`. Change them before hosting the copy on another domain.
