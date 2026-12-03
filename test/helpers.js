import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

export const ADMIN = { email: 'admin@test.local', password: 'AdminPass123' };

export async function startApp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sova-test-'));
  const { server, db } = await createApp({
    dbFile: path.join(dir, 'test.db'), uploadsDir: path.join(dir, 'uploads'),
    adminEmail: ADMIN.email, adminPassword: ADMIN.password, log: () => {},
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    base, db, dir,
    client: () => new Client(base),
    async close() { await new Promise((r) => server.close(r)); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

/** Minimal browser-like client: keeps cookies and sends the CSRF header. */
export class Client {
  constructor(base) { this.base = base; this.cookies = {}; }
  cookieHeader() { return Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '); }
  async raw(method, url, { body, headers = {}, csrf = true, rawBody } = {}) {
    if (!this.cookies.csrf && method !== 'GET') await this.raw('GET', '/api/health');
    const h = { ...headers, cookie: this.cookieHeader() };
    if (csrf && method !== 'GET') h['x-csrf-token'] = this.cookies.csrf;
    let payload;
    if (rawBody !== undefined) payload = rawBody;
    else if (body !== undefined) { payload = JSON.stringify(body); h['content-type'] = 'application/json'; }
    const res = await fetch(this.base + url, { method, headers: h, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (/Max-Age=0/.test(c)) delete this.cookies[k]; else this.cookies[k] = v;
    }
    return res;
  }
  async req(method, url, opts) {
    const res = await this.raw(method, url, opts);
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  }
  get(url, o) { return this.req('GET', url, o); }
  post(url, body, o = {}) { return this.req('POST', url, { ...o, body }); }
  put(url, body, o = {}) { return this.req('PUT', url, { ...o, body }); }
  del(url, o) { return this.req('DELETE', url, o); }
  async login(email = ADMIN.email, password = ADMIN.password) {
    const r = await this.post('/api/auth/login', { email, password });
    if (r.status !== 200) throw new Error(`login failed ${r.status} ${JSON.stringify(r.data)}`);
    return r.data.user;
  }
}

export const customer = {
  name: 'Test Buyer', email: 'buyer@example.com', phone: '9876543210',
  line1: '12 Station Road, Ward 5', line2: '', city: 'Dhupguri', state: 'West Bengal', pincode: '735210',
};
