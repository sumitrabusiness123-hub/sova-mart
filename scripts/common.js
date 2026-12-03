// Shared paths for CLI scripts (same defaults and env vars as the server).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DB_FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'sova.db');
export const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(ROOT, 'data', 'uploads');
export const BACKUP_DIR = process.env.BACKUP_DIR || path.join(ROOT, 'backups');
