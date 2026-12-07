import "server-only";
import type { PackType, ProductStatus } from "@prisma/client";
import { prisma } from "./db";
import { slugify, bool } from "./utils";
import { toPaise, rupees } from "./money";
import { moveStock } from "./inventory";

export const PRODUCT_COLUMNS = [
  "sku", "name", "description", "category", "subcategory", "brand", "manufacturer", "barcode", "hsn_code", "gst_rate",
  "purchase_price", "retail_price", "wholesale_price", "distributor_price", "dealer_price", "reseller_price", "discount_percent",
  "moq", "pack_type", "pack_size", "units_per_carton", "min_stock_alert", "stock", "weight_grams", "length_cm", "width_cm", "height_cm",
  "shipping_info", "video_url", "status", "featured", "new_arrival", "bestseller", "image_urls", "variant_options", "price_slabs",
];

export async function exportProductRows(): Promise<unknown[][]> {
  const products = await prisma.product.findMany({
    orderBy: { createdAt: "asc" },
    include: { category: true, subcategory: true, brand: true, images: { orderBy: { sortOrder: "asc" } }, slabs: true, variants: { include: { stock: true } } },
  });
  return products.map((p) => {
    const opts = Array.isArray(p.optionNames) ? (p.optionNames as string[]) : [];
    const variantOptions = opts.map((o) => `${o}:${[...new Set(p.variants.map((v) => (v.options as Record<string, string> | null)?.[o]).filter(Boolean))].join("|")}`).join(";");
    const stock = p.variants.reduce((s, v) => s + v.stock.reduce((a, l) => a + l.onHand, 0), 0);
    return [
      p.sku, p.name, p.description ?? "", p.category?.name ?? "", p.subcategory?.name ?? "", p.brand?.name ?? "", p.manufacturer ?? "", p.barcode ?? "", p.hsnCode ?? "", p.gstRate,
      rupees(p.purchasePrice), rupees(p.retailPrice), rupees(p.wholesalePrice), rupees(p.distributorPrice), rupees(p.dealerPrice), rupees(p.resellerPrice), p.discountPercent,
      p.moq, p.packType, p.packSize, p.unitsPerCarton ?? "", p.minStockAlert, stock, p.weightGrams ?? "", p.lengthCm ?? "", p.widthCm ?? "", p.heightCm ?? "",
      p.shippingInfo ?? "", p.videoUrl ?? "", p.status, p.isFeatured ? "yes" : "no", p.isNewArrival ? "yes" : "no", p.isBestseller ? "yes" : "no",
      p.images.map((i) => i.url).join(" | "), variantOptions,
      p.slabs.map((s) => `${s.tier ? s.tier + ":" : ""}${s.minQty}=${rupees(s.price)}`).join(";"),
    ];
  });
}

export type ImportResult = { created: number; updated: number; errors: { row: number; sku: string; error: string }[] };

const yes = (v: string | undefined) => !!v && ["yes", "y", "true", "1"].includes(v.toLowerCase());
const num = (v: string | undefined) => (v === undefined || v === "" ? undefined : Number(v));

async function categoryId(name: string | undefined, parentId?: string | null) {
  if (!name) return null;
  const slug = slugify(name);
  const c = await prisma.category.upsert({ where: { slug }, update: {}, create: { name, slug, parentId: parentId ?? null } });
  return c.id;
}
async function brandId(name: string | undefined) {
  if (!name) return null;
  const slug = slugify(name);
  const b = (await prisma.brand.findFirst({ where: { OR: [{ slug }, { name }] } })) ?? (await prisma.brand.create({ data: { name, slug } }));
  return b.id;
}
async function uniqueSlug(base: string, ignoreId?: string) {
  let slug = slugify(base), i = 2;
  while (await prisma.product.findFirst({ where: { slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) } })) slug = `${slugify(base)}-${i++}`;
  return slug;
}

/**
 * Upsert products by SKU. Empty cells leave existing values unchanged on update.
 * `variant_options` e.g. "Size:S|M|L;Colour:Red|Blue" creates every combination (existing variants are kept).
 * `price_slabs` e.g. "10=105;50=95;WHOLESALE:100=85" replaces the product's slabs.
 * `stock` sets the on-hand quantity of the default variant (recorded as an adjustment).
 */
export async function importProducts(rows: Record<string, string>[], userId: string): Promise<ImportResult> {
  const res: ImportResult = { created: 0, updated: 0, errors: [] };
  for (const [i, r] of rows.entries()) {
    const rowNo = i + 2;
    const sku = (r.sku || "").trim().toUpperCase().slice(0, 60);
    try {
      if (!sku) throw new Error("SKU is required");
      if (!/^[A-Z0-9._\-/]+$/.test(sku)) throw new Error("SKU may contain letters, digits, . _ - / only");
      const existing = await prisma.product.findUnique({ where: { sku } });
      if (!existing && !r.name) throw new Error("Name is required for new products");
      const price = (k: string) => { const v = r[k]; if (v === undefined || v === "") return undefined; const p = toPaise(v); if (p === null) throw new Error(`${k} is not a valid amount`); return p; };
      const status = r.status ? (r.status.toUpperCase() as ProductStatus) : undefined;
      if (status && !["ACTIVE", "DRAFT", "ARCHIVED"].includes(status)) throw new Error("status must be ACTIVE, DRAFT or ARCHIVED");
      const packType = r.pack_type ? (r.pack_type.toUpperCase() as PackType) : undefined;
      if (packType && !["PIECE", "PACK", "CARTON", "SET"].includes(packType)) throw new Error("pack_type must be PIECE, PACK, CARTON or SET");
      const catId = r.category ? await categoryId(r.category) : undefined;
      const subId = r.subcategory ? await categoryId(r.subcategory, catId) : undefined;
      const gst = num(r.gst_rate);
      if (gst !== undefined && (isNaN(gst) || gst < 0 || gst > 28)) throw new Error("gst_rate must be between 0 and 28");
      const data = {
        name: r.name || undefined, description: r.description || undefined,
        categoryId: catId ?? undefined, subcategoryId: subId ?? undefined, brandId: r.brand ? await brandId(r.brand) : undefined,
        manufacturer: r.manufacturer || undefined, barcode: r.barcode || undefined, hsnCode: r.hsn_code || undefined, gstRate: gst,
        purchasePrice: price("purchase_price"), retailPrice: price("retail_price"), wholesalePrice: price("wholesale_price"),
        distributorPrice: price("distributor_price"), dealerPrice: price("dealer_price"), resellerPrice: price("reseller_price"),
        discountPercent: num(r.discount_percent), moq: num(r.moq), packType, packSize: num(r.pack_size), unitsPerCarton: num(r.units_per_carton),
        minStockAlert: num(r.min_stock_alert), weightGrams: num(r.weight_grams), lengthCm: num(r.length_cm), widthCm: num(r.width_cm), heightCm: num(r.height_cm),
        shippingInfo: r.shipping_info || undefined, videoUrl: r.video_url || undefined, status,
        isFeatured: r.featured ? yes(r.featured) : undefined, isNewArrival: r.new_arrival ? yes(r.new_arrival) : undefined, isBestseller: r.bestseller ? yes(r.bestseller) : undefined,
      };
      for (const [k, v] of Object.entries(data)) if (typeof v === "number" && isNaN(v)) throw new Error(`${k} must be a number`);

      const product = existing
        ? await prisma.product.update({ where: { id: existing.id }, data })
        : await prisma.product.create({ data: { ...data, name: r.name, sku, slug: await uniqueSlug(r.name), variants: { create: { sku, name: "Default", isDefault: true } } } });
      existing ? res.updated++ : res.created++;

      if (r.image_urls) {
        const urls = r.image_urls.split(/[|\n]/).map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u) || u.startsWith("/media/"));
        const have = new Set((await prisma.productImage.findMany({ where: { productId: product.id } })).map((im) => im.url));
        let order = have.size;
        for (const url of urls) if (!have.has(url)) await prisma.productImage.create({ data: { productId: product.id, url, sortOrder: order++, alt: product.name } });
      }
      if (r.variant_options) {
        const opts = r.variant_options.split(";").map((part) => { const [n, vals] = part.split(":"); return { name: n.trim(), values: (vals || "").split("|").map((x) => x.trim()).filter(Boolean) }; }).filter((o) => o.name && o.values.length);
        const combos = opts.reduce<Record<string, string>[]>((acc, o) => acc.flatMap((c) => o.values.map((v) => ({ ...c, [o.name]: v }))), [{}]);
        await prisma.product.update({ where: { id: product.id }, data: { optionNames: opts.map((o) => o.name) } });
        const existingVariants = await prisma.productVariant.findMany({ where: { productId: product.id } });
        for (const [k, c] of combos.entries()) {
          const name = Object.values(c).join(" / ");
          if (existingVariants.some((v) => v.name === name)) continue;
          const vsku = `${sku}-${Object.values(c).map((v) => v.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase()).join("-")}`;
          if (await prisma.productVariant.findUnique({ where: { sku: vsku } })) continue;
          await prisma.productVariant.create({ data: { productId: product.id, sku: vsku, name, options: c, sortOrder: existingVariants.length + k } });
        }
        // the plain default variant is retired once real variants exist
        const def = existingVariants.find((v) => v.isDefault && v.name === "Default");
        if (def) await prisma.productVariant.update({ where: { id: def.id }, data: { isActive: false, isDefault: false } });
        const first = await prisma.productVariant.findFirst({ where: { productId: product.id, isActive: true }, orderBy: { sortOrder: "asc" } });
        if (first && !(await prisma.productVariant.count({ where: { productId: product.id, isDefault: true, isActive: true } })))
          await prisma.productVariant.update({ where: { id: first.id }, data: { isDefault: true } });
      }
      if (r.price_slabs) {
        const slabs = r.price_slabs.split(";").map((s) => s.trim()).filter(Boolean).map((s) => {
          const m = s.match(/^(?:(RETAIL|WHOLESALE|DISTRIBUTOR|DEALER|RESELLER):)?(\d+)\s*=\s*([\d.,]+)$/i);
          if (!m) throw new Error(`price_slabs entry "${s}" should look like 10=105 or WHOLESALE:50=95`);
          return { tier: m[1] ? (m[1].toUpperCase() as "RETAIL") : null, minQty: parseInt(m[2], 10), price: toPaise(m[3])! };
        });
        await prisma.priceSlab.deleteMany({ where: { productId: product.id } });
        if (slabs.length) await prisma.priceSlab.createMany({ data: slabs.map((s) => ({ ...s, productId: product.id })) });
      }
      if (r.stock !== undefined && r.stock !== "") {
        const qty = parseInt(r.stock, 10);
        if (isNaN(qty) || qty < 0) throw new Error("stock must be a whole number");
        const variant = await prisma.productVariant.findFirst({ where: { productId: product.id, isActive: true }, orderBy: [{ isDefault: "desc" }, { sortOrder: "asc" }] });
        if (variant) {
          await prisma.$transaction(async (tx) => {
            const level = await tx.stockLevel.findFirst({ where: { variantId: variant.id, warehouse: { isDefault: true } } });
            const diff = qty - (level?.onHand ?? 0);
            if (diff !== 0) await moveStock(tx, { variantId: variant.id, type: level ? "ADJUSTMENT" : "OPENING", qty: level ? diff : qty, note: "Excel/CSV import", userId });
          });
        }
      }
    } catch (e) {
      res.errors.push({ row: rowNo, sku, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return res;
}
