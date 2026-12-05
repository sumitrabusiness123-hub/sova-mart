"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { toPaise } from "@/lib/money";
import { bool, int, optStr, str } from "@/lib/utils";
import { moveStock, type MovementType } from "@/lib/inventory";

const to = (tab: string, m: string, kind: "ok" | "err" = "ok") => redirect(`/admin/inventory?tab=${tab}&${kind}=${encodeURIComponent(m)}`);
const ENTRY_TYPES: MovementType[] = ["OPENING", "PURCHASE", "ADJUSTMENT", "RETURN", "DAMAGED"];

async function variantBySku(sku: string) {
  const s = sku.trim().toUpperCase();
  return prisma.productVariant.findFirst({ where: { OR: [{ sku: s }, { isDefault: true, product: { sku: s } }] }, include: { product: { select: { name: true } } } });
}

/** Opening / purchase / adjustment / return / damaged entries. One line per row: SKU qty [unit cost]. */
export async function stockEntry(fd: FormData) {
  const v = await requireStaff("inventory.edit");
  const type = str(fd.get("type")) as MovementType;
  if (!ENTRY_TYPES.includes(type)) to("entry", "Choose an entry type.", "err");
  const warehouseId = str(fd.get("warehouseId"), 40);
  if (!(await prisma.warehouse.findUnique({ where: { id: warehouseId } }))) to("entry", "Choose a warehouse.", "err");
  const reference = optStr(fd.get("reference"), 80);
  const note = optStr(fd.get("note"), 300);
  const rows = str(fd.get("lines"), 50000).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!rows.length) to("entry", "Add at least one line.", "err");
  const lines: { variantId: string; qty: number; unitCost: number | null }[] = [];
  for (const r of rows) {
    const m = r.match(/^([A-Za-z0-9._\-/]+)[\s,;]+(-?\d+)(?:[\s,;]+([\d.]+))?$/);
    if (!m) to("entry", `Could not read "${r}". Use: SKU quantity [unit cost]`, "err");
    const variant = await variantBySku(m![1]);
    if (!variant) to("entry", `Unknown SKU ${m![1]}.`, "err");
    const qty = parseInt(m![2], 10);
    if (qty === 0 || (type !== "ADJUSTMENT" && type !== "OPENING" && qty < 0) || (type === "OPENING" && qty < 0)) to("entry", `Invalid quantity for ${m![1]}.`, "err");
    lines.push({ variantId: variant!.id, qty, unitCost: m![3] ? toPaise(m![3]) : null });
  }
  await prisma.$transaction(async (tx) => {
    for (const l of lines) {
      await moveStock(tx, { variantId: l.variantId, warehouseId, type, qty: type === "DAMAGED" ? -Math.abs(l.qty) : l.qty, reference: reference ?? undefined, note: note ?? undefined, userId: v.user.id, unitCost: l.unitCost });
    }
  });
  // Update purchase price from purchase entries when asked
  if (type === "PURCHASE" && bool(fd.get("updateCost"))) {
    for (const l of lines) if (l.unitCost) {
      const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: l.variantId } });
      await prisma.product.update({ where: { id: variant.productId }, data: { purchasePrice: l.unitCost } });
    }
  }
  await audit(v.user.id, `stock.${type.toLowerCase()}`, "StockMovement", null, { lines: lines.length, warehouseId, reference });
  revalidatePath("/admin", "layout");
  to("entry", `${lines.length} line(s) recorded.`);
}

export async function stockTransfer(fd: FormData) {
  const v = await requireStaff("inventory.edit");
  const from = str(fd.get("fromId"), 40), toId = str(fd.get("toId"), 40);
  if (!from || !toId || from === toId) to("entry", "Choose two different warehouses.", "err");
  const variant = await variantBySku(str(fd.get("sku"), 60));
  const qty = int(fd.get("qty"));
  if (!variant) to("entry", "Unknown SKU.", "err");
  if (qty <= 0) to("entry", "Quantity must be positive.", "err");
  const level = await prisma.stockLevel.findUnique({ where: { variantId_warehouseId: { variantId: variant!.id, warehouseId: from } } });
  if (!level || level.onHand - level.reserved < qty) to("entry", `Only ${level ? level.onHand - level.reserved : 0} available in the source warehouse.`, "err");
  const ref = `TRF-${Date.now().toString(36).toUpperCase()}`;
  await prisma.$transaction(async (tx) => {
    await moveStock(tx, { variantId: variant!.id, warehouseId: from, type: "TRANSFER_OUT", qty: -qty, reference: ref, userId: v.user.id });
    await moveStock(tx, { variantId: variant!.id, warehouseId: toId, type: "TRANSFER_IN", qty, reference: ref, userId: v.user.id });
  });
  await audit(v.user.id, "stock.transfer", "StockMovement", null, { sku: variant!.sku, qty, from, to: toId });
  to("entry", `Moved ${qty} × ${variant!.sku} (${ref}).`);
}

export async function saveWarehouse(fd: FormData) {
  const v = await requireStaff("inventory.edit");
  const id = optStr(fd.get("id"), 40);
  const name = str(fd.get("name"), 80);
  const code = str(fd.get("code"), 20).toUpperCase().replace(/[^A-Z0-9-]/g, "");
  if (!name || !code) to("warehouses", "Name and code are required.", "err");
  if (await prisma.warehouse.findFirst({ where: { code, ...(id ? { id: { not: id } } : {}) } })) to("warehouses", "That code is in use.", "err");
  const isDefault = bool(fd.get("isDefault"));
  const data = { name, code, address: optStr(fd.get("address"), 300), isActive: bool(fd.get("isActive")) || isDefault, isDefault };
  if (isDefault) await prisma.warehouse.updateMany({ data: { isDefault: false } });
  const w = id ? await prisma.warehouse.update({ where: { id }, data }) : await prisma.warehouse.create({ data });
  if (!(await prisma.warehouse.count({ where: { isDefault: true } }))) await prisma.warehouse.update({ where: { id: w.id }, data: { isDefault: true, isActive: true } });
  await audit(v.user.id, id ? "warehouse.update" : "warehouse.create", "Warehouse", w.id, data);
  to("warehouses", `Saved ${name}.`);
}
