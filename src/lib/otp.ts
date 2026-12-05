import "server-only";
import crypto from "node:crypto";
import { prisma } from "./db";
import { hmac, safeEqual } from "./utils";
import { rateLimit } from "./ratelimit";
import { sendWhatsAppTemplate } from "./whatsapp";
import { logError } from "./audit";

export type OtpPurpose = "REGISTER" | "LOGIN" | "RESET" | "CATALOGUE";
const TTL_MIN = 10;
const MAX_ATTEMPTS = 5;

export function smsConfigured() {
  return !!(process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID);
}
export function whatsappOtpConfigured() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_OTP_TEMPLATE);
}
export function devEcho() {
  return process.env.OTP_DEV_ECHO === "true" && process.env.NODE_ENV !== "production";
}
/** OTP is "configured" when a delivery channel exists (or dev echo is on for local testing). */
export function otpEnabled() {
  return smsConfigured() || whatsappOtpConfigured() || devEcho();
}

async function deliver(mobile: string, code: string): Promise<string | null> {
  if (smsConfigured()) {
    try {
      const url = `https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(process.env.MSG91_OTP_TEMPLATE_ID!)}&mobile=91${mobile}&otp=${code}`;
      const res = await fetch(url, { method: "POST", headers: { authkey: process.env.MSG91_AUTH_KEY! } });
      if (res.ok) return "sms";
    } catch (e) { await logError(e, { where: "msg91" }); }
  }
  if (whatsappOtpConfigured() && (await sendWhatsAppTemplate(mobile, process.env.WHATSAPP_OTP_TEMPLATE!, [code]))) return "whatsapp";
  return null;
}

export type OtpRequestResult = { ok: true; channel: string; devCode?: string } | { ok: false; error: string };

export async function requestOtp(mobile: string, purpose: OtpPurpose, ip: string): Promise<OtpRequestResult> {
  if (!otpEnabled()) return { ok: false, error: "OTP verification is not configured." };
  if (!(await rateLimit(`otp:m:${mobile}`, 5, 3600)) || !(await rateLimit(`otp:ip:${ip}`, 20, 3600)))
    return { ok: false, error: "Too many OTP requests. Please try again later." };
  const code = String(crypto.randomInt(100000, 1000000));
  await prisma.otp.updateMany({ where: { target: mobile, purpose, consumedAt: null }, data: { consumedAt: new Date() } });
  await prisma.otp.create({ data: { target: mobile, purpose, codeHash: hmac(`otp:${mobile}:${purpose}:${code}`), expiresAt: new Date(Date.now() + TTL_MIN * 60000) } });
  const channel = await deliver(mobile, code);
  if (channel) return { ok: true, channel };
  if (devEcho()) {
    console.info(`[otp] DEV code for ${mobile} (${purpose}): ${code}`);
    return { ok: true, channel: "dev", devCode: code };
  }
  return { ok: false, error: "Could not send the OTP. Please try again." };
}

export async function verifyOtp(mobile: string, purpose: OtpPurpose, code: string): Promise<boolean> {
  const otp = await prisma.otp.findFirst({
    where: { target: mobile, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.attempts >= MAX_ATTEMPTS) return false;
  const ok = safeEqual(otp.codeHash, hmac(`otp:${mobile}:${purpose}:${String(code).trim()}`));
  await prisma.otp.update({ where: { id: otp.id }, data: ok ? { consumedAt: new Date() } : { attempts: { increment: 1 } } });
  return ok;
}
