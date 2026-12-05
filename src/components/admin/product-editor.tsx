"use client";
import { useState } from "react";

type V = { id?: string; sku: string; name: string; options: Record<string, string> | null; priceAdjust: string; barcode: string; isActive: boolean; openingStock?: number; stock?: number };
type Slab = { tier: string | null; minQty: number; price: string };
type GP = { groupId: string; price: string };

/** Variants (with option generator), quantity slabs and group prices. Serialised into hidden inputs for the server action. */
export function ProductEditorExtras({ baseSku, initialVariants, initialOptionNames, initialSlabs, initialGroupPrices, groups, isNew }: {
  baseSku: string; initialVariants: V[]; initialOptionNames: string[]; initialSlabs: Slab[]; initialGroupPrices: GP[]; groups: { id: string; name: string }[]; isNew: boolean;
}) {
  const [variants, setVariants] = useState<V[]>(initialVariants);
  const [optionNames, setOptionNames] = useState<string[]>(initialOptionNames);
  const [gen, setGen] = useState<{ name: string; values: string }[]>(
    initialOptionNames.length
      ? initialOptionNames.map((n) => ({ name: n, values: [...new Set(initialVariants.map((v) => v.options?.[n]).filter(Boolean))].join(", ") }))
      : [{ name: "Size", values: "" }, { name: "Colour", values: "" }],
  );
  const [slabs, setSlabs] = useState<Slab[]>(initialSlabs);
  const [gps, setGps] = useState<GP[]>(initialGroupPrices);

  const generate = () => {
    const opts = gen.map((g) => ({ name: g.name.trim(), values: g.values.split(",").map((x) => x.trim()).filter(Boolean) })).filter((o) => o.name && o.values.length);
    if (!opts.length) return;
    const combos = opts.reduce<Record<string, string>[]>((acc, o) => acc.flatMap((c) => o.values.map((v) => ({ ...c, [o.name]: v }))), [{}]);
    const sku = (document.getElementById("f-sku") as HTMLInputElement | null)?.value.toUpperCase() || baseSku || "SKU";
    const next = combos.map((c) => {
      const name = Object.values(c).join(" / ");
      const existing = variants.find((v) => v.name === name);
      return existing ?? { sku: `${sku}-${Object.values(c).map((x) => x.replace(/[^A-Za-z0-9]/g, "").slice(0, 4).toUpperCase()).join("-")}`, name, options: c, priceAdjust: "", barcode: "", isActive: true, openingStock: 0 };
    });
    setOptionNames(opts.map((o) => o.name));
    setVariants(next);
  };
  const upd = (i: number, patch: Partial<V>) => setVariants((vs) => vs.map((v, k) => (k === i ? { ...v, ...patch } : v)));

  return (
    <div className="space-y-6">
      <input type="hidden" name="variants" value={JSON.stringify(variants.map((v) => ({ ...v, openingStock: Number(v.openingStock) || 0 })))} />
      <input type="hidden" name="optionNames" value={JSON.stringify(variants.length > 1 || variants[0]?.options ? optionNames : [])} />
      <input type="hidden" name="slabs" value={JSON.stringify(slabs)} />
      <input type="hidden" name="groupPrices" value={JSON.stringify(gps)} />

      <section className="card p-5">
        <h2 className="mb-1 font-bold">Variants</h2>
        <p className="mb-3 text-xs text-slate-500">Size, colour, material, design, model, pack size or any custom option. Leave empty for a single-variant product. With two options buyers get a size × colour order grid.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {gen.map((g, i) => (
            <div key={i} className="flex gap-2">
              <input className="input w-32" value={g.name} placeholder="Option" onChange={(e) => setGen(gen.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} aria-label="Option name" />
              <input className="input" value={g.values} placeholder="Values, comma separated" onChange={(e) => setGen(gen.map((x, k) => (k === i ? { ...x, values: e.target.value } : x)))} aria-label="Option values" />
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {gen.length < 4 && <button type="button" className="btn-ghost btn-sm" onClick={() => setGen([...gen, { name: "", values: "" }])}>+ Option</button>}
          <button type="button" className="btn-primary btn-sm" onClick={generate}>Generate variants</button>
          {variants.length > 1 && <button type="button" className="btn-ghost btn-sm" onClick={() => { setVariants([]); setOptionNames([]); }}>Remove all variants</button>}
        </div>
        {variants.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Variant</th><th>SKU</th><th>Barcode</th><th>Price ± ₹</th>{isNew || variants.some((v) => !v.id) ? <th>Opening stock</th> : null}<th>Stock</th><th>Active</th><th></th></tr></thead>
              <tbody>
                {variants.map((v, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap font-medium">{v.name}</td>
                    <td><input className="input min-w-36 font-mono text-xs" value={v.sku} onChange={(e) => upd(i, { sku: e.target.value.toUpperCase() })} aria-label="Variant SKU" /></td>
                    <td><input className="input w-32" value={v.barcode} onChange={(e) => upd(i, { barcode: e.target.value })} aria-label="Barcode" /></td>
                    <td><input className="input w-24" value={v.priceAdjust} placeholder="0" onChange={(e) => upd(i, { priceAdjust: e.target.value })} aria-label="Price adjustment" /></td>
                    {isNew || variants.some((x) => !x.id) ? <td>{!v.id ? <input type="number" min={0} className="input w-24" value={v.openingStock ?? 0} onChange={(e) => upd(i, { openingStock: parseInt(e.target.value || "0", 10) })} aria-label="Opening stock" /> : null}</td> : null}
                    <td className="text-right">{v.stock ?? "—"}</td>
                    <td><input type="checkbox" checked={v.isActive} onChange={(e) => upd(i, { isActive: e.target.checked })} aria-label="Active" /></td>
                    <td><button type="button" className="text-xs text-red-600" onClick={() => setVariants(variants.filter((_, k) => k !== i))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {variants.length === 0 && isNew && (
          <div className="mt-3 flex items-center gap-2 text-sm">
            <label htmlFor="os">Opening stock</label>
            <input id="os" type="number" min={0} className="input w-28" onChange={(e) => setVariants([{ sku: (document.getElementById("f-sku") as HTMLInputElement)?.value.toUpperCase() || baseSku, name: "Default", options: null, priceAdjust: "", barcode: "", isActive: true, openingStock: parseInt(e.target.value || "0", 10) }])} />
          </div>
        )}
      </section>

      <section className="card p-5" id="pricing">
        <h2 className="mb-1 font-bold">Quantity pricing slabs</h2>
        <p className="mb-3 text-xs text-slate-500">Price per unit once the ordered quantity reaches the minimum. Leave tier as “All tiers” or set slabs for a specific buyer tier (tier-specific slabs replace the generic ones for that tier).</p>
        <table className="tbl max-w-xl">
          <thead><tr><th>From qty</th><th>Price / unit (₹)</th><th>Tier</th><th></th></tr></thead>
          <tbody>
            {slabs.map((s, i) => (
              <tr key={i}>
                <td><input type="number" min={1} className="input w-24" value={s.minQty} onChange={(e) => setSlabs(slabs.map((x, k) => (k === i ? { ...x, minQty: parseInt(e.target.value || "1", 10) } : x)))} aria-label="From quantity" /></td>
                <td><input className="input w-28" value={s.price} onChange={(e) => setSlabs(slabs.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)))} aria-label="Price" /></td>
                <td>
                  <select className="input" value={s.tier ?? ""} onChange={(e) => setSlabs(slabs.map((x, k) => (k === i ? { ...x, tier: e.target.value || null } : x)))} aria-label="Tier">
                    <option value="">All tiers</option>{["RETAIL", "WHOLESALE", "DISTRIBUTOR", "DEALER", "RESELLER"].map((t) => <option key={t} value={t}>{t.toLowerCase()}</option>)}
                  </select>
                </td>
                <td><button type="button" className="text-xs text-red-600" onClick={() => setSlabs(slabs.filter((_, k) => k !== i))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setSlabs([...slabs, { tier: null, minQty: (slabs.at(-1)?.minQty ?? 0) + 10, price: "" }])}>+ Add slab</button>
      </section>

      <section className="card p-5">
        <h2 className="mb-1 font-bold">Group-specific prices</h2>
        <p className="mb-3 text-xs text-slate-500">Override the tier price for every customer in a pricing group.</p>
        {gps.map((g, i) => (
          <div key={i} className="mb-2 flex gap-2">
            <select className="input max-w-xs" value={g.groupId} onChange={(e) => setGps(gps.map((x, k) => (k === i ? { ...x, groupId: e.target.value } : x)))} aria-label="Group">
              {groups.map((gr) => <option key={gr.id} value={gr.id}>{gr.name}</option>)}
            </select>
            <input className="input w-32" placeholder="₹ per unit" value={g.price} onChange={(e) => setGps(gps.map((x, k) => (k === i ? { ...x, price: e.target.value } : x)))} aria-label="Group price" />
            <button type="button" className="text-xs text-red-600" onClick={() => setGps(gps.filter((_, k) => k !== i))}>Remove</button>
          </div>
        ))}
        {groups.length ? <button type="button" className="btn-ghost btn-sm" onClick={() => setGps([...gps, { groupId: groups[0].id, price: "" }])}>+ Group price</button> : <p className="text-xs text-slate-500">Create customer groups under Wholesale pricing first.</p>}
      </section>
    </div>
  );
}
