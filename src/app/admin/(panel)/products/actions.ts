"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { PackType, PriceTier, ProductStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { bool, float, int, optStr, slugify, str } from "@/lib/utils";
import { deleteMedia, saveImage, saveVideo, UploadError } from "@/lib/storage";
import { moveStock } from "@/lib/inventory";
import { readSheet } from "@/lib/excel";
import { importProducts } from "@/lib/product-io";

const fail = (path: string, msg: string): never => redirect(`${path}${path.includes("?") ? "&" : "?"}err=${encodeURIComponent(msg)}`);

const VariantIn = z.object({
  id: z.string().optional(), sku: z.string().trim().min(1).max(60), name: z.string().trim().min(1).max(120), options: z.record(z.string()).nullable().optional(),
  priceAdjust: z.union([z.string(), z.number()]).optional(), barcode: z.string().max(40).optional().nullable(), isActive: z.boolean().optional(), openingStock: z.number().int().min(0).optional(),
});
const SlabIn = z.object({ tier: z.string().nullable(), minQty: z.number().int().min(1), price: z.union([z.string(), z.number()]) });
const GroupPriceIn = z.object({ groupId: z.string(), price: z.union([z.string(), z.number()]) });

function signedPaise(v: unknown) {
  const s = String(v ?? "").trim();
  const p = toPaise(s.replace(/^-/, "")) ?? 0;
  return s.startsWith("-") ? -p : p;
}

async function uniqueSlug(base: string, ignoreId?: string) {
  let slug = slugify(base), i = 2;
  while (await prisma.product.findFirst({ where: { slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) } })) slug = `${slugify(base)}-${i++}`;
  return slug;
}

export async function saveProduct(fd: FormData) {
  const v = await requireStaff("products.edit");
  const id = str(fd.get("id"), 40) || null;
  const back = id ? `/admin/products/${id}` : "/admin/products/new";
  const name = str(fd.get("name"), 200);
  const sku = str(fd.get("sku"), 60).toUpperCase();
  if (name.length < 2) fail(back, "Product name is required.");
  if (!/^[A-Z0-9._\-/]+$/.test(sku)) fail(back, "SKU is required and may contain letters, digits, . _ - / only.");
  if (await prisma.product.findFirst({ where: { sku, ...(id ? { id: { not: id } } : {}) } })) fail(back, `SKU ${sku} is already used by another product.`);

  const money = (k: string) => toPaise(fd.get(k)) ?? 0;
  const status = (["ACTIVE", "DRAFT", "ARCHIVED"].includes(str(fd.get("status"))) ? str(fd.get("status")) : "ACTIVE") as ProductStatus;
  const packType = (["PIECE", "PACK", "CARTON", "SET"].includes(str(fd.get("packType"))) ? str(fd.get("packType")) : "PIECE") as PackType;
  const slugIn = slugify(str(fd.get("slug"), 80) || name);
  const gstRate = float(fd.get("gstRate"), 18);
  if (gstRate < 0 || gstRate > 28) fail(back, "GST rate must be between 0 and 28.");

  let variants: z.infer<typeof VariantIn>[] = [], slabs: z.infer<typeof SlabIn>[] = [], groupPrices: z.infer<typeof GroupPriceIn>[] = [], optionNames: string[] = [];
  try {
    variants = z.array(VariantIn).max(500).parse(JSON.parse(str(fd.get("variants"), 200000) || "[]"));
    slabs = z.array(SlabIn).max(50).parse(JSON.parse(str(fd.get("slabs"), 20000) || "[]"));
    groupPrices = z.array(GroupPriceIn).max(200).parse(JSON.parse(str(fd.get("groupPrices"), 20000) || "[]"));
    optionNames = z.array(z.string().max(40)).max(4).parse(JSON.parse(str(fd.get("optionNames"), 2000) || "[]"));
  } catch {
    fail(back, "Variants, slabs or group prices are not valid.");
  }
  const vskus = variants.map((x) => x.sku.toUpperCase());
  if (new Set(vskus).size !== vskus.length) fail(back, "Variant SKUs must be unique.");
  const clash = await prisma.productVariant.findFirst({ where: { sku: { in: vskus }, ...(id ? { productId: { not: id } } : {}) } });
  if (clash) fail(back, `Variant SKU ${clash.sku} is used by another product.`);

  const data = {
    name, sku, slug: await uniqueSlug(slugIn, id ?? undefined), barcode: optStr(fd.get("barcode"), 40), description: optStr(fd.get("description"), 10000),
    categoryId: optStr(fd.get("categoryId"), 40), subcategoryId: optStr(fd.get("subcategoryId"), 40), brandId: optStr(fd.get("brandId"), 40),
    manufacturer: optStr(fd.get("manufacturer"), 120), hsnCode: optStr(fd.get("hsnCode"), 12), gstRate,
    purchasePrice: money("purchasePrice"), retailPrice: money("retailPrice"), wholesalePrice: money("wholesalePrice"),
    distributorPrice: money("distributorPrice"), dealerPrice: money("dealerPrice"), resellerPrice: money("resellerPrice"),
    discountPercent: Math.min(90, Math.max(0, float(fd.get("discountPercent")))),
    moq: Math.max(1, int(fd.get("moq"), 1)), packType, packSize: Math.max(1, int(fd.get("packSize"), 1)),
    unitsPerCarton: int(fd.get("unitsPerCarton")) || null, minStockAlert: Math.max(0, int(fd.get("minStockAlert"))),
    weightGrams: int(fd.get("weightGrams")) || null, lengthCm: float(fd.get("lengthCm")) || null, widthCm: float(fd.get("widthCm")) || null, heightCm: float(fd.get("heightCm")) || null,
    shippingInfo: optStr(fd.get("shippingInfo"), 500), videoUrl: optStr(fd.get("videoUrl"), 500),
    status, isFeatured: bool(fd.get("isFeatured")), isNewArrival: bool(fd.get("isNewArrival")), isBestseller: bool(fd.get("isBestseller")),
    seoTitle: optStr(fd.get("seoTitle"), 120), seoDescription: optStr(fd.get("seoDescription"), 300),
    optionNames: optionNames.length ? optionNames : undefined,
  };
  if (data.videoUrl && !/^(https?:\/\/|\/media\/)/.test(data.videoUrl)) fail(back, "Video must be a link starting with https://");

  // Uploads first, so a bad file doesn't leave a half-saved product
  const newImages: string[] = [];
  try {
    for (const f of fd.getAll("images")) if (f instanceof File && f.size > 0) newImages.push(await saveImage(f));
    const video = fd.get("videoFile");
    if (video instanceof File && video.size > 0) data.videoUrl = await saveVideo(video);
  } catch (e) {
    fail(back, e instanceof UploadError ? e.message : "Upload failed.");
  }

  const product = id ? await prisma.product.update({ where: { id }, data }) : await prisma.product.create({ data });

  // Images: delete / reorder / alt text / add
  const existing = await prisma.productImage.findMany({ where: { productId: product.id } });
  for (const im of existing) {
    if (fd.get(`img_del_${im.id}`) === "on") { await prisma.productImage.delete({ where: { id: im.id } }); await deleteMedia(im.url); continue; }
    await prisma.productImage.update({ where: { id: im.id }, data: { sortOrder: int(fd.get(`img_sort_${im.id}`), im.sortOrder), alt: optStr(fd.get(`img_alt_${im.id}`), 200) } });
  }
  let next = existing.length;
  for (const url of newImages) await prisma.productImage.create({ data: { productId: product.id, url, sortOrder: next++, alt: name } });

  // Variants (a product always keeps at least one active variant)
  const current = await prisma.productVariant.findMany({ where: { productId: product.id }, include: { _count: { select: { movements: true, orderItems: true } } } });
  const keep = new Set<string>();
  if (variants.length === 0) variants = [{ id: current.find((c) => c.isDefault)?.id, sku, name: "Default", options: null, isActive: true }];
  await prisma.$transaction(async (tx) => {
    for (const [k, vi] of variants.entries()) {
      const vdata = {
        sku: vi.sku.toUpperCase(), name: vi.name, options: vi.options ?? undefined, priceAdjust: signedPaise(vi.priceAdjust),
        barcode: vi.barcode || null, isActive: vi.isActive !== false, sortOrder: k, isDefault: k === 0,
      };
      const row = vi.id && current.some((c) => c.id === vi.id)
        ? await tx.productVariant.update({ where: { id: vi.id }, data: vdata })
        : await tx.productVariant.create({ data: { ...vdata, productId: product.id } });
      keep.add(row.id);
      if (vi.openingStock && vi.openingStock > 0 && !(vi.id && current.some((c) => c.id === vi.id)))
        await moveStock(tx, { variantId: row.id, type: "OPENING", qty: vi.openingStock, note: "Opening stock", userId: v.user.id, unitCost: data.purchasePrice });
    }
    for (const c of current) {
      if (keep.has(c.id)) continue;
      // keep history: variants with stock movements or orders are deactivated, others deleted
      if (c._count.movements || c._count.orderItems) await tx.productVariant.update({ where: { id: c.id }, data: { isActive: false, isDefault: false } });
      else await tx.productVariant.delete({ where: { id: c.id } });
    }
    await tx.priceSlab.deleteMany({ where: { productId: product.id } });
    const slabRows = slabs.map((s) => ({ productId: product.id, minQty: s.minQty, price: toPaise(s.price) ?? 0, tier: (s.tier && ["RETAIL", "WHOLESALE", "DISTRIBUTOR", "DEALER", "RESELLER"].includes(s.tier) ? s.tier : null) as PriceTier | null })).filter((s) => s.price > 0);
    if (slabRows.length) await tx.priceSlab.createMany({ data: slabRows });
    await tx.groupPrice.deleteMany({ where: { productId: product.id } });
    const gp = groupPrices.map((g) => ({ productId: product.id, groupId: g.groupId, price: toPaise(g.price) ?? 0 })).filter((g) => g.price > 0);
    if (gp.length) await tx.groupPrice.createMany({ data: gp, skipDuplicates: true });
  });

  await audit(v.user.id, id ? "product.update" : "product.create", "Product", product.id, { sku });
  revalidatePath("/admin/products");
  redirect(`/admin/products/${product.id}?ok=${encodeURIComponent("Product saved.")}`);
}

export async function duplicateProduct(fd: FormData) {
  const v = await requireStaff("products.edit");
  const id = str(fd.get("id"), 40);
  const p = await prisma.product.findUniqueOrThrow({ where: { id }, include: { images: true, slabs: true, variants: true, groupPrices: true } });
  let n = 2, sku = `${p.sku}-COPY`;
  while (await prisma.product.findUnique({ where: { sku } })) sku = `${p.sku}-COPY${n++}`;
  const { id: _i, createdAt: _c, updatedAt: _u, images, slabs, variants, groupPrices, viewCount: _v, optionNames, ...rest } = p;
  const copy = await prisma.product.create({
    data: {
      ...rest, optionNames: optionNames ?? undefined, sku, name: `${p.name} (copy)`, slug: await uniqueSlug(`${p.name}-copy`), status: "DRAFT",
      images: { create: images.map(({ url, alt, sortOrder }) => ({ url, alt, sortOrder })) },
      slabs: { create: slabs.map(({ tier, minQty, price }) => ({ tier, minQty, price })) },
      groupPrices: { create: groupPrices.map(({ groupId, price }) => ({ groupId, price })) },
      variants: { create: variants.filter((x) => x.isActive).map((x, k) => ({ sku: `${x.sku}-C${Date.now().toString(36).slice(-4)}${k}`.toUpperCase(), name: x.name, options: x.options ?? undefined, priceAdjust: x.priceAdjust, isDefault: k === 0, sortOrder: k })) },
    },
  });
  await audit(v.user.id, "product.duplicate", "Product", copy.id, { from: p.sku });
  redirect(`/admin/products/${copy.id}?ok=${encodeURIComponent("Duplicated as draft. Review SKU and save.")}`);
}

export async function deleteProduct(fd: FormData) {
  const v = await requireStaff("products.delete");
  const id = str(fd.get("id"), 40);
  const p = await prisma.product.findUniqueOrThrow({ where: { id }, include: { _count: { select: { orderItems: true } }, images: true } });
  if (p._count.orderItems > 0) {
    await prisma.product.update({ where: { id }, data: { status: "ARCHIVED" } });
    await audit(v.user.id, "product.archive", "Product", id, { sku: p.sku });
    redirect(`/admin/products?ok=${encodeURIComponent(`${p.sku} has orders, so it was archived instead of deleted.`)}`);
  }
  await prisma.product.delete({ where: { id } });
  for (const im of p.images) await deleteMedia(im.url);
  await audit(v.user.id, "product.delete", "Product", id, { sku: p.sku });
  revalidatePath("/admin/products");
  redirect(`/admin/products?ok=${encodeURIComponent(`Deleted ${p.sku}.`)}`);
}

export async function bulkProducts(fd: FormData) {
  const v = await requireStaff("products.edit");
  const ids = fd.getAll("ids").map(String).slice(0, 500);
  const action = str(fd.get("bulk"));
  if (!ids.length) redirect("/admin/products?err=Select+at+least+one+product");
  const map: Record<string, object> = {
    active: { status: "ACTIVE" }, draft: { status: "DRAFT" }, archive: { status: "ARCHIVED" },
    feature: { isFeatured: true }, unfeature: { isFeatured: false }, new: { isNewArrival: true }, notnew: { isNewArrival: false },
    best: { isBestseller: true }, notbest: { isBestseller: false },
  };
  if (action === "catalogue") {
    const catalogueId = str(fd.get("catalogueId"), 40);
    if (!catalogueId) redirect("/admin/products?err=Choose+a+catalogue");
    const max = await prisma.catalogueProduct.aggregate({ where: { catalogueId }, _max: { sortOrder: true } });
    await prisma.catalogueProduct.createMany({ data: ids.map((productId, k) => ({ catalogueId, productId, sortOrder: (max._max.sortOrder ?? 0) + k + 1 })), skipDuplicates: true });
  } else if (map[action]) {
    await prisma.product.updateMany({ where: { id: { in: ids } }, data: map[action] });
  } else redirect("/admin/products?err=Choose+an+action");
  await audit(v.user.id, `product.bulk.${action}`, "Product", null, { count: ids.length });
  revalidatePath("/admin/products");
  redirect(`/admin/products?ok=${encodeURIComponent(`Updated ${ids.length} product(s).`)}`);
}

export async function importProductsAction(fd: FormData) {
  const v = await requireStaff("products.import");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/admin/products/import?err=Choose+a+file");
  if (file.size > 10 * 1024 * 1024) redirect("/admin/products/import?err=File+is+larger+than+10+MB");
  let rows: Record<string, string>[] = [];
  try { rows = await readSheet(file); } catch (e) { redirect(`/admin/products/import?err=${encodeURIComponent(e instanceof Error ? e.message : "Could not read file")}`); }
  if (rows.length > 5000) redirect("/admin/products/import?err=Import+at+most+5000+rows+at+a+time");
  const res = await importProducts(rows, v.user.id);
  await audit(v.user.id, "product.import", "Product", null, { created: res.created, updated: res.updated, errors: res.errors.length });
  const report = Buffer.from(JSON.stringify(res)).toString("base64url");
  redirect(`/admin/products/import?r=${report.slice(0, 60000)}`);
}

/** Bulk image upload: files named after the SKU (e.g. TS-001.jpg, TS-001-2.jpg, TS-001_back.png) attach to that product. */
export async function bulkImagesAction(fd: FormData) {
  const v = await requireStaff("products.edit");
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 200);
  const done: string[] = [], skipped: string[] = [];
  const products = await prisma.product.findMany({ select: { id: true, sku: true, name: true } });
  const bySku = new Map(products.map((p) => [p.sku.toUpperCase(), p]));
  for (const f of files) {
    const base = f.name.replace(/\.[^.]+$/, "").toUpperCase();
    let p = bySku.get(base);
    if (!p) { const m = base.match(/^(.*?)[-_ ](\d+|[A-Z]+)$/); if (m) p = bySku.get(m[1]); }
    if (!p) { skipped.push(`${f.name} (no product with that SKU)`); continue; }
    try {
      const url = await saveImage(f);
      const count = await prisma.productImage.count({ where: { productId: p.id } });
      await prisma.productImage.create({ data: { productId: p.id, url, sortOrder: count, alt: p.name } });
      done.push(`${f.name} → ${p.sku}`);
    } catch (e) {
      skipped.push(`${f.name} (${e instanceof Error ? e.message : "failed"})`);
    }
  }
  await audit(v.user.id, "product.bulk_images", "Product", null, { uploaded: done.length, skipped: skipped.length });
  const msg = `Uploaded ${done.length} image(s).${skipped.length ? ` Skipped: ${skipped.slice(0, 10).join("; ")}${skipped.length > 10 ? "…" : ""}` : ""}`;
  redirect(`/admin/products/images?${skipped.length && !done.length ? "err" : "ok"}=${encodeURIComponent(msg)}`);
}

export async function saveCustomerPricesForProduct(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const productId = str(fd.get("productId"), 40);
  const customerId = str(fd.get("customerId"), 40);
  const price = toPaise(fd.get("price"));
  if (!customerId) fail(`/admin/products/${productId}`, "Choose a customer.");
  if (price === null || price === 0) await prisma.customerPrice.deleteMany({ where: { productId, customerId } });
  else await prisma.customerPrice.upsert({ where: { customerId_productId: { customerId, productId } }, create: { customerId, productId, price }, update: { price } });
  await audit(v.user.id, "pricing.customer_price", "Product", productId, { customerId, price });
  redirect(`/admin/products/${productId}?ok=Customer+price+saved#pricing`);
}
