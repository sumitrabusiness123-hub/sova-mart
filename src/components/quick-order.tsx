"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { addToCart } from "./cart-store";

type Hit = { variantId: string; sku: string; name: string; variant: string | null; moq: number; packSize: number };
type Row = Hit & { qty: number };

export function QuickOrder() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/products?q=${encodeURIComponent(q)}`);
      if (r.ok) setHits((await r.json()).results);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const add = (h: Hit, qty?: number) => {
    setRows((rs) => (rs.some((r) => r.variantId === h.variantId) ? rs : [...rs, { ...h, qty: qty ?? Math.max(h.moq, h.packSize) }]));
    setQ(""); setHits([]);
  };

  const importPaste = async () => {
    const lines = paste.split(/\r?\n/).map((l) => l.split(/[,\t;]/).map((s) => s.trim())).filter((p) => p[0]);
    const missing: string[] = [];
    for (const [sku, qtyS] of lines) {
      const r = await fetch(`/api/products?q=${encodeURIComponent(sku)}`);
      const res: Hit[] = r.ok ? (await r.json()).results : [];
      const exact = res.find((h) => h.sku.toLowerCase() === sku.toLowerCase());
      if (exact) add(exact, parseInt(qtyS || "0", 10) || undefined); else missing.push(sku);
    }
    setPaste("");
    setMsg(missing.length ? `Not found: ${missing.join(", ")}` : "All lines added.");
  };

  return (
    <div className="space-y-4">
      <div className="card relative p-4">
        <label className="label" htmlFor="qo">Search SKU or product</label>
        <input id="qo" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. TS-001" autoComplete="off" />
        {hits.length > 0 && (
          <ul className="absolute inset-x-4 z-10 mt-1 max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white shadow-lg">
            {hits.map((h) => (
              <li key={h.variantId}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-50" onClick={() => add(h)}>
                <b>{h.sku}</b> — {h.name}{h.variant ? ` (${h.variant})` : ""} <span className="text-xs text-slate-500">MOQ {h.moq}</span>
              </button></li>
            ))}
          </ul>
        )}
      </div>
      <div className="card p-4">
        <label className="label" htmlFor="qp">Paste lines (SKU, qty)</label>
        <textarea id="qp" className="input min-h-24 font-mono" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"TS-001-M-RED, 20\nTS-001-L-RED, 20"} />
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={importPaste} disabled={!paste.trim()}>Add lines</button>
        {msg && <p className="mt-2 text-sm text-slate-600">{msg}</p>}
      </div>
      {rows.length > 0 && (
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>SKU</th><th>Product</th><th className="text-right">Qty</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.variantId}>
                  <td className="font-mono text-xs">{r.sku}</td>
                  <td>{r.name}{r.variant ? ` (${r.variant})` : ""}<p className="text-xs text-slate-500">MOQ {r.moq}{r.packSize > 1 ? ` · multiples of ${r.packSize}` : ""}</p></td>
                  <td className="text-right"><input type="number" min={0} step={r.packSize || 1} className="h-9 w-24 rounded-lg border border-slate-300 text-center" value={r.qty}
                    onChange={(e) => setRows((rs) => rs.map((x) => (x.variantId === r.variantId ? { ...x, qty: parseInt(e.target.value || "0", 10) || 0 } : x)))} aria-label={`Quantity ${r.sku}`} /></td>
                  <td><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => rs.filter((x) => x.variantId !== r.variantId))}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex gap-2 p-4">
            <button type="button" className="btn-primary" onClick={() => { addToCart(rows.map((r) => ({ variantId: r.variantId, qty: r.qty }))); setRows([]); setMsg("Added to cart."); }}>Add all to cart</button>
            <Link href="/cart" className="btn-ghost">View cart</Link>
          </div>
        </div>
      )}
    </div>
  );
}
