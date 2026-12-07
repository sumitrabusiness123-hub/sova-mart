import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { type Buyer, getActivePromotions, priceForBuyer, productPricingInclude } from "./buyer";
import { slabsFor } from "./pricing";

export type ProductCard = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  image: string | null;
  images: string[];
  brand: string | null;
  category: string | null;
  description: string | null;
  price: number | null; // null = hidden from this buyer
  mrp: number | null;
  rule: string | null;
  bulkFrom: { minQty: number; price: number } | null;
  moq: number;
  packSize: number;
  packType: string;
  isNew: boolean;
  isBestseller: boolean;
  offer: number;
  defaultVariantId: string | null;
  hasVariants: boolean;
};

const cardInclude = (b: Buyer) => ({
  ...productPricingInclude(b),
  images: { orderBy: { sortOrder: "asc" as const }, take: 3 },
  brand: { select: { name: true } },
  category: { select: { name: true } },
  variants: { where: { isActive: true }, select: { id: true, isDefault: true }, orderBy: { sortOrder: "asc" as const } },
});

/** Restrict resellers who may only see products in their assigned catalogues. */
export function productScope(b: Buyer): Prisma.ProductWhereInput {
  const c = b.viewer.customer;
  const base: Prisma.ProductWhereInput = { status: "ACTIVE" };
  if (!b.viewer.isStaff && c?.restrictToCatalogues) {
    base.catalogues = {
      some: { catalogue: { OR: [{ forCustomerId: c.id }, { access: { some: { mode: "ALLOW", OR: [{ customerId: c.id }, ...(c.groupId ? [{ groupId: c.groupId }] : [])] } } }] } },
    };
  }
  return base;
}

type CardSource = Prisma.ProductGetPayload<{ include: ReturnType<typeof cardInclude> }>;

export async function toCards(products: CardSource[], b: Buyer, catalogue?: { id: string; discountPercent: number; overrides: Map<string, { price: number | null; moq: number | null }> }): Promise<ProductCard[]> {
  const promos = await getActivePromotions();
  return Promise.all(products.map(async (p) => {
    const ov = catalogue?.overrides.get(p.id);
    const catCtx = catalogue ? { price: ov?.price ?? null, discountPercent: catalogue.discountPercent } : null;
    const moq = ov?.moq ?? p.moq;
    const pr = b.showPrices ? await priceForBuyer(b, p, Math.max(1, moq), 0, catCtx) : null;
    const slabs = b.showPrices ? slabsFor(p, b.tier) : [];
    const best = slabs.length ? slabs[slabs.length - 1] : null;
    const offer = Math.max(promos.byProduct.get(p.id) ?? 0, p.categoryId ? promos.byCategory.get(p.categoryId) ?? 0 : 0);
    const def = p.variants.find((v) => v.isDefault) ?? p.variants[0];
    return {
      id: p.id, name: p.name, slug: p.slug, sku: p.sku,
      image: p.images[0]?.url ?? null, images: p.images.map((i) => i.url),
      brand: p.brand?.name ?? null, category: p.category?.name ?? null,
      description: p.description ? p.description.slice(0, 220) : null,
      price: pr ? pr.unitPrice : null,
      mrp: b.showPrices ? p.retailPrice : null,
      rule: pr?.rule ?? null,
      bulkFrom: best && pr && best.price < pr.unitPrice ? { minQty: best.minQty, price: best.price } : null,
      moq, packSize: p.packType === "CARTON" && p.unitsPerCarton ? p.unitsPerCarton : p.packSize, packType: p.packType,
      isNew: p.isNewArrival, isBestseller: p.isBestseller, offer,
      defaultVariantId: def?.id ?? null,
      hasVariants: p.variants.length > 1,
    };
  }));
}

export type ProductFilters = {
  q?: string;
  category?: string; // slug
  brand?: string; // slug
  sort?: "new" | "name" | "popular";
  flag?: "new" | "bestseller" | "featured" | "offers";
  page?: number;
  perPage?: number;
};

export async function listProducts(b: Buyer, f: ProductFilters) {
  const where: Prisma.ProductWhereInput = { ...productScope(b) };
  const and: Prisma.ProductWhereInput[] = [];
  if (f.q) {
    const q = f.q.slice(0, 80);
    and.push({ OR: [
      { name: { contains: q, mode: "insensitive" } }, { sku: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } }, { barcode: q },
      { category: { name: { contains: q, mode: "insensitive" } } }, { brand: { name: { contains: q, mode: "insensitive" } } },
    ] });
  }
  if (f.category) and.push({ OR: [{ category: { slug: f.category } }, { subcategory: { slug: f.category } }, { category: { parent: { slug: f.category } } }] });
  if (f.brand) and.push({ brand: { slug: f.brand } });
  if (f.flag === "new") and.push({ isNewArrival: true });
  if (f.flag === "bestseller") and.push({ isBestseller: true });
  if (f.flag === "featured") and.push({ isFeatured: true });
  if (f.flag === "offers") {
    const promos = await getActivePromotions();
    and.push({ OR: [{ id: { in: [...promos.byProduct.keys()] } }, { categoryId: { in: [...promos.byCategory.keys()] } }, { discountPercent: { gt: 0 } }] });
  }
  if (and.length) where.AND = and;
  const perPage = Math.min(f.perPage ?? 24, 60);
  const page = Math.max(1, f.page ?? 1);
  const orderBy: Prisma.ProductOrderByWithRelationInput =
    f.sort === "name" ? { name: "asc" } : f.sort === "popular" ? { viewCount: "desc" } : { createdAt: "desc" };
  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy, skip: (page - 1) * perPage, take: perPage, include: cardInclude(b) }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / perPage)), cards: await toCards(rows, b) };
}

export async function catalogueCards(b: Buyer, catalogueId: string, discountPercent: number) {
  const links = await prisma.catalogueProduct.findMany({
    where: { catalogueId, product: productScope(b) },
    orderBy: { sortOrder: "asc" },
    include: { product: { include: cardInclude(b) } },
  });
  const overrides = new Map(links.map((l) => [l.productId, { price: l.price, moq: l.moq }]));
  return toCards(links.map((l) => l.product), b, { id: catalogueId, discountPercent, overrides });
}

export { cardInclude };
