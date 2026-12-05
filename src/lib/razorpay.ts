import "server-only";
import crypto from "node:crypto";
import type { Order } from "@prisma/client";
import { prisma } from "./db";
import { refreshPaymentStatus } from "./orders";
import { safeEqual } from "./utils";

/** Razorpay is optional. Without keys the gateway option is hidden and buyers pay by UPI / bank transfer. */
export const razorpayConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

const auth = () => "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");

/** Create a Razorpay order for the amount currently due (or the advance amount). */
export async function createGatewayOrder(order: Order, amount: number) {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: { Authorization: auth(), "Content-Type": "application/json" },
    body: JSON.stringify({ amount, currency: "INR", receipt: order.number.slice(0, 40), notes: { orderId: order.id, number: order.number } }),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; error?: { description?: string } };
  if (!res.ok || !data.id) throw new Error(data.error?.description || `Razorpay error ${res.status}`);
  return data.id;
}

export function verifyCheckoutSignature(gatewayOrderId: string, paymentId: string, signature: string) {
  const expected = crypto.createHmac("sha256", process.env.RAZORPAY_KEY_SECRET!).update(`${gatewayOrderId}|${paymentId}`).digest("hex");
  return safeEqual(signature, expected);
}

export function verifyWebhookSignature(rawBody: string, signature: string) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqual(signature, expected);
}

/** Idempotently record a captured gateway payment (reference = Razorpay payment id). */
export async function recordGatewayPayment(orderId: string, paymentId: string, amount: number, note: string) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return null;
  const existing = await prisma.payment.findFirst({ where: { reference: paymentId, method: "GATEWAY" } });
  if (existing) return existing;
  const p = await prisma.payment.create({
    data: { orderId, customerId: order.customerId, method: "GATEWAY", amount, reference: paymentId, status: "CONFIRMED", reconciled: true, reconciledAt: new Date(), notes: note },
  });
  await refreshPaymentStatus(orderId);
  return p;
}

export async function gatewayOrderNoteId(gatewayOrderId: string): Promise<string | null> {
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(gatewayOrderId)}`, { headers: { Authorization: auth() } });
  const data = (await res.json().catch(() => ({}))) as { notes?: { orderId?: string } };
  return res.ok ? data.notes?.orderId ?? null : null;
}
