import { z } from "zod";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { createSession } from "@/lib/auth";
import { hashPassword, passwordProblem } from "@/lib/password";
import { otpEnabled, verifyOtp } from "@/lib/otp";
import { getSetting } from "@/lib/settings";
import { normalizeMobile } from "@/lib/utils";
import { audit } from "@/lib/audit";

const s = (n: number) => z.string().trim().max(n);
const Schema = z.object({
  name: s(80).min(2, "Name is required"),
  businessName: s(120).optional(),
  mobile: s(20),
  whatsapp: s(20).optional(),
  email: z.string().trim().email().max(120).or(z.literal("")).optional(),
  type: z.enum(["RETAILER", "WHOLESALER", "DISTRIBUTOR", "DEALER", "RESELLER", "INDIVIDUAL"]),
  gstin: s(15).optional(),
  city: s(80).optional(),
  state: s(80).optional(),
  password: z.string().max(128),
  code: s(8).optional(),
  consent: z.boolean().optional(),
});

const TIER_FOR_TYPE = { RETAILER: "RETAIL", WHOLESALER: "WHOLESALE", DISTRIBUTOR: "DISTRIBUTOR", DEALER: "DEALER", RESELLER: "RESELLER", INDIVIDUAL: "RETAIL" } as const;

export const POST = handler(async (req: Request) => {
  await limit("register", 10, 3600);
  const f = await body(req, Schema);
  const mobile = normalizeMobile(f.mobile);
  if (!mobile) throw new ApiError(422, "Enter a valid 10-digit mobile number.");
  const problem = passwordProblem(f.password);
  if (problem) throw new ApiError(422, problem);
  if (f.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(f.gstin)) throw new ApiError(422, "GSTIN format is not valid.");
  if (await prisma.user.count({ where: { mobile } })) throw new ApiError(409, "This mobile number is already registered. Please log in.");
  if (otpEnabled()) {
    if (!f.code || !(await verifyOtp(mobile, "REGISTER", f.code))) throw new ApiError(401, "The OTP is incorrect or has expired.");
  }
  const commerce = await getSetting("commerce");
  const existingCustomer = await prisma.customer.findUnique({ where: { mobile } }); // e.g. created by staff as a lead
  const role = f.type === "RESELLER" ? "RESELLER" : "CUSTOMER";
  const user = await prisma.user.create({
    data: { name: f.name, mobile, email: null, passwordHash: await hashPassword(f.password), role },
  });
  const data = {
    userId: user.id, name: f.name, businessName: f.businessName || null, whatsapp: normalizeMobile(f.whatsapp) ?? mobile,
    email: f.email || null, type: f.type, gstin: f.gstin?.toUpperCase() || null, city: f.city || null, state: f.state || null,
    analyticsConsent: !!f.consent,
  };
  const customer = existingCustomer
    ? await prisma.customer.update({ where: { id: existingCustomer.id }, data })
    : await prisma.customer.create({
        data: {
          ...data, mobile, priceTier: commerce.autoApproveCustomers ? TIER_FOR_TYPE[f.type] : "RETAIL",
          status: commerce.autoApproveCustomers ? "APPROVED" : "PENDING", approvedAt: commerce.autoApproveCustomers ? new Date() : null,
        },
      });
  await createSession(user);
  await audit(user.id, "customer.register", "Customer", customer.id, { type: f.type });
  return json({ ok: true });
});
