import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { grantCatalogueCookie } from "@/lib/buyer";
import { verifyPassword } from "@/lib/password";
import { verifyOtp } from "@/lib/otp";
import { normalizeMobile } from "@/lib/utils";
import { rateLimit } from "@/lib/ratelimit";

const Schema = z.object({ password: z.string().max(128).optional(), mobile: z.string().max(20).optional(), code: z.string().max(8).optional() });

export const POST = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const ip = await limit("unlock", 30, 900);
  const { id } = await params;
  const cat = await prisma.catalogue.findUnique({ where: { id } });
  if (!cat || !cat.isActive) throw new ApiError(404, "Catalogue not found.");
  const f = await body(req, Schema);
  if (cat.visibility === "PASSWORD") {
    if (!(await rateLimit(`unlock:${id}:${ip}`, 8, 900))) throw new ApiError(429, "Too many attempts. Try again later.");
    if (!f.password || !cat.passwordHash || !(await verifyPassword(f.password, cat.passwordHash))) throw new ApiError(401, "Incorrect password.");
    await grantCatalogueCookie(cat, "password");
  } else if (cat.visibility === "OTP") {
    const mobile = normalizeMobile(f.mobile);
    if (!mobile || !f.code || !(await verifyOtp(mobile, "CATALOGUE", f.code))) throw new ApiError(401, "The OTP is incorrect or has expired.");
    await grantCatalogueCookie(cat, "otp");
    // Remember who opened it, so sales can follow up (lead capture)
    await prisma.enquiry.create({ data: { name: "Catalogue visitor", mobile, catalogueId: cat.id, channel: "WEB", message: `Verified mobile to open catalogue "${cat.name}"` } });
  } else {
    throw new ApiError(400, "This catalogue does not need unlocking.");
  }
  return json({ ok: true });
});
