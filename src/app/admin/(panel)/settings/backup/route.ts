import { gzipSync } from "node:zlib";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";

/**
 * JSON export of business data for off-site backup / migration. Sessions, OTPs and rate-limit
 * counters are excluded. Password hashes are included so accounts survive a restore — keep the file private.
 */
export async function GET() {
  const v = await requireStaff("backup.run");
  const data = {
    format: "sovamart-backup", version: 1, createdAt: new Date().toISOString(),
    settings: await prisma.setting.findMany(),
    users: await prisma.user.findMany(),
    rolePermissions: await prisma.rolePermission.findMany(),
    customerGroups: await prisma.customerGroup.findMany(),
    customers: await prisma.customer.findMany(),
    addresses: await prisma.address.findMany(),
    followUps: await prisma.followUp.findMany(),
    categories: await prisma.category.findMany(),
    brands: await prisma.brand.findMany(),
    products: await prisma.product.findMany(),
    productImages: await prisma.productImage.findMany(),
    variants: await prisma.productVariant.findMany(),
    priceSlabs: await prisma.priceSlab.findMany(),
    customerPrices: await prisma.customerPrice.findMany(),
    groupPrices: await prisma.groupPrice.findMany(),
    promotions: await prisma.promotion.findMany(),
    wishlist: await prisma.wishlistItem.findMany(),
    catalogues: await prisma.catalogue.findMany(),
    catalogueProducts: await prisma.catalogueProduct.findMany(),
    catalogueAccess: await prisma.catalogueAccess.findMany(),
    orders: await prisma.order.findMany(),
    orderItems: await prisma.orderItem.findMany(),
    orderStatusLogs: await prisma.orderStatusLog.findMany(),
    counters: await prisma.counter.findMany(),
    enquiries: await prisma.enquiry.findMany(),
    payments: await prisma.payment.findMany(),
    warehouses: await prisma.warehouse.findMany(),
    stockLevels: await prisma.stockLevel.findMany(),
    stockMovements: await prisma.stockMovement.findMany(),
    pages: await prisma.page.findMany(),
  };
  await audit(v.user.id, "backup.download", "System", null);
  const body = gzipSync(Buffer.from(JSON.stringify(data)));
  return new Response(new Uint8Array(body), {
    headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="sovamart-backup-${new Date().toISOString().slice(0, 10)}.json.gz"`, "Cache-Control": "no-store" },
  });
}
