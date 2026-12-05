import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getBuyer } from "@/lib/buyer";

export const metadata: Metadata = { title: "Catalogues", description: "Browse our live wholesale catalogues.", alternates: { canonical: "/catalogues" } };

export default async function Page() {
  const buyer = await getBuyer();
  const c = buyer.viewer.customer;
  const now = new Date();
  const valid = { isActive: true, AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: now } }] }, { OR: [{ validUntil: null }, { validUntil: { gte: now } }] }] };
  const [listed, mine] = await Promise.all([
    prisma.catalogue.findMany({ where: { ...valid, type: { notIn: ["PRIVATE", "CUSTOMER_SPECIFIC"] } }, orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }], include: { _count: { select: { products: true } } } }),
    c && buyer.approved
      ? prisma.catalogue.findMany({
          where: { ...valid, OR: [{ forCustomerId: c.id }, { access: { some: { mode: "ALLOW", OR: [{ customerId: c.id }, ...(c.groupId ? [{ groupId: c.groupId }] : [])] } } }] },
          include: { _count: { select: { products: true } } },
        })
      : Promise.resolve([]),
  ]);
  const visible = c?.restrictToCatalogues ? [] : listed;
  const Card = ({ cat }: { cat: (typeof listed)[number] }) => (
    <Link href={`/c/${cat.slug}`} className="card group overflow-hidden">
      <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-brand to-accent">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {cat.coverImage && <img src={cat.coverImage} alt={cat.name} loading="lazy" className="h-full w-full object-cover transition group-hover:scale-105" />}
        {cat.visibility !== "PUBLIC" && <span className="badge absolute right-3 top-3 bg-white/90 text-slate-800">🔒 {cat.visibility === "PASSWORD" ? "Password" : cat.visibility === "OTP" ? "OTP" : "Members"}</span>}
      </div>
      <div className="p-4">
        <p className="font-bold text-slate-900 group-hover:text-brand">{cat.name}</p>
        {cat.description && <p className="line-clamp-2 text-sm text-slate-600">{cat.description}</p>}
        <p className="mt-1 text-xs text-slate-500">{cat._count.products} products{cat.validUntil ? ` · valid till ${cat.validUntil.toLocaleDateString("en-IN")}` : ""}</p>
      </div>
    </Link>
  );
  return (
    <div className="container-x py-8">
      {mine.length > 0 && (
        <section className="mb-10">
          <h2 className="h-section mb-4">Catalogues for you</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{mine.map((x) => <Card key={x.id} cat={x} />)}</div>
        </section>
      )}
      <h1 className="mb-6 text-3xl font-extrabold text-slate-900">Catalogues</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{visible.map((x) => <Card key={x.id} cat={x} />)}</div>
      {visible.length === 0 && mine.length === 0 && <p className="text-slate-500">No catalogues are available right now.</p>}
    </div>
  );
}
