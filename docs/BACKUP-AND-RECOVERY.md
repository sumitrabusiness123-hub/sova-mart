# Backup & recovery

## What is backed up

| Data | Where it lives | How it is backed up |
| --- | --- | --- |
| Products, prices, stock, orders, customers, payments, settings, users, audit log | MySQL database | Admin backups (below) + Hostinger daily backups |
| Product photos, banners, media | `public_html/uploads/`, or the `upload_dir` folder if the config sets one | Hostinger daily file backups; download the folder occasionally |
| Configuration (database password, keys) | `api/config.php` | Keep a copy in a password manager |
| Website & admin code | GitHub repository | Every change is committed |

## Admin database backups

- **Automatic**: one backup per day, created by the cron job (or the first Super Admin sign-in of the day). The newest 30 are kept.
- **Manual**: *System & backups → Back up now*, before any big change (bulk price update, large import, restore).
- **Download** each backup with the ⬇ button and store it somewhere safe (Google Drive, a USB drive). Backups on the server are lost if the hosting account is lost.
- Files are compressed and encrypted (`sovamart-YYYYMMDD-HHMMSS-label.sql.gz.enc`) in `storage/backups/`, which the web can never access. The key comes from `app_key` in the config: **keep a private copy of the config file**, because without it those files cannot be opened.
- Only a Super Admin can download, restore or delete a backup, and download and restore ask for the password. A downloaded file is **not** encrypted: it holds all customer data, so keep it private.

## Restoring

1. *System & backups* → choose a backup → **Restore**, or **Restore from file** to upload a downloaded backup.
2. Enter your password to authorise.
3. A safety backup of the current data (`…-prerestore.sql.gz.enc`) is made automatically before restoring, so a restore can itself be undone.
4. Everything in the database returns to the moment of the backup: orders placed after it are removed. Export recent orders first if needed.

*Restore from file* accepts only files downloaded from the same shop with the same `app_key`. Import any other file (older downloads, or after a new `app_key`) with phpMyAdmin in hPanel.

## Hostinger backups

hPanel → Websites → sovamart.in → Files → Backups lets you restore files and databases from Hostinger's own daily backups. Use this if the admin itself cannot load.

## Disaster recovery (new server)

1. Create a new database and upload the code from GitHub.
2. Restore your saved `api/config.php` (same `app_key`) with the new database details.
3. Run `php api/install.php --migrate` to create the tables.
4. Sign in with any admin from the backup, or create one with the installer, and restore the latest downloaded backup from *System & backups → Restore from file*.
5. Upload the saved `uploads/` folder.

## Lost admin access

- Lost phone: sign in with the recovery code shown when two-factor sign-in was set up.
- Another Super Admin can reset your password or two-factor sign-in under *Users & roles*.
- If no Super Admin can sign in, use SSH:
  `php api/install.php --name="Owner" --email=new-admin@sovamart.in`
  This creates a new Super Admin and prints a temporary password.
