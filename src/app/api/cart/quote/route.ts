import { z } from "zod";
import { body, handler, json, limit } from "@/lib/api";
import { getBuyer } from "@/lib/buyer";
import { quoteCart } from "@/lib/orders";

const Schema = z.object({
  lines: z.array(z.object({ variantId: z.string().max(40), qty: z.number().int().min(0).max(1_000_000), catalogueId: z.string().max(40).nullish() })).max(300),
});

/** Prices a cart for the current buyer. Prices are removed when the buyer may not see them. */
export const POST = handler(async (req: Request) => {
  await limit("quote", 240, 60);
  const { lines } = await body(req, Schema);
  const buyer = await getBuyer();
  const q = await quoteCart(lines, buyer);
  if (buyer.showPrices) {
    const showCost = false;
    return json({ ...q, priced: true, lines: q.lines.map(({ costPrice, ...l }) => (showCost ? { ...l, costPrice } : l)) });
  }
  return json({
    ...q, priced: false, subtotal: 0, taxTotal: 0, grandTotal: 0, discountTotal: 0, shippingFee: 0, minOrderValue: 0,
    errors: q.errors.filter((e) => !e.startsWith("Minimum order value")),
    lines: q.lines.map((l) => ({ ...l, costPrice: 0, listPrice: 0, unitPrice: 0, mrp: 0, taxable: 0, tax: 0, total: 0, savings: 0, rule: "" })),
  });
});
