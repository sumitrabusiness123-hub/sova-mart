import { z } from "zod";
import { body, handler, json, ApiError } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const POST = handler(async (req: Request) => {
  const { productId } = await body(req, z.object({ productId: z.string().max(40) }));
  const v = await getViewer();
  if (!v.customer) throw new ApiError(401, "Log in to use your wishlist.");
  const key = { customerId_productId: { customerId: v.customer.id, productId } };
  const existing = await prisma.wishlistItem.findUnique({ where: key });
  if (existing) { await prisma.wishlistItem.delete({ where: key }); return json({ on: false }); }
  if (!(await prisma.product.count({ where: { id: productId, status: "ACTIVE" } }))) throw new ApiError(404, "Product not found.");
  await prisma.wishlistItem.create({ data: { customerId: v.customer.id, productId } });
  return json({ on: true });
});
