import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { rupees } from "./money";
import { fmtDate } from "./utils";
import { BILLABLE, STATUS_LABEL } from "./orders";
import { lowStockProducts } from "./inventory";
import { TIER_LABEL } from "./pricing";
import type { Permission } from "./rbac";

export type ReportTable = { title: string; columns: string[]; rows: (string | number)[][]; money?: number[]; note?: string };
export type ReportFilters = { from: Date; to: Date; status?: string };
type Def = { label: string; group: string; perm?: Permission; dated: boolean; run: (f: ReportFilters) => Promise<ReportTable> };

const R = (paise: number | bigint | null | undefined) => Number(rupees(Number(paise ?? 0)));
const n = (v: bigint | number | null | undefined) => Number(v ?? 0);
const dayKey = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
const monthKey = (d: Date) => new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 7);
const sold = (f: ReportFilters): Prisma.OrderWhereInput => ({ kind: "ORDER", status: { in: BILLABLE }, placedAt: { gte: f.from, lt: f.to } });

/** Outstanding per customer = billable orders − confirmed receipts + refunds. */
export async function outstandingByCustomer(limit = 1000) {
  return prisma.$queryRaw<{ id: string; name: string; businessName: string | null; mobile: string; creditLimit: number; billed: bigint; paid: bigint; outstanding: bigint; oldest: Date | null }[]>`
    WITH billed AS (
      SELECT "customerId" AS cid, SUM("grandTotal") AS amt, MIN(COALESCE("placedAt","createdAt")) AS oldest FROM "Order"
      WHERE kind = 'ORDER' AND status IN ('ACCEPTED','PROCESSING','PACKED','DISPATCHED','DELIVERED') AND "customerId" IS NOT NULL GROUP BY "customerId"),
    paid AS (
      SELECT "customerId" AS cid, SUM(CASE WHEN type = 'REFUND' THEN -amount ELSE amount END) AS amt FROM "Payment"
      WHERE status = 'CONFIRMED' AND "customerId" IS NOT NULL GROUP BY "customerId")
    SELECT c.id, c.name, c."businessName", c.mobile, c."creditLimit", COALESCE(b.amt,0) AS billed, COALESCE(p.amt,0) AS paid,
           COALESCE(b.amt,0) - COALESCE(p.amt,0) AS outstanding, b.oldest
    FROM "Customer" c LEFT JOIN billed b ON b.cid = c.id LEFT JOIN paid p ON p.cid = c.id
    WHERE COALESCE(b.amt,0) - COALESCE(p.amt,0) <> 0
    ORDER BY outstanding DESC LIMIT ${limit}`;
}

async function salesBy(f: ReportFilters, key: (d: Date) => string, title: string): Promise<ReportTable> {
  const orders = await prisma.order.findMany({ where: sold(f), select: { placedAt: true, grandTotal: true, taxTotal: true, subtotal: true, totalQty: true, priceTier: true } });
  const m = new Map<string, { orders: number; qty: number; taxable: number; tax: number; total: number }>();
  for (const o of orders) {
    const k = key(o.placedAt!);
    const r = m.get(k) ?? { orders: 0, qty: 0, taxable: 0, tax: 0, total: 0 };
    r.orders++; r.qty += o.totalQty; r.taxable += o.subtotal; r.tax += o.taxTotal; r.total += o.grandTotal;
    m.set(k, r);
  }
  const rows = [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, r]) => [k, r.orders, r.qty, R(r.taxable), R(r.tax), R(r.total)]);
  const t = [...m.values()].reduce((a, r) => ({ orders: a.orders + r.orders, qty: a.qty + r.qty, taxable: a.taxable + r.taxable, tax: a.tax + r.tax, total: a.total + r.total }), { orders: 0, qty: 0, taxable: 0, tax: 0, total: 0 });
  if (rows.length) rows.push(["Total", t.orders, t.qty, R(t.taxable), R(t.tax), R(t.total)]);
  return { title, columns: ["Period", "Orders", "Units", "Taxable value ₹", "GST ₹", "Total ₹"], rows, money: [3, 4, 5], note: "Accepted, processing, packed, dispatched and delivered orders by placement date (IST)." };
}

export const REPORTS: Record<string, Def> = {
  "sales-daily": { label: "Daily sales", group: "Sales", dated: true, run: (f) => salesBy(f, dayKey, "Daily sales") },
  "sales-monthly": { label: "Monthly sales", group: "Sales", dated: true, run: (f) => salesBy(f, monthKey, "Monthly sales") },
  products: {
    label: "Product-wise sales", group: "Sales", dated: true, run: async (f) => {
      const rows = await prisma.orderItem.groupBy({ by: ["sku", "name"], where: { order: sold(f) }, _sum: { qty: true, lineTotal: true, taxAmount: true }, _count: { orderId: true }, orderBy: { _sum: { lineTotal: "desc" } } });
      return { title: "Product-wise sales", columns: ["SKU", "Product", "Order lines", "Units", "GST ₹", "Sales incl. GST ₹"], rows: rows.map((r) => [r.sku, r.name, r._count.orderId, n(r._sum.qty), R(r._sum.taxAmount), R(r._sum.lineTotal)]), money: [4, 5] };
    },
  },
  "customer-sales": {
    label: "Customer-wise sales", group: "Sales", dated: true, run: async (f) => {
      const rows = await prisma.order.groupBy({ by: ["customerId", "contactName", "businessName", "mobile"], where: sold(f), _sum: { grandTotal: true, totalQty: true }, _count: true, orderBy: { _sum: { grandTotal: "desc" } } });
      return { title: "Customer-wise sales", columns: ["Customer", "Business", "Mobile", "Orders", "Units", "Total ₹"], rows: rows.map((r) => [r.contactName, r.businessName ?? "", r.mobile, r._count, n(r._sum.totalQty), R(r._sum.grandTotal)]), money: [5] };
    },
  },
  catalogues: {
    label: "Catalogue performance", group: "Sales", dated: true, run: async (f) => {
      const [cats, orders, opens] = await Promise.all([
        prisma.catalogue.findMany({ select: { id: true, name: true, viewCount: true, visibility: true } }),
        prisma.order.groupBy({ by: ["catalogueId"], where: { ...sold(f), catalogueId: { not: null } }, _sum: { grandTotal: true }, _count: true }),
        prisma.activityEvent.groupBy({ by: ["catalogueId"], where: { type: "CATALOGUE_OPEN", createdAt: { gte: f.from, lt: f.to }, catalogueId: { not: null } }, _count: true }),
      ]);
      const rows = cats.map((c) => {
        const o = orders.find((x) => x.catalogueId === c.id), op = opens.find((x) => x.catalogueId === c.id);
        return [c.name, c.visibility.toLowerCase(), c.viewCount, op?._count ?? 0, o?._count ?? 0, R(o?._sum.grandTotal), op?._count ? `${(((o?._count ?? 0) / op._count) * 100).toFixed(1)}%` : ""];
      }).sort((a, b) => Number(b[5]) - Number(a[5]));
      return { title: "Catalogue performance", columns: ["Catalogue", "Visibility", "Total views", "Tracked opens (period)", "Orders", "Sales ₹", "Conversion"], rows, money: [5], note: "Tracked opens count consented visitors only." };
    },
  },
  tiers: {
    label: "Wholesale vs retail", group: "Sales", dated: true, run: async (f) => {
      const rows = await prisma.order.groupBy({ by: ["priceTier"], where: sold(f), _sum: { grandTotal: true, totalQty: true }, _count: true });
      const total = rows.reduce((s, r) => s + n(r._sum.grandTotal), 0);
      return { title: "Wholesale vs retail sales", columns: ["Price tier", "Orders", "Units", "Sales ₹", "Share"], rows: rows.map((r) => [TIER_LABEL[r.priceTier], r._count, n(r._sum.totalQty), R(r._sum.grandTotal), total ? `${((n(r._sum.grandTotal) / total) * 100).toFixed(1)}%` : ""]), money: [3] };
    },
  },
  salesperson: {
    label: "Salesperson performance", group: "Sales", dated: true, run: async (f) => {
      const [rows, users, quotes] = await Promise.all([
        prisma.order.groupBy({ by: ["salesRepId"], where: sold(f), _sum: { grandTotal: true }, _count: true }),
        prisma.user.findMany({ where: { role: { notIn: ["CUSTOMER", "RESELLER"] } }, select: { id: true, name: true, _count: { select: { assignedCustomers: true } } } }),
        prisma.order.groupBy({ by: ["salesRepId", "quoteStatus"], where: { kind: "QUOTATION", createdAt: { gte: f.from, lt: f.to } }, _count: true }),
      ]);
      const out = [...users.map((u) => ({ id: u.id, name: u.name, customers: u._count.assignedCustomers })), { id: null, name: "Unassigned", customers: 0 }].map((u) => {
        const r = rows.find((x) => x.salesRepId === u.id);
        const q = quotes.filter((x) => x.salesRepId === u.id);
        const qTotal = q.reduce((s, x) => s + x._count, 0), qConv = q.filter((x) => x.quoteStatus === "CONVERTED").reduce((s, x) => s + x._count, 0);
        return [u.name, u.customers, r?._count ?? 0, R(r?._sum.grandTotal), qTotal, qTotal ? `${((qConv / qTotal) * 100).toFixed(0)}%` : ""];
      }).filter((r) => Number(r[2]) > 0 || Number(r[1]) > 0 || Number(r[4]) > 0);
      return { title: "Salesperson performance", columns: ["Sales rep", "Assigned customers", "Orders", "Sales ₹", "Quotations", "Quote conversion"], rows: out, money: [3] };
    },
  },
  orders: {
    label: "Order register", group: "Orders", dated: true, run: async (f) => {
      const where: Prisma.OrderWhereInput = { kind: "ORDER", createdAt: { gte: f.from, lt: f.to }, ...(f.status === "open" ? { status: { in: ["NEW", "PENDING_CONFIRMATION", "ACCEPTED", "PROCESSING", "PACKED"] } } : f.status ? { status: f.status as "NEW" } : {}) };
      const orders = await prisma.order.findMany({ where, orderBy: { createdAt: "asc" }, include: { salesRep: { select: { name: true } } } });
      return {
        title: "Order register",
        columns: ["Order", "Invoice", "Date", "Customer", "Business", "Mobile", "GSTIN", "City", "State", "Tier", "Units", "Taxable ₹", "GST ₹", "Shipping ₹", "Total ₹", "Paid ₹", "Status", "Payment", "Method", "Source", "Rep"],
        rows: orders.map((o) => [o.number, o.invoiceNumber ?? "", fmtDate(o.placedAt ?? o.createdAt, true), o.contactName, o.businessName ?? "", o.mobile, o.gstin ?? "", o.city ?? "", o.state ?? "", TIER_LABEL[o.priceTier], o.totalQty, R(o.subtotal), R(o.taxTotal), R(o.shippingFee), R(o.grandTotal), R(o.amountPaid), STATUS_LABEL[o.status], o.paymentStatus, o.paymentMethod ?? "", o.source, o.salesRep?.name ?? ""]),
        money: [11, 12, 13, 14, 15],
      };
    },
  },
  pending: {
    label: "Pending orders", group: "Orders", dated: false, run: async () => {
      const orders = await prisma.order.findMany({ where: { kind: "ORDER", status: { in: ["NEW", "PENDING_CONFIRMATION", "ACCEPTED", "PROCESSING", "PACKED"] } }, orderBy: { createdAt: "asc" } });
      const now = Date.now();
      return { title: "Pending orders", columns: ["Order", "Placed", "Age (days)", "Customer", "Mobile", "Units", "Total ₹", "Status", "Payment"], rows: orders.map((o) => [o.number, fmtDate(o.placedAt ?? o.createdAt, true), Math.floor((now - (o.placedAt ?? o.createdAt).getTime()) / 86400000), o.businessName || o.contactName, o.mobile, o.totalQty, R(o.grandTotal), STATUS_LABEL[o.status], o.paymentStatus]), money: [6] };
    },
  },
  gst: {
    label: "GST summary (invoices)", group: "Accounts", dated: true, run: async (f) => {
      const items = await prisma.orderItem.findMany({ where: { order: { kind: "ORDER", invoiceNumber: { not: null }, invoiceDate: { gte: f.from, lt: f.to }, status: { not: "CANCELLED" } } }, select: { hsnCode: true, gstRate: true, qty: true, lineTotal: true, taxAmount: true } });
      const m = new Map<string, { qty: number; taxable: number; tax: number }>();
      for (const it of items) {
        const k = `${it.hsnCode || "—"}|${it.gstRate}`;
        const r = m.get(k) ?? { qty: 0, taxable: 0, tax: 0 };
        r.qty += it.qty; r.taxable += it.lineTotal - it.taxAmount; r.tax += it.taxAmount; m.set(k, r);
      }
      return { title: "HSN-wise GST summary of issued invoices", columns: ["HSN", "GST rate %", "Units", "Taxable value ₹", "Total GST ₹"], rows: [...m.entries()].map(([k, r]) => { const [h, g] = k.split("|"); return [h, Number(g), r.qty, R(r.taxable), R(r.tax)]; }), money: [3, 4], note: "Split into CGST+SGST or IGST per invoice according to the buyer's state." };
    },
  },
  payments: {
    label: "Payments received", group: "Accounts", dated: true, run: async (f) => {
      const ps = await prisma.payment.findMany({ where: { receivedAt: { gte: f.from, lt: f.to }, status: "CONFIRMED" }, orderBy: { receivedAt: "asc" }, include: { order: { select: { number: true } }, customer: { select: { name: true, businessName: true } } } });
      return { title: "Payments", columns: ["Date", "Type", "Customer", "Order", "Method", "Reference", "Amount ₹", "Reconciled"], rows: ps.map((p) => [fmtDate(p.receivedAt, true), p.type, p.customer?.businessName || p.customer?.name || "", p.order?.number ?? "", p.method, p.reference ?? "", (p.type === "REFUND" ? -1 : 1) * R(p.amount), p.reconciled ? "yes" : "no"]), money: [6] };
    },
  },
  outstanding: {
    label: "Outstanding payments", group: "Accounts", perm: "payments.view", dated: false, run: async () => {
      const rows = await outstandingByCustomer();
      return { title: "Outstanding by customer", columns: ["Customer", "Business", "Mobile", "Billed ₹", "Paid ₹", "Outstanding ₹", "Credit limit ₹", "Oldest bill"], rows: rows.map((r) => [r.name, r.businessName ?? "", r.mobile, R(r.billed), R(r.paid), R(r.outstanding), R(r.creditLimit), fmtDate(r.oldest)]), money: [3, 4, 5, 6] };
    },
  },
  profit: {
    label: "Profitability", group: "Accounts", perm: "products.cost", dated: true, run: async (f) => {
      const items = await prisma.orderItem.findMany({ where: { order: sold(f) }, select: { sku: true, name: true, qty: true, unitPrice: true, costPrice: true } });
      const m = new Map<string, { name: string; qty: number; revenue: number; cost: number }>();
      for (const it of items) {
        const r = m.get(it.sku) ?? { name: it.name, qty: 0, revenue: 0, cost: 0 };
        r.qty += it.qty; r.revenue += it.unitPrice * it.qty; r.cost += it.costPrice * it.qty; m.set(it.sku, r);
      }
      const rows = [...m.entries()].map(([sku, r]) => [sku, r.name, r.qty, R(r.revenue), R(r.cost), R(r.revenue - r.cost), r.revenue ? `${(((r.revenue - r.cost) / r.revenue) * 100).toFixed(1)}%` : ""]).sort((a, b) => Number(b[5]) - Number(a[5]));
      return { title: "Product profitability (excl. GST)", columns: ["SKU", "Product", "Units", "Revenue ₹", "Cost ₹", "Gross profit ₹", "Margin"], rows, money: [3, 4, 5], note: "Cost uses the purchase price recorded on each order line at the time of sale." };
    },
  },
  stock: {
    label: "Stock summary", group: "Inventory", perm: "inventory.view", dated: false, run: async () => {
      const vs = await prisma.productVariant.findMany({ where: { isActive: true, product: { status: { not: "ARCHIVED" } } }, orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }], include: { product: { select: { name: true, minStockAlert: true } }, stock: { where: { warehouse: { isActive: true } } } } });
      return {
        title: "Stock summary", columns: ["SKU", "Product", "Variant", "On hand", "Reserved", "Damaged", "Available", "Alert level"],
        rows: vs.map((v) => { const oh = v.stock.reduce((a, s) => a + s.onHand, 0), rs = v.stock.reduce((a, s) => a + s.reserved, 0); return [v.sku, v.product.name, v.name, oh, rs, v.stock.reduce((a, s) => a + s.damaged, 0), oh - rs, v.product.minStockAlert]; }),
      };
    },
  },
  valuation: {
    label: "Inventory valuation", group: "Inventory", perm: "products.cost", dated: false, run: async () => {
      const rows = await prisma.$queryRaw<{ sku: string; name: string; onhand: bigint; cost: number; retail: number }[]>`
        SELECT p.sku, p.name, SUM(s."onHand") AS onhand, p."purchasePrice" AS cost, p."retailPrice" AS retail
        FROM "StockLevel" s JOIN "ProductVariant" v ON v.id = s."variantId" JOIN "Product" p ON p.id = v."productId" JOIN "Warehouse" w ON w.id = s."warehouseId"
        WHERE w."isActive" = true GROUP BY p.id HAVING SUM(s."onHand") > 0 ORDER BY SUM(s."onHand") * p."purchasePrice" DESC`;
      return { title: "Inventory valuation", columns: ["SKU", "Product", "Units on hand", "Unit cost ₹", "Value at cost ₹", "Value at MRP ₹"], rows: rows.map((r) => [r.sku, r.name, n(r.onhand), R(r.cost), R(n(r.onhand) * r.cost), R(n(r.onhand) * r.retail)]), money: [3, 4, 5] };
    },
  },
  "low-stock": {
    label: "Low stock", group: "Inventory", perm: "inventory.view", dated: false, run: async () => {
      const rows = await lowStockProducts(5000);
      return { title: "Low stock", columns: ["SKU", "Product", "Available", "Alert level"], rows: rows.map((r) => [r.sku, r.name, r.available, r.minStockAlert]) };
    },
  },
  customers: {
    label: "Customer list", group: "Customers", perm: "customers.view", dated: false, run: async () => {
      const cs = await prisma.customer.findMany({ orderBy: { name: "asc" }, include: { group: { select: { name: true } }, assignedRep: { select: { name: true } }, _count: { select: { orders: true } } } });
      return { title: "Customers", columns: ["Name", "Business", "Mobile", "WhatsApp", "Email", "Type", "Tier", "Group", "GSTIN", "City", "State", "Status", "Orders", "Rep", "Joined"], rows: cs.map((c) => [c.name, c.businessName ?? "", c.mobile, c.whatsapp ?? "", c.email ?? "", c.type, TIER_LABEL[c.priceTier], c.group?.name ?? "", c.gstin ?? "", c.city ?? "", c.state ?? "", c.status, c._count.orders, c.assignedRep?.name ?? "", fmtDate(c.createdAt)]) };
    },
  },
  activity: {
    label: "Buyer activity", group: "Customers", perm: "analytics.view", dated: true, run: async (f) => {
      const rows = await prisma.activityEvent.groupBy({ by: ["customerId", "type"], where: { createdAt: { gte: f.from, lt: f.to }, customerId: { not: null } }, _count: true });
      const names = new Map((await prisma.customer.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.customerId!))] } }, select: { id: true, name: true, businessName: true, mobile: true } })).map((c) => [c.id, c]));
      const types = ["CATALOGUE_OPEN", "PRODUCT_VIEW", "ADD_TO_CART", "ENQUIRY", "WHATSAPP_CLICK", "ORDER"];
      const byC = new Map<string, Record<string, number>>();
      for (const r of rows) { const m = byC.get(r.customerId!) ?? {}; m[r.type] = r._count; byC.set(r.customerId!, m); }
      return { title: "Buyer activity (consented)", columns: ["Customer", "Mobile", "Catalogue opens", "Product views", "Add to cart", "Enquiries", "WhatsApp clicks", "Orders"], rows: [...byC.entries()].map(([id, m]) => [names.get(id)?.businessName || names.get(id)?.name || id, names.get(id)?.mobile ?? "", ...types.map((t) => m[t] ?? 0)]).sort((a, b) => Number(b[3]) - Number(a[3])) };
    },
  },
};

export function parseRange(from?: string | null, to?: string | null): { from: Date; to: Date; fromStr: string; toStr: string } {
  const ist = (s: string) => new Date(`${s}T00:00:00+05:30`);
  const valid = (s?: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(ist(s).getTime());
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const toStr = valid(to) ? to! : today;
  const fromStr = valid(from) ? from! : new Date(ist(toStr).getTime() - 29 * 86400000 + 330 * 60000).toISOString().slice(0, 10);
  return { from: ist(fromStr), to: new Date(ist(toStr).getTime() + 86400000), fromStr, toStr };
}
