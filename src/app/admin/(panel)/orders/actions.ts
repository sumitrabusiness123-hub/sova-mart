"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { OrderStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { audit, logError } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { bool, int, normalizeMobile, optStr, str } from "@/lib/utils";
import { assignInvoiceNumber, changeOrderStatus, CheckoutError, createOrderFromCart, editOrderItems, recalcOrderTotals, type OrderMode } from "@/lib/orders";
import { buyerForCustomer, priceForBuyer, productPricingInclude } from "@/lib/buyer";
import { orderConfirmationMessage, orderSummaryText, sendWhatsApp, statusMessage } from "@/lib/whatsapp";

const STATUSES: OrderStatus[] = ["DRAFT", "NEW", "PENDING_CONFIRMATION", "ACCEPTED", "PROCESSING", "PACKED", "DISPATCHED", "DELIVERED", "CANCELLED", "RETURNED"];
const base = (kind: string) => (kind === "QUOTATION" ? "/admin/quotations" : "/admin/orders");
const msg = (path: string, m: string, kind: "ok" | "err" = "ok") => redirect(`${path}?${kind}=${encodeURIComponent(m)}`);

async function loadOrder(id: string) {
  const o = await prisma.order.findUnique({ where: { id }, include: { items: true, customer: true } });
  if (!o) redirect("/admin/orders?err=Order+not+found");
  return o;
}

/** Sales reps limited to assigned customers may only act on those customers' orders. */
async function guard(perm: "orders.edit" | "quotations.edit", id: string) {
  const v = await requireStaff(perm);
  const o = await loadOrder(id);
  if (!can(v, "customers.all") && o.salesRepId !== v.user.id && o.customer?.assignedRepId !== v.user.id)
    redirect(`${base(o.kind)}?err=This+order+is+not+assigned+to+you`);
  return { v, o };
}

export async function updateOrderStatus(fd: FormData) {
  const { v, o } = await guard("orders.edit", str(fd.get("id"), 40));
  const status = str(fd.get("status")) as OrderStatus;
  const path = `/admin/orders/${o.id}`;
  if (!STATUSES.includes(status)) msg(path, "Unknown status.", "err");
  let updated;
  try {
    updated = await changeOrderStatus(o.id, status, v.user.id, optStr(fd.get("note"), 500) ?? undefined);
  } catch (e) {
    msg(path, e instanceof Error ? e.message : "Could not change status.", "err");
  }
  if (status === "ACCEPTED" || status === "DISPATCHED") {
    const b = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    if (!b.invoiceNumber && bool(fd.get("invoice"))) await assignInvoiceNumber(o.id);
  }
  await audit(v.user.id, "order.status", "Order", o.id, { from: o.status, to: status });
  revalidatePath("/admin", "layout");
  if (bool(fd.get("notify")) && updated) {
    const r = await sendWhatsApp(o.whatsapp || o.mobile, await statusMessage(updated));
    if (!r.sent) redirect(r.link);
    msg(path, `Status changed to ${status.toLowerCase()} and customer notified on WhatsApp.`);
  }
  msg(path, `Status changed to ${status.toLowerCase().replace(/_/g, " ")}.`);
}

export async function bulkOrderStatus(fd: FormData) {
  const v = await requireStaff("orders.edit");
  const status = str(fd.get("bulk")) as OrderStatus;
  const ids = fd.getAll("ids").map(String);
  if (!ids.length || !STATUSES.includes(status)) msg("/admin/orders", "Select orders and a status.", "err");
  let ok = 0; const failed: string[] = [];
  for (const id of ids) {
    const o = await prisma.order.findUnique({ where: { id }, include: { customer: true } });
    if (!o) continue;
    if (!can(v, "customers.all") && o.salesRepId !== v.user.id && o.customer?.assignedRepId !== v.user.id) { failed.push(o.number); continue; }
    try { await changeOrderStatus(id, status, v.user.id, "Bulk update"); ok++; } catch { failed.push(o.number); }
  }
  await audit(v.user.id, "order.bulk_status", "Order", null, { ids, status });
  revalidatePath("/admin", "layout");
  msg("/admin/orders", `${ok} order(s) updated.${failed.length ? ` Skipped: ${failed.join(", ")}` : ""}`, failed.length && !ok ? "err" : "ok");
}

export async function saveOrderItems(fd: FormData) {
  const id = str(fd.get("id"), 40);
  const o = await loadOrder(id);
  const { v } = await guard(o.kind === "QUOTATION" ? "quotations.edit" : "orders.edit", id);
  const path = `${base(o.kind)}/${o.id}`;
  const edits = o.items.map((it) => ({
    itemId: it.id,
    qty: fd.get(`rm_${it.id}`) === "on" ? 0 : Math.max(0, int(fd.get(`qty_${it.id}`), it.qty)),
    unitPrice: toPaise(fd.get(`price_${it.id}`)) ?? it.unitPrice,
  }));
  const add: { variantId: string; qty: number; unitPrice: number | null }[] = [];
  const addSku = str(fd.get("addSku"), 60).toUpperCase();
  if (addSku) {
    const variant = await prisma.productVariant.findFirst({ where: { OR: [{ sku: addSku }, { product: { sku: addSku }, isDefault: true }] } });
    if (!variant) msg(path, `No product or variant with SKU ${addSku}.`, "err");
    const qty = Math.max(1, int(fd.get("addQty"), 1));
    let unitPrice = toPaise(fd.get("addPrice"));
    if (!unitPrice && o.customerId) {
      // Price the new line exactly as the customer would see it (tier, group, special, slab, promotions).
      const buyer = await buyerForCustomer(o.customerId);
      const product = await prisma.product.findUniqueOrThrow({ where: { id: variant!.productId }, include: productPricingInclude(buyer) });
      const cp = o.catalogueId ? await prisma.catalogueProduct.findUnique({ where: { catalogueId_productId: { catalogueId: o.catalogueId, productId: product.id } } }) : null;
      const cat = cp ? await prisma.catalogue.findUnique({ where: { id: o.catalogueId! } }) : null;
      unitPrice = (await priceForBuyer(buyer, product, qty, variant!.priceAdjust, cat ? { price: cp!.price, discountPercent: cat.discountPercent } : null)).unitPrice;
    }
    add.push({ variantId: variant!.id, qty, unitPrice });
  }
  if (edits.every((e) => e.qty === 0) && !add.length) msg(path, "An order needs at least one item. Cancel it instead.", "err");
  try {
    await editOrderItems(o.id, edits, add, v.user.id);
    const shipping = toPaise(fd.get("shippingFee"));
    if (shipping !== null && shipping !== o.shippingFee) {
      await prisma.order.update({ where: { id: o.id }, data: { shippingFee: Math.max(0, shipping) } });
      await recalcOrderTotals(o.id);
    }
  } catch (e) {
    msg(path, e instanceof Error ? e.message : "Could not update items.", "err");
  }
  await audit(v.user.id, "order.items_edit", "Order", o.id, { edits, add });
  msg(path, "Items and totals updated.");
}

export async function saveOrderDetails(fd: FormData) {
  const id = str(fd.get("id"), 40);
  const o = await loadOrder(id);
  const { v } = await guard(o.kind === "QUOTATION" ? "quotations.edit" : "orders.edit", id);
  const mobile = normalizeMobile(fd.get("mobile"));
  const path = `${base(o.kind)}/${o.id}`;
  if (!mobile) msg(path, "Enter a valid mobile number.", "err");
  await prisma.order.update({
    where: { id: o.id },
    data: {
      contactName: str(fd.get("contactName"), 80) || o.contactName, businessName: optStr(fd.get("businessName"), 120), mobile: mobile!,
      email: optStr(fd.get("email"), 120), gstin: optStr(fd.get("gstin"), 15)?.toUpperCase() ?? null,
      addrLine1: optStr(fd.get("addrLine1"), 200), addrLine2: optStr(fd.get("addrLine2"), 200), city: optStr(fd.get("city"), 80),
      state: optStr(fd.get("state"), 80), pincode: optStr(fd.get("pincode"), 6), adminNotes: optStr(fd.get("adminNotes"), 4000),
      salesRepId: can(v, "customers.all") ? optStr(fd.get("salesRepId"), 40) : o.salesRepId,
      paymentMethod: optStr(fd.get("paymentMethod"), 30) ?? o.paymentMethod,
    },
  });
  await audit(v.user.id, "order.details_edit", "Order", o.id);
  msg(path, "Details saved.");
}

export async function generateInvoice(fd: FormData) {
  const { v, o } = await guard("orders.edit", str(fd.get("id"), 40));
  if (o.kind !== "ORDER" || ["DRAFT", "CANCELLED"].includes(o.status)) msg(`/admin/orders/${o.id}`, "Invoices are issued for confirmed orders only.", "err");
  const r = await assignInvoiceNumber(o.id);
  await audit(v.user.id, "order.invoice", "Order", o.id, { invoice: r.invoiceNumber });
  msg(`/admin/orders/${o.id}`, `Invoice ${r.invoiceNumber} issued.`);
}

export async function sendOrderWhatsApp(fd: FormData) {
  const id = str(fd.get("id"), 40);
  const o = await loadOrder(id);
  const { v } = await guard(o.kind === "QUOTATION" ? "quotations.edit" : "orders.edit", id);
  const kind = str(fd.get("kind"));
  const text = kind === "status" ? await statusMessage(o) : kind === "summary" ? orderSummaryText(o, o.kind === "QUOTATION" ? "Quotation" : "Order") : await orderConfirmationMessage(o);
  const r = await sendWhatsApp(o.whatsapp || o.mobile, text);
  await audit(v.user.id, "whatsapp.order", "Order", o.id, { kind, sent: r.sent });
  if (r.sent) msg(`${base(o.kind)}/${o.id}`, "Message sent on WhatsApp.");
  else redirect(r.link);
}

/** Staff place an order or quotation for a customer (phone/WhatsApp/visit orders). */
export async function createAdminOrder(fd: FormData) {
  const v = await requireStaff("orders.edit");
  const customerId = str(fd.get("customerId"), 40);
  const back = `/admin/orders/new?customer=${customerId}`;
  const customer = await prisma.customer.findUnique({ where: { id: customerId }, include: { addresses: { orderBy: { isDefault: "desc" } } } });
  if (!customer) msg("/admin/orders/new", "Choose a customer.", "err");
  if (!can(v, "customers.all") && customer!.assignedRepId !== v.user.id) msg("/admin/orders/new", "That customer is not assigned to you.", "err");

  // Lines: one per row, "SKU qty" or "SKU, qty"
  const rows = str(fd.get("lines"), 20000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const parsed: { sku: string; qty: number }[] = [];
  for (const r of rows) {
    const m = r.match(/^([A-Za-z0-9._\-/]+)[\s,;:x×*]+(\d+)$/);
    if (!m) msg(back, `Could not read line "${r}". Use: SKU quantity`, "err");
    parsed.push({ sku: m![1].toUpperCase(), qty: parseInt(m![2], 10) });
  }
  if (!parsed.length) msg(back, "Add at least one line.", "err");
  const variants = await prisma.productVariant.findMany({ where: { OR: [{ sku: { in: parsed.map((p) => p.sku) } }, { isDefault: true, product: { sku: { in: parsed.map((p) => p.sku) } } }] }, include: { product: { select: { sku: true } } } });
  const lines = parsed.map((p) => {
    const vr = variants.find((x) => x.sku === p.sku) ?? variants.find((x) => x.product.sku === p.sku && x.isDefault);
    if (!vr) msg(back, `Unknown SKU ${p.sku}.`, "err");
    return { variantId: vr!.id, qty: p.qty, catalogueId: optStr(fd.get("catalogueId"), 40) };
  });

  const mode = (["ORDER", "QUOTE", "DRAFT"].includes(str(fd.get("mode"))) ? str(fd.get("mode")) : "ORDER") as OrderMode;
  const a = customer!.addresses[0];
  try {
    const buyer = await buyerForCustomer(customer!.id);
    const { order } = await createOrderFromCart({
      mode, lines, source: "ADMIN", salesRepId: customer!.assignedRepId ?? v.user.id,
      contact: { name: customer!.name, businessName: customer!.businessName, mobile: customer!.mobile, whatsapp: customer!.whatsapp, email: customer!.email, gstin: customer!.gstin },
      address: a ? { line1: a.line1, line2: a.line2, city: a.city, state: a.state, pincode: a.pincode } : (customer!.city ? { line1: str(fd.get("addrLine1"), 200) || customer!.city, city: customer!.city, state: customer!.state || "", pincode: customer!.pincode || "" } : null),
      paymentMethod: optStr(fd.get("paymentMethod"), 30), notes: optStr(fd.get("notes"), 2000),
    }, buyer, v.user.id);
    await audit(v.user.id, "order.create_admin", "Order", order.id, { number: order.number, customerId });
    revalidatePath("/admin", "layout");
    redirect(`${base(order.kind)}/${order.id}?ok=${encodeURIComponent(`${order.number} created.`)}`);
  } catch (e) {
    if (e instanceof CheckoutError) msg(back, [e.message, ...e.details].join(" "), "err");
    if (e && typeof e === "object" && "digest" in e) throw e; // Next redirect
    await logError(e, { where: "createAdminOrder" });
    msg(back, "Could not create the order.", "err");
  }
}
