"use client";
// Small interactive storefront widgets.
import Link from "next/link";
import { useEffect, useState } from "react";
import { addToCart, track, useCart } from "./cart-store";

export function CartBadge() {
  const { count, ready } = useCart();
  return (
    <Link href="/cart" className="relative inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100" aria-label={`Cart, ${count} items`}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6h15l-1.5 9h-12z" /><path d="M6 6 5 3H2" /><circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /></svg>
      {ready && count > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-accent px-1 text-center text-[11px] font-bold leading-5 text-white">{count > 999 ? "999+" : count}</span>}
    </Link>
  );
}

export function QuickAdd({ variantId, qty, catalogueId, label = "Add", disabled }: { variantId: string; qty: number; catalogueId?: string | null; label?: string; disabled?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      disabled={disabled}
      className="btn-primary btn-sm w-full"
      onClick={() => {
        addToCart([{ variantId, qty: Math.max(1, qty), catalogueId }]);
        track("ADD_TO_CART", { variantId, catalogueId, qty });
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "✓ Added" : label}
    </button>
  );
}

export function TrackedWaLink({ href, className, children, productId, catalogueId, label }: { href: string; className?: string; children: React.ReactNode; productId?: string; catalogueId?: string; label?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className} aria-label={label}
      onClick={() => track("WHATSAPP_CLICK", { productId, catalogueId })}>
      {children}
    </a>
  );
}

export function ConsentBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!document.cookie.includes("sm_consent=")) setShow(true);
  }, []);
  if (!show) return null;
  const set = (v: "1" | "0") => {
    const max = 60 * 60 * 24 * 365;
    document.cookie = `sm_consent=${v}; path=/; max-age=${max}; samesite=lax`;
    if (v === "1" && !document.cookie.includes("sm_vid=")) {
      const id = crypto.getRandomValues(new Uint32Array(4)).join("").slice(0, 24);
      document.cookie = `sm_vid=${id}; path=/; max-age=${max}; samesite=lax`;
    }
    setShow(false);
  };
  return (
    <div className="no-print fixed inset-x-3 bottom-3 z-50 mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-xl sm:bottom-5">
      <p className="text-slate-700">
        We use a first-party cookie to understand which catalogues and products interest you, so our sales team can help you better.
        No third-party trackers. <Link href="/pages/privacy-policy" className="text-brand underline">Privacy policy</Link>
      </p>
      <div className="mt-3 flex gap-2">
        <button className="btn-primary btn-sm" onClick={() => set("1")}>Accept</button>
        <button className="btn-ghost btn-sm" onClick={() => set("0")}>Decline</button>
      </div>
    </div>
  );
}

/** Reports the time spent on a catalogue page when the visitor leaves. */
export function CatalogueTimer({ catalogueId }: { catalogueId: string }) {
  useEffect(() => {
    const start = Date.now();
    let sent = false;
    const send = () => {
      if (sent) return;
      sent = true;
      track("CATALOGUE_TIME", { catalogueId, durationSec: Math.round((Date.now() - start) / 1000) });
    };
    const vis = () => document.visibilityState === "hidden" && send();
    window.addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", vis);
    return () => {
      send();
      window.removeEventListener("pagehide", send);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [catalogueId]);
  return null;
}

export function ShareButton({ url, title, text }: { url: string; title: string; text?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="btn-ghost btn-sm" onClick={async () => {
      try {
        if (navigator.share) await navigator.share({ title, text, url });
        else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }
      } catch { /* cancelled */ }
    }}>
      {copied ? "Link copied" : "Share"}
    </button>
  );
}

export function WishlistButton({ productId, initial }: { productId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  return (
    <button type="button" aria-pressed={on} className="btn-ghost btn-sm" onClick={async () => {
      const res = await fetch("/api/wishlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productId }) });
      if (res.status === 401) { location.href = "/login?next=" + encodeURIComponent(location.pathname); return; }
      const d = await res.json(); setOn(!!d.on);
    }}>
      {on ? "♥ Saved" : "♡ Wishlist"}
    </button>
  );
}

export function RegisterSW() {
  useEffect(() => {
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
