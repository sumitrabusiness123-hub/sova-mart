import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

type Tx = Prisma.TransactionClient;

export const MOVEMENT_TYPES = {
  OPENING: "Opening stock",
  PURCHASE: "Purchase entry",
  ADJUSTMENT: "Stock adjustment",
  SALE: "Sales deduction",
  RETURN: "Return entry",
  DAMAGED: "Damaged stock",
  RESERVE: "Reserved for order",
  RELEASE: "Reservation released",
  TRANSFER_IN: "Transfer in",
  TRANSFER_OUT: "Transfer out",
} as const;
export type MovementType = keyof typeof MOVEMENT_TYPES;

export async function defaultWarehouseId(tx: Tx | typeof prisma = prisma): Promise<string> {
  const w = (await tx.warehouse.findFirst({ where: { isDefault: true } })) ??
    (await tx.warehouse.findFirst({ orderBy: { createdAt: "asc" } })) ??
    (await tx.warehouse.create({ data: { name: "Main warehouse", code: "MAIN", isDefault: true } }));
  return w.id;
}

/**
 * Record one stock movement and update the cached stock level atomically.
 * `qty` is signed: + adds to on-hand (or reserved for RESERVE), − removes.
 */
export async function moveStock(
  tx: Tx,
  m: { variantId: string; warehouseId?: string; type: MovementType; qty: number; reference?: string; note?: string; userId?: string | null; unitCost?: number | null },
) {
  const warehouseId = m.warehouseId ?? (await defaultWarehouseId(tx));
  const level = await tx.stockLevel.upsert({
    where: { variantId_warehouseId: { variantId: m.variantId, warehouseId } },
    create: { variantId: m.variantId, warehouseId },
    update: {},
  });
  let onHand = level.onHand, reserved = level.reserved, damaged = level.damaged;
  switch (m.type) {
    case "RESERVE": reserved += m.qty; break;
    case "RELEASE": reserved = Math.max(0, reserved - Math.abs(m.qty)); break;
    case "DAMAGED": onHand -= Math.abs(m.qty); damaged += Math.abs(m.qty); break;
    case "SALE": onHand -= Math.abs(m.qty); break;
    case "TRANSFER_OUT": onHand -= Math.abs(m.qty); break;
    case "OPENING": onHand = m.qty; break; // opening stock sets the balance
    default: onHand += m.qty; // PURCHASE, RETURN, TRANSFER_IN, ADJUSTMENT (signed)
  }
  await tx.stockLevel.update({
    where: { variantId_warehouseId: { variantId: m.variantId, warehouseId } },
    data: { onHand, reserved, damaged },
  });
  await tx.stockMovement.create({
    data: {
      variantId: m.variantId, warehouseId, type: m.type, qty: m.qty, onHandAfter: onHand, reservedAfter: reserved,
      reference: m.reference, note: m.note, userId: m.userId ?? null, unitCost: m.unitCost ?? null,
    },
  });
  return { onHand, reserved };
}

/** Available = on hand − reserved, summed across active warehouses. */
export async function availableByVariant(variantIds: string[]): Promise<Map<string, { onHand: number; reserved: number; available: number }>> {
  const rows = await prisma.stockLevel.groupBy({
    by: ["variantId"],
    where: { variantId: { in: variantIds }, warehouse: { isActive: true } },
    _sum: { onHand: true, reserved: true },
  });
  const map = new Map<string, { onHand: number; reserved: number; available: number }>();
  for (const id of variantIds) map.set(id, { onHand: 0, reserved: 0, available: 0 });
  for (const r of rows) {
    const onHand = r._sum.onHand ?? 0, reserved = r._sum.reserved ?? 0;
    map.set(r.variantId, { onHand, reserved, available: onHand - reserved });
  }
  return map;
}

export async function productStockTotals(productIds: string[]) {
  const rows = await prisma.stockLevel.findMany({
    where: { variant: { productId: { in: productIds } }, warehouse: { isActive: true } },
    select: { onHand: true, reserved: true, variant: { select: { productId: true } } },
  });
  const map = new Map<string, { onHand: number; reserved: number; available: number }>();
  for (const id of productIds) map.set(id, { onHand: 0, reserved: 0, available: 0 });
  for (const r of rows) {
    const t = map.get(r.variant.productId)!;
    t.onHand += r.onHand; t.reserved += r.reserved; t.available = t.onHand - t.reserved;
  }
  return map;
}

export type LowStockRow = { id: string; name: string; sku: string; minStockAlert: number; available: number };
/** Active products whose available stock (on hand − reserved, all warehouses) is at or below the alert level. */
export async function lowStockProducts(limit = 200): Promise<LowStockRow[]> {
  const rows = await prisma.$queryRaw<{ id: string; name: string; sku: string; minStockAlert: number; available: bigint }[]>`
    SELECT p.id, p.name, p.sku, p."minStockAlert", COALESCE(SUM(s."onHand" - s.reserved), 0) AS available
    FROM "Product" p
    LEFT JOIN "ProductVariant" v ON v."productId" = p.id AND v."isActive" = true
    LEFT JOIN "StockLevel" s ON s."variantId" = v.id
    LEFT JOIN "Warehouse" w ON w.id = s."warehouseId"
    WHERE p.status = 'ACTIVE' AND (w.id IS NULL OR w."isActive" = true)
    GROUP BY p.id
    HAVING COALESCE(SUM(s."onHand" - s.reserved), 0) <= p."minStockAlert"
    ORDER BY available ASC
    LIMIT ${limit}`;
  return rows.map((r) => ({ ...r, available: Number(r.available) }));
}
