import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { siteUrl } from "@/lib/utils";
import { BILLABLE } from "@/lib/orders";
import { parseRange } from "@/lib/reports";
import { PageHead, Pill } from "@/components/admin-ui";

export default async function Page({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireStaff("resellers.manage");
  const sp = await searchParams;
  const range = parseRange(sp.from, sp.to);
  const resellers = await prisma.customer.findMany({
    where: { OR: [{ type: "RESELLER" }, { resellerCode: { not: null } }] },
    orderBy: { name: "asc" },
    include: { _count: { select: { catalogueRules: true, ownCatalogues: true } } },
  });
  const [referred, own] = await Promise.all([
    prisma.order.groupBy({ by: ["resellerId"], where: { resellerId: { in: resellers.map((r) => r.id) }, kind: "ORDER", status: { in: BILLABLE }, placedAt: { gte: range.from, lt: range.to } }, _sum: { grandTotal: true, subtotal: true }, _count: true }),
    prisma.order.groupBy({ by: ["customerId"], where: { customerId: { in: resellers.map((r) => r.id) }, kind: "ORDER", status: { in: BILLABLE }, placedAt: { gte: range.from, lt: range.to } }, _sum: { grandTotal: true }, _count: true }),
  ]);
  return (
    <div>
      <PageHead title="Resellers" sub="Resellers buy at reseller prices and/or share referral links. Orders placed through a referral link are credited to the reseller and their margin is calculated on the taxable value." />
      <form className="card mb-4 flex flex-wrap items-end gap-2 p-4">
        <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={range.fromStr} className="input" /></div>
        <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={range.toStr} className="input" /></div>
        <button className="btn-primary btn-sm">Apply</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Reseller</th><th>Referral link</th><th>Catalogues</th><th className="text-right">Own purchases</th><th className="text-right">Referred orders</th><th className="text-right">Referred sales</th><th className="text-right">Margin earned</th><th>Status</th></tr></thead>
          <tbody>
            {resellers.map((r) => {
              const ref = referred.find((x) => x.resellerId === r.id), o = own.find((x) => x.customerId === r.id);
              const margin = Math.round(((ref?._sum.subtotal ?? 0) * r.resellerMargin) / 100);
              return (
                <tr key={r.id}>
                  <td><Link className="font-semibold hover:text-brand" href={`/admin/customers/${r.id}`}>{r.businessName || r.name}</Link><span className="block text-xs text-slate-500">{r.mobile} · {r.resellerMargin}% margin</span></td>
                  <td className="font-mono text-xs">{r.resellerCode ? siteUrl(`/r/${r.resellerCode}`) : <Link className="font-sans text-brand underline" href={`/admin/customers/${r.id}?tab=profile`}>Set a code</Link>}</td>
                  <td className="text-xs">{r.restrictToCatalogues ? `Restricted · ${r._count.catalogueRules + r._count.ownCatalogues} assigned` : "All allowed"}</td>
                  <td className="text-right">{inr(o?._sum.grandTotal ?? 0)}<span className="block text-xs text-slate-500">{o?._count ?? 0} orders</span></td>
                  <td className="text-right">{ref?._count ?? 0}</td>
                  <td className="text-right">{inr(ref?._sum.grandTotal ?? 0)}</td>
                  <td className="text-right font-semibold">{inr(margin)}</td>
                  <td><Pill value={r.status} /></td>
                </tr>
              );
            })}
            {resellers.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-slate-500">No resellers. Set a customer’s type to Reseller or give them a reseller code.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">Assign catalogues to a reseller from the catalogue’s Access rules tab (Allow rule), and tick “Only show catalogues assigned to this customer” on the reseller’s profile to restrict what they can browse and share.</p>
    </div>
  );
}
