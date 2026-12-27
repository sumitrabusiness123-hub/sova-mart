# Sanghamitra Makeup Artist: website

A premium bridal makeup website for Sanghamitra Mandal, with a booking system and an admin dashboard.

- **Public site:** Home, About, Services & Packages, Gallery, Contact (`index.html`, `about.html`, `services.html`, `gallery.html`, `contact.html`)
- **Admin dashboard:** `admin.html`, backed by the PHP API in `api/`
- **Content:** every text, price, photo and link lives in `data/content.json`, which the admin dashboard edits

## Features

| Area | What it does |
| --- | --- |
| Hero slider | Photographs only (no text over images), auto-plays, swipe/arrow keys, booking buttons below |
| Services | 13 service cards, optional starting price, WhatsApp enquiry per service |
| Packages | Classic / Premium / Luxury from ₹15,000 / ₹30,000 / ₹50,000, editable in admin |
| Gallery | Masonry grid, category filters, lightbox with previous/next, keyboard and swipe, lazy loading |
| Before & after | Drag-to-compare slider. Hidden until a pair is uploaded in admin |
| Reviews | Shows real reviews added in admin; until then, links to Facebook. No made-up reviews |
| Booking | Validated form (name, mobile, email, event date, location, service, message), spam protection (honeypot, timing, per-IP rate limit), saved to the database, plus a pre-filled WhatsApp message with the chosen service and date |
| WhatsApp | Floating button, top bar, contact section, per-service and per-package links to +91 76790 19032 |
| Admin | Logo, hero slider, gallery (upload, delete, categories, order, captions), about, services and prices, packages, testimonials, before/after, FAQ, contact info, social links, SEO title/description, booking enquiries (search by name, filter by date and status, update status, export CSV), password change |
| SEO | Per-page titles and descriptions, Open Graph tags, image alt text, BeautySalon and FAQPage structured data, robots.txt, sitemap.xml and canonical URLs (after you set your domain) |

## Folder structure

```
Sanghamitra-Makeup-Artist/
├── index.html, about.html, services.html, gallery.html, contact.html
├── admin.html               admin dashboard (noindex)
├── css/style.css, css/responsive.css
├── js/main.js               content loading, sections, slider, navigation
├── js/gallery.js            filters + lightbox
├── js/booking.js            booking form + WhatsApp message
├── js/admin.js              admin dashboard
├── api/                     PHP backend (config, content, booking, admin)
├── data/content.json        all editable content
├── data-private/            fallback private folder (blocked by .htaccess)
├── assets/images/           logo, hero, bridal, reception, engagement, party, hairstyle,
│                            before-after, about, testimonials, icons, uploads
├── assets/fonts/            (fonts load from Google Fonts)
├── tools/build-pages.js     regenerates the HTML pages, sitemap and robots.txt
├── tools/create-admin.php   creates or resets an admin account over SSH
└── .htaccess                HTTPS redirect, security headers, caching, blocked folders
```

## Requirements

Any Apache host with **PHP 8.0+**, the **pdo_sqlite** and **gd** (with WebP) extensions. Hostinger Shared, Cloud and Business plans have all of these. No database setup is needed: bookings and admin accounts are stored in SQLite.

## Deploy to Hostinger

1. **Upload.** In hPanel, open **Websites → your site → File Manager**, go to `public_html`, upload `Sanghamitra-Makeup-Artist.zip` and **Extract** it. Move the *contents* of the extracted folder into `public_html` (so `public_html/index.html` exists).
2. **Permissions.** Make sure `data/` and `assets/images/uploads/` are writable by PHP (755 is usual on Hostinger).
3. **Create the admin account** (pick one):
   - **SSH** (hPanel → Advanced → SSH Access): `cd public_html && php tools/create-admin.php sanghamitra` and type a password of 10+ characters.
   - **Browser:** edit `api/config.php`, set `SETUP_KEY` to a long random string (16+ characters), open `https://your-domain/admin.html`, create the account, then set `SETUP_KEY` back to `''`.
4. **SSL.** hPanel → Security → SSL: install the free SSL certificate. `.htaccess` then redirects all traffic to HTTPS.
5. **Set your domain for SEO.** On your computer, with Node.js installed, run the command below, then upload the regenerated `*.html`, `sitemap.xml` and `robots.txt`:
   ```bash
   node tools/build-pages.js https://your-domain.com
   ```
6. **Google.** Add the site to Google Search Console and submit `https://your-domain.com/sitemap.xml`. Create or claim the Google Business Profile, then add the studio address and Google Maps link in admin → Contact & social.

Private data (the SQLite database and a content backup) is stored in a `sanghamitra-private` folder **next to** `public_html`, so it can never be downloaded. If the host does not allow that, it falls back to `data-private/`, which `.htaccess` blocks.

Optional: set `BOOKING_NOTIFY_EMAIL` in `api/config.php` to get an email for each new booking.

## Using the admin dashboard

Open `https://your-domain/admin.html` and sign in.

- **Bookings:** new enquiries appear here. Search by name or mobile, filter by event date or status, change the status, or export a CSV for Excel.
- **Gallery:** "Upload photos" accepts JPG, PNG or WebP up to 8 MB. Photos are converted to WebP and resized automatically. Pick a category and caption for each, use the arrows to reorder, then **Save changes**.
- Every other tab edits text, prices and photos. Nothing goes live until you press **Save changes**. A copy of the previous version is kept as `content.backup.json` in the private folder.

## Run locally

```bash
php -S localhost:8000
```

Open http://localhost:8000. Create a local admin with `php tools/create-admin.php admin`.

## Security notes

- Admin sign-in uses server-side sessions (HttpOnly, SameSite=Strict, Secure on HTTPS), bcrypt password hashes, login rate limiting (5 tries per 15 minutes per IP) and a CSRF token on every change.
- Uploads are checked by content type, re-encoded to WebP (which strips anything hidden in the file), and the uploads folder cannot run scripts.
- The booking API validates every field on the server and rate-limits each IP to 5 enquiries per hour.
- No API keys or tracking IDs are included. Add Google Analytics only with your own ID.

## Content to review before launch

Some content was written as a starting point and should be checked by Sanghamitra:

- Package inclusions and FAQ answers (for example, that the trial is included in the Luxury package)
- Service prices (left empty, so none are shown)
- Studio address, email and Instagram link (not supplied yet, so they are hidden)
- Testimonials: add real client reviews, with permission
- Before & after photos: the section appears once one pair is uploaded
- More portfolio photos for Reception, Engagement, Party Makeup and HD Makeup (categories appear as soon as they have photos)
