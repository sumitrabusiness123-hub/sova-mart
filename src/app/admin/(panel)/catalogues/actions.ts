"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { CatalogueLayout, CatalogueType, CatalogueVisibility } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { bool, float, int, optStr, randomToken, slugify, str } from "@/lib/utils";
import { hashPassword } from "@/lib/password";
import { saveImage, UploadError } from "@/lib/storage";
import { getSetting } from "@/lib/settings";
import { fill, sendWhatsApp } from "@/lib/whatsapp";
import { siteUrl } from "@/lib/utils";

const TYPES = ["GENERAL", "CUSTOMER_SPECIFIC", "PRIVATE", "PUBLIC", "SEASONAL", "FESTIVAL", "NEW_ARRIVAL", "DISCOUNT", "LOCATION", "PRICE_BASED", "CATEGORY_BASED", "B2B_ONLY", "B2C"];
const VIS = ["PUBLIC", "PASSWORD", "OTP", "APPROVED_ONLY", "SELECTED"];
const go = (id: string, msg: string, kind: "ok" | "err" = "ok", tab = "") => redirect(`/admin/catalogues/${id}?${kind}=${encodeURIComponent(msg)}${tab ? `&tab=${tab}` : ""}`);

async function uniqueSlug(base: string, ignoreId?: string) {
  let slug = slugify(base), i = 2;
  while (await prisma.catalogue.findFirst({ where: { slug, ...(ignoreId ? { id: { not: ignoreId } } : {}) } })) slug = `${slugify(base)}-${i++}`;
  return slug;
}
const date = (v: FormDataEntryValue | null) => { const s = str(v, 30); if (!s) return null; const d = new Date(s); return isNaN(d.getTime()) ? null : d; };

export async function saveCatalogue(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40) || null;
  const back = id ? `/admin/catalogues/${id}` : "/admin/catalogues/new";
  const name = str(fd.get("name"), 160);
  if (name.length < 2) redirect(`${back}?err=Name+is+required`);
  const visibility = (VIS.includes(str(fd.get("visibility"))) ? str(fd.get("visibility")) : "PUBLIC") as CatalogueVisibility;
  const pw = str(fd.get("password"), 128);
  const existing = id ? await prisma.catalogue.findUnique({ where: { id } }) : null;
  if (visibility === "PASSWORD" && !pw && !existing?.passwordHash) redirect(`${back}?err=Set+a+password+for+a+password-protected+catalogue`);
  if (pw && pw.length < 4) redirect(`${back}?err=Catalogue+password+must+be+at+least+4+characters`);

  const images: Record<string, string> = {};
  try {
    for (const k of ["coverImage", "bannerImage"]) { const f = fd.get(k + "File"); if (f instanceof File && f.size > 0) images[k] = await saveImage(f, { maxWidth: 2000 }); }
  } catch (e) { redirect(`${back}?err=${encodeURIComponent(e instanceof UploadError ? e.message : "Upload failed")}`); }

  const data = {
    name, slug: await uniqueSlug(str(fd.get("slug"), 80) || name, id ?? undefined),
    type: (TYPES.includes(str(fd.get("type"))) ? str(fd.get("type")) : "GENERAL") as CatalogueType,
    visibility, layout: (["GRID", "LIST", "MAGAZINE"].includes(str(fd.get("layout"))) ? str(fd.get("layout")) : "GRID") as CatalogueLayout,
    description: optStr(fd.get("description"), 2000), validFrom: date(fd.get("validFrom")), validUntil: date(fd.get("validUntil")),
    isActive: bool(fd.get("isActive")), isFeatured: bool(fd.get("isFeatured")),
    moq: int(fd.get("moq")) || null, minOrderValue: toPaise(fd.get("minOrderValue")) || null,
    discountPercent: Math.min(90, Math.max(0, float(fd.get("discountPercent")))), location: optStr(fd.get("location"), 120),
    forCustomerId: optStr(fd.get("forCustomerId"), 40), seoTitle: optStr(fd.get("seoTitle"), 120), seoDescription: optStr(fd.get("seoDescription"), 300),
    ...(pw ? { passwordHash: await hashPassword(pw) } : {}),
    ...images,
  };
  if (bool(fd.get("removeCover"))) Object.assign(data, { coverImage: null });
  if (bool(fd.get("removeBanner"))) Object.assign(data, { bannerImage: null });
  const cat = id ? await prisma.catalogue.update({ where: { id }, data }) : await prisma.catalogue.create({ data: { ...data, shareToken: randomToken(9) } });
  await audit(v.user.id, id ? "catalogue.update" : "catalogue.create", "Catalogue", cat.id, { name });
  revalidatePath("/admin/catalogues");
  go(cat.id, id ? "Catalogue saved." : "Catalogue created. Now add products.", "ok", id ? "" : "products");
}

export async function duplicateCatalogue(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const c = await prisma.catalogue.findUniqueOrThrow({ where: { id: str(fd.get("id"), 40) }, include: { products: true, access: true } });
  const { id: _i, createdAt: _c, updatedAt: _u, products, access, viewCount: _v, shareToken: _s, ...rest } = c;
  const copy = await prisma.catalogue.create({
    data: {
      ...rest, name: `${c.name} (copy)`, slug: await uniqueSlug(`${c.name}-copy`), shareToken: randomToken(9), isActive: false,
      products: { create: products.map(({ productId, sortOrder, price, moq }) => ({ productId, sortOrder, price, moq })) },
      access: { create: access.map(({ customerId, groupId, mode }) => ({ customerId, groupId, mode })) },
    },
  });
  await audit(v.user.id, "catalogue.duplicate", "Catalogue", copy.id, { from: c.id });
  go(copy.id, "Duplicated (inactive). Review and activate it.");
}

export async function deleteCatalogue(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  const c = await prisma.catalogue.delete({ where: { id } });
  await audit(v.user.id, "catalogue.delete", "Catalogue", id, { name: c.name });
  revalidatePath("/admin/catalogues");
  redirect(`/admin/catalogues?ok=${encodeURIComponent(`Deleted "${c.name}".`)}`);
}

export async function regenerateShareLink(fd: FormData) {
  await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  await prisma.catalogue.update({ where: { id }, data: { shareToken: randomToken(9) } });
  go(id, "New short link created. The old short link no longer works.", "ok", "share");
}

export async function addProductsToCatalogue(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  let ids = fd.getAll("productIds").map(String);
  const categoryId = str(fd.get("categoryId"), 40);
  if (categoryId) ids = [...ids, ...(await prisma.product.findMany({ where: { status: "ACTIVE", OR: [{ categoryId }, { subcategoryId: categoryId }] }, select: { id: true } })).map((p) => p.id)];
  if (!ids.length) go(id, "Select products to add.", "err", "products");
  const max = await prisma.catalogueProduct.aggregate({ where: { catalogueId: id }, _max: { sortOrder: true } });
  const r = await prisma.catalogueProduct.createMany({ data: [...new Set(ids)].map((productId, k) => ({ catalogueId: id, productId, sortOrder: (max._max.sortOrder ?? 0) + k + 1 })), skipDuplicates: true });
  await audit(v.user.id, "catalogue.add_products", "Catalogue", id, { added: r.count });
  go(id, `Added ${r.count} product(s).`, "ok", "products");
}

export async function updateCatalogueProducts(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  const links = await prisma.catalogueProduct.findMany({ where: { catalogueId: id } });
  for (const l of links) {
    if (fd.get(`rm_${l.productId}`) === "on") { await prisma.catalogueProduct.delete({ where: { catalogueId_productId: { catalogueId: id, productId: l.productId } } }); continue; }
    await prisma.catalogueProduct.update({
      where: { catalogueId_productId: { catalogueId: id, productId: l.productId } },
      data: { sortOrder: int(fd.get(`sort_${l.productId}`), l.sortOrder), price: toPaise(fd.get(`price_${l.productId}`)) || null, moq: int(fd.get(`moq_${l.productId}`)) || null },
    });
  }
  await audit(v.user.id, "catalogue.update_products", "Catalogue", id);
  go(id, "Catalogue products updated.", "ok", "products");
}

export async function addAccessRule(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  const mode = fd.get("mode") === "BLOCK" ? "BLOCK" : "ALLOW";
  const customerId = optStr(fd.get("customerId"), 40);
  const groupId = optStr(fd.get("groupId"), 40);
  if (!customerId && !groupId) go(id, "Choose a customer or a group.", "err", "access");
  if (await prisma.catalogueAccess.findFirst({ where: { catalogueId: id, customerId, groupId, mode } })) go(id, "That rule already exists.", "err", "access");
  await prisma.catalogueAccess.create({ data: { catalogueId: id, customerId, groupId, mode } });
  await audit(v.user.id, "catalogue.access_add", "Catalogue", id, { mode, customerId, groupId });
  go(id, "Access rule added.", "ok", "access");
}

export async function removeAccessRule(fd: FormData) {
  const v = await requireStaff("catalogues.edit");
  const id = str(fd.get("id"), 40);
  await prisma.catalogueAccess.deleteMany({ where: { id: str(fd.get("ruleId"), 40), catalogueId: id } });
  await audit(v.user.id, "catalogue.access_remove", "Catalogue", id);
  go(id, "Access rule removed.", "ok", "access");
}

/** Send the catalogue link to a customer via the Cloud API when configured; otherwise open click-to-chat. */
export async function sendCatalogueWhatsApp(fd: FormData) {
  const v = await requireStaff("whatsapp.manage");
  const id = str(fd.get("id"), 40);
  const c = await prisma.catalogue.findUniqueOrThrow({ where: { id } });
  const customer = await prisma.customer.findUnique({ where: { id: str(fd.get("customerId"), 40) } });
  if (!customer) go(id, "Choose a customer.", "err", "share");
  const t = await getSetting("whatsapp");
  const text = fill(t.catalogueTemplate, { catalogue: c.name, link: siteUrl(`/c/${c.slug}`) });
  const r = await sendWhatsApp(customer!.whatsapp || customer!.mobile, text);
  await audit(v.user.id, "whatsapp.catalogue", "Catalogue", id, { customerId: customer!.id, sent: r.sent });
  if (r.sent) go(id, `Sent to ${customer!.name} on WhatsApp.`, "ok", "share");
  redirect(r.link);
}
