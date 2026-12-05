import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { verifyOtp } from "@/lib/otp";
import { rateLimit } from "@/lib/ratelimit";
import { normalizeMobile } from "@/lib/utils";
import { isStaff } from "@/lib/rbac";
import { audit } from "@/lib/audit";

const Schema = z.object({ mobile: z.string().max(20), password: z.string().max(128).optional(), code: z.string().max(8).optional() });

export const POST = handler(async (req: Request) => {
  await limit("login", 30, 900);
  const { mobile: raw, password, code } = await body(req, Schema);
  const mobile = normalizeMobile(raw);
  if (!mobile) throw new ApiError(422, "Enter a valid 10-digit mobile number.");
  if (!(await rateLimit(`login:m:${mobile}`, 10, 900))) throw new ApiError(429, "Too many attempts. Try again in 15 minutes.");
  const user = await prisma.user.findUnique({ where: { mobile } });
  let ok = false;
  if (password) ok = !!user && (await verifyPassword(password, user.passwordHash));
  else if (code) ok = !!user && (await verifyOtp(mobile, "LOGIN", code));
  if (!ok || !user) throw new ApiError(401, "Mobile number or password is incorrect.");
  if (!user.isActive) throw new ApiError(403, "This account is disabled. Please contact us.");
  await createSession(user);
  await audit(user.id, "auth.login", "User", user.id, { via: password ? "password" : "otp" });
  return json({ ok: true, redirect: isStaff(user.role) ? "/admin" : "/account" });
});
