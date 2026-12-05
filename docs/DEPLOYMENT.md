# Deployment guide

Sova Mart is a Next.js application with a PostgreSQL database. It runs on any host that can run Node.js 20 or newer:
- a VPS (Ubuntu),
- a Docker host,
- a managed Node platform with a managed Postgres.

## 1. Requirements

| Requirement | Details |
|---|---|
| Node.js | 20 LTS or 22 LTS |
| PostgreSQL | 14 or newer. Managed options include Neon, Supabase, RDS, DigitalOcean, or Postgres on the same VPS. |
| Memory | About 1 GB RAM for the app. The build needs about 2 GB, so add swap on small VPSes. |
| HTTPS | A domain with HTTPS (`www.sovamart.in`). Session cookies are `Secure` in production. |
| `pg_dump` | Optional, used by `npm run db:backup`. Install it with `apt install postgresql-client`. |

## 2. Environment variables

Copy `.env.example` to `.env` on the server and fill it in.

**Never commit `.env`.** It is in `.gitignore`. The app never sends secrets to the browser: only `RAZORPAY_KEY_ID`, which is public by design, is handed to Razorpay Checkout.

### Required

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | `postgresql://user:password@host:5432/sovamart?schema=public` |
| `SITE_URL` | `https://www.sovamart.in`. Used for canonical URLs, the sitemap, share links, QR codes and WhatsApp links. |
| `APP_SECRET` | 32+ random bytes (`openssl rand -hex 32`). Signs catalogue-access cookies and order links. **Changing it invalidates existing share/order links and catalogue unlocks.** |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The first Super Admin, used only by `npm run db:seed`. Change the password after first login. |

### Optional

All other variables are optional. See *Integrations* below.

## 3. First install (Ubuntu VPS example)

1. Get the code and install dependencies:

   ```bash
   git clone <repo> sova-mart
   cd sova-mart
   npm ci
   cp .env.example .env
   nano .env
   ```

2. Create the database tables and the first admin:

   ```bash
   npx prisma migrate deploy
   npm run db:seed          # creates the first Super Admin; SEED_DEMO_DATA must stay "false" in production
   ```

3. Optionally, import categories and contact details from the old PHP site:

   ```bash
   npm run legacy:import
   ```

4. Build:

   ```bash
   npm run build
   ```

### Start the server

`next.config.ts` uses `output: "standalone"`.

1. Copy the static files next to the standalone server:

   ```bash
   cp -r public .next/standalone/
   cp -r .next/static .next/standalone/.next/
   ```

2. Run it with a process manager, from the project root so `./uploads` resolves:

   ```bash
   npm i -g pm2
   PORT=3000 pm2 start .next/standalone/server.js --name sovamart --cwd "$(pwd)"
   pm2 save && pm2 startup
   ```

3. Keep `UPLOAD_DIR` as an **absolute path**, for example `/var/www/sovamart/uploads`, so uploads survive rebuilds.

### Reverse proxy (nginx) and HTTPS

```nginx
server {
  server_name www.sovamart.in sovamart.in;
  client_max_body_size 30m;            # product images / Excel imports
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
  }
}
```

Then get a certificate:

```bash
sudo certbot --nginx -d sovamart.in -d www.sovamart.in
```

The CSRF check compares the request `Origin` with `Host` / `X-Forwarded-Host`. The proxy must pass `Host` through unchanged, as above.

Rate limiting uses the client IP from `X-Forwarded-For`. Expose the app **only** through the proxy: bind it to 127.0.0.1 or firewall port 3000.

## Hostinger (Business / Cloud web hosting)

The site runs as a Hostinger Node.js app. Hostinger web hosting has no PostgreSQL, so use an external database such as Neon or Supabase.

1. **Build settings:**
   - Framework: Next.js. Node: 22. Package manager: npm.
   - Build script: **`build:hostinger`**.
   - That script applies database migrations, and creates the first Super Admin when `SEED_ADMIN_EMAIL` is set, before `next build`. Every rebuild is safe, because both steps skip work already done.
2. **Environment variables** go in hPanel → Websites → *site* → Node.js → Environment variables:
   - `DATABASE_URL`
   - `SITE_URL`
   - `APP_SECRET`
   - `UPLOAD_DIR`: an absolute path outside `public_html`, such as `/home/<user>/domains/<site>/uploads`, so uploads survive deploys.
   - `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. You can delete the password after the first build.
   - Any optional integration keys.

   After changing them, redeploy, because migrations run during the build.
3. **Deploying:** Git auto-deploy from the `main` branch, or upload a source archive (`git archive --format=zip HEAD`) and start a build.

## 4. Updating

```bash
git pull
npm ci
npx prisma migrate deploy
npm run build
cp -r public .next/standalone/
cp -r .next/static .next/standalone/.next/
pm2 restart sovamart
```

Take a backup before every update. See [BACKUP.md](BACKUP.md).

## 5. Scheduled jobs (cron)

Back up nightly:

```cron
30 2 * * * cd /var/www/sovamart && /usr/bin/npm run db:backup >> /var/log/sovamart-backup.log 2>&1
```

Expired quotations are marked automatically when the Quotations page is opened. Expired rate-limit rows are swept occasionally as part of normal requests, so no separate cleanup job is needed.

## 6. Health check and monitoring

- `GET /api/health` returns `{"status":"ok","db":"ok"}`. Point an uptime monitor at it.
- Application errors are stored in the database and appear in **Admin → Audit & errors → Error log**. pm2 logs (`pm2 logs sovamart`) hold the rest.

## Integrations

Every integration below is optional. Without credentials, the platform uses the fallback listed for each one and **does not pretend** to send or charge anything.

### WhatsApp Business Cloud API (Meta)

**Variables:**
- `WHATSAPP_TOKEN`: a permanent system-user token.
- `WHATSAPP_PHONE_NUMBER_ID`.
- `WHATSAPP_API_VERSION`: default `v21.0`.
- `WHATSAPP_OTP_TEMPLATE`: optional. An approved *authentication* template with one code parameter.

**Getting credentials:**
1. In Meta Business Manager, add a WhatsApp Business account and a phone number.
2. Create a system user with the `whatsapp_business_messaging` permission.
3. Generate a token for it.

**When configured:**
- Order confirmations, status updates, quotation messages, customer approval notices and catalogue shares are sent through the API.
- Staff see straight away whether Meta accepted the message. Failed sends are recorded in **Admin → Audit & errors → Error log**.

**Limitations:**
- Meta only lets businesses send free-form messages inside a 24-hour window after the buyer last wrote. Outside that window Meta requires an approved template, and the send fails. The failure is recorded in the log, and staff can use the click-to-chat link instead.
- Delivery and read receipts need a webhook. That webhook is **not** implemented. The log shows "sent" (accepted by Meta), not "delivered".

**Fallback (not configured):**
- Every "Send on WhatsApp" action opens a `wa.me` click-to-chat link with the message pre-filled. A person presses send.
- The buyer's "Order on WhatsApp" opens a chat with the business number, which is set in **Settings → Business**.

### SMS OTP (MSG91)

**Variables:** `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` (a DLT-approved OTP template).

**When configured:** registration, OTP login, password reset and OTP-protected catalogues send codes by SMS. Codes are hashed and expire.

**Fallback:**
- If WhatsApp is configured with `WHATSAPP_OTP_TEMPLATE`, OTPs go by WhatsApp instead.
- With neither configured:
  - OTP features show a clear "not available" message.
  - Password login and password registration still work. Registration then skips the OTP step automatically.
  - OTP-protected catalogues cannot be unlocked; use password catalogues instead.

**`OTP_DEV_ECHO=true`** returns the code in the API response, for local development only. **Never enable it in production.**

### Razorpay (online payments)

**Variables:** `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.

**Setup:**
1. In the Razorpay Dashboard, go to **Settings → API keys**.
2. Under **Webhooks**, add `https://www.sovamart.in/api/webhooks/razorpay` with the event `payment.captured` and a secret. Put that secret in `RAZORPAY_WEBHOOK_SECRET`.

**When configured:**
- Order pages show **Pay online**.
- The server creates the Razorpay order for the amount due, verifies the checkout signature, and confirms the payment amount and status with the Razorpay API.
- The payment is recorded once, keyed by payment id, and the order's payment status is updated.
- The webhook records payments even if the buyer closes the browser.

**Limitations:** refunds are **recorded** in the admin ledger, not executed. Issue the actual refund in the Razorpay Dashboard.

**Fallback:**
- Buyers pay by UPI or bank transfer using the details in **Settings → Business**.
- They submit the UTR/reference on the order page.
- Staff confirm it under **Payments**.

### S3-compatible storage

**Variables:**
- `STORAGE_DRIVER=s3`.
- `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
- `S3_ENDPOINT`: for R2, Spaces or MinIO.
- `S3_PUBLIC_URL`: the public bucket or CDN URL.

**Fallback:** with `STORAGE_DRIVER=local`, images are stored in `UPLOAD_DIR` and served from `/media/...`. Include that folder in backups.

### Email

The platform does not send email. All notifications are WhatsApp, either through the API or as click-to-chat links. Customer email addresses are stored and printed on documents only.

## Security checklist for go-live

- [ ] Use a strong, unique `APP_SECRET` and database password. Keep `.env` readable only by the app user (`chmod 600 .env`).
- [ ] Change the seeded Super Admin password. Give each staff member their own account with the narrowest role that fits.
- [ ] Set `SEED_DEMO_DATA=false` and `OTP_DEV_ECHO=false`.
- [ ] Serve over HTTPS only. Don't publish port 3000.
- [ ] Database not reachable from the internet, or reachable over TLS with an IP allow-list.
- [ ] Nightly backups configured and a restore tested ([BACKUP.md](BACKUP.md)).
- [ ] Business details, GSTIN, bank/UPI details and invoice prefix set in **Admin → Settings**.
