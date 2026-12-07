"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { clearCart, setLineQty, useCart, writeCart } from "./cart-store";

export type QLine = {
  variantId: string; catalogueId: string | null; name: string; slug: string; sku: string; variantName: string | null; image: string | null;
  qty: number; moq: number; packSize: number; unitPrice: number; listPrice: number; mrp: number; rule: string; taxable: number; tax: number; total: number;
  savings: number; gstRate: number; errors: string[];
};
export type Quote = {
  lines: QLine[]; errors: string[]; warnings: string[]; totalQty: number; subtotal: number; discountTotal: number; taxTotal: number;
  shippingFee: number; grandTotal: number; minOrderValue: number; minTotalQty: number; pricesIncludeGst: boolean; valid: boolean; priced: boolean;
};
export const inr = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function useQuote() {
  const { lines, ready } = useCart();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!ready) return;
    let stop = false;
    setLoading(true);
    fetch("/api/cart/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines }) })
      .then((r) => r.json())
      .then((q: Quote) => {
        if (stop) return;
        setQuote(q);
        setLoading(false);
        // drop lines the server no longer recognises
        const known = new Set(q.lines.map((l) => l.variantId));
        if (lines.some((l) => !known.has(l.variantId))) writeCart(lines.filter((l) => known.has(l.variantId)));
      })
      .catch(() => setLoading(false));
    return () => { stop = true; };
  }, [lines, ready]);
  return { quote, loading, lines };
}

export function Totals({ q }: { q: Quote }) {
  if (!q.priced) return <p className="text-sm text-slate-600">Prices will be shared in your quotation.</p>;
  return (
    <dl className="space-y-1 text-sm">
      <div className="flex justify-between"><dt>Total quantity</dt><dd className="font-semibold">{q.totalQty} pcs</dd></div>
      <div className="flex justify-between"><dt>Subtotal {q.pricesIncludeGst ? "(excl. GST)" : ""}</dt><dd>{inr(q.subtotal)}</dd></div>
      {q.discountTotal > 0 && <div className="flex justify-between text-emerald-700"><dt>You save</dt><dd>−{inr(q.discountTotal)}</dd></div>}
      <div className="flex justify-between"><dt>GST</dt><dd>{inr(q.taxTotal)}</dd></div>
      <div className="flex justify-between"><dt>Shipping</dt><dd>{q.shippingFee ? inr(q.shippingFee) : "Free"}</dd></div>
      <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold"><dt>Total</dt><dd>{inr(q.grandTotal)}</dd></div>
    </dl>
  );
}

export function cartShareText(q: Quote) {
  return [
    "*My cart*",
    ...q.lines.map((l, i) => `${i + 1}. ${l.name}${l.variantName ? ` (${l.variantName})` : ""} | SKU ${l.sku} | Qty ${l.qty}${q.priced ? ` × ${inr(l.unitPrice)}` : ""}`),
    `Total quantity: ${q.totalQty}`,
    q.priced ? `Total: ${inr(q.grandTotal)}` : "",
  ].filter(Boolean).join("\n");
}

export function CartView({ whatsapp }: { whatsapp: string }) {
  const { quote, loading, lines } = useQuote();
  if (loading && !quote) return <p className="text-slate-500">Loading your cart…</p>;
  if (!quote || lines.length === 0 || quote.lines.length === 0)
    return (
      <div className="card p-10 text-center">
        <p className="text-lg font-semibold">Your cart is empty.</p>
        <div className="mt-4 flex justify-center gap-2"><Link href="/catalogues" className="btn-primary">Browse catalogues</Link><Link href="/account/quick-order" className="btn-ghost">Quick order by SKU</Link></div>
      </div>
    );
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        {quote.warnings.map((w) => <p key={w} className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{w}</p>)}
        {quote.lines.map((l) => (
          <div key={l.variantId + (l.catalogueId ?? "")} className="card flex gap-3 p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {l.image ? <img src={l.image} alt="" className="h-20 w-20 rounded-lg object-cover" /> : <div className="h-20 w-20 rounded-lg bg-slate-100" />}
            <div className="min-w-0 flex-1">
              <Link href={`/product/${l.slug}`} className="font-semibold hover:text-brand">{l.name}</Link>
              <p className="text-xs text-slate-500">{l.variantName ? `${l.variantName} · ` : ""}SKU {l.sku}{l.packSize > 1 ? ` · packs of ${l.packSize}` : ""}</p>
              {quote.priced && <p className="text-sm">{inr(l.unitPrice)} / pc <span className="text-xs text-emerald-700">{l.rule}</span>{l.mrp > l.unitPrice && <span className="ml-2 text-xs text-slate-400 line-through">{inr(l.mrp)}</span>}</p>}
              {l.errors.map((e) => <p key={e} className="text-xs font-medium text-red-700">{e}</p>)}
            </div>
            <div className="flex flex-col items-end gap-2">
              <input type="number" min={0} step={l.packSize > 1 ? l.packSize : 1} defaultValue={l.qty} aria-label={`Quantity for ${l.name}`}
                className="h-9 w-20 rounded-lg border border-slate-300 text-center text-sm"
                onBlur={(e) => setLineQty(l.variantId, l.catalogueId, Math.max(0, parseInt(e.target.value || "0", 10) || 0))}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
              {quote.priced && <p className="text-sm font-bold">{inr(l.total)}</p>}
              <button className="text-xs text-red-600 hover:underline" onClick={() => setLineQty(l.variantId, l.catalogueId, 0)}>Remove</button>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button className="btn-ghost btn-sm" onClick={() => { if (confirm("Empty the cart?")) clearCart(); }}>Empty cart</button>
          {whatsapp && <a className="btn-wa btn-sm" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(cartShareText(quote))}`}>Share cart on WhatsApp</a>}
        </div>
      </div>
      <aside className="card h-fit space-y-4 p-5 lg:sticky lg:top-24">
        <h2 className="text-lg font-bold">Order summary</h2>
        <Totals q={quote} />
        {quote.errors.map((e) => <p key={e} className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{e}</p>)}
        <Link href="/checkout" className="btn-primary w-full">Continue to checkout</Link>
        <p className="text-center text-xs text-slate-500">You can also request a quotation or send the order on WhatsApp at checkout.</p>
      </aside>
    </div>
  );
}
