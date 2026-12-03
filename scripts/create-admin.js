// Usage: npm run create-admin -- email@example.com "Full Name"
// Creates an admin, or promotes/resets an existing user. Prompts for the password (not echoed in history).
import readline from 'node:readline';
import { openDb } from '../server/db.js';
import { hashPassword, destroyUserSessions } from '../server/auth.js';
import { DB_FILE } from './common.js';

const [email, name = 'Store Admin'] = process.argv.slice(2);
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { console.error('Usage: npm run create-admin -- <email> ["Full Name"]'); process.exit(1); }
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const password = process.env.ADMIN_PASSWORD || await new Promise((res) => rl.question('New password (min 8 chars): ', res));
rl.close();
if (password.length < 8) { console.error('Password must be at least 8 characters'); process.exit(1); }
const db = openDb(DB_FILE);
const hash = await hashPassword(password);
const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
if (existing) {
  db.prepare("UPDATE users SET role = 'admin', active = 1, password_hash = ? WHERE id = ?").run(hash, existing.id);
  destroyUserSessions(db, existing.id);
  console.log(`Updated ${email}: now an active admin with the new password.`);
} else {
  db.prepare("INSERT INTO users(email, name, phone, password_hash, role, created_at) VALUES(?,?,'',?,'admin',?)").run(email.toLowerCase(), name, hash, Date.now());
  console.log(`Created admin ${email}.`);
}
db.close();
