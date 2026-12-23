# Deployment (Hostinger)

The site runs on any PHP 8.1+ host with MySQL 5.7+/MariaDB 10.3+ and Apache/LiteSpeed `.htaccess` support. These steps are for the current Hostinger plan (sovamart.in).

## First installation

1. **Create a database**: hPanel → Websites → sovamart.in → Databases → MySQL Databases. Note the database name, user and password (names are prefixed with your account, e.g. `u579399784_sovamart`).
2. **Upload the files** into `public_html/` (File Manager, FTP, or Git deployment). Do not upload `dev/`, `.git/` or a local `api/config.php`.
3. **Create the config file**: copy `api/config.sample.php` to `api/config.php` and fill in:
   - `db.host` = `127.0.0.1` (the database is on the same server; never use the external `srvNNNN.hstgr.io` host)
   - `db.name`, `db.user`, `db.pass` from step 1
   - `app_key` = 64 random hex characters
   - `install_token` = a long random string (used once)
   - `site_url` = `https://www.sovamart.in`

   Safer option: put this file **one folder above** `public_html` as `sovamart-config.php`. The app checks there first.
4. **Run the installer** (creates tables, roles, categories, the starting catalogue and the first Super Admin):
   - With SSH: `php public_html/api/install.php --name="Owner" --email=admin@sovamart.in`
   - Without SSH: send a POST request to `https://www.sovamart.in/api/install.php` with form fields `token`, `name` and `email`. The response contains a temporary password. The installer locks itself after the first admin is created. Afterwards, remove `install_token` from the config.
5. **Sign in** at `https://www.sovamart.in/admin/` and set your own password when asked. Then turn on two-factor sign-in under *My profile & security*.
6. **Cron (recommended)**: hPanel → Advanced → Cron Jobs → every 5 minutes:
   `php /home/USERNAME/domains/sovamart.in/public_html/api/cron.php`
   This applies scheduled prices and publishing on time and makes the daily automatic backup. The site also runs these jobs during normal traffic, so cron is a safety net.
7. Check *System & backups* in the admin. All health checks should be green.

## Updating the code later

> ⚠️ **Do not use Hostinger's “deploy archive” or a fresh Git deployment on the live site.** Those replace the *whole* `public_html` folder, which would delete `api/config.php`, every uploaded product photo in `uploads/` and the backups in `storage/`.

- Upload only the changed files over the old ones (File Manager, FTP/SFTP, or the file-upload API). **Never delete or overwrite** `api/config.php`, `uploads/` or `storage/`: they hold your settings, product photos and backups.
- If the update includes new files in `api/migrations/`, run `php api/install.php --migrate` (or POST to the installer with the token again). Migrations are tracked, so running it twice is safe.
- Take a backup first (*System & backups → Back up now*).
- After updating, *System & backups → Clear website cache*.

### Pages for AI agents

`/llms.txt`, `/mcp` (read-only MCP server), `/.well-known/mcp/server-card.json` and the Markdown homepage come from `api/lib/agents.php` and `api/routes/agents.php`. When updating by hand, upload `api/lib/agents.php` **first**: `api/index.php` and `api/render.php` need it. Upload `.htaccess` last.

- Social profiles in the structured data (`sameAs`): fill in *Website design → Contact & social* in the admin.
- Content use (`Content-Signal` in robots.txt): the default is `search=yes, ai-train=no`. To change it, add your own `Content-Signal:` line under *SEO & marketing → Extra robots.txt rules*.

### The test site (new.sovamart.in)

This site is deployed automatically from the `main` branch, which can replace all of `public_html`. Its config is therefore kept one folder above, in `domains/new.sovamart.in/sovamart-config.php`, and it uses its own database, separate from the live store. Uploaded photos and videos are kept outside `public_html` too: the config has `'upload_dir' => __DIR__ . '/sovamart-uploads'`. Their addresses stay `/uploads/…` and `api/upload.php` serves them. Files found in `public_html/uploads/` are moved there on the next API request; nothing is overwritten. Do not remove `upload_dir` from the config without first copying the files back to `public_html/uploads/`.

### A second shop on the same files (siliguritoys.online)

`siliguritoys.online` is a parked domain of `new.sovamart.in`, so it does not use a website slot of the hosting plan. It runs on the same code but is a separate shop: `api/lib/core.php` (`OTHER_SHOPS`) and `.htaccess` recognise the host, and everything else comes from its own config in `domains/new.sovamart.in/siliguritoys.online-config.php`:

- `db`: its own database. `upload_dir` and `storage_dir`: its own folders, both outside `public_html`. `site_url` and its own `app_key`.
- `copy_from`: the main shop's config file, `first_settings`: the new shop's name, contact and payment settings, and `install_token`. These three are only used once, to fill the empty database: POST `token` and `copy=1` to `https://siliguritoys.online/api/install.php`. Products, photos, settings and the Super Admin sign-in are copied; orders and customers are not. Repeat the request until it answers `files_left: 0`. Remove `install_token` afterwards.

Create the config **before** parking the domain. Without it the shop stays closed instead of opening on the main shop's data. A code change in `main` updates both shops. Deleting `new.sovamart.in` also takes this shop offline.

## Security checklist

- `api/config.php`, `api/lib`, `api/routes`, `api/migrations`, `storage/` and `dev/` are blocked by `.htaccess` (the server returns 403 Forbidden for them). Check that `https://www.sovamart.in/api/config.php` and `https://www.sovamart.in/storage/` return 403.
- Uploaded files are re-encoded images or checked MP4/WebM videos with random names; `uploads/.htaccess` stops scripts from running there.
- HTTPS is required for the admin. Session cookies are `Secure`, `HttpOnly`, `SameSite=Strict`.
- Keep one or two Super Admins only; give staff the narrowest role that fits.
- Card numbers and UPI PINs are never collected or stored. Only UPI transaction references (UTR) are recorded.

## Online payment gateway (optional)

The checkout supports COD and UPI (with your QR code and a pay-in-app link). To accept cards and netbanking automatically, connect a gateway such as Razorpay. That needs a merchant account and server-side signature verification. Until it is connected, keep *Online payment gateway* switched off under *Payments → Payment & delivery settings*.
