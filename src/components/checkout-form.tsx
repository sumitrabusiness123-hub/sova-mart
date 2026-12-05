"use client";
import Link from "next/link";
import { useState } from "react";
import { clearCart, track } from "./cart-store";
import { inr, Totals, useQuote } from "./cart-view";
import { postJson } from "./forms-client";

type Addr = { id: string; label: string; line1: string; line2: string; city: string; state: string; pincode: string };
type Mode = "ORDER" | "QUOTE" | "WHATSAPP" | "DRAFT";

export function CheckoutForm({ loggedIn, guestOrders, methods, advancePercent, credit, contact, addresses }: {
  loggedIn: boolean; guestOrders: boolean; methods: { value: string; label: string }[]; advancePercent: number;
  credit: { limit: number; outstanding: number } | null;
  contact: { name: string; businessName: string; mobile: string; whatsapp: string; email: string; gstin: string };
  addresses: Addr[];
}) {
  const { quote, lines } = useQuote();
  const [mode, setMode] = useState<Mode>("ORDER");
  const [c, setC] = useState(contact);
  const [addrId, setAddrId] = useState(addresses[0]?.id ?? "new");
  const [a, setA] = useState({ line1: "", line2: "", city: "", state: "", pincode: "", save: true });
  const [payment, setPayment] = useState(methods[0]?.value ?? "");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<{ msg: string; details?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!quote) return <p className="text-slate-500">Loading…</p>;
  if (quote.lines.length === 0) return <p>Your cart is empty. <Link href="/products" className="text-brand underline">Browse products</Link></p>;
  const canOrder = loggedIn || guestOrders;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    const chosen = addresses.find((x) => x.id === addrId);
    const address = chosen ? { line1: chosen.line1, line2: chosen.line2, city: chosen.city, state: chosen.state, pincode: chosen.pincode } : a.line1 ? a : null;
    const r = await postJson<{ number: string; token: string; whatsappLink?: string }>("/api/checkout", {
      mode, lines, contact: c, address, saveAddress: !chosen && a.save, paymentMethod: mode === "ORDER" ? payment : null, notes,
    });
    setBusy(false);
    if (!r.ok) { setErr({ msg: r.data.error || "Could not submit.", details: r.data.details }); return; }
    track("ORDER", { meta: { number: r.data.number, mode } });
    if (mode !== "DRAFT") clearCart();
    if (r.data.whatsappLink) window.open(r.data.whatsappLink, "_blank", "noopener");
    window.location.href = `/order/${r.data.number}?t=${r.data.token}`;
  };

  const modes: { m: Mode; title: string; text: string; show: boolean }[] = [
    { m: "ORDER", title: "Place confirmed order", text: "Pay by your chosen method.", show: canOrder },
    { m: "QUOTE", title: "Request quotation", text: "We'll confirm prices and availability.", show: true },
    { m: "WHATSAPP", title: "Order on WhatsApp", text: "Send the order summary to our team.", show: canOrder },
    { m: "DRAFT", title: "Save as draft", text: "Finish this order later.", show: loggedIn },
  ];

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        {!loggedIn && <p className="rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-900">Have an account? <Link href="/login?next=/checkout" className="font-semibold underline">Log in</Link> to get your wholesale prices.</p>}
        <fieldset className="card p-5">
          <legend className="px-1 text-lg font-bold">How would you like to proceed?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {modes.filter((x) => x.show).map((x) => (
              <label key={x.m} className={`cursor-pointer rounded-xl border-2 p-3 ${mode === x.m ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                <input type="radio" name="mode" value={x.m} checked={mode === x.m} onChange={() => setMode(x.m)} className="sr-only" />
                <span className="block font-semibold">{x.title}</span><span className="text-xs text-slate-500">{x.text}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="card grid gap-3 p-5 sm:grid-cols-2">
          <legend className="px-1 text-lg font-bold">Contact details</legend>
          {([["name", "Name *", true], ["businessName", "Business name", false], ["mobile", "Mobile *", true], ["whatsapp", "WhatsApp", false], ["email", "Email", false], ["gstin", "GSTIN (for GST invoice)", false]] as const).map(([k, l, req]) => (
            <div key={k}><label className="label" htmlFor={`c-${k}`}>{l}</label><input id={`c-${k}`} className="input" required={req} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></div>
          ))}
        </fieldset>

        <fieldset className="card space-y-3 p-5">
          <legend className="px-1 text-lg font-bold">Delivery address {mode === "ORDER" ? "*" : "(optional)"}</legend>
          {addresses.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {addresses.map((x) => (
                <label key={x.id} className={`cursor-pointer rounded-xl border-2 p-3 text-sm ${addrId === x.id ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                  <input type="radio" name="addr" className="sr-only" checked={addrId === x.id} onChange={() => setAddrId(x.id)} />
                  <b>{x.label}</b><br />{x.line1}{x.line2 ? `, ${x.line2}` : ""}, {x.city}, {x.state} {x.pincode}
                </label>
              ))}
              <label className={`cursor-pointer rounded-xl border-2 p-3 text-sm ${addrId === "new" ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                <input type="radio" name="addr" className="sr-only" checked={addrId === "new"} onChange={() => setAddrId("new")} /> + New address
              </label>
            </div>
          )}
          {addrId === "new" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><label className="label" htmlFor="a1">Address line 1</label><input id="a1" className="input" required={mode === "ORDER"} value={a.line1} onChange={(e) => setA({ ...a, line1: e.target.value })} /></div>
              <div className="sm:col-span-2"><label className="label" htmlFor="a2">Address line 2</label><input id="a2" className="input" value={a.line2} onChange={(e) => setA({ ...a, line2: e.target.value })} /></div>
              <div><label className="label" htmlFor="ac">City</label><input id="ac" className="input" required={mode === "ORDER"} value={a.city} onChange={(e) => setA({ ...a, city: e.target.value })} /></div>
              <div><label className="label" htmlFor="as">State</label><input id="as" className="input" required={mode === "ORDER"} value={a.state} onChange={(e) => setA({ ...a, state: e.target.value })} /></div>
              <div><label className="label" htmlFor="ap">PIN code</label><input id="ap" className="input" inputMode="numeric" pattern="\d{6}" required={mode === "ORDER"} value={a.pincode} onChange={(e) => setA({ ...a, pincode: e.target.value })} /></div>
              {loggedIn && <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={a.save} onChange={(e) => setA({ ...a, save: e.target.checked })} /> Save to my addresses</label>}
            </div>
          )}
        </fieldset>

        {mode === "ORDER" && (
          <fieldset className="card space-y-2 p-5">
            <legend className="px-1 text-lg font-bold">Payment method</legend>
            {methods.length === 0 && <p className="text-sm text-slate-500">No payment method is enabled. Please request a quotation instead.</p>}
            {methods.map((m) => (
              <label key={m.value} className="flex items-center gap-2 text-sm"><input type="radio" name="pay" value={m.value} checked={payment === m.value} onChange={() => setPayment(m.value)} /> {m.label}</label>
            ))}
            {payment === "CREDIT" && credit && <p className="text-xs text-slate-500">Outstanding: {inr(credit.outstanding)}{credit.limit ? ` · Credit limit: ${inr(credit.limit)}` : ""}</p>}
            {advancePercent > 0 && payment !== "CREDIT" && quote.priced && <p className="text-xs text-slate-500">Advance of {advancePercent}% ({inr(Math.round((quote.grandTotal * advancePercent) / 100))}) confirms your order; the balance is payable before dispatch.</p>}
          </fieldset>
        )}

        <div className="card p-5">
          <label className="label" htmlFor="notes">Notes for our team</label>
          <textarea id="notes" className="input min-h-20" maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Delivery timing, transporter, special instructions…" />
        </div>
      </div>

      <aside className="card h-fit space-y-4 p-5 lg:sticky lg:top-24">
        <h2 className="text-lg font-bold">Summary</h2>
        <ul className="max-h-64 space-y-1 overflow-auto text-sm">
          {quote.lines.map((l) => <li key={l.variantId} className="flex justify-between gap-2"><span className="truncate">{l.name}{l.variantName ? ` (${l.variantName})` : ""} × {l.qty}</span>{quote.priced && <span>{inr(l.total)}</span>}</li>)}
        </ul>
        <Totals q={quote} />
        {(mode === "ORDER" || mode === "WHATSAPP") && [...quote.errors, ...quote.lines.flatMap((l) => l.errors)].map((e) => <p key={e} className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">{e}</p>)}
        {err && <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err.msg}{err.details && <ul className="list-disc pl-4 text-xs">{err.details.map((d) => <li key={d}>{d}</li>)}</ul>}</div>}
        <button className={mode === "WHATSAPP" ? "btn-wa w-full" : "btn-primary w-full"} disabled={busy}>
          {busy ? "Submitting…" : mode === "ORDER" ? "Place order" : mode === "QUOTE" ? "Request quotation" : mode === "WHATSAPP" ? "Send order on WhatsApp" : "Save draft"}
        </button>
        <Link href="/cart" className="block text-center text-sm text-brand hover:underline">← Back to cart</Link>
      </aside>
    </form>
  );
}
