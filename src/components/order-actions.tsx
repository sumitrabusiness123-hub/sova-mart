"use client";
import { useState } from "react";
import { addToCart } from "./cart-store";
import { postJson } from "./forms-client";

export function OrderActions({ number, token, mode, lines, isDraft }: { number: string; token: string; mode: "payment" | "repeat"; lines?: { variantId: string; qty: number }[]; isDraft?: boolean }) {
  const [ref, setRef] = useState("");
  const [amount, setAmount] = useState("");
  const [msg, setMsg] = useState("");
  if (mode === "repeat")
    return (
      <button type="button" className="btn-primary btn-sm w-full" onClick={() => {
        addToCart(lines ?? []);
        window.location.href = "/cart";
      }}>{isDraft ? "Continue this draft" : "Repeat this order"}</button>
    );
  if (msg) return <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{msg}</p>;
  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault();
      const r = await postJson(`/api/orders/${number}/payment`, { t: token, reference: ref, amount });
      setMsg(r.ok ? "Thanks! We'll verify your payment and update the order." : r.data.error || "Could not submit.");
    }}>
      <p className="text-xs text-slate-600">Paid already? Share the UPI / bank reference (UTR) so we can confirm it.</p>
      <input className="input" placeholder="UTR / transaction reference" value={ref} onChange={(e) => setRef(e.target.value)} required minLength={6} maxLength={40} aria-label="Payment reference" />
      <input className="input" placeholder="Amount paid (₹)" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-label="Amount paid" />
      <button className="btn-ghost btn-sm w-full">Submit payment reference</button>
    </form>
  );
}
