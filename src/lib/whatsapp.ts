import "server-only";
import type { Order, OrderItem } from "@prisma/client";
import { getSetting } from "./settings";
import { rs } from "./money";
import { siteUrl, fmtDate } from "./utils";
import { STATUS_LABEL } from "./orders";
import { logError } from "./audit";
import { orderToken } from "./order-access";

/** Private order link that also works for guests (signed token). */
export const orderLink = (o: Pick<Order, "number">) => siteUrl(`/order/${o.number}?t=${orderToken(o.number)}`);

/** Digits only, with India's country code added to 10-digit numbers. */
export function waNumber(n: string | null | undefined): string {
  const d = String(n ?? "").replace(/\D/g, "");
  return d.length === 10 ? "91" + d : d;
}
export function waLink(number: string | null | undefined, text: string): string {
  const n = waNumber(number);
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

export function isCloudApiConfigured() {
  return !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

/** Professional order summary used for WhatsApp orders, cart sharing and confirmations. */
export function orderSummaryText(o: Order & { items: OrderItem[] }, heading = "New order"): string {
  const lines = [
    `*${heading}: ${o.number}*`,
    `Customer: ${o.contactName}`,
    o.businessName ? `Business: ${o.businessName}` : null,
    `Mobile: ${o.mobile}`,
    "",
    "*Items*",
    ...o.items.map((it, i) =>
      `${i + 1}. ${it.name}${it.variantName ? ` (${it.variantName})` : ""}\n   SKU: ${it.sku} | Qty: ${it.qty} × ${rs(it.unitPrice)}${it.discount > 0 ? ` | Discount: ${rs(it.discount)}` : ""}\n   Line total: ${rs(it.lineTotal)}`),
    "",
    `Total quantity: ${o.totalQty}`,
    `Subtotal: ${rs(o.subtotal)}`,
    o.discountTotal > 0 ? `Discount: -${rs(o.discountTotal)}` : null,
    `GST: ${rs(o.taxTotal)}`,
    o.shippingFee > 0 ? `Shipping: ${rs(o.shippingFee)}` : null,
    `*Total amount: ${rs(o.grandTotal)}*`,
    "",
    o.addrLine1 ? `Delivery address: ${[o.addrLine1, o.addrLine2, o.city, o.state, o.pincode].filter(Boolean).join(", ")}` : null,
    o.paymentMethod ? `Payment: ${o.paymentMethod.replace("_", " ")}` : null,
    o.notes ? `Notes: ${o.notes}` : null,
    `View: ${siteUrl(`/order/${o.number}`)}`,
  ];
  return lines.filter((l) => l !== null).join("\n");
}

export async function statusMessage(o: Order) {
  const t = await getSetting("whatsapp");
  return fill(t.statusTemplate, { name: o.contactName, number: o.number, status: STATUS_LABEL[o.status], link: orderLink(o), total: rs(o.grandTotal) });
}
export async function quoteMessage(o: Order) {
  const t = await getSetting("whatsapp");
  return fill(t.quoteTemplate, { name: o.contactName, number: o.number, total: rs(o.grandTotal), validUntil: fmtDate(o.quoteValidUntil), link: orderLink(o) });
}
export async function orderConfirmationMessage(o: Order) {
  const t = await getSetting("whatsapp");
  return fill(t.orderTemplate, { name: o.contactName, number: o.number, total: rs(o.grandTotal), link: orderLink(o) });
}

export type SendResult = { sent: true; id: string } | { sent: false; reason: string; link: string };

/**
 * Send a text message through the WhatsApp Business Cloud API when configured.
 * Without credentials it returns a click-to-chat link instead — nothing is sent automatically.
 * Note: free-form text is only delivered inside the 24-hour customer service window; outside it Meta requires templates.
 */
export async function sendWhatsApp(to: string, text: string): Promise<SendResult> {
  const link = waLink(to, text);
  if (!isCloudApiConfigured()) return { sent: false, reason: "WhatsApp Cloud API is not configured", link };
  try {
    const v = process.env.WHATSAPP_API_VERSION || "v21.0";
    const res = await fetch(`https://graph.facebook.com/${v}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: waNumber(to), type: "text", text: { preview_url: true, body: text.slice(0, 4096) } }),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string } };
    if (!res.ok || !data.messages?.[0]?.id) return { sent: false, reason: data.error?.message || `HTTP ${res.status}`, link };
    return { sent: true, id: data.messages[0].id };
  } catch (e) {
    await logError(e, { where: "sendWhatsApp" });
    return { sent: false, reason: "Network error", link };
  }
}

/** Send an approved template (used for OTP delivery). */
export async function sendWhatsAppTemplate(to: string, template: string, params: string[]): Promise<boolean> {
  if (!isCloudApiConfigured() || !template) return false;
  try {
    const v = process.env.WHATSAPP_API_VERSION || "v21.0";
    const res = await fetch(`https://graph.facebook.com/${v}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp", to: waNumber(to), type: "template",
        template: {
          name: template, language: { code: "en" },
          components: [
            { type: "body", parameters: params.map((p) => ({ type: "text", text: p })) },
            { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: params[0] }] },
          ],
        },
      }),
    });
    return res.ok;
  } catch (e) {
    await logError(e, { where: "sendWhatsAppTemplate" });
    return false;
  }
}
