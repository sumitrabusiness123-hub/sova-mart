import "server-only";
import { cookies } from "next/headers";
import { prisma } from "./db";
import type { Viewer } from "./auth";

export const EVENT_TYPES = ["CATALOGUE_OPEN", "CATALOGUE_TIME", "PRODUCT_VIEW", "PRODUCT_CLICK", "ADD_TO_CART", "ENQUIRY", "ORDER", "WHATSAPP_CLICK", "SEARCH"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/**
 * Buyer activity is recorded only with consent: the visitor accepted the analytics banner (cookie)
 * or the customer opted in at registration/profile. Staff browsing is never tracked.
 */
export async function hasConsent(v: Viewer): Promise<boolean> {
  if (v.isStaff) return false;
  if (v.customer?.analyticsConsent) return true;
  return (await cookies()).get("sm_consent")?.value === "1";
}

export async function track(
  v: Viewer,
  type: EventType,
  data: { productId?: string | null; catalogueId?: string | null; durationSec?: number | null; meta?: Record<string, unknown> } = {},
) {
  try {
    // Aggregate counters are anonymous and always kept
    if (type === "PRODUCT_VIEW" && data.productId) await prisma.product.update({ where: { id: data.productId }, data: { viewCount: { increment: 1 } } });
    if (type === "CATALOGUE_OPEN" && data.catalogueId) await prisma.catalogue.update({ where: { id: data.catalogueId }, data: { viewCount: { increment: 1 } } });
    if (!(await hasConsent(v))) return;
    const visitorId = (await cookies()).get("sm_vid")?.value?.slice(0, 40) ?? null;
    await prisma.activityEvent.create({
      data: {
        type, customerId: v.customer?.id ?? null, visitorId,
        productId: data.productId ?? null, catalogueId: data.catalogueId ?? null,
        durationSec: data.durationSec ?? null, meta: (data.meta ?? undefined) as object | undefined,
      },
    });
  } catch {
    /* analytics must never break a page */
  }
}
