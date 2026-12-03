// Authentication: scrypt password hashing, server-side sessions, roles and login throttling.
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const SESSION_DAYS = 30;

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(String(password), salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(String(password), Buffer.from(salt, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(expected, actual);
}

const sha256 = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('INSERT INTO sessions(id_hash, user_id, expires_at, created_at) VALUES(?,?,?,?)')
    .run(sha256(token), userId, now + SESSION_DAYS * 86400e3, now);
  // Opportunistic cleanup of expired sessions.
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  return token;
}

export function sessionUser(db, token) {
  if (!token || token.length > 200) return null;
  const row = db.prepare(`
    SELECT u.id, u.email, u.name, u.phone, u.role, u.active, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?`).get(sha256(token));
  if (!row || row.expires_at < Date.now() || !row.active) return null;
  return { id: row.id, email: row.email, name: row.name, phone: row.phone, role: row.role };
}

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(token));
}

export function destroyUserSessions(db, userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

// Role-based access control. "admin" has every permission.
export const PERMISSIONS = {
  dashboard: 'View dashboard',
  catalog: 'Manage products, categories, brands and uploads',
  orders: 'Manage orders',
  reports: 'View and export reports',
  content: 'Manage banners, pages and testimonials',
  messages: 'Read contact messages, subscribers and stock alerts',
  pricing: 'Bulk pricing and coupons',
  users: 'Manage users and roles',
  settings: 'Store settings',
  backup: 'Backup and restore',
};
export const ROLE_PERMISSIONS = {
  admin: Object.keys(PERMISSIONS),
  staff: ['dashboard', 'catalog', 'orders', 'reports', 'content', 'messages'],
  customer: [],
};

export function can(user, perm) {
  return !!user && (ROLE_PERMISSIONS[user.role] || []).includes(perm);
}

// Simple in-memory throttle: max attempts per key per window.
export function createThrottle({ max = 10, windowMs = 15 * 60e3 } = {}) {
  const hits = new Map();
  return {
    check(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.reset < now) return true;
      return entry.count < max;
    },
    fail(key) {
      const now = Date.now();
      const entry = hits.get(key);
      if (!entry || entry.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
      else entry.count++;
      if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    },
    reset(key) { hits.delete(key); },
  };
}
