import { z } from "zod";
import { body, handler, json, limit } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { EVENT_TYPES, track } from "@/lib/analytics";
import { prisma } from "@/lib/db";

const Schema = z.object({
  type: z.enum(EVENT_TYPES),
  productId: z.string().max(40).nullish(),
  catalogueId: z.string().max(40).nullish(),
  variantId: z.string().max(40).nullish(),
  durationSec: z.number().int().min(0).max(86400).nullish(),
  qty: z.number().int().nullish(),
  meta: z.record(z.unknown()).nullish(),
});

export const POST = handler(async (req: Request) => {
  await limit("track", 120, 60);
  const e = await body(req, Schema, 5000);
  let productId = e.productId ?? null;
  if (!productId && e.variantId) productId = (await prisma.productVariant.findUnique({ where: { id: e.variantId }, select: { productId: true } }))?.productId ?? null;
  // Only accept ids that exist, so the events table cannot be filled with junk
  if (productId && !(await prisma.product.count({ where: { id: productId } }))) productId = null;
  const catalogueId = e.catalogueId && (await prisma.catalogue.count({ where: { id: e.catalogueId } })) ? e.catalogueId : null;
  await track(await getViewer(), e.type, { productId, catalogueId, durationSec: e.durationSec, meta: { ...(e.meta ?? {}), ...(e.qty ? { qty: e.qty } : {}) } });
  return json({ ok: true });
});
