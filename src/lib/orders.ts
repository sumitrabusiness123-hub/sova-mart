import "server-only";
import type { OrderStatus, Prisma } from "@prisma/client";
import { prisma } from "./db";
import { type Buyer, checkCatalogueAccess, priceForBuyer, productPricingInclude } from "./buyer";
import { getSetting, type CommerceSettings } from "./settings";
import { lineTax } from "./pricing";
import { availableByVariant, moveStock } from "./inventory";
import { inr } from "./money";

export type CartLineInput = { variantId: string; qty: number; catalogueId?: string | null };

export type QuotedLine = {
  variantId: string;
  productId: string;
  catalogueId: string | null;
  name: string;
  slug: string;
  sku: string;
  variantName: string | null;
  image: string | null;
  qty: number;
  moq: number;
  packSize: number;
  packType: string;
  hsnCode: string | null;
  gstRate: number;
  costPrice: number;
  listPrice: number;
  unitPrice: number;
  mrp: number;
  rule: string;
  taxable: number;
  tax: number;
  total: number;
  savings: number;
  available: number | null;
  errors: string[];
};

export type CartQuote = {
  lines: QuotedLine[];
  errors: string[]; // cart-level rule failures (MOA / minimum quantity)
  warnings: string[];
  totalQty: number;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  shippingFee: number;
  grandTotal: number;
  minOrderValue: number;
  minTotalQty: number;
  pricesIncludeGst: boolean;
  catalogueId: string | null;
  valid: boolean;
};

const MAX_LINES = 300;
const MAX_QTY = 1_000_000;

export async function quoteCart(input: CartLineInput[], buyer: Buyer): Promise<CartQuote> {
  const commerce = await getSetting("commerce");
  const clean = input
    .filter((l) => l && typeof l.variantId === "string" && Number.isInteger(l.qty) && l.qty > 0)
    .slice(0, MAX_LINES)
    .map((l) => ({ ...l, qty: Math.min(l.qty, MAX_QTY), catalogueId: l.catalogueId || null }));

  // Merge duplicate variant lines
  const merged = new Map<string, CartLineInput & { catalogueId: string | null }>();
  for (const l of clean) {
    const key = `${l.variantId}|${l.catalogueId ?? ""}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, qty: prev.qty + l.qty } : l);
  }
  const lines = [...merged.values()];

  const variants = await prisma.productVariant.findMany({
    where: { id: { in: lines.map((l) => l.variantId) }, isActive: true, product: { status: "ACTIVE" } },
    include: { product: { include: { ...productPricingInclude(buyer), images: { orderBy: { sortOrder: "asc" }, take: 1 } } } },
  });
  const vmap = new Map(variants.map((v) => [v.id, v]));

  // Catalogue context — only honoured when the buyer is allowed to open the catalogue.
  const catIds = [...new Set(lines.map((l) => l.catalogueId).filter(Boolean))] as string[];
  const cats = await prisma.catalogue.findMany({
    where: { id: { in: catIds } },
    include: { access: true, products: { where: { productId: { in: variants.map((v) => v.productId) } } } },
  });
  const allowedCats = new Map<string, (typeof cats)[number]>();
  const warnings: string[] = [];
  for (const c of cats) {
    if ((await checkCatalogueAccess(c, buyer)).ok) allowedCats.set(c.id, c);
    else warnings.push(`Catalogue pricing for "${c.name}" is not available to you.`);
  }

  // Total quantity per product (sizes/colours are added together for slabs and MOQ)
  const productQty = new Map<string, number>();
  for (const l of lines) {
    const v = vmap.get(l.variantId);
    if (v) productQty.set(v.productId, (productQty.get(v.productId) ?? 0) + l.qty);
  }

  const stock = await availableByVariant(variants.map((v) => v.id));
  const out: QuotedLine[] = [];
  for (const l of lines) {
    const v = vmap.get(l.variantId);
    if (!v) { warnings.push("An item in your cart is no longer available and was removed."); continue; }
    const p = v.product;
    const cat = l.catalogueId ? allowedCats.get(l.catalogueId) : undefined;
    const cp = cat?.products.find((x) => x.productId === p.id);
    const catCtx = cat && cp ? { price: cp.price, discountPercent: cat.discountPercent } : null;
    const pq = productQty.get(p.id) ?? l.qty;
    const pr = await priceForBuyer(buyer, p, pq, v.priceAdjust, catCtx);
    const t = lineTax(pr.unitPrice, l.qty, p.gstRate, commerce.pricesIncludeGst);
    const moq = cp?.moq ?? p.moq;
    const packSize = p.packType === "CARTON" && p.unitsPerCarton ? p.unitsPerCarton : p.packSize;
    const errors: string[] = [];
    if (pq < moq) errors.push(`Minimum order quantity for ${p.name} is ${moq} (you have ${pq}).`);
    if (packSize > 1 && l.qty % packSize !== 0) errors.push(`${p.name}${v.isDefault ? "" : ` (${v.name})`} is sold in ${p.packType.toLowerCase()}s of ${packSize}; enter a multiple of ${packSize}.`);
    const avail = stock.get(v.id)?.available ?? 0;
    if (!commerce.allowBackorder && l.qty > avail) errors.push(`Only ${Math.max(0, avail)} in stock for ${p.name}${v.isDefault ? "" : ` (${v.name})`}.`);
    out.push({
      variantId: v.id, productId: p.id, catalogueId: cat ? cat.id : null,
      name: p.name, slug: p.slug, sku: v.sku, variantName: v.isDefault ? null : v.name,
      image: p.images[0]?.url ?? null, qty: l.qty, moq, packSize, packType: p.packType,
      hsnCode: p.hsnCode, gstRate: p.gstRate, costPrice: p.purchasePrice + v.priceAdjust,
      listPrice: pr.listPrice, unitPrice: pr.unitPrice, mrp: pr.mrp, rule: pr.rule,
      taxable: t.taxable, tax: t.tax, total: t.total,
      savings: Math.max(0, (pr.listPrice - pr.unitPrice) * l.qty),
      available: commerce.allowBackorder ? null : avail, errors,
    });
  }

  const totalQty = out.reduce((s, l) => s + l.qty, 0);
  const subtotal = out.reduce((s, l) => s + l.taxable, 0);
  const taxTotal = out.reduce((s, l) => s + l.tax, 0);
  const discountTotal = out.reduce((s, l) => s + l.savings, 0);
  const shippingFee = out.length === 0 ? 0 : shippingFor(commerce, subtotal + taxTotal);

  const usedCats = [...new Set(out.map((l) => l.catalogueId).filter(Boolean))].map((id) => allowedCats.get(id!)!);
  const minOrderValue = Math.max(commerce.minOrderValue, ...usedCats.map((c) => c.minOrderValue ?? 0));
  const minTotalQty = Math.max(commerce.minTotalQty, ...usedCats.map((c) => c.moq ?? 0));
  const errors: string[] = [];
  if (out.length && minOrderValue > 0 && subtotal < minOrderValue)
    errors.push(`Minimum order value is ${inr(minOrderValue)} before GST. Add ${inr(minOrderValue - subtotal)} more.`);
  if (out.length && minTotalQty > 0 && totalQty < minTotalQty)
    errors.push(`Minimum total quantity is ${minTotalQty} pieces. Add ${minTotalQty - totalQty} more.`);

  return {
    lines: out, errors, warnings, totalQty, subtotal, discountTotal, taxTotal, shippingFee,
    grandTotal: subtotal + taxTotal + shippingFee, minOrderValue, minTotalQty,
    pricesIncludeGst: commerce.pricesIncludeGst,
    catalogueId: usedCats[0]?.id ?? null,
    valid: out.length > 0 && errors.length === 0 && out.every((l) => l.errors.length === 0),
  };
}

function shippingFor(c: CommerceSettings, orderValue: number) {
  if (c.freeShippingAbove > 0 && orderValue >= c.freeShippingAbove) return 0;
  return c.shippingFee;
}

// ───────────────────────── Numbering ─────────────────────────

async function nextCounter(tx: Prisma.TransactionClient, key: string) {
  const row = await tx.counter.upsert({ where: { key }, create: { key, value: 1 }, update: { value: { increment: 1 } } });
  return row.value;
}
function yymm(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60000);
  return String(ist.getUTCFullYear()).slice(2) + String(ist.getUTCMonth() + 1).padStart(2, "0");
}
export function financialYear(d = new Date()) {
  const ist = new Date(d.getTime() + 330 * 60000);
  const y = ist.getUTCFullYear(), m = ist.getUTCMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${String(start).slice(2)}-${String(start + 1).slice(2)}`;
}
export async function nextOrderNumber(tx: Prisma.TransactionClient, kind: "ORDER" | "QUOTATION") {
  const b = await getSetting("business");
  const prefix = kind === "QUOTATION" ? b.quotePrefix : b.orderPrefix;
  const period = yymm();
  const n = await nextCounter(tx, `${prefix}-${period}`);
  return `${prefix}-${period}-${String(n).padStart(4, "0")}`;
}
export async function assignInvoiceNumber(orderId: string) {
  const b = await getSetting("business");
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (o.invoiceNumber) return o;
    const fy = financialYear();
    const n = await nextCounter(tx, `INV-${fy}`);
    return tx.order.update({
      where: { id: orderId },
      data: { invoiceNumber: `${b.invoicePrefix}/${fy}/${String(n).padStart(4, "0")}`, invoiceDate: new Date() },
    });
  });
}

// ───────────────────────── Order creation ─────────────────────────

export type OrderMode = "ORDER" | "QUOTE" | "WHATSAPP" | "DRAFT";

export type CheckoutInput = {
  mode: OrderMode;
  lines: CartLineInput[];
  contact: { name: string; businessName?: string | null; mobile: string; whatsapp?: string | null; email?: string | null; gstin?: string | null };
  address?: { line1: string; line2?: string | null; city: string; state: string; pincode: string } | null;
  paymentMethod?: string | null;
  notes?: string | null;
  resellerId?: string | null;
  source?: string;
  salesRepId?: string | null;
};

export class CheckoutError extends Error {
  constructor(message: string, public details: string[] = []) { super(message); }
}

export async function createOrderFromCart(input: CheckoutInput, buyer: Buyer, actorUserId?: string | null) {
  const commerce = await getSetting("commerce");
  const quote = await quoteCart(input.lines, buyer);
  if (quote.lines.length === 0) throw new CheckoutError("Your cart is empty.");
  const lineErrors = quote.lines.flatMap((l) => l.errors);

  if (input.mode === "ORDER" || input.mode === "WHATSAPP") {
    if (!buyer.viewer.customer && !commerce.allowGuestOrders && !buyer.viewer.isStaff)
      throw new CheckoutError("Please log in or register to place an order.");
    if (!quote.valid) throw new CheckoutError("Your order does not meet the ordering rules.", [...lineErrors, ...quote.errors]);
    if (input.mode === "ORDER") {
      const enabled = commerce.paymentMethods as Record<string, boolean>;
      if (!input.paymentMethod || !enabled[input.paymentMethod]) throw new CheckoutError("Choose an available payment method.");
      if (input.paymentMethod === "CREDIT") {
        const c = buyer.viewer.customer;
        if (!c || !buyer.approved || !c.creditEnabled) throw new CheckoutError("Credit purchase is not enabled on your account.");
        const outstanding = await customerOutstanding(c.id);
        if (c.creditLimit > 0 && outstanding + quote.grandTotal > c.creditLimit)
          throw new CheckoutError(`This order exceeds your credit limit. Outstanding: ${inr(outstanding)}, limit: ${inr(c.creditLimit)}.`);
      }
    }
  } else if (input.mode === "QUOTE") {
    if (lineErrors.length) throw new CheckoutError("Please fix the items in your cart.", lineErrors);
  }
  if (input.mode !== "DRAFT" && (!input.address || !input.address.line1) && input.mode === "ORDER")
    throw new CheckoutError("Delivery address is required.");

  const kind = input.mode === "QUOTE" ? "QUOTATION" : "ORDER";
  const status: OrderStatus = input.mode === "DRAFT" ? "DRAFT" : input.mode === "QUOTE" ? "NEW" : input.mode === "WHATSAPP" ? "PENDING_CONFIRMATION" : "NEW";
  const customer = buyer.viewer.customer;

  const order = await prisma.$transaction(async (tx) => {
    const number = await nextOrderNumber(tx, kind);
    const o = await tx.order.create({
      data: {
        number, kind, status,
        quoteStatus: kind === "QUOTATION" ? "REQUESTED" : null,
        quoteValidUntil: kind === "QUOTATION" ? new Date(Date.now() + commerce.quoteValidityDays * 86400_000) : null,
        source: input.source ?? (input.mode === "WHATSAPP" ? "WHATSAPP" : "WEB"),
        customerId: customer?.id ?? null,
        resellerId: input.resellerId ?? null,
        catalogueId: quote.catalogueId,
        salesRepId: input.salesRepId ?? customer?.assignedRepId ?? null,
        priceTier: buyer.tier,
        contactName: input.contact.name,
        businessName: input.contact.businessName || null,
        mobile: input.contact.mobile,
        whatsapp: input.contact.whatsapp || input.contact.mobile,
        email: input.contact.email || null,
        gstin: input.contact.gstin || customer?.gstin || null,
        addrLine1: input.address?.line1 || null,
        addrLine2: input.address?.line2 || null,
        city: input.address?.city || null,
        state: input.address?.state || null,
        pincode: input.address?.pincode || null,
        subtotal: quote.subtotal, discountTotal: quote.discountTotal, taxTotal: quote.taxTotal,
        shippingFee: quote.shippingFee, grandTotal: quote.grandTotal, totalQty: quote.totalQty,
        paymentMethod: input.paymentMethod || null,
        notes: input.notes || null,
        placedAt: input.mode === "DRAFT" ? null : new Date(),
        items: {
          create: quote.lines.map((l) => ({
            productId: l.productId, variantId: l.variantId, name: l.name, sku: l.sku, variantName: l.variantName,
            hsnCode: l.hsnCode, gstRate: l.gstRate, qty: l.qty, listPrice: l.listPrice, unitPrice: l.unitPrice,
            costPrice: l.costPrice, discount: l.savings, taxAmount: l.tax, lineTotal: l.total, priceRule: l.rule,
          })),
        },
        statusLogs: { create: { status, note: input.mode === "WHATSAPP" ? "Sent via WhatsApp" : "Placed", userId: actorUserId ?? null } },
      },
      include: { items: true },
    });
    if (kind === "ORDER" && status !== "DRAFT" && commerce.stockReserveOn === "PLACED") await reserveOrderStock(tx, o.id, actorUserId);
    return o;
  });
  return { order, quote };
}

// ───────────────────────── Status workflow & stock rules ─────────────────────────

export const STATUS_FLOW: OrderStatus[] = ["DRAFT", "NEW", "PENDING_CONFIRMATION", "ACCEPTED", "PROCESSING", "PACKED", "DISPATCHED", "DELIVERED"];
export const STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Draft", NEW: "New", PENDING_CONFIRMATION: "Pending confirmation", ACCEPTED: "Accepted", PROCESSING: "Processing",
  PACKED: "Packed", DISPATCHED: "Dispatched", DELIVERED: "Delivered", CANCELLED: "Cancelled", RETURNED: "Returned",
};
const rank = (s: OrderStatus) => STATUS_FLOW.indexOf(s);

async function reserveOrderStock(tx: Prisma.TransactionClient, orderId: string, userId?: string | null) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (o.stockReserved || o.stockDeducted) return;
  for (const it of o.items) if (it.variantId) await moveStock(tx, { variantId: it.variantId, type: "RESERVE", qty: it.qty, reference: o.number, userId });
  await tx.order.update({ where: { id: orderId }, data: { stockReserved: true } });
}
async function releaseOrderStock(tx: Prisma.TransactionClient, orderId: string, userId?: string | null) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (!o.stockReserved) return;
  for (const it of o.items) if (it.variantId) await moveStock(tx, { variantId: it.variantId, type: "RELEASE", qty: -it.qty, reference: o.number, userId });
  await tx.order.update({ where: { id: orderId }, data: { stockReserved: false } });
}
async function deductOrderStock(tx: Prisma.TransactionClient, orderId: string, userId?: string | null) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (o.stockDeducted) return;
  if (o.stockReserved) await releaseOrderStock(tx, orderId, userId);
  for (const it of o.items) if (it.variantId) await moveStock(tx, { variantId: it.variantId, type: "SALE", qty: -it.qty, reference: o.number, userId });
  await tx.order.update({ where: { id: orderId }, data: { stockDeducted: true } });
}
async function restockOrder(tx: Prisma.TransactionClient, orderId: string, userId: string | null | undefined, note: string) {
  const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (!o.stockDeducted) return;
  for (const it of o.items) if (it.variantId) await moveStock(tx, { variantId: it.variantId, type: "RETURN", qty: it.qty, reference: o.number, note, userId });
  await tx.order.update({ where: { id: orderId }, data: { stockDeducted: false } });
}

export async function changeOrderStatus(orderId: string, status: OrderStatus, userId: string | null, note?: string) {
  const commerce = await getSetting("commerce");
  return prisma.$transaction(async (tx) => {
    const o = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
    if (o.status === status) return o;
    if (o.kind !== "ORDER") throw new Error("Quotations must be converted to an order first.");
    if (o.status === "CANCELLED" || o.status === "RETURNED") throw new Error("This order is closed.");

    if (status === "CANCELLED") {
      await releaseOrderStock(tx, orderId, userId);
      await restockOrder(tx, orderId, userId, "Order cancelled");
    } else if (status === "RETURNED") {
      await releaseOrderStock(tx, orderId, userId);
      await restockOrder(tx, orderId, userId, "Order returned");
    } else {
      if (commerce.stockReserveOn === "ACCEPTED" && rank(status) >= rank("ACCEPTED")) await reserveOrderStock(tx, orderId, userId);
      if (commerce.stockReserveOn === "PLACED" && rank(status) >= rank("NEW") && !o.stockReserved && !o.stockDeducted) await reserveOrderStock(tx, orderId, userId);
      if (rank(status) >= rank(commerce.stockDeductOn)) await deductOrderStock(tx, orderId, userId);
    }
    const updated = await tx.order.update({
      where: { id: orderId },
      data: { status, placedAt: o.placedAt ?? (status !== "DRAFT" ? new Date() : null) },
    });
    await tx.orderStatusLog.create({ data: { orderId, status, note: note || null, userId } });
    return updated;
  });
}

/** Convert an accepted quotation into a new order with the same (possibly negotiated) lines. */
export async function convertQuotation(quoteId: string, userId: string | null) {
  const commerce = await getSetting("commerce");
  return prisma.$transaction(async (tx) => {
    const q = await tx.order.findUniqueOrThrow({ where: { id: quoteId }, include: { items: true } });
    if (q.kind !== "QUOTATION") throw new Error("Not a quotation.");
    if (q.quoteStatus === "CONVERTED") throw new Error("Already converted.");
    const number = await nextOrderNumber(tx, "ORDER");
    const { id: _id, number: _n, items, createdAt: _c, updatedAt: _u, invoiceNumber: _i, invoiceDate: _d, ...rest } = q;
    const order = await tx.order.create({
      data: {
        ...rest, number, kind: "ORDER", status: "ACCEPTED", quoteStatus: null, quoteValidUntil: null,
        convertedFromId: q.id, placedAt: new Date(), stockReserved: false, stockDeducted: false,
        amountPaid: 0, paymentStatus: "UNPAID",
        items: { create: items.map(({ id: _x, orderId: _o, ...it }) => it) },
        statusLogs: { create: { status: "ACCEPTED", note: `Converted from quotation ${q.number}`, userId } },
      },
    });
    await tx.order.update({ where: { id: q.id }, data: { quoteStatus: "CONVERTED" } });
    if (commerce.stockReserveOn !== "NONE") await reserveOrderStock(tx, order.id, userId);
    if (rank("ACCEPTED") >= rank(commerce.stockDeductOn)) await deductOrderStock(tx, order.id, userId);
    return order;
  });
}

/**
 * Staff edit of order lines (qty / unit price / remove / add). Only before dispatch-time stock deduction.
 * Reserved stock is released and re-reserved so the ledger stays exact.
 */
export async function editOrderItems(
  orderId: string,
  edits: { itemId: string; qty: number; unitPrice: number }[],
  add: { variantId: string; qty: number; unitPrice?: number | null }[],
  userId: string | null,
) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  if (o.stockDeducted) throw new Error("Stock has already been deducted for this order; record a return instead of editing items.");
  if (["CANCELLED", "RETURNED", "DELIVERED", "DISPATCHED"].includes(o.status)) throw new Error("This order can no longer be edited.");
  if (o.kind === "QUOTATION" && o.quoteStatus === "CONVERTED") throw new Error("This quotation was already converted.");
  const wasReserved = o.stockReserved;
  await prisma.$transaction(async (tx) => {
    if (wasReserved) await releaseOrderStock(tx, orderId, userId);
    for (const e of edits) {
      const it = o.items.find((i) => i.id === e.itemId);
      if (!it) continue;
      if (e.qty <= 0) await tx.orderItem.delete({ where: { id: it.id } });
      else await tx.orderItem.update({ where: { id: it.id }, data: { qty: e.qty, unitPrice: Math.max(0, e.unitPrice), priceRule: e.unitPrice !== it.unitPrice ? "Adjusted by staff" : it.priceRule } });
    }
    if (add.length) {
      const variants = await tx.productVariant.findMany({ where: { id: { in: add.map((a) => a.variantId) } }, include: { product: true } });
      for (const a of add) {
        const v = variants.find((x) => x.id === a.variantId);
        if (!v || a.qty <= 0) continue;
        const list = (o.priceTier === "RETAIL" ? v.product.retailPrice : (({ WHOLESALE: v.product.wholesalePrice, DISTRIBUTOR: v.product.distributorPrice, DEALER: v.product.dealerPrice, RESELLER: v.product.resellerPrice }) as Record<string, number>)[o.priceTier] || v.product.wholesalePrice || v.product.retailPrice) + v.priceAdjust;
        const unit = a.unitPrice != null && a.unitPrice > 0 ? a.unitPrice : list;
        await tx.orderItem.create({
          data: {
            orderId, productId: v.productId, variantId: v.id, name: v.product.name, sku: v.sku, variantName: v.name === "Default" ? null : v.name,
            hsnCode: v.product.hsnCode, gstRate: v.product.gstRate, qty: a.qty, listPrice: list, unitPrice: unit, costPrice: v.product.purchasePrice,
            lineTotal: 0, priceRule: unit !== list ? "Adjusted by staff" : "Added by staff",
          },
        });
      }
    }
    if (wasReserved) await reserveOrderStock(tx, orderId, userId);
  });
  return recalcOrderTotals(orderId);
}

/** Recalculate an order's totals after admin edits to item prices/quantities. */
export async function recalcOrderTotals(orderId: string) {
  const commerce = await getSetting("commerce");
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
  let subtotal = 0, tax = 0, qty = 0, disc = 0;
  for (const it of o.items) {
    const t = lineTax(it.unitPrice, it.qty, it.gstRate, commerce.pricesIncludeGst);
    subtotal += t.taxable; tax += t.tax; qty += it.qty; disc += Math.max(0, (it.listPrice - it.unitPrice) * it.qty);
    await prisma.orderItem.update({ where: { id: it.id }, data: { taxAmount: t.tax, lineTotal: t.total, discount: Math.max(0, (it.listPrice - it.unitPrice) * it.qty) } });
  }
  return prisma.order.update({
    where: { id: orderId },
    data: { subtotal, taxTotal: tax, totalQty: qty, discountTotal: disc, grandTotal: subtotal + tax + o.shippingFee },
  });
}

// ───────────────────────── Payments & ledger ─────────────────────────

/** Statuses for which the order amount is owed by the customer. */
export const BILLABLE: OrderStatus[] = ["ACCEPTED", "PROCESSING", "PACKED", "DISPATCHED", "DELIVERED"];

export async function refreshPaymentStatus(orderId: string) {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { payments: { where: { status: "CONFIRMED" } } } });
  const paid = o.payments.reduce((s, p) => s + (p.type === "REFUND" ? -p.amount : p.amount), 0);
  const refunded = o.payments.some((p) => p.type === "REFUND");
  const paymentStatus = paid <= 0 ? (refunded ? "REFUNDED" : "UNPAID") : paid >= o.grandTotal ? "PAID" : "PARTIAL";
  return prisma.order.update({ where: { id: orderId }, data: { amountPaid: paid, paymentStatus } });
}

export type LedgerEntry = { date: Date; kind: "ORDER" | "PAYMENT" | "REFUND"; ref: string; debit: number; credit: number; balance: number; note?: string };

export async function customerLedger(customerId: string): Promise<{ entries: LedgerEntry[]; outstanding: number }> {
  const [orders, payments] = await Promise.all([
    prisma.order.findMany({ where: { customerId, kind: "ORDER", status: { in: BILLABLE } }, orderBy: { placedAt: "asc" } }),
    prisma.payment.findMany({ where: { customerId, status: "CONFIRMED" }, include: { order: true }, orderBy: { receivedAt: "asc" } }),
  ]);
  const raw: Omit<LedgerEntry, "balance">[] = [
    ...orders.map((o) => ({ date: o.placedAt ?? o.createdAt, kind: "ORDER" as const, ref: o.invoiceNumber || o.number, debit: o.grandTotal, credit: 0 })),
    ...payments.map((p) => p.type === "REFUND"
      ? { date: p.receivedAt, kind: "REFUND" as const, ref: p.order?.number || p.reference || "Refund", debit: p.amount, credit: 0, note: p.method }
      : { date: p.receivedAt, kind: "PAYMENT" as const, ref: p.reference || p.order?.number || "Payment", debit: 0, credit: p.amount, note: p.method }),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  let bal = 0;
  const entries = raw.map((e) => ({ ...e, balance: (bal += e.debit - e.credit) }));
  return { entries, outstanding: bal };
}

export async function customerOutstanding(customerId: string) {
  return (await customerLedger(customerId)).outstanding;
}
