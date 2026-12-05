import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireStaff, can } from "@/lib/auth";
import { lowStockProducts } from "@/lib/inventory";
import { BILLABLE, STATUS_LABEL } from "@/lib/orders";
import { inr } from "@/lib/money";
import { fmtDate, istDayStart } from "@/lib/utils";
import { PageHead, Pill, Stat } from "@/components/admin-ui";
import { BarChart } from "@/components/bar-chart";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const v = await requireStaff("dashboard.view");
  const { denied } = await searchParams;
  const today = istDayStart();
  const monthStart = new Date(today); monthStart.setUTCDate(1);
  const since30 = new Date(today.getTime() - 29 * 86400000);
  const showMoney = can(v, "orders.view");

  const [products, catalogues, customers, approved, todayOrders, monthOrders, sales, pending, enquiries, low, best, viewed, recent, series, activeBuyers, buyingCustomers, pendingCustomers, followUps] = await Promise.all([
    prisma.product.count({ where: { status: "ACTIVE" } }),
    prisma.catalogue.count({ where: { isActive: true } }),
    prisma.customer.count(),
    prisma.customer.count({ where: { status: "APPROVED", type: { in: ["WHOLESALER", "DISTRIBUTOR", "DEALER"] } } }),
    prisma.order.count({ where: { kind: "ORDER", placedAt: { gte: today }, status: { not: "DRAFT" } } }),
    prisma.order.count({ where: { kind: "ORDER", placedAt: { gte: monthStart }, status: { not: "DRAFT" } } }),
    prisma.order.aggregate({ where: { kind: "ORDER", status: { in: BILLABLE } }, _sum: { grandTotal: true } }),
    prisma.order.count({ where: { kind: "ORDER", status: { in: ["NEW", "PENDING_CONFIRMATION"] } } }),
    prisma.enquiry.count({ where: { status: { in: ["NEW", "IN_PROGRESS"] } } }),
    lowStockProducts(8),
    prisma.orderItem.groupBy({ by: ["productId", "name"], where: { order: { kind: "ORDER", status: { in: BILLABLE } } }, _sum: { qty: true, lineTotal: true }, orderBy: { _sum: { qty: "desc" } }, take: 6 }),
    prisma.product.findMany({ where: { status: "ACTIVE" }, orderBy: { viewCount: "desc" }, take: 6, select: { id: true, name: true, viewCount: true } }),
    prisma.order.findMany({ where: { status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, take: 8 }),
    prisma.$queryRaw<{ d: Date; total: bigint }[]>`
      SELECT date_trunc('day', "placedAt" AT TIME ZONE 'Asia/Kolkata') AS d, SUM("grandTotal")::bigint AS total
      FROM "Order" WHERE kind = 'ORDER' AND status NOT IN ('DRAFT','CANCELLED','RETURNED') AND "placedAt" >= ${since30}
      GROUP BY 1 ORDER BY 1`,
    prisma.activityEvent.findMany({ where: { createdAt: { gte: since30 }, customerId: { not: null } }, distinct: ["customerId"], select: { customerId: true } }),
    prisma.order.findMany({ where: { createdAt: { gte: since30 }, customerId: { not: null }, status: { not: "DRAFT" } }, distinct: ["customerId"], select: { customerId: true } }),
    prisma.customer.count({ where: { status: "PENDING" } }),
    prisma.followUp.count({ where: { status: "OPEN", dueAt: { lte: new Date(Date.now() + 86400000) } } }),
  ]);

  const byDay = new Map(series.map((r) => [new Date(r.d).toISOString().slice(0, 10), Number(r.total)]));
  const chart = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(since30.getTime() + i * 86400000 + 330 * 60000);
    const key = d.toISOString().slice(0, 10);
    return { label: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" }), value: byDay.get(key) ?? 0 };
  });
  const buyerSet = new Set(buyingCustomers.map((b) => b.customerId));
  const engaged = activeBuyers.length;
  const converted = activeBuyers.filter((a) => buyerSet.has(a.customerId)).length;
  const conversion = engaged ? Math.round((converted / engaged) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHead title="Dashboard" sub={`Welcome back, ${v.user.name}. Here's your business today.`} />
      {denied && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">You don't have permission for that section ({denied}).</p>}
      {(pendingCustomers > 0 || followUps > 0) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {pendingCustomers > 0 && <Link href="/admin/customers?status=PENDING" className="rounded-full bg-amber-100 px-3 py-1.5 font-semibold text-amber-900">{pendingCustomers} customer(s) awaiting approval →</Link>}
          {followUps > 0 && <Link href="/admin/analytics#followups" className="rounded-full bg-blue-100 px-3 py-1.5 font-semibold text-blue-900">{followUps} follow-up(s) due →</Link>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="Today's orders" value={todayOrders} href="/admin/orders" />
        <Stat label="This month" value={monthOrders} hint="orders" href="/admin/orders" />
        {showMoney && <Stat label="Total sales" value={inr(sales._sum.grandTotal ?? 0, { whole: true })} hint="accepted → delivered" />}
        <Stat label="Pending orders" value={pending} tone={pending ? "warn" : undefined} href="/admin/orders?status=NEW" />
        <Stat label="Open enquiries" value={enquiries} tone={enquiries ? "warn" : undefined} href="/admin/enquiries" />
        <Stat label="Low-stock products" value={low.length} tone={low.length ? "warn" : "ok"} href="/admin/inventory?low=1" />
        <Stat label="Products" value={products} href="/admin/products" />
        <Stat label="Catalogues" value={catalogues} href="/admin/catalogues" />
        <Stat label="Customers" value={customers} href="/admin/customers" />
        <Stat label="Approved wholesalers" value={approved} hint="wholesaler / distributor / dealer" />
        <Stat label="Buyer conversion" value={`${conversion}%`} hint={`${converted} of ${engaged} active buyers ordered (30 days)`} href="/admin/analytics" />
        <Stat label="Follow-ups due" value={followUps} href="/admin/analytics#followups" />
      </div>

      {showMoney && (
        <section className="card p-5">
          <h2 className="font-bold">Sales — last 30 days</h2>
          <p className="mb-2 text-xs text-slate-500">Order value by day (excludes drafts, cancelled and returned)</p>
          <BarChart data={chart} format={(x) => inr(x, { whole: true })} label="Sales per day, last 30 days" />
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Bestselling products</h2>
          <ol className="space-y-2 text-sm">
            {best.map((b, i) => <li key={b.productId ?? i} className="flex justify-between gap-2"><span className="truncate">{i + 1}. {b.name}</span><span className="font-semibold">{b._sum.qty} pcs</span></li>)}
            {best.length === 0 && <li className="text-slate-500">No sales yet.</li>}
          </ol>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Most-viewed products</h2>
          <ol className="space-y-2 text-sm">
            {viewed.map((p, i) => <li key={p.id} className="flex justify-between gap-2"><Link href={`/admin/products/${p.id}`} className="truncate hover:text-brand">{i + 1}. {p.name}</Link><span className="font-semibold">{p.viewCount}</span></li>)}
          </ol>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-bold">Low stock</h2>
          <ul className="space-y-2 text-sm">
            {low.map((p) => <li key={p.id} className="flex justify-between gap-2"><Link href={`/admin/inventory?q=${encodeURIComponent(p.sku)}`} className="truncate hover:text-brand">{p.name}</Link><span className="font-semibold text-amber-700">{p.available} / {p.minStockAlert}</span></li>)}
            {low.length === 0 && <li className="text-emerald-700">All stock levels are healthy.</li>}
          </ul>
        </section>
      </div>

      {can(v, "orders.view") && (
        <section className="card overflow-x-auto">
          <div className="flex items-center justify-between p-4"><h2 className="font-bold">Recent orders & quotations</h2><Link href="/admin/orders" className="text-sm text-brand">All orders →</Link></div>
          <table className="tbl">
            <thead><tr><th>Number</th><th>Customer</th><th>Date</th><th>Status</th><th className="text-right">Total</th></tr></thead>
            <tbody>
              {recent.map((o) => (
                <tr key={o.id}>
                  <td><Link className="font-semibold text-brand" href={`/admin/orders/${o.id}`}>{o.number}</Link></td>
                  <td>{o.businessName || o.contactName}</td>
                  <td>{fmtDate(o.createdAt, true)}</td>
                  <td>{o.kind === "QUOTATION" ? <Pill value={o.quoteStatus ?? "REQUESTED"} /> : <Pill value={o.status} />} <span className="sr-only">{STATUS_LABEL[o.status]}</span></td>
                  <td className="text-right font-semibold">{inr(o.grandTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
