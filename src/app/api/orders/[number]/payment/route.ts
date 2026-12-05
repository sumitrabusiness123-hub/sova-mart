import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/auth";
import { canViewOrder } from "@/lib/order-access";
import { toPaise } from "@/lib/money";

const Schema = z.object({ t: z.string().max(64).optional(), reference: z.string().trim().min(6).max(40), amount: z.union([z.string(), z.number()]) });

/** Buyer reports a UPI/bank payment. It is stored as PENDING until staff reconcile it. */
export const POST = handler(async (req: Request, { params }: { params: Promise<{ number: string }> }) => {
  await limit("payref", 10, 3600);
  const { number } = await params;
  const f = await body(req, Schema);
  const order = await prisma.order.findUnique({ where: { number } });
  if (!order || !canViewOrder(await getViewer(), order, f.t)) throw new ApiError(404, "Order not found.");
  const amount = toPaise(f.amount);
  if (!amount || amount <= 0 || amount > order.grandTotal * 2) throw new ApiError(422, "Enter the amount you paid.");
  if (await prisma.payment.count({ where: { orderId: order.id, reference: f.reference } })) throw new ApiError(409, "This reference was already submitted.");
  await prisma.payment.create({
    data: { orderId: order.id, customerId: order.customerId, method: "UPI", amount, reference: f.reference, status: "PENDING", notes: "Submitted by buyer" },
  });
  return json({ ok: true });
});
