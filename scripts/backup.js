// Usage: npm run backup [-- --keep 14]
// Writes backups/sova-mart-backup-<timestamp>.json and keeps the newest N files (default 14).
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../server/db.js';
import { createBackup } from '../server/backup.js';
import { DB_FILE, UPLOADS_DIR, BACKUP_DIR } from './common.js';

const keepArg = process.argv.indexOf('--keep');
const keep = keepArg > -1 ? Number(process.argv[keepArg + 1]) || 14 : 14;
const db = openDb(DB_FILE);
const data = createBackup(db, UPLOADS_DIR);
db.close();
fs.mkdirSync(BACKUP_DIR, { recursive: true });
const file = path.join(BACKUP_DIR, `sova-mart-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify(data));
const rows = Object.values(data.tables).reduce((n, t) => n + t.length, 0);
console.log(`Backup written: ${file} (${rows} records, ${Object.keys(data.uploads).length} images)`);
const old = fs.readdirSync(BACKUP_DIR).filter((f) => f.startsWith('sova-mart-backup-')).sort().reverse().slice(keep);
for (const f of old) fs.unlinkSync(path.join(BACKUP_DIR, f));
if (old.length) console.log(`Removed ${old.length} old backup(s)`);
