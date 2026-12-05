import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/auth";
import { canViewOrder } from "@/lib/order-access";
import { getSetting } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { createGatewayOrder, razorpayConfigured, recordGatewayPayment, verifyCheckoutSignature } from "@/lib/razorpay";

const Start = z.object({ action: z.literal("start"), t: z.string().max(64).optional() });
const Verify = z.object({
  action: z.literal("verify"), t: z.string().max(64).optional(),
  razorpay_order_id: z.string().max(64), razorpay_payment_id: z.string().max(64), razorpay_signature: z.string().max(256),
});

/** Start a Razorpay checkout for an order, or verify the payment the buyer completed. */
export const POST = handler(async (req: Request, { params }: { params: Promise<{ number: string }> }) => {
  if (!razorpayConfigured()) throw new ApiError(503, "Online payment is not available. Please pay by UPI or bank transfer.");
  await limit("gateway", 30, 3600);
  const { number } = await params;
  const f = await body(req, z.union([Start, Verify]));
  const order = await prisma.order.findUnique({ where: { number } });
  if (!order || order.kind !== "ORDER" || !canViewOrder(await getViewer(), order, f.t)) throw new ApiError(404, "Order not found.");
  if (["DRAFT", "CANCELLED", "RETURNED"].includes(order.status)) throw new ApiError(409, "This order can't be paid.");
  const due = order.grandTotal - order.amountPaid;

  if (f.action === "start") {
    if (due <= 0) throw new ApiError(409, "This order is already paid.");
    const c = await getSetting("commerce");
    const amount = c.advancePercent > 0 && order.amountPaid === 0 ? Math.ceil((order.grandTotal * c.advancePercent) / 100) : due;
    const gatewayOrderId = await createGatewayOrder(order, amount);
    const b = await getSetting("business");
    return json({ key: process.env.RAZORPAY_KEY_ID, orderId: gatewayOrderId, amount, currency: "INR", name: b.name, description: `Order ${order.number}`, prefill: { name: order.contactName, contact: order.mobile, email: order.email ?? undefined } });
  }

  if (!verifyCheckoutSignature(f.razorpay_order_id, f.razorpay_payment_id, f.razorpay_signature)) throw new ApiError(400, "Payment could not be verified.");
  // Amount comes from Razorpay, never from the browser.
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(f.razorpay_payment_id)}`, {
    headers: { Authorization: "Basic " + Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64") },
  });
  const pay = (await res.json().catch(() => ({}))) as { amount?: number; status?: string; order_id?: string };
  if (!res.ok || pay.order_id !== f.razorpay_order_id || !pay.amount || !["captured", "authorized"].includes(pay.status ?? "")) throw new ApiError(400, "Payment is not complete yet.");
  await recordGatewayPayment(order.id, f.razorpay_payment_id, pay.amount, `Razorpay ${pay.status}`);
  await audit(null, "payment.gateway", "Order", order.id, { paymentId: f.razorpay_payment_id, amount: pay.amount });
  return json({ ok: true });
});
