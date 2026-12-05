"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { optStr, parseIstLocal, str } from "@/lib/utils";
import { refreshPaymentStatus } from "@/lib/orders";
import { PAYMENT_METHODS } from "./methods";


const safeReturn = (v: FormDataEntryValue | null) => { const s = str(v, 300); return s.startsWith("/admin/") ? s : "/admin/payments"; };
const to = (path: string, m: string, kind: "ok" | "err" = "ok") => redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(m)}`);

/** Record a receipt or refund, against an order and/or a customer account. */
export async function recordPayment(fd: FormData) {
  const v = await requireStaff("payments.edit");
  const ret = safeReturn(fd.get("return"));
  const type = fd.get("type") === "REFUND" ? "REFUND" : "RECEIPT";
  const amount = toPaise(fd.get("amount"));
  const method = str(fd.get("method"), 30);
  if (!amount || amount <= 0) to(ret, "Enter a valid amount.", "err");
  if (!PAYMENT_METHODS.some(([k]) => k === method)) to(ret, "Choose a payment method.", "err");

  let orderId = optStr(fd.get("orderId"), 40);
  const orderNumber = str(fd.get("orderNumber"), 40).toUpperCase();
  if (!orderId && orderNumber) {
    const o = await prisma.order.findFirst({ where: { OR: [{ number: orderNumber }, { invoiceNumber: orderNumber }] } });
    if (!o) to(ret, `No order ${orderNumber}.`, "err");
    orderId = o!.id;
  }
  const order = orderId ? await prisma.order.findUnique({ where: { id: orderId } }) : null;
  const customerId = order?.customerId ?? optStr(fd.get("customerId"), 40);
  if (!order && !customerId) to(ret, "Choose an order or a customer.", "err");
  if (type === "REFUND" && order && amount! > order.amountPaid) to(ret, "A refund can’t exceed the amount paid on the order.", "err");

  const p = await prisma.payment.create({
    data: {
      orderId: order?.id ?? null, customerId, type, method, amount: amount!, reference: optStr(fd.get("reference"), 120), notes: optStr(fd.get("notes"), 500),
      status: "CONFIRMED", reconciled: fd.get("reconciled") === "on", reconciledAt: fd.get("reconciled") === "on" ? new Date() : null,
      receivedAt: parseIstLocal(fd.get("receivedAt")) ?? new Date(), recordedById: v.user.id,
    },
  });
  if (order) await refreshPaymentStatus(order.id);
  await audit(v.user.id, type === "REFUND" ? "payment.refund" : "payment.record", "Payment", p.id, { orderId: order?.id, customerId, amount, method });
  revalidatePath("/admin", "layout");
  to(ret, type === "REFUND" ? "Refund recorded." : "Payment recorded.");
}

/** Confirm or reject a payment reference submitted by a customer from the order page. */
export async function reviewPayment(fd: FormData) {
  const v = await requireStaff("payments.edit");
  const ret = safeReturn(fd.get("return"));
  const p = await prisma.payment.findUniqueOrThrow({ where: { id: str(fd.get("paymentId"), 40) } });
  const decision = fd.get("decision") === "reject" ? "FAILED" : "CONFIRMED";
  await prisma.payment.update({ where: { id: p.id }, data: { status: decision, reconciled: decision === "CONFIRMED", reconciledAt: decision === "CONFIRMED" ? new Date() : null, recordedById: v.user.id } });
  if (p.orderId) await refreshPaymentStatus(p.orderId);
  await audit(v.user.id, `payment.${decision.toLowerCase()}`, "Payment", p.id);
  revalidatePath("/admin", "layout");
  to(ret, decision === "CONFIRMED" ? "Payment confirmed." : "Payment marked as failed.");
}

export async function toggleReconciled(fd: FormData) {
  const v = await requireStaff("payments.edit");
  const p = await prisma.payment.findUniqueOrThrow({ where: { id: str(fd.get("paymentId"), 40) } });
  await prisma.payment.update({ where: { id: p.id }, data: { reconciled: !p.reconciled, reconciledAt: p.reconciled ? null : new Date() } });
  await audit(v.user.id, "payment.reconcile", "Payment", p.id, { reconciled: !p.reconciled });
  to(safeReturn(fd.get("return")), p.reconciled ? "Marked as not reconciled." : "Marked as reconciled with bank statement.");
}
