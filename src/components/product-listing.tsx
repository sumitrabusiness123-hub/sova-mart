import Link from "next/link";
import { prisma } from "@/lib/db";
import { getBuyer } from "@/lib/buyer";
import { listProducts, type ProductFilters } from "@/lib/catalog";
import { LayoutSwitch, Pager, ProductGrid } from "./store-ui";

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || "";

/** Shared listing used by /products, /search and /category/[slug]. */
export async function ProductListing({ sp, basePath, fixed = {}, title, intro }: { sp: SP; basePath: string; fixed?: ProductFilters; title: string; intro?: string | null }) {
  const buyer = await getBuyer();
  const f: ProductFilters = {
    q: one(sp.q) || undefined,
    category: one(sp.category) || undefined,
    brand: one(sp.brand) || undefined,
    flag: (["new", "bestseller", "featured", "offers"].includes(one(sp.flag)) ? one(sp.flag) : undefined) as ProductFilters["flag"],
    sort: (["new", "name", "popular"].includes(one(sp.sort)) ? one(sp.sort) : "new") as ProductFilters["sort"],
    page: parseInt(one(sp.page) || "1", 10) || 1,
    ...fixed,
  };
  const layout = (["GRID", "LIST", "MAGAZINE"].includes(one(sp.layout)) ? one(sp.layout) : "GRID") as "GRID" | "LIST" | "MAGAZINE";
  const [res, cats, brands] = await Promise.all([
    listProducts(buyer, f),
    prisma.category.findMany({ where: { isActive: true, parentId: null }, orderBy: { sortOrder: "asc" }, select: { name: true, slug: true } }),
    prisma.brand.findMany({ orderBy: { name: "asc" }, select: { name: true, slug: true } }),
  ]);
  const qs = (over: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { q: f.q, category: fixed.category ? undefined : f.category, brand: f.brand, flag: f.flag, sort: f.sort, layout, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `${basePath}?${s}` : basePath;
  };

  return (
    <div className="container-x py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">{title}</h1>
        {intro && <p className="mt-1 max-w-3xl text-slate-600">{intro}</p>}
        <p className="mt-1 text-sm text-slate-500">{res.total} products</p>
      </div>
      <div className="mb-5 flex flex-col gap-3">
        <form action={basePath} className="flex flex-wrap gap-2">
          {f.q !== undefined || basePath === "/search" ? <input name="q" defaultValue={f.q} className="input max-w-xs" placeholder="Search…" /> : null}
          {!fixed.category && (
            <select name="category" defaultValue={f.category} className="input w-auto">
              <option value="">All categories</option>
              {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
            </select>
          )}
          <select name="brand" defaultValue={f.brand} className="input w-auto">
            <option value="">All brands</option>
            {brands.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
          </select>
          <select name="sort" defaultValue={f.sort} className="input w-auto">
            <option value="new">Newest</option><option value="popular">Most viewed</option><option value="name">Name A–Z</option>
          </select>
          {f.flag && <input type="hidden" name="flag" value={f.flag} />}
          <input type="hidden" name="layout" value={layout} />
          <button className="btn-primary">Apply</button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {[["", "All"], ["new", "New arrivals"], ["bestseller", "Bestsellers"], ["offers", "Offers"], ["featured", "Featured"]].map(([k, l]) => (
              <Link key={k} href={qs({ flag: k || undefined, page: undefined })} className={`chip ${f.flag === (k || undefined) ? "chip-on" : ""}`}>{l}</Link>
            ))}
          </div>
          <LayoutSwitch current={layout} base={qs({ layout: undefined })} />
        </div>
      </div>
      {!buyer.showPrices && <p className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-900"><Link href="/login" className="font-semibold underline">Log in</Link> or <Link href="/register" className="font-semibold underline">register</Link> to see prices.</p>}
      <ProductGrid cards={res.cards} layout={layout} />
      <Pager page={res.page} pages={res.pages} base={qs({})} />
    </div>
  );
}
