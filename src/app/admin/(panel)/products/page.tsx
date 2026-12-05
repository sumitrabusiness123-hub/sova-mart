import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff, can } from "@/lib/auth";
import { productStockTotals } from "@/lib/inventory";
import { inr } from "@/lib/money";
import { Empty, Flash, PageHead, Pager, Pill, qs } from "@/components/admin-ui";
import { bulkProducts } from "./actions";

type SP = { q?: string; category?: string; status?: string; flag?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("products.view");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.ProductWhereInput = {};
  if (sp.q) where.OR = [{ name: { contains: sp.q, mode: "insensitive" } }, { sku: { contains: sp.q, mode: "insensitive" } }, { barcode: sp.q }, { variants: { some: { sku: { contains: sp.q, mode: "insensitive" } } } }];
  if (sp.category) where.AND = [{ OR: [{ categoryId: sp.category }, { subcategoryId: sp.category }] }];
  if (sp.status) where.status = sp.status as Prisma.EnumProductStatusFilter["equals"];
  if (sp.flag === "featured") where.isFeatured = true;
  if (sp.flag === "new") where.isNewArrival = true;
  if (sp.flag === "best") where.isBestseller = true;
  const per = 30;
  const [total, products, cats, catalogues] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * per, take: per, include: { images: { take: 1, orderBy: { sortOrder: "asc" } }, category: true, _count: { select: { variants: true } } } }),
    prisma.category.findMany({ orderBy: { name: "asc" } }),
    prisma.catalogue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const stock = await productStockTotals(products.map((p) => p.id));
  const href = (p: number) => qs("/admin/products", { ...sp, ok: undefined, err: undefined, page: p });
  return (
    <div>
      <PageHead title="Products" sub={`${total} products in the library`} actions={<>
        {can(v, "products.import") && <><Link href="/admin/products/import" className="btn-ghost btn-sm">Import Excel/CSV</Link><a href="/admin/products/export?format=xlsx" className="btn-ghost btn-sm">Export Excel</a><a href="/admin/products/export?format=csv" className="btn-ghost btn-sm">Export CSV</a></>}
        {can(v, "products.edit") && <><Link href="/admin/products/images" className="btn-ghost btn-sm">Bulk images</Link><Link href="/admin/products/new" className="btn-primary btn-sm">+ New product</Link></>}
      </>} />
      <Flash sp={sp} />
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Name, SKU, barcode" className="input max-w-xs" />
        <select name="category" defaultValue={sp.category} className="input w-auto"><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select name="status" defaultValue={sp.status} className="input w-auto"><option value="">Any status</option><option>ACTIVE</option><option>DRAFT</option><option>ARCHIVED</option></select>
        <select name="flag" defaultValue={sp.flag} className="input w-auto"><option value="">Any flag</option><option value="featured">Featured</option><option value="new">New arrival</option><option value="best">Bestseller</option></select>
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <form action={bulkProducts} className="card overflow-x-auto">
        {can(v, "products.edit") && (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 text-sm">
            <span className="text-slate-500">With selected:</span>
            <select name="bulk" className="input w-auto" defaultValue="">
              <option value="">Choose action…</option>
              <option value="active">Set active</option><option value="draft">Set draft</option><option value="archive">Archive</option>
              <option value="feature">Mark featured</option><option value="unfeature">Unmark featured</option>
              <option value="new">Mark new arrival</option><option value="notnew">Unmark new arrival</option>
              <option value="best">Mark bestseller</option><option value="notbest">Unmark bestseller</option>
              <option value="catalogue">Add to catalogue…</option>
            </select>
            <select name="catalogueId" className="input w-auto" defaultValue=""><option value="">(catalogue)</option>{catalogues.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button className="btn-ghost btn-sm">Apply</button>
          </div>
        )}
        <table className="tbl">
          <thead><tr><th></th><th>Product</th><th>Category</th><th className="text-right">Retail</th><th className="text-right">Wholesale</th><th className="text-right">Stock</th><th>Status</th></tr></thead>
          <tbody>
            {products.map((p) => {
              const st = stock.get(p.id)!;
              return (
                <tr key={p.id}>
                  <td><input type="checkbox" name="ids" value={p.id} aria-label={`Select ${p.sku}`} /></td>
                  <td>
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {p.images[0] ? <img src={p.images[0].url} alt="" className="h-10 w-10 rounded-lg object-cover" /> : <div className="h-10 w-10 rounded-lg bg-slate-100" />}
                      <div><Link href={`/admin/products/${p.id}`} className="font-semibold text-slate-900 hover:text-brand">{p.name}</Link><p className="font-mono text-xs text-slate-500">{p.sku}{p._count.variants > 1 ? ` · ${p._count.variants} variants` : ""}</p></div>
                    </div>
                  </td>
                  <td>{p.category?.name ?? "—"}</td>
                  <td className="text-right">{inr(p.retailPrice)}</td>
                  <td className="text-right">{inr(p.wholesalePrice)}</td>
                  <td className={`text-right font-semibold ${st.available <= p.minStockAlert ? "text-amber-600" : ""}`}>{st.available}{st.reserved ? <span className="block text-[11px] font-normal text-slate-500">{st.reserved} reserved</span> : null}</td>
                  <td className="space-x-1"><Pill value={p.status} />{p.isFeatured && <Pill value="featured" tone="violet" />}</td>
                </tr>
              );
            })}
            {products.length === 0 && <Empty cols={7}>No products match. <Link href="/admin/products/new" className="text-brand underline">Add a product</Link></Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={href} />
      </form>
    </div>
  );
}
