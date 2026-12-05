import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { verifyOtp } from "@/lib/otp";
import { hashPassword, passwordProblem } from "@/lib/password";
import { normalizeMobile } from "@/lib/utils";
import { audit } from "@/lib/audit";

const Schema = z.object({ mobile: z.string().max(20), code: z.string().max(8), password: z.string().max(128) });

export const POST = handler(async (req: Request) => {
  await limit("reset", 10, 3600);
  const { mobile: raw, code, password } = await body(req, Schema);
  const mobile = normalizeMobile(raw);
  if (!mobile) throw new ApiError(422, "Enter a valid mobile number.");
  const problem = passwordProblem(password);
  if (problem) throw new ApiError(422, problem);
  const user = await prisma.user.findUnique({ where: { mobile } });
  if (!user || !(await verifyOtp(mobile, "RESET", code))) throw new ApiError(401, "The OTP is incorrect or has expired.");
  await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password) } });
  await prisma.session.deleteMany({ where: { userId: user.id } }); // sign out everywhere
  await audit(user.id, "auth.reset_password", "User", user.id);
  return json({ ok: true });
});
