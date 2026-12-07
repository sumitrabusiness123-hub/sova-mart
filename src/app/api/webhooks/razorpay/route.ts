import { prisma } from "@/lib/db";
import { logError } from "@/lib/audit";
import { gatewayOrderNoteId, recordGatewayPayment, verifyWebhookSignature } from "@/lib/razorpay";

/**
 * Razorpay webhook (payment.captured). Configure the URL https://<site>/api/webhooks/razorpay
 * with RAZORPAY_WEBHOOK_SECRET. Records payments even if the buyer closed the browser before verification.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, req.headers.get("x-razorpay-signature") || "")) return new Response("invalid signature", { status: 401 });
  try {
    const evt = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id: string; amount: number; order_id?: string } } } };
    const p = evt.payload?.payment?.entity;
    if (evt.event === "payment.captured" && p?.order_id) {
      // Our order id lives in the notes of the Razorpay order we created server-side.
      const orderId = await gatewayOrderNoteId(p.order_id);
      if (orderId && (await prisma.order.findUnique({ where: { id: orderId } }))) await recordGatewayPayment(orderId, p.id, p.amount, "Razorpay webhook");
    }
  } catch (e) {
    await logError(e, { where: "razorpay-webhook" });
  }
  return new Response("ok");
}
