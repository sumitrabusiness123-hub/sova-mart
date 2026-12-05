"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PriceTier } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, float, optStr, parseIstLocal, str } from "@/lib/utils";

const back = (msg: string, kind: "ok" | "err" = "ok") => redirect(`/admin/pricing?${kind}=${encodeURIComponent(msg)}`);
const TIERS = ["RETAIL", "WHOLESALE", "DISTRIBUTOR", "DEALER", "RESELLER"];

export async function saveGroup(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const id = optStr(fd.get("id"), 40);
  const name = str(fd.get("name"), 80);
  if (name.length < 2) back("Group name is required.", "err");
  if (await prisma.customerGroup.findFirst({ where: { name, ...(id ? { id: { not: id } } : {}) } })) back("A group with that name exists.", "err");
  const tier = str(fd.get("priceTier"));
  const data = {
    name, description: optStr(fd.get("description"), 300),
    priceTier: TIERS.includes(tier) ? (tier as PriceTier) : null,
    discountPercent: Math.min(90, Math.max(0, float(fd.get("discountPercent")))),
  };
  const g = id ? await prisma.customerGroup.update({ where: { id }, data }) : await prisma.customerGroup.create({ data });
  // A group tier is applied to its members so a single change re-prices the whole group.
  if (data.priceTier && bool(fd.get("applyTier"))) await prisma.customer.updateMany({ where: { groupId: g.id }, data: { priceTier: data.priceTier } });
  await audit(v.user.id, id ? "group.update" : "group.create", "CustomerGroup", g.id, data);
  revalidatePath("/admin/pricing");
  back(`Saved group "${name}".`);
}

export async function deleteGroup(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const id = str(fd.get("id"), 40);
  const g = await prisma.customerGroup.delete({ where: { id } });
  await audit(v.user.id, "group.delete", "CustomerGroup", id, { name: g.name });
  back(`Deleted group "${g.name}". Its customers keep their tier.`);
}

export async function savePromotion(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const id = optStr(fd.get("id"), 40);
  const name = str(fd.get("name"), 120);
  const percentOff = float(fd.get("percentOff"));
  const startsAt = parseIstLocal(fd.get("startsAt"));
  const endsAt = parseIstLocal(fd.get("endsAt"));
  if (!name) back("Promotion name is required.", "err");
  if (!(percentOff > 0 && percentOff <= 90)) back("Discount must be between 0 and 90%.", "err");
  if (!startsAt || !endsAt || endsAt <= startsAt) back("Choose a valid start and end time.", "err");
  let productId: string | null = null;
  const sku = str(fd.get("sku"), 60).toUpperCase();
  if (sku) {
    const p = await prisma.product.findUnique({ where: { sku } });
    if (!p) back(`No product with SKU ${sku}.`, "err");
    productId = p!.id;
  }
  const categoryId = productId ? null : optStr(fd.get("categoryId"), 40);
  const data = { name, percentOff, startsAt: startsAt!, endsAt: endsAt!, isActive: bool(fd.get("isActive")), productId, categoryId };
  const p = id ? await prisma.promotion.update({ where: { id }, data }) : await prisma.promotion.create({ data });
  await audit(v.user.id, id ? "promotion.update" : "promotion.create", "Promotion", p.id, { name, percentOff });
  revalidatePath("/", "layout");
  back(`Saved promotion "${name}".`);
}

export async function deletePromotion(fd: FormData) {
  const v = await requireStaff("pricing.edit");
  const id = str(fd.get("id"), 40);
  await prisma.promotion.delete({ where: { id } });
  await audit(v.user.id, "promotion.delete", "Promotion", id);
  revalidatePath("/", "layout");
  back("Promotion deleted.");
}
