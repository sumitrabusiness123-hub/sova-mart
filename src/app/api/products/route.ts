import { handler, json, limit } from "@/lib/api";
import { getBuyer } from "@/lib/buyer";
import { prisma } from "@/lib/db";
import { productScope } from "@/lib/catalog";

/** Lightweight product/variant lookup for quick order entry. Returns no prices (pricing goes through /api/cart/quote). */
export const GET = handler(async (req: Request) => {
  await limit("psearch", 120, 60);
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 60);
  if (q.length < 2) return json({ results: [] });
  const buyer = await getBuyer();
  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true, product: productScope(buyer),
      OR: [{ sku: { contains: q, mode: "insensitive" } }, { barcode: q }, { product: { name: { contains: q, mode: "insensitive" } } }],
    },
    take: 15,
    include: { product: { select: { name: true, moq: true, packSize: true, packType: true, unitsPerCarton: true } } },
  });
  return json({
    results: variants.map((v) => ({
      variantId: v.id, sku: v.sku, name: v.product.name, variant: v.isDefault ? null : v.name, moq: v.product.moq,
      packSize: v.product.packType === "CARTON" && v.product.unitsPerCarton ? v.product.unitsPerCarton : v.product.packSize,
    })),
  });
});
