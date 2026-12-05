import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/utils";
import { ProductListing } from "@/components/product-listing";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await prisma.category.findUnique({ where: { slug: (await params).slug } });
  if (!c) return {};
  return { title: c.seoTitle || c.name, description: c.seoDescription || c.description || undefined, alternates: { canonical: `/category/${c.slug}` } };
}

export default async function Page({ params, searchParams }: P) {
  const { slug } = await params;
  const c = await prisma.category.findUnique({ where: { slug }, include: { children: { where: { isActive: true }, orderBy: { sortOrder: "asc" } }, parent: true } });
  if (!c || !c.isActive) notFound();
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: c.name, description: c.description || undefined, url: siteUrl(`/category/${c.slug}`),
    breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: siteUrl("/") },
      ...(c.parent ? [{ "@type": "ListItem", position: 2, name: c.parent.name, item: siteUrl(`/category/${c.parent.slug}`) }] : []),
      { "@type": "ListItem", position: c.parent ? 3 : 2, name: c.name, item: siteUrl(`/category/${c.slug}`) },
    ] },
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      {c.children.length > 0 && (
        <div className="container-x flex flex-wrap gap-2 pt-6">
          {c.children.map((s) => <Link key={s.id} href={`/category/${s.slug}`} className="chip">{s.name}</Link>)}
        </div>
      )}
      <ProductListing sp={await searchParams} basePath={`/category/${slug}`} fixed={{ category: slug }} title={c.name} intro={c.description} />
    </>
  );
}
