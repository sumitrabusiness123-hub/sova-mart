import "server-only";
import type { Order } from "@prisma/client";
import { hmac, safeEqual } from "./utils";
import { can, type Viewer } from "./auth";

export function orderToken(number: string) {
  return hmac(`order:${number}`).slice(0, 24);
}

/** Staff with orders.view, the customer who placed it, or anyone holding the private link token. */
export function canViewOrder(v: Viewer, order: Pick<Order, "number" | "customerId" | "resellerId">, token?: string | null) {
  if (can(v, "orders.view")) return true;
  if (v.customer && (order.customerId === v.customer.id || order.resellerId === v.customer.id)) return true;
  return !!token && safeEqual(token, orderToken(order.number));
}
