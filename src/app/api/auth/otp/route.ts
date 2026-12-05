import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { requestOtp } from "@/lib/otp";
import { normalizeMobile } from "@/lib/utils";
import { prisma } from "@/lib/db";

const Schema = z.object({ mobile: z.string().max(20), purpose: z.enum(["REGISTER", "LOGIN", "RESET", "CATALOGUE"]) });

export const POST = handler(async (req: Request) => {
  const ip = await limit("otpreq", 20, 3600);
  const { mobile: raw, purpose } = await body(req, Schema);
  const mobile = normalizeMobile(raw);
  if (!mobile) throw new ApiError(422, "Enter a valid 10-digit mobile number.");
  const exists = await prisma.user.count({ where: { mobile } });
  if (purpose === "REGISTER" && exists) throw new ApiError(409, "This mobile number is already registered. Please log in.");
  // For LOGIN/RESET we answer the same way whether or not the number exists (no account enumeration)
  if ((purpose === "LOGIN" || purpose === "RESET") && !exists) return json({ ok: true, channel: "sms" });
  const r = await requestOtp(mobile, purpose, ip);
  if (!r.ok) throw new ApiError(429, r.error);
  return json({ ok: true, channel: r.channel, devCode: r.devCode });
});
