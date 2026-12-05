import crypto from "node:crypto";

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "item";
}
export function randomToken(bytes = 24): string {
  return crypto.randomBytes(bytes).toString("base64url");
}
export function sha256(s: string): string {
  return crypto.createHash("sha256").update(s).digest("hex");
}
export function hmac(s: string): string {
  return crypto.createHmac("sha256", process.env.APP_SECRET || "dev-secret").update(s).digest("base64url");
}
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
/** Normalise an Indian mobile number to 10 digits (drops +91 / leading 0). Returns null if invalid. */
export function normalizeMobile(input: unknown): string | null {
  const d = String(input ?? "").replace(/\D/g, "");
  const m = d.length === 12 && d.startsWith("91") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
  return /^[6-9]\d{9}$/.test(m) ? m : null;
}
export function str(v: FormDataEntryValue | null | undefined, max = 500): string {
  return String(v ?? "").trim().slice(0, max);
}
export function optStr(v: FormDataEntryValue | null | undefined, max = 500): string | null {
  const s = str(v, max);
  return s === "" ? null : s;
}
export function int(v: unknown, def = 0): number {
  const n = parseInt(String(v ?? ""), 10);
  return Number.isFinite(n) ? n : def;
}
export function float(v: unknown, def = 0): number {
  const n = parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : def;
}
export function bool(v: unknown): boolean {
  return v === "on" || v === "true" || v === "1" || v === true;
}
export function siteUrl(path = ""): string {
  return (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "") + path;
}
export function fmtDate(d: Date | string | null | undefined, withTime = false): string {
  if (!d) return "";
  const x = new Date(d);
  return x.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}
export function istDayStart(d = new Date()): Date {
  const ist = new Date(d.getTime() + 330 * 60000);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - 330 * 60000);
}
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // formula-injection guard
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(columns: string[], rows: unknown[][]): string {
  return "﻿" + [columns, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
}

/** Parse a `<input type="datetime-local">` / date value entered in IST. */
export function parseIstLocal(v: unknown): Date | null {
  const s = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(s)) return null;
  const d = new Date(s.length === 10 ? `${s}T00:00:00+05:30` : `${s.length === 16 ? s + ":00" : s}+05:30`);
  return isNaN(d.getTime()) ? null : d;
}
/** Format a Date for a datetime-local input in IST. */
export function toIstLocal(d: Date | null | undefined): string {
  return d ? new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 16) : "";
}
