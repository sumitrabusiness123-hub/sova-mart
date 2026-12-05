// Wholesale pricing engine. Pure functions (no database access) so the rules can be unit-tested.
import type { PriceTier } from "@prisma/client";

export type PricedProduct = {
  id: string;
  categoryId: string | null;
  retailPrice: number;
  wholesalePrice: number;
  distributorPrice: number;
  dealerPrice: number;
  resellerPrice: number;
  discountPercent: number;
  slabs: { tier: PriceTier | null; minQty: number; price: number }[];
};

export type PriceContext = {
  tier: PriceTier;
  customerPrice?: number | null; // customer-specific price for this product
  groupPrice?: number | null; // group-specific price for this product
  groupDiscount?: number; // % off for the buyer's group
  catalogue?: { price?: number | null; discountPercent?: number } | null;
  promotionPercent?: number; // best active promotion for this product/category
};

export type PriceResult = {
  unitPrice: number; // paise per unit, final
  listPrice: number; // tier price (with variant adjustment) before any discount
  mrp: number; // retail price
  rule: string; // human-readable explanation
};

export const TIER_LABEL: Record<PriceTier, string> = {
  RETAIL: "Retail",
  WHOLESALE: "Wholesale",
  DISTRIBUTOR: "Distributor",
  DEALER: "Dealer",
  RESELLER: "Reseller",
};

/** Tier price with sensible fallbacks when a tier price has not been set (0). */
export function tierPrice(p: PricedProduct, tier: PriceTier): number {
  const chain: Record<PriceTier, number[]> = {
    RETAIL: [p.retailPrice],
    WHOLESALE: [p.wholesalePrice, p.retailPrice],
    DISTRIBUTOR: [p.distributorPrice, p.wholesalePrice, p.retailPrice],
    DEALER: [p.dealerPrice, p.wholesalePrice, p.retailPrice],
    RESELLER: [p.resellerPrice, p.wholesalePrice, p.retailPrice],
  };
  return chain[tier].find((x) => x > 0) ?? 0;
}

/** Slabs applicable to a tier, sorted by min quantity. Tier-specific slabs win over generic ones. */
export function slabsFor(p: PricedProduct, tier: PriceTier) {
  const specific = p.slabs.filter((s) => s.tier === tier);
  const list = specific.length ? specific : p.slabs.filter((s) => s.tier === null);
  return [...list].sort((a, b) => a.minQty - b.minQty);
}

const pct = (v: number, percent: number) => Math.round(v * (1 - percent / 100));

export function computePrice(p: PricedProduct, variantAdjust: number, qty: number, ctx: PriceContext): PriceResult {
  const adj = variantAdjust || 0;
  const mrp = p.retailPrice + adj;
  const list = tierPrice(p, ctx.tier) + adj;
  let price = list;
  let rule = `${TIER_LABEL[ctx.tier]} price`;

  // 1. Negotiated prices: customer-specific beats group-specific beats group discount.
  if (ctx.customerPrice != null && ctx.customerPrice > 0) {
    price = ctx.customerPrice + adj;
    rule = "Your special price";
  } else if (ctx.groupPrice != null && ctx.groupPrice > 0) {
    price = ctx.groupPrice + adj;
    rule = "Group price";
  } else if (ctx.groupDiscount && ctx.groupDiscount > 0) {
    price = pct(price, ctx.groupDiscount);
    rule = `Group discount ${ctx.groupDiscount}%`;
  }

  // 2. Catalogue-specific price (only when lower than what the buyer already has).
  if (ctx.catalogue?.price != null && ctx.catalogue.price > 0 && ctx.catalogue.price + adj < price) {
    price = ctx.catalogue.price + adj;
    rule = "Catalogue price";
  }
  if (ctx.catalogue?.discountPercent && ctx.catalogue.discountPercent > 0) {
    price = pct(price, ctx.catalogue.discountPercent);
    rule += ` − catalogue ${ctx.catalogue.discountPercent}%`;
  }

  // 3. Quantity slab: the best slab reached by the ordered quantity, if lower.
  const reached = slabsFor(p, ctx.tier).filter((s) => qty >= s.minQty).pop();
  if (reached && reached.price + adj < price) {
    price = reached.price + adj;
    rule = `Bulk price (${reached.minQty}+ units)`;
  }

  // 4. Promotions; for retail buyers the product's own retail discount applies when no promotion runs.
  if (ctx.promotionPercent && ctx.promotionPercent > 0) {
    price = pct(price, ctx.promotionPercent);
    rule += ` − offer ${ctx.promotionPercent}%`;
  } else if (ctx.tier === "RETAIL" && p.discountPercent > 0 && rule === "Retail price") {
    price = pct(price, p.discountPercent);
    rule = `Retail price − ${p.discountPercent}%`;
  }

  return { unitPrice: Math.max(0, price), listPrice: list, mrp, rule };
}

/** GST split for one line. Prices are either GST-exclusive (B2B default) or GST-inclusive. */
export function lineTax(unitPrice: number, qty: number, gstRate: number, inclusive: boolean) {
  const gross = unitPrice * qty;
  if (inclusive) {
    const taxable = Math.round(gross / (1 + gstRate / 100));
    return { taxable, tax: gross - taxable, total: gross };
  }
  const tax = Math.round((gross * gstRate) / 100);
  return { taxable: gross, tax, total: gross + tax };
}
