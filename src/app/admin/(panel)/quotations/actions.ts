"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { parseIstLocal, str } from "@/lib/utils";
import { convertQuotation } from "@/lib/orders";
import { quoteMessage, sendWhatsApp } from "@/lib/whatsapp";

const to = (id: string, m: string, kind: "ok" | "err" = "ok") => redirect(`/admin/quotations/${id}?${kind}=${encodeURIComponent(m)}`);

async function guard(id: string) {
  const v = await requireStaff("quotations.edit");
  const q = await prisma.order.findUnique({ where: { id }, include: { customer: true } });
  if (!q || q.kind !== "QUOTATION") redirect("/admin/quotations?err=Quotation+not+found");
  if (!can(v, "customers.all") && q.salesRepId !== v.user.id && q.customer?.assignedRepId !== v.user.id) redirect("/admin/quotations?err=Not+assigned+to+you");
  return { v, q };
}

export async function setQuoteStatus(fd: FormData) {
  const { v, q } = await guard(str(fd.get("id"), 40));
  const status = str(fd.get("status"));
  if (!["SENT", "REJECTED", "EXPIRED", "REQUESTED"].includes(status)) to(q.id, "Unknown status.", "err");
  if (q.quoteStatus === "CONVERTED") to(q.id, "Already converted.", "err");
  const validUntil = parseIstLocal(fd.get("validUntil"));
  const updated = await prisma.order.update({
    where: { id: q.id },
    data: { quoteStatus: status as "SENT", ...(validUntil ? { quoteValidUntil: new Date(validUntil.getTime() + 86400000 - 1000) } : {}) },
  });
  await prisma.orderStatusLog.create({ data: { orderId: q.id, status: q.status, note: `Quotation ${status.toLowerCase()}`, userId: v.user.id } });
  await audit(v.user.id, `quotation.${status.toLowerCase()}`, "Order", q.id);
  revalidatePath("/admin/quotations");
  if (status === "SENT") {
    const r = await sendWhatsApp(q.whatsapp || q.mobile, await quoteMessage(updated));
    if (!r.sent) redirect(r.link);
    to(q.id, "Quotation sent on WhatsApp.");
  }
  to(q.id, `Quotation marked ${status.toLowerCase()}.`);
}

export async function convertQuote(fd: FormData) {
  const { v, q } = await guard(str(fd.get("id"), 40));
  if (!can(v, "orders.edit")) to(q.id, "You need order permissions to convert quotations.", "err");
  let orderId = "";
  try {
    const o = await convertQuotation(q.id, v.user.id);
    orderId = o.id;
    await audit(v.user.id, "quotation.convert", "Order", q.id, { order: o.number });
  } catch (e) {
    to(q.id, e instanceof Error ? e.message : "Could not convert.", "err");
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/orders/${orderId}?ok=${encodeURIComponent("Quotation converted to an accepted order.")}`);
}
