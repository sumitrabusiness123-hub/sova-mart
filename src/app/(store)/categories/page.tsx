import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";

export const metadata: Metadata = { title: "Categories", alternates: { canonical: "/categories" } };

export default async function Page() {
  const cats = await prisma.category.findMany({
    where: { isActive: true, parentId: null }, orderBy: { sortOrder: "asc" },
    include: { children: { where: { isActive: true }, orderBy: { sortOrder: "asc" } }, _count: { select: { products: true } } },
  });
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 text-3xl font-extrabold text-slate-900">Categories</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cats.map((c) => (
          <div key={c.id} className="card flex gap-4 p-4">
            {c.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={c.image} alt="" className="h-20 w-20 rounded-xl object-cover" loading="lazy" />
              : <span className="flex h-20 w-20 items-center justify-center rounded-xl bg-brand/10 text-2xl font-bold text-brand">{c.name[0]}</span>}
            <div className="min-w-0">
              <Link href={`/category/${c.slug}`} className="text-lg font-bold text-slate-900 hover:text-brand">{c.name}</Link>
              <p className="text-xs text-slate-500">{c._count.products} products</p>
              <div className="mt-2 flex flex-wrap gap-1">
                {c.children.map((s) => <Link key={s.id} href={`/category/${s.slug}`} className="text-xs text-brand hover:underline">{s.name}</Link>)}
              </div>
            </div>
          </div>
        ))}
      </div>
      {cats.length === 0 && <p className="text-slate-500">No categories yet.</p>}
    </div>
  );
}
