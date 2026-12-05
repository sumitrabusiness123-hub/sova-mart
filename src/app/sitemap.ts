import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [products, cats, catalogues, pages] = await Promise.all([
    prisma.product.findMany({ where: { status: "ACTIVE" }, select: { slug: true, updatedAt: true }, take: 45000 }),
    prisma.category.findMany({ where: { isActive: true }, select: { slug: true } }),
    prisma.catalogue.findMany({ where: { isActive: true, visibility: "PUBLIC", type: { notIn: ["PRIVATE", "CUSTOMER_SPECIFIC"] } }, select: { slug: true, updatedAt: true } }),
    prisma.page.findMany({ where: { isPublished: true }, select: { slug: true, updatedAt: true } }),
  ]);
  return [
    { url: siteUrl("/"), changeFrequency: "daily", priority: 1 },
    { url: siteUrl("/products"), changeFrequency: "daily", priority: 0.8 },
    { url: siteUrl("/catalogues"), changeFrequency: "daily", priority: 0.8 },
    { url: siteUrl("/categories"), changeFrequency: "weekly", priority: 0.6 },
    ...cats.map((c) => ({ url: siteUrl(`/category/${c.slug}`), changeFrequency: "weekly" as const, priority: 0.7 })),
    ...catalogues.map((c) => ({ url: siteUrl(`/c/${c.slug}`), lastModified: c.updatedAt, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...products.map((p) => ({ url: siteUrl(`/product/${p.slug}`), lastModified: p.updatedAt, changeFrequency: "weekly" as const, priority: 0.6 })),
    ...pages.map((p) => ({ url: siteUrl(`/pages/${p.slug}`), lastModified: p.updatedAt, priority: 0.3 })),
  ];
}
