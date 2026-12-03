'use strict';
// Security building blocks: password/PIN hashing, sessions, CSRF, rate limits,
// HTTP security headers, audit trail and encrypted backups.
const crypto = require('node:crypto');
const { db } = require('./db');

const IDLE_TIMEOUT_MS = 30 * 60 * 1000;        // session ends after 30 min without activity
const ABSOLUTE_TIMEOUT_MS = 12 * 60 * 60 * 1000; // and after 12 h no matter what
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;
const MAX_PIN_FAILURES = 5;                     // then the session is destroyed
const COOKIE = 'sm_sid';

// ---------- hashing (scrypt, per-secret random salt) ----------
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(String(secret), salt, 32, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}
function verifySecret(secret, stored) {
  const [alg, saltB64, keyB64] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const actual = crypto.scryptSync(String(secret), Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}
// A hash to compare against when the user doesn't exist, so timing doesn't reveal valid usernames.
const DUMMY_HASH = hashSecret(crypto.randomBytes(16).toString('hex'));

function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 200) return 'Password is too long.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}
function pinProblem(pin) {
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) return 'PIN must be 4 to 6 digits.';
  if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
    return 'PIN is too easy to guess.';
  }
  return null;
}

// ---------- sessions ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function createSession(res, req, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const csrf = crypto.randomBytes(24).toString('base64url');
  const now = Date.now();
  db.prepare(`INSERT INTO sessions (token_hash, user_id, csrf, created_at, last_seen, ip, user_agent)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(sha256(token), userId, csrf, now, now, req.ip, String(req.get('user-agent') || '').slice(0, 200));
  res.cookie(COOKIE, token, cookieOptions(req));
  return csrf;
}

function cookieOptions(req) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    secure: req.secure || process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ABSOLUTE_TIMEOUT_MS,
  };
}

function readCookie(req, name) {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function destroySession(req, res) {
  const token = readCookie(req, COOKIE);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, { ...cookieOptions(req), maxAge: undefined });
}

// Attaches req.user / req.session when a valid session cookie is present.
function loadSession(req, res, next) {
  const token = readCookie(req, COOKIE);
  if (!token) return next();
  const hash = sha256(token);
  const row = db.prepare(`SELECT s.*, u.username, u.name, u.role, u.active
                          FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(hash);
  const now = Date.now();
  if (!row || !row.active || now - row.last_seen > IDLE_TIMEOUT_MS || now - row.created_at > ABSOLUTE_TIMEOUT_MS) {
    if (row) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash);
    res.clearCookie(COOKIE, { ...cookieOptions(req), maxAge: undefined });
    return next();
  }
  db.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?').run(now, hash);
  req.session = { hash, csrf: row.csrf, locked: !!row.locked, pinFailures: row.pin_failures };
  req.user = { id: row.user_id, username: row.username, name: row.name, role: row.role };
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in.' });
  next();
}
// Blocks every data endpoint while the app lock (PIN screen) is active.
function requireUnlocked(req, res, next) {
  if (req.session && req.session.locked) return res.status(423).json({ error: 'App is locked. Enter your PIN.' });
  next();
}
function requireOwner(req, res, next) {
  if (!req.user || req.user.role !== 'owner') return res.status(403).json({ error: 'Only the owner can do this.' });
  next();
}

// CSRF: every state-changing request must echo the session's token in a header.
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.session) return next(); // unauthenticated endpoints (login/setup) rely on SameSite + origin check
  const sent = String(req.get('x-csrf-token') || '');
  const a = Buffer.from(sent);
  const b = Buffer.from(req.session.csrf);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Security check failed. Reload the page.' });
  }
  next();
}

// Rejects cross-site POSTs even before a session exists.
function originGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch { host = null; }
    if (host !== req.get('host')) return res.status(403).json({ error: 'Cross-site request blocked.' });
  }
  next();
}

// ---------- rate limiting (in memory, per key) ----------
function rateLimit({ windowMs, max, key = (req) => req.ip }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();
  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.reset < now) { entry = { count: 0, reset: now + windowMs }; hits.set(k, entry); }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.reset - now) / 1000)));
      return res.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
    }
    next();
  };
}

// ---------- security headers ----------
function securityHeaders(req, res, next) {
  res.set({
    'Content-Security-Policy': [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' https://fonts.googleapis.com",
      "style-src-attr 'unsafe-inline'",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
}

// ---------- audit trail ----------
function audit(req, action, detail = '') {
  db.prepare('INSERT INTO audit_log (user_id, action, detail, ip, at) VALUES (?, ?, ?, ?, ?)')
    .run(req.user ? req.user.id : null, action, String(detail).slice(0, 500), req.ip || null, Date.now());
}

// ---------- encrypted backups (AES-256-GCM, key from passphrase via scrypt) ----------
function encryptBackup(obj, passphrase) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32, SCRYPT);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return {
    format: 'shobha-mart-backup',
    version: 1,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}
function decryptBackup(file, passphrase) {
  if (!file || file.format !== 'shobha-mart-backup' || file.version !== 1) throw new Error('Not a Shobha Mart backup file.');
  const key = crypto.scryptSync(passphrase, Buffer.from(file.salt, 'base64'), 32, SCRYPT);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(file.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(file.tag, 'base64'));
  try {
    const plain = Buffer.concat([decipher.update(Buffer.from(file.data, 'base64')), decipher.final()]);
    return JSON.parse(plain.toString('utf8'));
  } catch {
    throw new Error('Wrong passphrase or damaged backup file.');
  }
}

// Removes expired sessions periodically.
setInterval(() => {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE last_seen < ? OR created_at < ?')
    .run(now - IDLE_TIMEOUT_MS, now - ABSOLUTE_TIMEOUT_MS);
}, 10 * 60 * 1000).unref();

module.exports = {
  IDLE_TIMEOUT_MS, MAX_LOGIN_FAILURES, LOCKOUT_MS, MAX_PIN_FAILURES,
  hashSecret, verifySecret, DUMMY_HASH, passwordProblem, pinProblem,
  createSession, destroySession, loadSession,
  requireAuth, requireUnlocked, requireOwner, csrfGuard, originGuard,
  rateLimit, securityHeaders, audit, encryptBackup, decryptBackup,
};
