import Link from "next/link";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";
import { parseRange } from "@/lib/reports";
import { waLink } from "@/lib/whatsapp";
import { PageHead, Pill, Section, Stat, qs } from "@/components/admin-ui";
import { completeFollowUp } from "../customers/actions";

type SP = { from?: string; to?: string; catalogue?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("analytics.view");
  const sp = await searchParams;
  const range = parseRange(sp.from, sp.to);
  const scope = can(v, "customers.all") ? {} : { customer: { assignedRepId: v.user.id } };
  const where = { createdAt: { gte: range.from, lt: range.to }, ...(sp.catalogue ? { catalogueId: sp.catalogue } : {}), ...scope };

  const [byType, interested, topProducts, searches, catalogues, followUps, catOpts, timeSpent] = await Promise.all([
    prisma.activityEvent.groupBy({ by: ["type"], where, _count: true }),
    // Customers with buying intent (cart/enquiry/WhatsApp) but no order in the period
    prisma.activityEvent.groupBy({ by: ["customerId"], where: { ...where, customerId: { not: null }, type: { in: ["ADD_TO_CART", "ENQUIRY", "WHATSAPP_CLICK", "PRODUCT_VIEW", "CATALOGUE_OPEN"] } }, _count: true, _max: { createdAt: true }, orderBy: { _count: { customerId: "desc" } }, take: 60 }),
    prisma.activityEvent.groupBy({ by: ["productId"], where: { ...where, productId: { not: null }, type: { in: ["PRODUCT_VIEW", "PRODUCT_CLICK"] } }, _count: true, orderBy: { _count: { productId: "desc" } }, take: 15 }),
    prisma.activityEvent.findMany({ where: { ...where, type: "SEARCH" }, select: { meta: true }, take: 2000, orderBy: { createdAt: "desc" } }),
    prisma.activityEvent.groupBy({ by: ["catalogueId"], where: { ...where, catalogueId: { not: null }, type: "CATALOGUE_OPEN" }, _count: true, orderBy: { _count: { catalogueId: "desc" } }, take: 10 }),
    prisma.followUp.findMany({ where: { status: "OPEN", ...(can(v, "customers.all") ? {} : { OR: [{ assignedToId: v.user.id }, { customer: { assignedRepId: v.user.id } }] }) }, orderBy: { dueAt: "asc" }, take: 50, include: { customer: { select: { id: true, name: true, businessName: true, mobile: true, whatsapp: true } }, assignedTo: { select: { name: true } } } }),
    prisma.catalogue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.activityEvent.aggregate({ where: { ...where, type: "CATALOGUE_TIME" }, _avg: { durationSec: true } }),
  ]);
  const customerIds = interested.map((i) => i.customerId!);
  const [customers, ordered, carts] = await Promise.all([
    prisma.customer.findMany({ where: { id: { in: customerIds } }, select: { id: true, name: true, businessName: true, mobile: true, whatsapp: true } }),
    prisma.order.groupBy({ by: ["customerId"], where: { customerId: { in: customerIds }, kind: "ORDER", createdAt: { gte: range.from, lt: range.to }, status: { not: "DRAFT" } }, _count: true }),
    prisma.activityEvent.groupBy({ by: ["customerId"], where: { ...where, customerId: { in: customerIds }, type: "ADD_TO_CART" }, _count: true }),
  ]);
  const productNames = new Map((await prisma.product.findMany({ where: { id: { in: topProducts.map((t) => t.productId!) } }, select: { id: true, name: true, sku: true } })).map((p) => [p.id, p]));
  const catNames = new Map(catOpts.map((c) => [c.id, c.name]));
  const count = (t: string) => byType.find((b) => b.type === t)?._count ?? 0;
  const terms = new Map<string, number>();
  for (const s of searches) { const q = String((s.meta as { q?: string } | null)?.q ?? "").toLowerCase().trim(); if (q) terms.set(q, (terms.get(q) ?? 0) + 1); }
  const now = new Date();

  return (
    <div>
      <PageHead title="Buyer analytics" sub="Recorded only for visitors who accepted analytics cookies or customers who opted in. Staff browsing is never tracked." />
      <form className="card mb-4 flex flex-wrap items-end gap-2 p-4">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={range.fromStr} className="input" /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={range.toStr} className="input" /></div>
        <div><label className="label" htmlFor="cat">Catalogue</label><select id="cat" name="catalogue" defaultValue={sp.catalogue} className="input"><option value="">All</option>{catOpts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <button className="btn-primary btn-sm">Apply</button>
      </form>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Catalogue opens" value={count("CATALOGUE_OPEN")} />
        <Stat label="Avg. time in catalogue" value={timeSpent._avg.durationSec ? `${Math.round(timeSpent._avg.durationSec)}s` : "—"} />
        <Stat label="Product views" value={count("PRODUCT_VIEW")} />
        <Stat label="Add to cart" value={count("ADD_TO_CART")} />
        <Stat label="Enquiries" value={count("ENQUIRY")} />
        <Stat label="WhatsApp clicks" value={count("WHATSAPP_CLICK")} />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="card overflow-x-auto xl:col-span-2">
          <h2 className="p-3 font-bold">Interested buyers</h2>
          <table className="tbl">
            <thead><tr><th>Customer</th><th className="text-right">Interactions</th><th className="text-right">Add to cart</th><th className="text-right">Orders</th><th>Last seen</th><th></th></tr></thead>
            <tbody>
              {interested.map((i) => {
                const c = customers.find((x) => x.id === i.customerId);
                if (!c) return null;
                const o = ordered.find((x) => x.customerId === c.id)?._count ?? 0;
                const cart = carts.find((x) => x.customerId === c.id)?._count ?? 0;
                return (
                  <tr key={c.id} className={cart > 0 && o === 0 ? "bg-amber-50" : ""}>
                    <td><Link className="font-semibold hover:text-brand" href={`/admin/customers/${c.id}?tab=activity`}>{c.businessName || c.name}</Link><span className="block text-xs text-slate-500">{c.mobile}</span></td>
                    <td className="text-right">{i._count}</td><td className="text-right">{cart}</td><td className="text-right">{o}</td>
                    <td className="text-xs">{fmtDate(i._max.createdAt, true)}</td>
                    <td className="whitespace-nowrap"><a className="text-xs text-brand underline" target="_blank" rel="noopener" href={waLink(c.whatsapp || c.mobile, `Hello ${c.name}, thanks for browsing our catalogue. Can I help you place your order?`)}>WhatsApp</a>
                      {" · "}<Link className="text-xs text-brand underline" href={`/admin/customers/${c.id}?tab=followups`}>Follow up</Link></td>
                  </tr>
                );
              })}
              {interested.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No buyer activity in this period.</td></tr>}
            </tbody>
          </table>
          <p className="p-3 text-xs text-slate-500">Highlighted: added to cart but did not order — good candidates for a follow-up call.</p>
        </div>
        <div className="space-y-5">
          <Section title="Most viewed products">
            <ol className="list-decimal space-y-1 pl-5 text-sm">{topProducts.map((t) => <li key={t.productId}>{productNames.get(t.productId!)?.name} <span className="text-slate-500">({t._count})</span></li>)}</ol>
            {topProducts.length === 0 && <p className="text-sm text-slate-500">No data.</p>}
          </Section>
          <Section title="Most opened catalogues">
            <ol className="list-decimal space-y-1 pl-5 text-sm">{catalogues.map((c) => <li key={c.catalogueId}><Link className="hover:text-brand" href={qs("/admin/analytics", { ...sp, catalogue: c.catalogueId })}>{catNames.get(c.catalogueId!)}</Link> <span className="text-slate-500">({c._count})</span></li>)}</ol>
            {catalogues.length === 0 && <p className="text-sm text-slate-500">No data.</p>}
          </Section>
          <Section title="Top searches">
            <div className="flex flex-wrap gap-1">{[...terms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t, c]) => <span key={t} className="badge bg-slate-100 text-slate-700">{t} · {c}</span>)}</div>
            {terms.size === 0 && <p className="text-sm text-slate-500">No searches.</p>}
          </Section>
        </div>
      </div>

      <div id="followups" className="card mt-5 overflow-x-auto">
        <h2 className="p-3 font-bold">Open follow-ups</h2>
        <table className="tbl">
          <thead><tr><th>Due</th><th>Customer</th><th>Note</th><th>Assigned</th><th></th></tr></thead>
          <tbody>
            {followUps.map((f) => (
              <tr key={f.id}>
                <td className={`whitespace-nowrap text-xs ${f.dueAt < now ? "font-bold text-red-600" : ""}`}>{fmtDate(f.dueAt, true)}{f.dueAt < now && <Pill value="overdue" tone="red" />}</td>
                <td><Link className="hover:text-brand" href={`/admin/customers/${f.customer.id}?tab=followups`}>{f.customer.businessName || f.customer.name}</Link><a className="block text-xs text-brand underline" target="_blank" rel="noopener" href={waLink(f.customer.whatsapp || f.customer.mobile, `Hello ${f.customer.name},`)}>{f.customer.mobile}</a></td>
                <td className="text-sm">{f.note}</td>
                <td className="text-xs">{f.assignedTo?.name ?? "—"}</td>
                <td><form action={completeFollowUp}><input type="hidden" name="followUpId" value={f.id} /><input type="hidden" name="return" value="/admin/analytics#followups" /><button className="btn-ghost btn-sm">Mark done</button></form></td>
              </tr>
            ))}
            {followUps.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No open follow-ups.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
