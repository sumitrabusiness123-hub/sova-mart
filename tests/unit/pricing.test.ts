import { describe, expect, it } from "vitest";
import { computePrice, lineTax, slabsFor, tierPrice, type PricedProduct } from "@/lib/pricing";

const p: PricedProduct = {
  id: "p1", categoryId: "c1",
  retailPrice: 10000, wholesalePrice: 8000, distributorPrice: 7000, dealerPrice: 0, resellerPrice: 0,
  discountPercent: 10,
  slabs: [
    { tier: null, minQty: 50, price: 7500 },
    { tier: null, minQty: 100, price: 7200 },
    { tier: "DISTRIBUTOR", minQty: 200, price: 6500 },
  ],
};

describe("tierPrice", () => {
  it("uses the tier's own price when set", () => {
    expect(tierPrice(p, "WHOLESALE")).toBe(8000);
    expect(tierPrice(p, "DISTRIBUTOR")).toBe(7000);
  });
  it("falls back to wholesale, then retail, when a tier price is 0", () => {
    expect(tierPrice(p, "DEALER")).toBe(8000);
    expect(tierPrice({ ...p, wholesalePrice: 0 }, "RESELLER")).toBe(10000);
  });
});

describe("slabsFor", () => {
  it("prefers tier-specific slabs over generic ones", () => {
    expect(slabsFor(p, "DISTRIBUTOR").map((s) => s.minQty)).toEqual([200]);
    expect(slabsFor(p, "WHOLESALE").map((s) => s.minQty)).toEqual([50, 100]);
  });
});

describe("computePrice", () => {
  it("retail buyers get the retail discount", () => {
    const r = computePrice(p, 0, 1, { tier: "RETAIL" });
    expect(r.unitPrice).toBe(9000);
    expect(r.mrp).toBe(10000);
  });
  it("wholesale buyers get the wholesale price and quantity slabs", () => {
    expect(computePrice(p, 0, 10, { tier: "WHOLESALE" }).unitPrice).toBe(8000);
    expect(computePrice(p, 0, 50, { tier: "WHOLESALE" }).unitPrice).toBe(7500);
    expect(computePrice(p, 0, 150, { tier: "WHOLESALE" }).unitPrice).toBe(7200);
  });
  it("customer price beats group price beats group discount", () => {
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", customerPrice: 6000, groupPrice: 6500, groupDiscount: 50 }).unitPrice).toBe(6000);
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", groupPrice: 6500, groupDiscount: 50 }).unitPrice).toBe(6500);
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", groupDiscount: 5 }).unitPrice).toBe(7600);
  });
  it("a slab never raises a negotiated lower price", () => {
    expect(computePrice(p, 0, 100, { tier: "WHOLESALE", customerPrice: 5000 }).unitPrice).toBe(5000);
  });
  it("catalogue price only applies when lower", () => {
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", catalogue: { price: 7800 } }).unitPrice).toBe(7800);
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", catalogue: { price: 9000 } }).unitPrice).toBe(8000);
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", catalogue: { discountPercent: 10 } }).unitPrice).toBe(7200);
  });
  it("promotions apply last and suppress the retail discount", () => {
    expect(computePrice(p, 0, 1, { tier: "WHOLESALE", promotionPercent: 10 }).unitPrice).toBe(7200);
    expect(computePrice(p, 0, 1, { tier: "RETAIL", promotionPercent: 20 }).unitPrice).toBe(8000);
  });
  it("adds the variant adjustment to every price source", () => {
    const r = computePrice(p, 500, 1, { tier: "WHOLESALE", customerPrice: 6000 });
    expect(r.unitPrice).toBe(6500);
    expect(r.listPrice).toBe(8500);
    expect(r.mrp).toBe(10500);
  });
  it("never returns a negative price", () => {
    expect(computePrice(p, -20000, 1, { tier: "WHOLESALE" }).unitPrice).toBe(0);
  });
});

describe("lineTax", () => {
  it("adds GST on exclusive prices", () => {
    expect(lineTax(10000, 3, 18, false)).toEqual({ taxable: 30000, tax: 5400, total: 35400 });
  });
  it("extracts GST from inclusive prices", () => {
    expect(lineTax(11800, 1, 18, true)).toEqual({ taxable: 10000, tax: 1800, total: 11800 });
  });
});
