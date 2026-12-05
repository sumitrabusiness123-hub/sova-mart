import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireStaff, can } from "@/lib/auth";
import { Empty, Flash, PageHead, Pill } from "@/components/admin-ui";
import { fmtDate } from "@/lib/utils";

export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string; ok?: string; err?: string }> }) {
  const v = await requireStaff("catalogues.view");
  const sp = await searchParams;
  const cats = await prisma.catalogue.findMany({
    where: sp.q ? { name: { contains: sp.q, mode: "insensitive" } } : {},
    orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
    include: { _count: { select: { products: true, orders: true, access: true } }, forCustomer: { select: { name: true } } },
  });
  const now = new Date();
  return (
    <div>
      <PageHead title="Catalogues" sub="Share curated product collections with buyers — public, password, OTP, approved-only or selected customers." actions={can(v, "catalogues.edit") && <Link href="/admin/catalogues/new" className="btn-primary btn-sm">+ New catalogue</Link>} />
      <Flash sp={sp} />
      <form className="mb-3 flex gap-2"><input name="q" defaultValue={sp.q} placeholder="Search catalogues" className="input max-w-xs" /><button className="btn-primary btn-sm">Search</button></form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Catalogue</th><th>Type</th><th>Visibility</th><th className="text-right">Products</th><th className="text-right">Views</th><th className="text-right">Orders</th><th>Validity</th><th>Status</th></tr></thead>
          <tbody>
            {cats.map((c) => {
              const expired = c.validUntil && c.validUntil < now;
              return (
                <tr key={c.id}>
                  <td><Link href={`/admin/catalogues/${c.id}`} className="font-semibold text-slate-900 hover:text-brand">{c.name}</Link><p className="text-xs text-slate-500">/c/{c.slug}{c.forCustomer ? ` · for ${c.forCustomer.name}` : ""}</p></td>
                  <td className="text-xs">{c.type.replace(/_/g, " ").toLowerCase()}</td>
                  <td><Pill value={c.visibility} tone={c.visibility === "PUBLIC" ? "green" : "violet"} />{c._count.access ? <span className="ml-1 text-xs text-slate-500">{c._count.access} rule(s)</span> : null}</td>
                  <td className="text-right">{c._count.products}</td>
                  <td className="text-right">{c.viewCount}</td>
                  <td className="text-right">{c._count.orders}</td>
                  <td className="text-xs">{c.validFrom || c.validUntil ? `${c.validFrom ? fmtDate(c.validFrom, false) : "…"} → ${c.validUntil ? fmtDate(c.validUntil, false) : "…"}` : "Always"}</td>
                  <td>{expired ? <Pill value="EXPIRED" /> : <Pill value={c.isActive ? "ACTIVE" : "DRAFT"} />}{c.isFeatured && <Pill value="featured" tone="violet" />}</td>
                </tr>
              );
            })}
            {cats.length === 0 && <Empty cols={8}>No catalogues yet.</Empty>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
