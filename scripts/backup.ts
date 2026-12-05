/**
 * Full PostgreSQL backup with pg_dump (custom format, compressed) plus a copy of local uploads.
 * Usage: npm run db:backup   → backups/sovamart-YYYY-MM-DDTHH-MM.dump (+ uploads tarball)
 * Restore: pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" backups/<file>.dump
 * Keeps the newest BACKUP_KEEP files (default 14).
 */
import "dotenv/config";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set"); process.exit(1); }
const dir = process.env.BACKUP_DIR || "backups";
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/:/g, "-");
const dump = path.join(dir, `sovamart-${stamp}.dump`);

// Pass the URL via env, not argv, so the password does not appear in the process list.
const u = new URL(url);
const env = { ...process.env, PGHOST: u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1).split("?")[0] };
execFileSync("pg_dump", ["--format=custom", "--no-owner", "--file", dump], { env, stdio: "inherit" });
console.log(`Database → ${dump} (${(statSync(dump).size / 1024).toFixed(0)} KB)`);

const uploads = process.env.UPLOAD_DIR || "uploads";
if (!process.env.S3_BUCKET && existsSync(uploads)) {
  const tar = path.join(dir, `sovamart-uploads-${stamp}.tar.gz`);
  execFileSync("tar", ["-czf", tar, uploads], { stdio: "inherit" });
  console.log(`Uploads → ${tar}`);
}

const keep = Math.max(1, parseInt(process.env.BACKUP_KEEP || "14", 10));
for (const prefix of ["sovamart-uploads-", "sovamart-2"]) {
  const files = readdirSync(dir).filter((f) => f.startsWith(prefix)).sort().reverse();
  for (const f of files.slice(keep)) { unlinkSync(path.join(dir, f)); console.log(`Removed old backup ${f}`); }
}
