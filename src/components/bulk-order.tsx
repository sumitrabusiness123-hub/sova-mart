"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { addToCart, track } from "./cart-store";

type Variant = { id: string; name: string; sku: string; options: Record<string, string> | null; available: number | null };
type QuoteLine = { variantId: string; qty: number; unitPrice: number; total: number; rule: string; errors: string[] };
type Quote = { lines: QuoteLine[]; subtotal: number; taxTotal: number; grandTotal: number; totalQty: number; priced: boolean };

const inr = (p: number) => "₹" + (p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });

/**
 * Bulk quantity entry. With two options (e.g. Size × Colour) it shows a matrix; otherwise a list.
 * Prices and rule checks come from the server (/api/cart/quote) so the buyer always sees their real price.
 */
export function BulkOrder({ productId, variants, optionNames, moq, packSize, packLabel, catalogueId, showPrices }: {
  productId: string; variants: Variant[]; optionNames: string[]; moq: number; packSize: number; packLabel: string; catalogueId?: string | null; showPrices: boolean;
}) {
  const [qty, setQty] = useState<Record<string, number>>(() => (variants.length === 1 ? { [variants[0].id]: Math.max(moq, packSize) } : {}));
  const [quote, setQuote] = useState<Quote | null>(null);
  const [added, setAdded] = useState(false);
  const total = Object.values(qty).reduce((s, q) => s + (q || 0), 0);

  useEffect(() => {
    const lines = Object.entries(qty).filter(([, q]) => q > 0).map(([variantId, q]) => ({ variantId, qty: q, catalogueId }));
    if (lines.length === 0) { setQuote(null); return; }
    const t = setTimeout(async () => {
      const res = await fetch("/api/cart/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines }) });
      if (res.ok) setQuote(await res.json());
    }, 300);
    return () => clearTimeout(t);
  }, [qty, catalogueId]);

  const matrix = useMemo(() => {
    if (optionNames.length !== 2) return null;
    const [r, c] = optionNames;
    const rows = [...new Set(variants.map((v) => v.options?.[r] ?? ""))];
    const cols = [...new Set(variants.map((v) => v.options?.[c] ?? ""))];
    const find = (rv: string, cv: string) => variants.find((v) => v.options?.[r] === rv && v.options?.[c] === cv);
    return { r, c, rows, cols, find };
  }, [variants, optionNames]);

  const step = packSize > 1 ? packSize : 1;
  const input = (v: Variant) => (
    <div className="flex items-center gap-1">
      <button type="button" className="h-8 w-8 rounded-lg border border-slate-300 text-lg leading-none hover:border-brand" aria-label={`Less ${v.name}`}
        onClick={() => setQty((q) => ({ ...q, [v.id]: Math.max(0, (q[v.id] || 0) - step) }))}>−</button>
      <input type="number" min={0} step={step} inputMode="numeric" aria-label={`Quantity ${v.name}`}
        className="h-8 w-16 rounded-lg border border-slate-300 text-center text-sm outline-none focus:border-brand"
        value={qty[v.id] || ""} placeholder="0"
        onChange={(e) => setQty((q) => ({ ...q, [v.id]: Math.max(0, parseInt(e.target.value || "0", 10) || 0) }))} />
      <button type="button" className="h-8 w-8 rounded-lg border border-slate-300 text-lg leading-none hover:border-brand" aria-label={`More ${v.name}`}
        onClick={() => setQty((q) => ({ ...q, [v.id]: (q[v.id] || 0) + step }))}>+</button>
    </div>
  );
  const errors = quote ? [...new Set(quote.lines.flatMap((l) => l.errors))] : [];
  const unit = quote?.lines[0];

  return (
    <div className="space-y-4">
      {matrix ? (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead><tr className="bg-slate-50"><th className="px-3 py-2 text-left text-xs text-slate-500">{matrix.r} \ {matrix.c}</th>{matrix.cols.map((c) => <th key={c} className="px-3 py-2 text-xs">{c}</th>)}</tr></thead>
            <tbody>
              {matrix.rows.map((r) => (
                <tr key={r} className="border-t border-slate-100">
                  <th className="px-3 py-2 text-left font-semibold">{r}</th>
                  {matrix.cols.map((c) => { const v = matrix.find(r, c); return <td key={c} className="px-2 py-2">{v ? input(v) : <span className="text-slate-300">—</span>}</td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : variants.length > 1 ? (
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {variants.map((v) => (
            <div key={v.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div><p className="text-sm font-semibold">{v.name}</p><p className="text-[11px] text-slate-400">SKU {v.sku}{v.available !== null ? ` · ${Math.max(0, v.available)} in stock` : ""}</p></div>
              {input(v)}
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-3"><span className="text-sm font-semibold">Quantity</span>{input(variants[0])}</div>
      )}

      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        <div className="flex justify-between"><span>Total quantity</span><b>{total} pcs</b></div>
        <p className="text-xs text-slate-500">MOQ {moq}{packSize > 1 ? ` · sold in ${packLabel} of ${packSize}` : ""}</p>
        {showPrices && quote?.priced && quote.lines.length > 0 && (
          <>
            {unit && <div className="mt-1 flex justify-between"><span>Your price</span><b>{inr(unit.unitPrice)} / pc <span className="text-xs font-normal text-emerald-700">({unit.rule})</span></b></div>}
            <div className="flex justify-between"><span>Value</span><b>{inr(quote.subtotal)}</b></div>
            <div className="flex justify-between text-slate-500"><span>GST</span><span>{inr(quote.taxTotal)}</span></div>
            <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 text-base"><span>Total</span><b>{inr(quote.subtotal + quote.taxTotal)}</b></div>
          </>
        )}
        {errors.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-amber-800">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-primary flex-1" disabled={total === 0} onClick={() => {
          addToCart(Object.entries(qty).filter(([, q]) => q > 0).map(([variantId, q]) => ({ variantId, qty: q, catalogueId })));
          track("ADD_TO_CART", { productId, catalogueId, qty: total });
          setQty(variants.length === 1 ? { [variants[0].id]: Math.max(moq, packSize) } : {});
          setAdded(true);
        }}>Add {total > 0 ? `${total} pcs ` : ""}to cart</button>
        {added && <Link href="/cart" className="btn-accent">Go to cart →</Link>}
      </div>
    </div>
  );
}
