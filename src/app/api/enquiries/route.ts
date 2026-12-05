import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normalizeMobile } from "@/lib/utils";
import { track } from "@/lib/analytics";

const Schema = z.object({
  name: z.string().trim().min(2).max(80),
  mobile: z.string().max(20),
  message: z.string().trim().max(1000).optional(),
  productId: z.string().max(40).nullish(),
  catalogueId: z.string().max(40).nullish(),
  website: z.string().optional(), // honeypot
});

export const POST = handler(async (req: Request) => {
  await limit("enquiry", 8, 3600);
  const e = await body(req, Schema);
  if (e.website) return json({ ok: true }); // bots fill the hidden field
  const mobile = normalizeMobile(e.mobile);
  if (!mobile) throw new ApiError(422, "Enter a valid 10-digit mobile number.");
  const v = await getViewer();
  const productId = e.productId && (await prisma.product.count({ where: { id: e.productId } })) ? e.productId : null;
  const catalogueId = e.catalogueId && (await prisma.catalogue.count({ where: { id: e.catalogueId } })) ? e.catalogueId : null;
  await prisma.enquiry.create({ data: { name: e.name, mobile, message: e.message || null, productId, catalogueId, customerId: v.customer?.id ?? null, channel: "WEB" } });
  await track(v, "ENQUIRY", { productId, catalogueId });
  return json({ ok: true });
});
