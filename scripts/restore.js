// Usage: npm run restore -- path/to/backup.json --yes
// Stop the server first. Replaces ALL store data with the backup.
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { restoreBackup } from '../server/backup.js';
import { DB_FILE, UPLOADS_DIR } from './common.js';

const file = process.argv[2];
if (!file || !process.argv.includes('--yes')) {
  console.error('Usage: npm run restore -- <backup.json> --yes\nThis REPLACES all data in ' + DB_FILE + '. Stop the server first.');
  process.exit(1);
}
const db = openDb(DB_FILE);
try {
  const r = restoreBackup(db, UPLOADS_DIR, JSON.parse(fs.readFileSync(file, 'utf8')));
  console.log('Restore complete:', r.tables, `${r.files} images`);
} catch (e) {
  console.error('Restore failed:', e.message);
  process.exitCode = 1;
} finally {
  db.close();
}
