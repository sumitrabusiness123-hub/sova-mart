// Sova Mart server entry point.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { seed } from './seed.js';
import { sessionUser, SESSION_DAYS } from './auth.js';
import { createRouter, HttpError, readJson, parseCookies, cookie, appendHeader, sendJson } from './http.js';
import { registerStore } from './routes/store.js';
import { registerAdmin } from './routes/admin.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const PAGE_CSP = "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; " +
  "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";
const UPLOAD_CSP = "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox";

export async function createApp({
  dbFile = path.join(ROOT, 'data', 'sova.db'),
  uploadsDir = path.join(ROOT, 'data', 'uploads'),
  publicDir = path.join(ROOT, 'public'),
  secureCookies = process.env.NODE_ENV === 'production',
  trustProxy = process.env.TRUST_PROXY === '1',
  adminEmail = process.env.ADMIN_EMAIL,
  adminPassword = process.env.ADMIN_PASSWORD,
  sampleData = process.env.SAMPLE_DATA !== '0',
  log = console.log,
} = {}) {
  const db = openDb(dbFile);
  const seeded = await seed(db, { uploadsDir, adminEmail, adminPassword, sampleData, log });

  const router = createRouter();
  const loginSessionCookie = (res, token) => appendHeader(res, 'Set-Cookie', cookie('sid', token, { maxAge: SESSION_DAYS * 86400, secure: secureCookies }));
  const clearSessionCookie = (res) => appendHeader(res, 'Set-Cookie', cookie('sid', '', { maxAge: 0, secure: secureCookies }));
  registerStore(router, { loginSessionCookie, clearSessionCookie });
  registerAdmin(router, { uploadsDir });

  function serveStatic(req, res, baseDir, rel, extraHeaders = {}, cacheSeconds = 300) {
    const file = path.resolve(baseDir, '.' + path.posix.normalize('/' + rel));
    if (!file.startsWith(path.resolve(baseDir) + path.sep)) return false;
    let stat;
    try { stat = fs.statSync(file); } catch { return false; }
    if (!stat.isFile()) return false;
    const ext = path.extname(file).toLowerCase();
    const headers = {
      ...SECURITY_HEADERS, ...extraHeaders,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : `public, max-age=${cacheSeconds}`,
      'Last-Modified': stat.mtime.toUTCString(),
    };
    if (ext === '.html') headers['Content-Security-Policy'] = PAGE_CSP;
    if (req.headers['if-modified-since'] && new Date(req.headers['if-modified-since']) >= new Date(stat.mtime.toUTCString())) {
      res.writeHead(304, headers); res.end(); return true;
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
    return true;
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const cookies = parseCookies(req.headers.cookie);
    if (secureCookies) res.setHeader('Strict-Transport-Security', 'max-age=31536000');

    // CSRF double-submit token: readable cookie that must be echoed in a header on writes.
    let csrf = cookies.csrf;
    if (!csrf || !/^[A-Za-z0-9_-]{20,64}$/.test(csrf)) {
      csrf = crypto.randomBytes(18).toString('base64url');
      appendHeader(res, 'Set-Cookie', cookie('csrf', csrf, { httpOnly: false, secure: secureCookies, maxAge: 365 * 86400 }));
    }

    if (pathname.startsWith('/api/')) {
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
      const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      if (unsafe) {
        const header = req.headers['x-csrf-token'];
        if (!header || !cookies.csrf || header.length !== cookies.csrf.length ||
          !crypto.timingSafeEqual(Buffer.from(header), Buffer.from(cookies.csrf))) {
          throw new HttpError(403, 'Security check failed. Please refresh the page and try again.');
        }
      }
      const match = router.match(req.method, pathname);
      if (!match) throw new HttpError(404, 'Not found');
      if (match.methodNotAllowed) throw new HttpError(405, 'Method not allowed');
      const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
      const ctx = {
        req, res, db, params: match.params, query: url.searchParams, ip,
        sessionToken: cookies.sid, user: sessionUser(db, cookies.sid),
        body: (limit) => readJson(req, limit),
      };
      let result;
      for (const h of match.handlers) result = await h(ctx);
      if (!res.headersSent && !res.writableEnded) sendJson(res, 200, result ?? { ok: true });
      return;
    }

    if (!['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Method not allowed');
    if (pathname.startsWith('/uploads/')) {
      if (serveStatic(req, res, uploadsDir, pathname.slice('/uploads/'.length), { 'Content-Security-Policy': UPLOAD_CSP }, 7 * 86400)) return;
      res.writeHead(404, SECURITY_HEADERS); res.end('Not found'); return;
    }
    if (serveStatic(req, res, publicDir, pathname)) return;
    // SPA fallbacks
    const isAdmin = pathname === '/admin' || pathname.startsWith('/admin/');
    if (!path.extname(pathname) || isAdmin) {
      if (serveStatic(req, res, publicDir, isAdmin ? '/admin/index.html' : '/index.html')) return;
    }
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' }); res.end('Not found');
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) log('Unhandled error:', err);
      if (res.headersSent) { res.end(); return; }
      if (String(req.url).startsWith('/api/')) sendJson(res, status, { error: status === 500 ? 'Something went wrong. Please try again.' : err.message, ...(err.extra || {}) });
      else { res.writeHead(status, { 'Content-Type': 'text/plain' }); res.end(err.message); }
    });
  });
  server.requestTimeout = 120_000;
  server.on('close', () => { try { db.close(); } catch { /* already closed */ } });
  return { server, db, seeded };
}

// Run directly: `node server/index.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  const host = process.env.HOST || '0.0.0.0';
  const { server } = await createApp({
    dbFile: process.env.DB_FILE || undefined,
    uploadsDir: process.env.UPLOADS_DIR || undefined,
  });
  server.listen(port, host, () => console.log(`Sova Mart running at http://localhost:${port}  (admin: /admin)`));
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
