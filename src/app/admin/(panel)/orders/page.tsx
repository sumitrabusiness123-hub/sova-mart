import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate, parseIstLocal } from "@/lib/utils";
import { STATUS_LABEL } from "@/lib/orders";
import { Empty, Flash, PageHead, Pager, Pill, qs } from "@/components/admin-ui";
import { bulkOrderStatus } from "./actions";

type SP = { q?: string; status?: string; pay?: string; source?: string; from?: string; to?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("orders.view");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.OrderWhereInput = { kind: "ORDER" };
  if (!can(v, "customers.all")) where.OR = [{ salesRepId: v.user.id }, { customer: { assignedRepId: v.user.id } }];
  if (sp.q) where.AND = [{ OR: [{ number: { contains: sp.q, mode: "insensitive" } }, { invoiceNumber: { contains: sp.q, mode: "insensitive" } }, { contactName: { contains: sp.q, mode: "insensitive" } }, { businessName: { contains: sp.q, mode: "insensitive" } }, { mobile: { contains: sp.q } }] }];
  if (sp.status === "open") where.status = { in: ["NEW", "PENDING_CONFIRMATION", "ACCEPTED", "PROCESSING", "PACKED"] };
  else if (sp.status) where.status = sp.status as Prisma.EnumOrderStatusFilter["equals"];
  if (sp.pay) where.paymentStatus = sp.pay as Prisma.EnumPaymentStatusFilter["equals"];
  if (sp.source) where.source = sp.source;
  const from = parseIstLocal(sp.from), to = parseIstLocal(sp.to);
  if (from || to) where.createdAt = { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86400000) } : {}) };
  const per = 40;
  const [total, orders, sum] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per, include: { salesRep: { select: { name: true } } } }),
    prisma.order.aggregate({ where, _sum: { grandTotal: true, amountPaid: true } }),
  ]);
  const exportHref = (f: string) => qs("/admin/reports/export", { report: "orders", format: f, status: sp.status, from: sp.from, to: sp.to });
  return (
    <div>
      <PageHead title="Orders" sub={`${total} orders · ${inr(sum._sum.grandTotal ?? 0)} total · ${inr((sum._sum.grandTotal ?? 0) - (sum._sum.amountPaid ?? 0))} unpaid`} actions={<>
        {can(v, "reports.view") && <><a href={exportHref("xlsx")} className="btn-ghost btn-sm">Export Excel</a><a href={exportHref("csv")} className="btn-ghost btn-sm">CSV</a></>}
        {can(v, "orders.edit") && <Link href="/admin/orders/new" className="btn-primary btn-sm">+ New order</Link>}
      </>} />
      <Flash sp={sp} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[["", "All"], ["open", "Open"], ["NEW", "New"], ["PENDING_CONFIRMATION", "WhatsApp / pending"], ["ACCEPTED", "Accepted"], ["PACKED", "Packed"], ["DISPATCHED", "Dispatched"], ["DELIVERED", "Delivered"], ["DRAFT", "Drafts"], ["CANCELLED", "Cancelled"]].map(([s, l]) => (
          <Link key={s} href={qs("/admin/orders", { ...sp, status: s, page: undefined, ok: undefined, err: undefined })} className={`chip ${(sp.status ?? "") === s ? "chip-on" : ""}`}>{l}</Link>
        ))}
      </div>
      <form className="mb-3 flex flex-wrap gap-2">
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <input name="q" defaultValue={sp.q} placeholder="Order / invoice no., name, mobile" className="input max-w-xs" />
        <select name="pay" defaultValue={sp.pay} className="input w-auto"><option value="">Any payment</option><option>UNPAID</option><option>PARTIAL</option><option>PAID</option><option>REFUNDED</option></select>
        <select name="source" defaultValue={sp.source} className="input w-auto"><option value="">Any source</option><option>WEB</option><option>WHATSAPP</option><option>ADMIN</option></select>
        <input type="date" name="from" defaultValue={sp.from} className="input w-auto" aria-label="From date" />
        <input type="date" name="to" defaultValue={sp.to} className="input w-auto" aria-label="To date" />
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <form action={bulkOrderStatus} className="card overflow-x-auto">
        {can(v, "orders.edit") && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
            <span className="text-slate-500">Move selected to:</span>
            <select name="bulk" className="input w-auto" defaultValue=""><option value="">Choose status…</option>{["ACCEPTED", "PROCESSING", "PACKED", "DISPATCHED", "DELIVERED", "CANCELLED"].map((s) => <option key={s} value={s}>{STATUS_LABEL[s as keyof typeof STATUS_LABEL]}</option>)}</select>
            <button className="btn-ghost btn-sm">Apply</button>
          </div>
        )}
        <table className="tbl">
          <thead><tr><th></th><th>Order</th><th>Customer</th><th>Date</th><th className="text-right">Qty</th><th className="text-right">Total</th><th>Status</th><th>Payment</th><th>Rep</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><input type="checkbox" name="ids" value={o.id} aria-label={`Select ${o.number}`} /></td>
                <td><Link href={`/admin/orders/${o.id}`} className="font-mono font-semibold hover:text-brand">{o.number}</Link><p className="text-xs text-slate-500">{o.source.toLowerCase()}{o.invoiceNumber ? ` · ${o.invoiceNumber}` : ""}</p></td>
                <td>{o.businessName || o.contactName}<p className="text-xs text-slate-500">{o.mobile}{o.city ? ` · ${o.city}` : ""}</p></td>
                <td className="whitespace-nowrap text-xs">{fmtDate(o.placedAt ?? o.createdAt, true)}</td>
                <td className="text-right">{o.totalQty}</td>
                <td className="text-right font-semibold">{inr(o.grandTotal)}</td>
                <td><Pill value={o.status} /></td>
                <td><Pill value={o.paymentStatus} /><p className="text-[11px] text-slate-500">{o.paymentMethod?.replace("_", " ").toLowerCase()}</p></td>
                <td className="text-xs">{o.salesRep?.name ?? "—"}</td>
              </tr>
            ))}
            {orders.length === 0 && <Empty cols={9}>No orders match.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/orders", { ...sp, ok: undefined, err: undefined, page: p })} />
      </form>
    </div>
  );
}
