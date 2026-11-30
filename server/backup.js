// Full backup / restore of the store: every table (except sessions) plus uploaded images.
import fs from 'node:fs';
import path from 'node:path';
import { BACKUP_TABLES, tx } from './db.js';
import { HttpError } from './http.js';

const FILE_RE = /^[a-z0-9][a-z0-9._-]{0,120}\.(png|jpe?g|webp|gif|svg)$/i;

export function createBackup(db, uploadsDir, { includeUploads = true } = {}) {
  const tables = {};
  for (const t of BACKUP_TABLES) tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  const uploads = {};
  if (includeUploads && fs.existsSync(uploadsDir)) {
    for (const f of fs.readdirSync(uploadsDir)) {
      if (FILE_RE.test(f)) uploads[f] = fs.readFileSync(path.join(uploadsDir, f)).toString('base64');
    }
  }
  return { app: 'sova-mart', format: 1, created_at: new Date().toISOString(), schema: db.prepare('PRAGMA user_version').get().user_version, tables, uploads };
}

export function restoreBackup(db, uploadsDir, data) {
  if (!data || data.app !== 'sova-mart' || data.format !== 1 || typeof data.tables !== 'object') throw new HttpError(400, 'This file is not a Sova Mart backup');
  const users = data.tables.users;
  if (!Array.isArray(users) || !users.some((u) => u.role === 'admin' && u.active)) throw new HttpError(400, 'Backup has no active admin account – refusing to restore');
  const counts = {};
  tx(db, () => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    for (const t of [...BACKUP_TABLES].reverse()) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare('DELETE FROM sessions').run();
    for (const t of BACKUP_TABLES) {
      const rows = data.tables[t];
      if (!Array.isArray(rows)) { counts[t] = 0; continue; }
      const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
      for (const row of rows) {
        const keys = Object.keys(row).filter((k) => cols.includes(k));
        if (!keys.length) continue;
        db.prepare(`INSERT INTO ${t}(${keys.join(',')}) VALUES(${keys.map(() => '?').join(',')})`).run(...keys.map((k) => row[k]));
      }
      counts[t] = rows.length;
    }
    const fk = db.prepare('PRAGMA foreign_key_check').all();
    if (fk.length) throw new HttpError(400, `Backup has ${fk.length} broken references – restore cancelled`);
  });
  let files = 0;
  if (data.uploads && typeof data.uploads === 'object') {
    fs.mkdirSync(uploadsDir, { recursive: true });
    for (const [name, b64] of Object.entries(data.uploads)) {
      if (!FILE_RE.test(name) || typeof b64 !== 'string') continue;
      fs.writeFileSync(path.join(uploadsDir, path.basename(name)), Buffer.from(b64, 'base64'));
      files++;
    }
  }
  return { tables: counts, files };
}
