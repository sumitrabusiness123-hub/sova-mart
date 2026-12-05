import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";
import { TIER_LABEL } from "@/lib/pricing";
import { Empty, Flash, PageHead, Pager, Pill, qs } from "@/components/admin-ui";
import { bulkApprove } from "./actions";
import { customerScope } from "./scope";

type SP = { q?: string; status?: string; type?: string; group?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("customers.view");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.CustomerWhereInput = { ...customerScope(v) };
  if (sp.q) where.OR = [{ name: { contains: sp.q, mode: "insensitive" } }, { businessName: { contains: sp.q, mode: "insensitive" } }, { mobile: { contains: sp.q } }, { gstin: { contains: sp.q, mode: "insensitive" } }, { city: { contains: sp.q, mode: "insensitive" } }];
  if (sp.status) where.status = sp.status as Prisma.EnumCustomerStatusFilter["equals"];
  if (sp.type) where.type = sp.type as Prisma.EnumCustomerTypeFilter["equals"];
  if (sp.group) where.groupId = sp.group;
  const per = 40;
  const [total, customers, groups, counts] = await Promise.all([
    prisma.customer.count({ where }),
    prisma.customer.findMany({ where, orderBy: [{ status: "asc" }, { createdAt: "desc" }], skip: (page - 1) * per, take: per, include: { group: true, assignedRep: { select: { name: true } }, _count: { select: { orders: true } } } }),
    prisma.customerGroup.findMany({ orderBy: { name: "asc" } }),
    prisma.customer.groupBy({ by: ["status"], where: customerScope(v), _count: true }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const approve = can(v, "customers.approve");
  return (
    <div>
      <PageHead title="Customers" sub={`${total} customers`} actions={<>
        {can(v, "reports.view") && <a href="/admin/reports/export?report=customers&format=xlsx" className="btn-ghost btn-sm">Export Excel</a>}
        {can(v, "pricing.edit") && <Link href="/admin/pricing" className="btn-ghost btn-sm">Groups & pricing</Link>}
        {can(v, "customers.edit") && <Link href="/admin/customers/new" className="btn-primary btn-sm">+ New customer</Link>}
      </>} />
      <Flash sp={sp} />
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {[["", "All"], ["PENDING", `Pending (${count("PENDING")})`], ["APPROVED", `Approved (${count("APPROVED")})`], ["REJECTED", `Rejected (${count("REJECTED")})`], ["SUSPENDED", `Suspended (${count("SUSPENDED")})`]].map(([s, l]) => (
          <Link key={s} href={qs("/admin/customers", { ...sp, status: s, page: undefined, ok: undefined, err: undefined })} className={`chip ${sp.status === s || (!sp.status && !s) ? "chip-on" : ""}`}>{l}</Link>
        ))}
      </div>
      <form className="mb-3 flex flex-wrap gap-2">
        {sp.status && <input type="hidden" name="status" value={sp.status} />}
        <input name="q" defaultValue={sp.q} placeholder="Name, business, mobile, GSTIN, city" className="input max-w-xs" />
        <select name="type" defaultValue={sp.type} className="input w-auto"><option value="">Any type</option>{["RETAILER", "WHOLESALER", "DISTRIBUTOR", "DEALER", "RESELLER", "INDIVIDUAL"].map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}</select>
        <select name="group" defaultValue={sp.group} className="input w-auto"><option value="">Any group</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <form action={bulkApprove} className="card overflow-x-auto">
        {approve && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
            <span className="text-slate-500">With selected:</span>
            <select name="bulk" className="input w-auto" defaultValue=""><option value="">Choose…</option><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option><option value="SUSPENDED">Suspend</option></select>
            <button className="btn-ghost btn-sm">Apply</button>
          </div>
        )}
        <table className="tbl">
          <thead><tr><th></th><th>Customer</th><th>Type / tier</th><th>Group</th><th>City</th><th className="text-right">Orders</th><th>Rep</th><th>Joined</th><th>Status</th></tr></thead>
          <tbody>
            {customers.map((c) => (
              <tr key={c.id}>
                <td>{approve && <input type="checkbox" name="ids" value={c.id} aria-label={`Select ${c.name}`} />}</td>
                <td><Link href={`/admin/customers/${c.id}`} className="font-semibold hover:text-brand">{c.businessName || c.name}</Link><p className="text-xs text-slate-500">{c.businessName ? `${c.name} · ` : ""}{c.mobile}</p></td>
                <td className="text-xs">{c.type.toLowerCase()}<br /><span className="font-semibold">{TIER_LABEL[c.priceTier]}</span></td>
                <td className="text-xs">{c.group?.name ?? "—"}</td>
                <td className="text-xs">{c.city ?? "—"}</td>
                <td className="text-right">{c._count.orders}</td>
                <td className="text-xs">{c.assignedRep?.name ?? "—"}</td>
                <td className="whitespace-nowrap text-xs">{fmtDate(c.createdAt)}</td>
                <td><Pill value={c.status} /></td>
              </tr>
            ))}
            {customers.length === 0 && <Empty cols={9}>No customers match.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/customers", { ...sp, ok: undefined, err: undefined, page: p })} />
      </form>
    </div>
  );
}
