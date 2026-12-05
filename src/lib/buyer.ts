import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Catalogue, CatalogueAccess, PriceTier } from "@prisma/client";
import { prisma } from "./db";
import { getViewer, isApproved, type Viewer } from "./auth";
import { getSetting } from "./settings";
import { computePrice, type PriceResult } from "./pricing";
import { hmac, safeEqual } from "./utils";

export type Buyer = {
  viewer: Viewer;
  approved: boolean;
  tier: PriceTier;
  customerId: string | null;
  groupId: string | null;
  groupDiscount: number;
  showPrices: boolean;
  isReseller: boolean;
};

export const getBuyer = cache(async (): Promise<Buyer> => buyerFrom(await getViewer()));

async function buyerFrom(viewer: Viewer, forceApproved = false): Promise<Buyer> {
  const commerce = await getSetting("commerce");
  const approved = forceApproved || isApproved(viewer);
  const c = viewer.customer;
  let tier: PriceTier = "RETAIL";
  let groupDiscount = 0;
  if (approved && c) {
    tier = c.priceTier;
    if (c.groupId) {
      const g = await prisma.customerGroup.findUnique({ where: { id: c.groupId } });
      if (g) {
        groupDiscount = g.discountPercent;
        if (tier === "RETAIL" && g.priceTier) tier = g.priceTier;
      }
    }
  }
  return {
    viewer,
    approved,
    tier,
    customerId: approved && c ? c.id : null,
    groupId: approved && c ? c.groupId : null,
    groupDiscount,
    showPrices: approved || viewer.isStaff || commerce.showPricesToGuests,
    isReseller: approved && !!c && (c.type === "RESELLER" || viewer.user?.role === "RESELLER"),
  };
}

/**
 * Pricing context for staff placing an order on a customer's behalf: the customer's own
 * negotiated prices apply (staff are trusted to sell to a customer awaiting approval).
 */
export async function buyerForCustomer(customerId: string): Promise<Buyer> {
  const customer = await prisma.customer.findUniqueOrThrow({ where: { id: customerId } });
  return buyerFrom({ user: null, customer, isStaff: true, permissions: new Set() }, customer.status !== "SUSPENDED" && customer.status !== "REJECTED");
}

export const productPricingInclude = (b: Buyer) => ({
  slabs: true,
  customerPrices: b.customerId ? { where: { customerId: b.customerId } } : false,
  groupPrices: b.groupId ? { where: { groupId: b.groupId } } : false,
});

type ProductForPricing = Parameters<typeof computePrice>[0] & {
  customerPrices?: { price: number }[];
  groupPrices?: { price: number }[];
};

/** Active promotions keyed by product id and category id (best percentage wins). */
export const getActivePromotions = cache(async () => {
  const now = new Date();
  const promos = await prisma.promotion.findMany({ where: { isActive: true, startsAt: { lte: now }, endsAt: { gte: now } } });
  const byProduct = new Map<string, number>();
  const byCategory = new Map<string, number>();
  for (const p of promos) {
    if (p.productId) byProduct.set(p.productId, Math.max(byProduct.get(p.productId) ?? 0, p.percentOff));
    if (p.categoryId) byCategory.set(p.categoryId, Math.max(byCategory.get(p.categoryId) ?? 0, p.percentOff));
  }
  return { byProduct, byCategory };
});

export async function priceForBuyer(
  b: Buyer,
  product: ProductForPricing,
  qty = 1,
  variantAdjust = 0,
  catalogue?: { price?: number | null; discountPercent?: number } | null,
): Promise<PriceResult> {
  const promos = await getActivePromotions();
  const promotionPercent = Math.max(
    promos.byProduct.get(product.id) ?? 0,
    product.categoryId ? promos.byCategory.get(product.categoryId) ?? 0 : 0,
  );
  return computePrice(product, variantAdjust, qty, {
    tier: b.tier,
    customerPrice: product.customerPrices?.[0]?.price ?? null,
    groupPrice: product.groupPrices?.[0]?.price ?? null,
    groupDiscount: b.groupDiscount,
    catalogue,
    promotionPercent,
  });
}

// ───────────────────────── Catalogue access control ─────────────────────────

export type AccessResult =
  | { ok: true }
  | { ok: false; reason: "inactive" | "expired" | "blocked" | "login" | "approval" | "not_selected" | "password" | "otp" | "restricted" };

const proofCookie = (catalogueId: string) => `sm_cat_${catalogueId}`;
export function catalogueProof(catalogueId: string, secretPart: string) {
  return hmac(`catalogue:${catalogueId}:${secretPart}`);
}

export async function grantCatalogueCookie(catalogue: Pick<Catalogue, "id" | "passwordHash">, kind: "password" | "otp") {
  const value = catalogueProof(catalogue.id, kind === "password" ? catalogue.passwordHash || "" : "otp");
  (await cookies()).set(proofCookie(catalogue.id), value, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 7,
  });
}

/** The single place that decides who may open a catalogue (pages, API, PDF and cart pricing all use it). */
export async function checkCatalogueAccess(
  cat: Catalogue & { access: CatalogueAccess[] },
  b: Buyer,
): Promise<AccessResult> {
  if (b.viewer.isStaff) return { ok: true }; // staff can preview any catalogue
  const now = new Date();
  if (!cat.isActive) return { ok: false, reason: "inactive" };
  if ((cat.validFrom && cat.validFrom > now) || (cat.validUntil && cat.validUntil < now)) return { ok: false, reason: "expired" };

  const c = b.viewer.customer;
  const matches = (r: CatalogueAccess) => !!c && (r.customerId === c.id || (!!r.groupId && r.groupId === c.groupId));
  if (cat.access.some((r) => r.mode === "BLOCK" && matches(r))) return { ok: false, reason: "blocked" };
  if (c && c.status === "SUSPENDED") return { ok: false, reason: "blocked" };

  // Resellers restricted to assigned catalogues
  if (c?.restrictToCatalogues && !(cat.access.some((r) => r.mode === "ALLOW" && matches(r)) || cat.forCustomerId === c.id)) {
    return { ok: false, reason: "restricted" };
  }

  const jar = await cookies();
  const proof = jar.get(proofCookie(cat.id))?.value || "";
  switch (cat.visibility) {
    case "PUBLIC":
      return { ok: true };
    case "PASSWORD": {
      const expected = catalogueProof(cat.id, cat.passwordHash || "");
      return proof && safeEqual(proof, expected) ? { ok: true } : { ok: false, reason: "password" };
    }
    case "OTP": {
      if (c) return { ok: true }; // logged-in customers have a verified mobile number
      const expected = catalogueProof(cat.id, "otp");
      return proof && safeEqual(proof, expected) ? { ok: true } : { ok: false, reason: "otp" };
    }
    case "APPROVED_ONLY":
      if (!c) return { ok: false, reason: "login" };
      return b.approved ? { ok: true } : { ok: false, reason: "approval" };
    case "SELECTED":
      if (!c) return { ok: false, reason: "login" };
      if (!b.approved) return { ok: false, reason: "approval" };
      return cat.forCustomerId === c.id || cat.access.some((r) => r.mode === "ALLOW" && matches(r))
        ? { ok: true }
        : { ok: false, reason: "not_selected" };
  }
}

/** Catalogues listed publicly on /catalogues (private and customer-specific ones are unlisted). */
export function isListed(cat: Pick<Catalogue, "visibility" | "type" | "isActive">) {
  return cat.isActive && cat.type !== "PRIVATE" && cat.type !== "CUSTOMER_SPECIFIC";
}
