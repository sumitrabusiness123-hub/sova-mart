import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/auth";
import { canViewOrder, orderToken } from "@/lib/order-access";
import { getSetting } from "@/lib/settings";
import { STATUS_LABEL } from "@/lib/orders";
import { orderSummaryText, waLink } from "@/lib/whatsapp";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { OrderActions, PayOnline } from "@/components/order-actions";
import { razorpayConfigured } from "@/lib/razorpay";

export const metadata: Metadata = { title: "Order", robots: { index: false } };

export default async function Page({ params, searchParams }: { params: Promise<{ number: string }>; searchParams: Promise<{ t?: string }> }) {
  const { number } = await params;
  const { t } = await searchParams;
  const order = await prisma.order.findUnique({
    where: { number },
    include: { items: true, statusLogs: { orderBy: { createdAt: "asc" } }, payments: { orderBy: { receivedAt: "desc" } } },
  });
  const viewer = await getViewer();
  if (!order || !canViewOrder(viewer, order, t)) notFound();
  const [business, commerce] = await Promise.all([getSetting("business"), getSetting("commerce")]);
  const token = orderToken(order.number);
  const isQuote = order.kind === "QUOTATION";
  const due = Math.max(0, order.grandTotal - order.amountPaid);
  const showPay = !isQuote && order.status !== "DRAFT" && order.status !== "CANCELLED" && due > 0 && order.paymentMethod !== "COD" && order.paymentMethod !== "CREDIT";
  const payNow = commerce.advancePercent > 0 && order.amountPaid === 0 ? Math.round((order.grandTotal * commerce.advancePercent) / 100) : due;
  const upiUri = business.upiId ? `upi://pay?pa=${encodeURIComponent(business.upiId)}&pn=${encodeURIComponent(business.upiName || business.name)}&am=${(payNow / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(order.number)}` : null;
  const upiQr = upiUri && showPay ? await QRCode.toDataURL(upiUri, { margin: 1, width: 220 }) : null;
  const docs = isQuote ? [["quotation", "Quotation PDF"]] : order.status === "DRAFT" ? [] : [["proforma", "Proforma invoice"], ...(order.invoiceNumber ? [["invoice", "Tax invoice"]] : []), ...(["DISPATCHED", "DELIVERED"].includes(order.status) ? [["challan", "Delivery challan"]] : [])];
  const status = isQuote ? `Quotation ${order.quoteStatus?.toLowerCase()}` : STATUS_LABEL[order.status];

  return (
    <div className="container-x max-w-4xl py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">{isQuote ? "Quotation request" : order.status === "DRAFT" ? "Draft order" : "Order"}</p>
          <h1 className="text-3xl font-extrabold text-slate-900">{order.number}</h1>
          <p className="text-sm text-slate-500">{fmtDate(order.placedAt ?? order.createdAt, true)}</p>
        </div>
        <span className="badge bg-brand px-3 py-1.5 text-sm text-white">{status}</span>
      </div>

      {order.status === "NEW" && !isQuote && <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800">Thank you! Your order has been received. We'll confirm it shortly.</p>}
      {isQuote && order.quoteStatus === "REQUESTED" && <p className="mb-4 rounded-xl bg-blue-50 px-4 py-3 text-blue-900">Your quotation request has been received. Our team will send the final quotation soon.</p>}

      <div className="grid gap-6 md:grid-cols-[1fr_300px]">
        <div className="space-y-6">
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>Item</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">GST</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {order.items.map((it) => (
                  <tr key={it.id}>
                    <td><p className="font-medium">{it.name}{it.variantName ? ` (${it.variantName})` : ""}</p><p className="text-xs text-slate-500">SKU {it.sku}</p></td>
                    <td className="text-right">{it.qty}</td>
                    <td className="text-right">{inr(it.unitPrice)}</td>
                    <td className="text-right">{it.gstRate}%</td>
                    <td className="text-right font-semibold">{inr(it.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="space-y-1 p-4 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd>{inr(order.subtotal)}</dd></div>
              {order.discountTotal > 0 && <div className="flex justify-between text-emerald-700"><dt>Savings</dt><dd>−{inr(order.discountTotal)}</dd></div>}
              <div className="flex justify-between"><dt>GST</dt><dd>{inr(order.taxTotal)}</dd></div>
              {order.shippingFee > 0 && <div className="flex justify-between"><dt>Shipping</dt><dd>{inr(order.shippingFee)}</dd></div>}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold"><dt>Total</dt><dd>{inr(order.grandTotal)}</dd></div>
              {!isQuote && order.amountPaid > 0 && <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{inr(order.amountPaid)}</dd></div>}
            </dl>
          </div>

          {order.statusLogs.length > 0 && (
            <div className="card p-5">
              <h2 className="mb-3 font-bold">Timeline</h2>
              <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
                {order.statusLogs.map((s) => (
                  <li key={s.id} className="relative text-sm">
                    <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full bg-brand" />
                    <b>{STATUS_LABEL[s.status as keyof typeof STATUS_LABEL] ?? s.status}</b> <span className="text-slate-500">· {fmtDate(s.createdAt, true)}</span>
                    {s.note && <p className="text-slate-600">{s.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card space-y-1 p-4 text-sm">
            <h2 className="mb-1 font-bold">Delivery</h2>
            <p>{order.contactName}{order.businessName ? `, ${order.businessName}` : ""}</p>
            <p>{order.mobile}</p>
            {order.addrLine1 && <p className="text-slate-600">{[order.addrLine1, order.addrLine2, order.city, order.state, order.pincode].filter(Boolean).join(", ")}</p>}
            {order.paymentMethod && <p className="pt-2"><span className="text-slate-500">Payment:</span> {order.paymentMethod.replace("_", " ")} · {order.paymentStatus.toLowerCase()}</p>}
          </div>

          {showPay && (
            <div className="card space-y-3 p-4 text-sm">
              <h2 className="font-bold">Pay {inr(payNow)}{payNow < due ? " (advance)" : ""}</h2>
              {razorpayConfigured() && <><PayOnline number={order.number} token={token} label={`Pay ${inr(payNow)} online (card / UPI / netbanking)`} /><p className="text-center text-xs text-slate-500">or pay directly</p></>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {upiQr && <><img src={upiQr} alt="UPI QR code" className="mx-auto h-44 w-44" /><p className="text-center text-xs">UPI ID: <b>{business.upiId}</b></p><a href={upiUri!} className="btn-primary btn-sm w-full md:hidden">Pay with UPI app</a></>}
              {business.bankAccountNo && (
                <div className="rounded-lg bg-slate-50 p-2 text-xs">
                  <p><b>Bank transfer</b></p><p>{business.bankAccountName}</p><p>A/c {business.bankAccountNo}</p><p>IFSC {business.bankIfsc}</p><p>{business.bankName}</p>
                </div>
              )}
              <OrderActions number={order.number} token={token} mode="payment" />
            </div>
          )}

          <div className="card space-y-2 p-4">
            {docs.map(([k, l]) => <a key={k} className="btn-ghost btn-sm w-full" href={`/api/orders/${order.number}/document?type=${k}&t=${token}`}>{l}</a>)}
            {business.whatsapp && <a className="btn-wa btn-sm w-full" target="_blank" rel="noopener noreferrer" href={waLink(business.whatsapp, orderSummaryText(order, isQuote ? "Quotation request" : "Order"))}>Send to us on WhatsApp</a>}
            {viewer.customer && <OrderActions number={order.number} token={token} mode="repeat" lines={order.items.filter((i) => i.variantId).map((i) => ({ variantId: i.variantId!, qty: i.qty }))} isDraft={order.status === "DRAFT"} />}
            <Link href={viewer.customer ? "/account/orders" : "/"} className="block pt-1 text-center text-sm text-brand hover:underline">{viewer.customer ? "← My orders" : "← Continue shopping"}</Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
