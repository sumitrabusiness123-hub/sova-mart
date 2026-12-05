# Backup & restore

There are two kinds of backup.

**1. Database dump (`pg_dump`). Use this for disaster recovery.**

- Run `npm run db:backup`. It writes:
  - `backups/sovamart-YYYY-MM-DDTHH-MM.dump`, a PostgreSQL custom-format, compressed dump;
  - with local storage, `backups/sovamart-uploads-….tar.gz`, containing the product images, banners and logos.
- The newest `BACKUP_KEEP` files are kept (default 14). Set `BACKUP_DIR` to write somewhere else.
- The database password is passed to `pg_dump` through an environment variable, never on the command line.
- Requires `pg_dump`: `apt install postgresql-client`, matching the server's major version.

**2. JSON export (Admin → Settings → Download backup). Use this for an off-site archive or for migration.**

- A gzipped JSON file of all business data: settings, users, customers, products, catalogues, orders, payments, stock, pages and logs.
- Sessions, OTPs and rate-limit counters are excluded.
- Available only to roles with the **Download backups** permission (Super Admin by default). Every download is written to the audit log.
- **The file contains password hashes and customer data: store it privately.**
- It is a readable archive. There is no one-click import from it; use the `pg_dump` backup to restore.

## Schedule

Run the backup nightly with cron, then copy it off the server:

```cron
30 2 * * * cd /var/www/sovamart && /usr/bin/npm run db:backup >> /var/log/sovamart-backup.log 2>&1
0  3 * * * rclone copy /var/www/sovamart/backups remote:sovamart-backups --max-age 25h
```

- Keep at least one copy **off the server**: S3/R2/Drive via `rclone`, or another machine.
- Managed Postgres providers (Neon, Supabase, RDS) also keep their own point-in-time backups. Turn those on as well.
- With `STORAGE_DRIVER=s3`, images live in the bucket. Enable bucket versioning there instead of archiving uploads.

## Restore

1. Stop the app:

   ```bash
   pm2 stop sovamart
   ```

2. Restore the database into an empty or existing database. `--clean` drops existing objects first.

   ```bash
   pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/sovamart-2026-12-05T02-30.dump
   ```

3. Restore uploads, when using local storage. Run this from the project root (the archive contains the `uploads/` folder):

   ```bash
   tar -xzf backups/sovamart-uploads-2026-12-05T02-30.tar.gz
   ```

4. Make sure the schema matches the code, then start the app again:

   ```bash
   npx prisma migrate deploy
   pm2 start sovamart
   ```

Keep the same `APP_SECRET`. Otherwise existing catalogue share unlocks and order links stop working.

## Test the restore

Every few months, restore the latest dump into a scratch database to prove the backups work:

```bash
createdb sovamart_restore_test
pg_restore --no-owner -d sovamart_restore_test backups/<latest>.dump
psql sovamart_restore_test -c 'select count(*) from "Order";'
dropdb sovamart_restore_test
```
