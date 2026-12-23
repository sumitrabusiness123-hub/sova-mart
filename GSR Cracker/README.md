# GSR Fireworks: website

Business information and enquiry website for **GSR Fireworks, Dhupguri, Jalpaiguri, West Bengal**, with a full admin dashboard.

- Live domain: **https://gsrfireworks.in**
- Phone / WhatsApp: **+91 9332500230** (`https://wa.me/919332500230`)

> This website is an **information and enquiry platform**. It does not sell fireworks online, take payments, or ship or deliver fireworks. Product availability and any lawful sale are subject to valid licences, the Explosives Act, 1884, the Explosives Rules, 2008, PESO requirements, Supreme Court directions, environmental rules and local permissions.

---

## Contents

1. [What's included](#1-whats-included)
2. [Technology and why](#2-technology-and-why)
3. [Folder structure](#3-folder-structure)
4. [Database schema](#4-database-schema)
5. [Install on Hostinger (step by step)](#5-install-on-hostinger)
6. [Connect the domain gsrfireworks.in](#6-connect-the-domain-gsrfireworksin)
7. [First things to do in the admin panel](#7-first-things-to-do-in-the-admin-panel)
8. [Google Search Console and Analytics](#8-google-search-console-and-analytics)
9. [Security](#9-security)
10. [Backups and maintenance](#10-backups-and-maintenance)
11. [Local development and tests](#11-local-development-and-tests)

---

## 1. What's included

**Public pages**

| Page | URL |
| --- | --- |
| Home | `/` |
| About GSR Fireworks | `/about` |
| Our Products (search, green-only filter, pagination) | `/products` |
| Product Categories | `/categories` and `/category/<name>` |
| Product page (photos, enquiry form, WhatsApp) | `/product/<name>` |
| Product Gallery (albums, lightbox) | `/gallery` |
| Festivals & Celebrations | `/festivals` |
| Safety Information | `/safety` |
| Legal & Licensing Information | `/legal` |
| Contact Us | `/contact` |
| FAQ | `/faq` |
| Privacy Policy | `/privacy-policy` |
| Terms & Conditions | `/terms` |
| Sitemap / robots | `/sitemap.xml`, `/robots.txt` |

**Homepage:** full-screen hero with an animated fireworks sky (and your own banner photos once uploaded), "LIGHT UP YOUR CELEBRATIONS", **Explore Products** and **Contact on WhatsApp** buttons, featured categories, featured products, about, safety-first section, gallery, legal compliance, FAQ, contact call-to-action and footer.

**WhatsApp:** floating button on every page, header button, hero and contact buttons, a pre-filled general message, and a per-product "Enquire" button that pre-fills the product name and link. The number and message are editable in admin.

**Admin dashboard (`/admin`)**

- Dashboard: total / published / unpublished products, total and new enquiries, recent enquiries, setup checklist.
- Products: add, edit, delete, main photo plus up to 12 extra photos, category, description, pack size, availability, green/eco badge, publish/unpublish, feature on homepage, display order, SEO fields, display price (shown only when allowed), and bulk actions.
- Categories, homepage banners, gallery (multi-photo upload, albums, captions), festivals, FAQ.
- Enquiries: search, filter by status and date, open, reply on WhatsApp/call/email, status and private notes, delete, CSV export.
- Website content: logo, favicon, all homepage text, about, contact details, WhatsApp number and message, social links, catalogue and price settings, legal and licence details, safety page, festivals page, privacy policy, terms, SEO title and description, social share image, Google Analytics 4, Search Console, footer and announcement bar.
- Profile and password change; database and photo backup downloads.

**Where real information is still needed:** nothing was uploaded for this build, so no product photos, logo, licence details or shop photos exist yet. Every one of these is an editable field in the admin panel, and the dashboard's **Setup checklist** lists what is still missing. The site never invents products, reviews, ratings, licence numbers or years in business: blank fields are simply hidden.

## 2. Technology and why

| Part | Choice |
| --- | --- |
| Server | PHP 8.1+ (tested on 8.3), no framework and no Composer packages |
| Database | MySQL 5.7+ / MariaDB 10.3+ (tested on MariaDB 10.11) |
| Front end | Server-rendered HTML, one CSS file, one small JavaScript file (no libraries) |
| Fonts | Cinzel (headings) and Inter (body), self-hosted (no Google Fonts requests) |
| Images | Every upload is re-encoded to WebP in two sizes with PHP GD |

The Hostinger plan on this account (**Premium Web Hosting**) runs PHP and MySQL but **not Node.js**. Next.js would need an upgrade to the Business or Cloud plan. PHP + MySQL is the same proven setup as the account's other sites, deploys by copying files, and needs no build step. It loads fast: each page is a single HTML response with one CSS and one JS file.

## 3. Folder structure

```
GSR Cracker/
├── README.md               this guide
├── .env.example            configuration template (copy to .env)
├── tools/
│   ├── dev-router.php      local development server router
│   └── e2e-test.js         end-to-end browser test (Playwright)
└── public_html/            ← upload the CONTENTS of this folder to Hostinger's public_html
    ├── index.php           front controller (all page requests)
    ├── .htaccess           HTTPS, clean URLs, blocked folders, caching, security headers
    ├── .user.ini           PHP upload limits
    ├── assets/             css/, js/, fonts/, img/ (logo mark, placeholder, share image, icons)
    ├── uploads/            photos uploaded from admin (scripts can never run here)
    └── app/                private code (blocked from browsers)
        ├── bootstrap.php   config, database, session, security headers
        ├── site.php        public pages, enquiry handling, sitemap/robots
        ├── admin.php       admin dashboard
        ├── install.php     one-time web installer (only with SETUP_KEY, only before an admin exists)
        ├── cli.php         command-line tools: install, create-admin, reset-password, backup
        ├── schema.sql      database tables
        ├── seed.php        starter categories, FAQs and festivals
        ├── lib/            helpers, db, settings (and default page text), security, auth, images, text, backup
        └── views/          page templates (site/, admin/, partials/)
```

## 4. Database schema

Defined in `public_html/app/schema.sql`:

| Table | Holds |
| --- | --- |
| `admins` | admin users (bcrypt password hashes, last login, password-changed time) |
| `login_attempts` | failed and successful sign-ins, used for lockouts (IP stored only as a keyed hash) |
| `settings` | every editable piece of website text and configuration (key/value) |
| `categories` | product categories with photo, order, visibility |
| `products` | product information, photo, availability, green flag, published/featured, optional display price, SEO |
| `product_images` | extra photos per product |
| `gallery` | gallery photos with caption, album, order |
| `banners` | homepage hero photos with optional highlight text and link |
| `faqs` | questions and answers |
| `festivals` | festival and celebration cards |
| `enquiries` | contact/product enquiries with consent time, status, admin note |

## 5. Install on Hostinger

> **Current live setup (deployed 30 November 2026):** website `gsrfireworks.in` on Hostinger account `u579399784`, database `u579399784_gsrfireworks`, configuration in `public_html/app/.env` on the server (blocked from browsers; not in Git). Details are in `.hostinger/site.json`. The steps below are for a fresh install or a move to another account.

These steps use hPanel. Commands assume you are in the website folder over SSH (hPanel → Advanced → SSH Access).

1. **Add the website.** hPanel → Websites → Add website → choose *Empty PHP/HTML website* (or "Other") and select the domain **gsrfireworks.in**. Wait until setup finishes.
2. **Set PHP version.** hPanel → Advanced → PHP Configuration → choose **PHP 8.2 or 8.3**. Make sure the extensions `pdo_mysql`, `gd`, `fileinfo`, `mbstring` and `zip` are ticked (they are by default).
3. **Create the database.** hPanel → Databases → Management → create a database (e.g. `u123456789_gsr`) and a user with a strong password. Note the three values.
4. **Upload the files.** hPanel → Files → File Manager → `domains/gsrfireworks.in/public_html` → delete the default `index.html`/`default.php` → upload a zip of the *contents* of this project's `public_html/` folder and **Extract**. You should now see `public_html/index.php`, `public_html/app/`, `public_html/assets/`, `public_html/uploads/`.
5. **Create the configuration file.** Create the folder `domains/gsrfireworks.in/gsr-private/` (next to `public_html`, **not inside it**) and in it a file named `.env`, using `.env.example` as the template:
   - `APP_URL=https://gsrfireworks.in`
   - `APP_SECRET=` a random 64-character string (`php -r "echo bin2hex(random_bytes(32));"`, or any password generator)
   - `DB_HOST=127.0.0.1`, `DB_NAME`, `DB_USER`, `DB_PASS` from step 3
   - optional `NOTIFY_EMAIL=` to get each enquiry by email
6. **Create the tables and the admin account.** Pick one:
   - **SSH (recommended):**
     ```bash
     cd ~/domains/gsrfireworks.in/public_html
     ```
     ```bash
     php app/cli.php install
     ```
     ```bash
     php app/cli.php create-admin gsradmin
     ```
   - **Browser (no SSH):** add `SETUP_KEY=` with a long random value to `.env`, open `https://gsrfireworks.in/install`, enter the key and choose your admin username and password, then **delete the `SETUP_KEY` line**. The page refuses to work once an admin exists.
7. **Folder permissions.** `uploads/` must be writable by PHP (755 is normal on Hostinger). `.env` should be 600 or 640.
8. **SSL.** hPanel → Security → SSL → install the free certificate for gsrfireworks.in and www.gsrfireworks.in. The `.htaccess` file then sends every visitor to `https://gsrfireworks.in`.
9. **Test.** Open the website, every menu page, `/sitemap.xml`, send a test enquiry from `/contact`, then check it appears in `/admin` → Enquiries. Delete the test enquiry afterwards.

**Updating later:** upload only the changed files. **Never** delete or overwrite `uploads/` or `gsr-private/.env`; they hold your photos and settings.

## 6. Connect the domain gsrfireworks.in

The domain is registered at Hostinger on this account, so:

1. hPanel → Domains → gsrfireworks.in → **DNS / Nameservers**. Use Hostinger nameservers (`ns1.dns-parking.com`, `ns2.dns-parking.com`), which is the default for domains bought at Hostinger.
2. When the website is added in step 5.1, Hostinger creates the `A` record for `@` and the `CNAME` for `www` automatically. Do not delete existing `MX` or `TXT` records if you set up email.
3. DNS changes can take up to 24 hours (usually minutes). Check with `https://gsrfireworks.in` and `https://www.gsrfireworks.in`; both should end on `https://gsrfireworks.in`.
4. If the domain were ever moved to another registrar, point its nameservers back to Hostinger, or create an `A` record for `@` with the IP shown in hPanel → Websites → gsrfireworks.in → Dashboard, plus a `CNAME` for `www` to `gsrfireworks.in`.

## 7. First things to do in the admin panel

Sign in at **https://gsrfireworks.in/admin** and work through the dashboard's **Setup checklist**:

1. **Website content → Brand & general:** upload the logo (PNG with transparent background is best) and favicon.
2. **Homepage banners:** upload 2–4 wide photos (shop front, product displays, celebrations you own the rights to).
3. **Categories:** rename, reorder or hide the starter categories, and add a photo to each.
4. **Products:** add real products with photos. Leave products unpublished until they are ready.
5. **Gallery:** upload photos and put them in albums.
6. **Website content → About:** check the text, add a shop/team photo, and fill in the year established and owner only if correct.
7. **Website content → Contact:** add the full address, PIN code, Google Maps link and embed, business hours and email.
8. **Website content → Legal & licensing:** enter licence details **only after checking them against the actual licence document**. Blank fields are hidden.
9. **Website content → Catalogue & prices:** leave "Show display prices" off unless showing prices is legally permitted.
10. **Website content → Privacy & terms:** review the policies (have them checked by your advisor if possible).

## 8. Google Search Console and Analytics

- **Search Console:** go to search.google.com/search-console → Add property → URL prefix `https://gsrfireworks.in` → *HTML tag* method → paste the `content="…"` value into Admin → Website content → SEO & analytics → *Google Search Console verification code* → Save → Verify. Then submit `https://gsrfireworks.in/sitemap.xml` under Sitemaps.
- **Google Analytics 4:** create a GA4 property and a Web data stream for `https://gsrfireworks.in`, copy the Measurement ID (`G-XXXXXXXXXX`) into Admin → SEO & analytics. Analytics loads only when an ID is set, and WhatsApp/phone button clicks are recorded as `contact_click` events.
- **Google Business Profile:** create or claim "GSR Fireworks" at business.google.com with the same name, address and phone as the website. This matters most for "fireworks Dhupguri" searches.
- **Built in:** search-friendly URLs, page titles and descriptions, canonical links, Open Graph and Twitter cards, a 1200×630 share image, image alt text, `Store` (LocalBusiness) structured data built only from facts entered in admin, BreadcrumbList and FAQPage data, `sitemap.xml` and `robots.txt` (admin is excluded).

## 9. Security

- **Admin sign-in:** passwords stored with bcrypt; session ID regenerated on sign-in; sign-out after 2 hours of inactivity; changing the password signs out other devices; lockout after 5 failed attempts per username or 10 per IP in 15 minutes; admin pages send `noindex` and `no-store`.
- **Server-side checks on every admin page and action**, not only hidden links. All changes require POST plus a CSRF token, and requests from another origin are refused.
- **Database:** every query uses prepared statements; the database user needs rights only to its own database.
- **Output escaping** everywhere. Admin text fields support simple formatting but cannot inject HTML or scripts. Links entered in admin must be `https://` or site-relative.
- **Uploads:** type checked by file contents (not the name), size and resolution limits, re-encoded to WebP (this strips hidden code and EXIF/location data), random file names, and `uploads/.htaccess` stops scripts from running there.
- **Enquiry form:** server-side validation (Indian mobile format, lengths, link limit), required consent, a CSRF token, a hidden bot trap, a minimum fill time and a limit of 5 enquiries per hour per visitor. IP addresses are stored only as keyed hashes. CSV export neutralises spreadsheet formulas.
- **Headers:** Content-Security-Policy (scripts only from this site, plus Google Analytics when enabled), HSTS on HTTPS, X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy.
- **Secrets:** stay in `.env` outside the web root; nothing secret is ever sent to the browser. `app/`, dotfiles and `.sql`/`.env`/`.md` files are blocked by `.htaccess`.

## 10. Backups and maintenance

- **Automatic:** Hostinger takes regular automatic backups (hPanel → Files → Backups) that you can restore from.
- **From admin:** Admin → Backup → download the database (`.sql.gz`) and photos (`.zip`). Do this monthly and before big changes; keep copies off the server (Google Drive or your computer). The database file includes admin password hashes and customer enquiries, so keep it private.
- **Over SSH:**
  ```bash
  php app/cli.php backup
  ```
  This writes to `~/domains/gsrfireworks.in/gsr-backups/` (outside the website) and keeps the 10 newest backups. You can schedule it weekly in hPanel → Advanced → Cron Jobs with `php /home/<user>/domains/gsrfireworks.in/public_html/app/cli.php backup`.
- **Restore:** hPanel → Databases → phpMyAdmin → select the database → Import → choose the `.sql.gz` file. Unzip photos back into `public_html/uploads/`.
- **Forgot the admin password:**
  ```bash
  php app/cli.php reset-password gsradmin
  ```
- **Every season:** update products and availability, review the Legal and Festivals text against the latest Supreme Court, WBPCB and district notices, check the licence details and validity, and clear old enquiries you no longer need (privacy).
- **Every few months:** keep PHP on a supported version in hPanel and check Search Console for errors.

## 11. Local development and tests

Requirements: PHP 8.1+ with `pdo_mysql`, `gd`, `fileinfo`, `mbstring`; MySQL or MariaDB.

1. Create a local database and a `public_html/app/.env` with `APP_ENV=development`, `APP_URL=http://127.0.0.1:8080` and the database details.
2. Create the tables and an admin account:
   ```bash
   php public_html/app/cli.php install
   ```
   ```bash
   php public_html/app/cli.php create-admin gsradmin
   ```
3. Start the server:
   ```bash
   php -S 127.0.0.1:8080 -t public_html tools/dev-router.php
   ```
4. Run the end-to-end test (needs Node.js and Playwright, on a fresh test database):
   ```bash
   BASE_URL=http://127.0.0.1:8080 ADMIN_USER=gsradmin ADMIN_PASS='your-password' node tools/e2e-test.js
   ```
   It checks every public page (status, no horizontal scrolling, WhatsApp links, structured data, security headers), the admin sign-in and lockout message, product create/edit/upload/price rules, rejection of fake image uploads, banners, gallery, content settings and unsafe links, a real enquiry from a phone-sized browser, server-side validation, enquiry status, CSV export, CSRF protection, blocked private files, and photo clean-up on delete.
