import { z } from "zod";
import { cookies } from "next/headers";
import { body, handler, json, limit, ApiError } from "@/lib/api";
import { getBuyer } from "@/lib/buyer";
import { createOrderFromCart, CheckoutError } from "@/lib/orders";
import { orderToken } from "@/lib/order-access";
import { prisma } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { normalizeMobile } from "@/lib/utils";
import { orderSummaryText, waLink, sendWhatsApp, orderConfirmationMessage, isCloudApiConfigured } from "@/lib/whatsapp";
import { audit } from "@/lib/audit";
import { track } from "@/lib/analytics";

const s = (max: number) => z.string().trim().max(max);
const Schema = z.object({
  mode: z.enum(["ORDER", "QUOTE", "WHATSAPP", "DRAFT"]),
  lines: z.array(z.object({ variantId: s(40), qty: z.number().int().min(1).max(1_000_000), catalogueId: s(40).nullish() })).min(1).max(300),
  contact: z.object({ name: s(80).min(2), businessName: s(120).nullish(), mobile: s(20), whatsapp: s(20).nullish(), email: z.string().trim().email().max(120).or(z.literal("")).nullish(), gstin: s(15).nullish() }),
  address: z.object({ line1: s(200).min(3), line2: s(200).nullish(), city: s(80).min(2), state: s(80).min(2), pincode: z.string().trim().regex(/^\d{6}$/, "PIN code must be 6 digits") }).nullish(),
  saveAddress: z.boolean().optional(),
  paymentMethod: s(20).nullish(),
  notes: s(1000).nullish(),
});

export const POST = handler(async (req: Request) => {
  await limit("checkout", 20, 600);
  const input = await body(req, Schema);
  const buyer = await getBuyer();
  const mobile = normalizeMobile(input.contact.mobile);
  if (!mobile) throw new ApiError(422, "Enter a valid 10-digit mobile number.");
  if (input.mode === "DRAFT" && !buyer.viewer.customer) throw new ApiError(401, "Log in to save draft orders.");
  if (input.contact.gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(input.contact.gstin)) throw new ApiError(422, "GSTIN format is not valid.");

  // Reseller attribution from a referral link
  const ref = (await cookies()).get("sm_ref")?.value;
  const reseller = ref ? await prisma.customer.findFirst({ where: { resellerCode: ref, status: "APPROVED" }, select: { id: true } }) : null;

  try {
    const { order } = await createOrderFromCart({
      mode: input.mode,
      lines: input.lines,
      contact: { ...input.contact, mobile, whatsapp: normalizeMobile(input.contact.whatsapp) ?? mobile, gstin: input.contact.gstin?.toUpperCase() || null },
      address: input.address ?? null,
      paymentMethod: input.paymentMethod,
      notes: input.notes,
      resellerId: reseller && reseller.id !== buyer.viewer.customer?.id ? reseller.id : null,
      source: reseller ? "RESELLER" : undefined,
    }, buyer, buyer.viewer.user?.id);

    const c = buyer.viewer.customer;
    if (c && input.saveAddress && input.address) {
      const count = await prisma.address.count({ where: { customerId: c.id } });
      await prisma.address.create({ data: { customerId: c.id, name: input.contact.name, phone: mobile, ...input.address, line2: input.address.line2 || null, isDefault: count === 0 } });
    }
    await track(buyer.viewer, "ORDER", { meta: { number: order.number, mode: input.mode } });
    await audit(buyer.viewer.user?.id, `order.${input.mode.toLowerCase()}`, "Order", order.id, { number: order.number });

    const business = await getSetting("business");
    let whatsappLink: string | undefined;
    if (input.mode === "WHATSAPP") whatsappLink = waLink(business.whatsapp, orderSummaryText(order, "New order"));
    // Automatic confirmation to the buyer only when the Cloud API is configured and enabled
    const wa = await getSetting("whatsapp");
    if (input.mode === "ORDER" && wa.sendAutomatically && isCloudApiConfigured()) await sendWhatsApp(order.whatsapp || order.mobile, await orderConfirmationMessage(order));
    return json({ number: order.number, token: orderToken(order.number), whatsappLink });
  } catch (e) {
    if (e instanceof CheckoutError) throw new ApiError(422, e.message, e.details);
    throw e;
  }
});
