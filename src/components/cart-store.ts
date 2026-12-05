"use client";
import { useEffect, useState, useCallback } from "react";

export type CartLine = { variantId: string; qty: number; catalogueId?: string | null };
const KEY = "sm_cart_v1";
const EVT = "sm-cart-change";

export function readCart(): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((l) => l && typeof l.variantId === "string" && l.qty > 0) : [];
  } catch {
    return [];
  }
}
export function writeCart(lines: CartLine[]) {
  localStorage.setItem(KEY, JSON.stringify(lines.filter((l) => l.qty > 0)));
  window.dispatchEvent(new Event(EVT));
}
/** Add quantities. Same variant + catalogue lines are merged. */
export function addToCart(add: CartLine[]) {
  const lines = readCart();
  for (const a of add) {
    if (!a.qty || a.qty <= 0) continue;
    const i = lines.findIndex((l) => l.variantId === a.variantId && (l.catalogueId || null) === (a.catalogueId || null));
    if (i >= 0) lines[i] = { ...lines[i], qty: lines[i].qty + a.qty };
    else lines.push({ variantId: a.variantId, qty: a.qty, catalogueId: a.catalogueId || null });
  }
  writeCart(lines);
}
export function setLineQty(variantId: string, catalogueId: string | null | undefined, qty: number) {
  const lines = readCart().map((l) => (l.variantId === variantId && (l.catalogueId || null) === (catalogueId || null) ? { ...l, qty } : l));
  writeCart(lines);
}
export function clearCart() {
  writeCart([]);
}

export function useCart() {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sync = () => setLines(readCart());
    sync();
    setReady(true);
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const set = useCallback((l: CartLine[]) => writeCart(l), []);
  return { lines, count, ready, set };
}

export function track(type: string, data: Record<string, unknown> = {}) {
  try {
    const body = JSON.stringify({ type, ...data });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }));
    else fetch("/api/track", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true });
  } catch { /* ignore */ }
}
