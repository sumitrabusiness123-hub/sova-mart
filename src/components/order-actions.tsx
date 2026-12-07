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

type RzpOptions = Record<string, unknown> & { handler: (r: Record<string, string>) => void };
declare global { interface Window { Razorpay?: new (o: RzpOptions) => { open: () => void } } }

/** Online card / netbanking / UPI payment via Razorpay Checkout (shown only when the gateway is configured). */
export function PayOnline({ number, token, label }: { number: string; token: string; label: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");
  const load = () => new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => resolve(); s.onerror = () => reject(new Error("Could not load the payment page."));
    document.body.appendChild(s);
  });
  if (state === "done") return <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">Payment received. Thank you! Refreshing…</p>;
  return (
    <div className="space-y-1">
      <button type="button" disabled={state === "busy"} className="btn-primary btn-sm w-full" onClick={async () => {
        setState("busy"); setMsg("");
        try {
          await load();
          const r = await postJson(`/api/orders/${number}/gateway`, { action: "start", t: token });
          if (!r.ok) throw new Error(r.data.error || "Could not start payment.");
          const d = r.data as { key: string; orderId: string; amount: number; currency: string; name: string; description: string; prefill: Record<string, string> };
          const rzp = new window.Razorpay!({
            key: d.key, order_id: d.orderId, amount: d.amount, currency: d.currency, name: d.name, description: d.description, prefill: d.prefill,
            theme: { color: getComputedStyle(document.documentElement).getPropertyValue("--brand").trim() || "#2b3a67" },
            modal: { ondismiss: () => setState("idle") },
            handler: async (resp) => {
              const v = await postJson(`/api/orders/${number}/gateway`, { action: "verify", t: token, ...resp });
              if (v.ok) { setState("done"); setTimeout(() => window.location.reload(), 1200); }
              else { setState("error"); setMsg(v.data.error || "We could not verify the payment. If money was deducted it will be confirmed automatically."); }
            },
          });
          rzp.open();
        } catch (e) { setState("error"); setMsg(e instanceof Error ? e.message : "Payment failed."); }
      }}>{state === "busy" ? "Opening…" : label}</button>
      {msg && <p className="text-xs text-red-700" role="alert">{msg}</p>}
    </div>
  );
}
