// Validation and formatting helpers shared by routes.
import crypto from 'node:crypto';
import { HttpError } from './http.js';

const keyOf = (label) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

export function str(value, field, { min = 0, max = 500, required = false, key = keyOf(field) } = {}) {
  field = { label: field, key };
  const s = value === undefined || value === null ? '' : String(value).trim();
  if (required && !s) throw new HttpError(400, `${field.label} is required`, { field: field.key });
  if (s.length < min) throw new HttpError(400, `${field.label} must be at least ${min} characters`, { field: field.key });
  if (s.length > max) throw new HttpError(400, `${field.label} must be at most ${max} characters`, { field: field.key });
  return s;
}

export function int(value, field, { min = -Infinity, max = Infinity, fallback, key = keyOf(field) } = {}) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${field} must be a whole number between ${min} and ${max}`, { field: key });
  return n;
}

/** Rupees (number or string, up to 2 decimals) -> integer paise. */
export function rupees(value, field, { min = 0, max = 10_000_000, key = keyOf(field) } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) throw new HttpError(400, `${field} must be an amount between ${min} and ${max}`, { field: key });
  return Math.round(n * 100);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export function email(value, field = 'Email', required = true, key = 'email') {
  const s = str(value, field, { max: 254, required, key }).toLowerCase();
  if (s && !EMAIL_RE.test(s)) throw new HttpError(400, `${field} is not valid`, { field: key });
  return s;
}

/** Indian mobile number; accepts +91 / 0 prefixes and spaces. Returns 10 digits. */
export function phone(value, field = 'Phone', required = true, key = 'phone') {
  let s = String(value ?? '').replace(/[\s-]/g, '');
  if (!s && !required) return '';
  s = s.replace(/^(\+?91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(s)) throw new HttpError(400, `${field} must be a valid 10-digit mobile number`, { field: key });
  return s;
}

export function pincode(value) {
  const s = String(value ?? '').trim();
  if (!/^[1-9]\d{5}$/.test(s)) throw new HttpError(400, 'PIN code must be 6 digits', { field: 'pincode' });
  return s;
}

export function bool(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on' ? 1 : 0;
}

export function slugify(text) {
  return String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'item';
}

export function uniqueSlug(db, table, base, excludeId = null) {
  let slug = slugify(base);
  for (let i = 2; ; i++) {
    const row = db.prepare(`SELECT id FROM ${table} WHERE slug = ?`).get(slug);
    if (!row || row.id === excludeId) return slug;
    slug = `${slugify(base)}-${i}`;
  }
}

export const formatINR = (paise) =>
  'Rs. ' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function newOrderNo() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `SM${ymd}${crypto.randomInt(1000, 9999)}${crypto.randomInt(10, 99)}`;
}

export function likeEscape(s) {
  return String(s).replace(/[\\%_]/g, (c) => '\\' + c);
}

export function csv(rows, columns) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => cell(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => cell(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return '﻿' + lines.join('\r\n') + '\r\n';
}

export function dateRange(query) {
  const parse = (s, endOfDay) => {
    if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    const t = Date.parse(`${s}T${endOfDay ? '23:59:59.999' : '00:00:00'}+05:30`);
    return Number.isNaN(t) ? null : t;
  };
  const to = parse(query.get('to'), true) ?? Date.now();
  const from = parse(query.get('from'), false) ?? to - 29 * 86400e3;
  if (from > to) throw new HttpError(400, 'From date must be before To date');
  return { from, to };
}

/** YYYY-MM-DD in India Standard Time. */
export function istDate(ts) {
  return new Date(ts + 5.5 * 3600e3).toISOString().slice(0, 10);
}
