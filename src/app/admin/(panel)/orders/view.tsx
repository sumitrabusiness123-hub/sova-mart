import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { can, type Viewer } from "@/lib/auth";
import { inr, rupees } from "@/lib/money";
import { fmtDate, toIstLocal } from "@/lib/utils";
import { STATUS_FLOW, STATUS_LABEL } from "@/lib/orders";
import { orderToken } from "@/lib/order-access";
import { STAFF_ROLES } from "@/lib/rbac";
import { isCloudApiConfigured } from "@/lib/whatsapp";
import { Flash, PageHead, Pill, Section } from "@/components/admin-ui";
import { generateInvoice, saveOrderDetails, saveOrderItems, sendOrderWhatsApp, updateOrderStatus } from "./actions";
import { recordPayment, reviewPayment } from "../payments/actions";
import { PAYMENT_METHODS } from "../payments/methods";
import { convertQuote, setQuoteStatus } from "../quotations/actions";

export async function OrderView({ id, v, sp }: { id: string; v: Viewer; sp: { ok?: string; err?: string } }) {
  const o = await prisma.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: "asc" } }, customer: true, catalogue: { select: { name: true, id: true } }, reseller: { select: { name: true, resellerCode: true, resellerMargin: true } },
      statusLogs: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
      payments: { orderBy: { receivedAt: "desc" }, include: { recordedBy: { select: { name: true } } } },
      salesRep: { select: { name: true } },
    },
  });
  if (!o) notFound();
  if (!can(v, "customers.all") && o.salesRepId !== v.user!.id && o.customer?.assignedRepId !== v.user!.id) notFound();
  const isQuote = o.kind === "QUOTATION";
  const base = isQuote ? "/admin/quotations" : "/admin/orders";
  const editPerm = isQuote ? can(v, "quotations.edit") : can(v, "orders.edit");
  const editable = editPerm && !o.stockDeducted && !["CANCELLED", "RETURNED", "DELIVERED", "DISPATCHED"].includes(o.status) && o.quoteStatus !== "CONVERTED";
  const showCost = can(v, "products.cost");
  const [reps, converted, source] = await Promise.all([
    prisma.user.findMany({ where: { role: { in: STAFF_ROLES }, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    isQuote ? prisma.order.findFirst({ where: { convertedFromId: o.id }, select: { id: true, number: true } }) : null,
    o.convertedFromId ? prisma.order.findUnique({ where: { id: o.convertedFromId }, select: { id: true, number: true } }) : null,
  ]);
  const t = orderToken(o.number);
  const doc = (type: string) => `/api/orders/${o.number}/document?type=${type}&t=${t}`;
  const profit = o.items.reduce((s, it) => s + (it.unitPrice - it.costPrice) * it.qty, 0);
  const due = o.grandTotal - o.amountPaid;
  const nextStatuses = STATUS_FLOW.filter((s) => STATUS_FLOW.indexOf(s) > STATUS_FLOW.indexOf(o.status) && s !== "DRAFT");
  const ret = `${base}/${o.id}`;
  const cloud = isCloudApiConfigured();

  return (
    <div>
      <PageHead
        title={`${isQuote ? "Quotation" : "Order"} ${o.number}`}
        sub={<>{fmtDate(o.placedAt ?? o.createdAt, true)} · via {o.source.toLowerCase()} · <Pill value={isQuote ? o.quoteStatus ?? "REQUESTED" : o.status} /> {!isQuote && <Pill value={o.paymentStatus} />}{o.invoiceNumber && <> · Invoice <b>{o.invoiceNumber}</b></>}</>}
        actions={<>
          {isQuote && <a className="btn-ghost btn-sm" href={doc("quotation")}>Quotation PDF</a>}
          <a className="btn-ghost btn-sm" href={doc("proforma")}>Proforma</a>
          {!isQuote && o.invoiceNumber && <a className="btn-ghost btn-sm" href={doc("invoice")}>GST invoice</a>}
          {!isQuote && <a className="btn-ghost btn-sm" href={doc("challan")}>Delivery challan</a>}
          <a className="btn-ghost btn-sm" href={`/order/${o.number}?t=${t}`} target="_blank">Customer view ↗</a>
        </>}
      />
      <Flash sp={sp} />
      {converted && <p className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Converted to order <Link className="font-semibold underline" href={`/admin/orders/${converted.id}`}>{converted.number}</Link>.</p>}
      {source && <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">Created from quotation <Link className="font-semibold underline" href={`/admin/quotations/${source.id}`}>{source.number}</Link>.</p>}

      <div className="grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <form action={saveOrderItems} className="card overflow-x-auto">
            <input type="hidden" name="id" value={o.id} />
            <div className="flex items-center justify-between border-b border-slate-100 p-3">
              <h2 className="font-bold">Items</h2>
              {editable && <button className="btn-primary btn-sm">Save items & recalculate</button>}
            </div>
            <table className="tbl">
              <thead><tr><th>Item</th><th className="text-right">Qty</th><th className="text-right">Unit (excl. GST)</th><th className="text-right">GST</th><th className="text-right">Line total</th>{showCost && <th className="text-right">Margin</th>}{editable && <th>Remove</th>}</tr></thead>
              <tbody>
                {o.items.map((it) => (
                  <tr key={it.id}>
                    <td>{it.name}{it.variantName && <span className="text-slate-500"> · {it.variantName}</span>}<p className="font-mono text-xs text-slate-500">{it.sku}{it.hsnCode ? ` · HSN ${it.hsnCode}` : ""}{it.priceRule ? ` · ${it.priceRule}` : ""}</p></td>
                    <td className="text-right">{editable ? <input name={`qty_${it.id}`} type="number" min={0} defaultValue={it.qty} className="input w-20 text-right" aria-label="Quantity" /> : it.qty}</td>
                    <td className="text-right">{editable ? <input name={`price_${it.id}`} defaultValue={rupees(it.unitPrice)} className="input w-28 text-right" aria-label="Unit price" /> : inr(it.unitPrice)}{it.listPrice > it.unitPrice && <p className="text-[11px] text-slate-500 line-through">{inr(it.listPrice)}</p>}</td>
                    <td className="text-right text-xs">{it.gstRate}%<br />{inr(it.taxAmount)}</td>
                    <td className="text-right font-semibold">{inr(it.lineTotal)}</td>
                    {showCost && <td className={`text-right text-xs ${it.unitPrice < it.costPrice ? "text-red-600" : ""}`}>{inr((it.unitPrice - it.costPrice) * it.qty)}</td>}
                    {editable && <td><input type="checkbox" name={`rm_${it.id}`} aria-label="Remove item" /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
            {editable && (
              <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 p-3 text-sm">
                <div><label className="label" htmlFor="as">Add SKU</label><input id="as" name="addSku" className="input w-40 font-mono" /></div>
                <div><label className="label" htmlFor="aq">Qty</label><input id="aq" name="addQty" type="number" min={1} defaultValue={1} className="input w-20" /></div>
                <div><label className="label" htmlFor="ap">Price ₹ (optional)</label><input id="ap" name="addPrice" className="input w-28" placeholder="tier price" /></div>
                <div><label className="label" htmlFor="sf">Shipping ₹</label><input id="sf" name="shippingFee" defaultValue={rupees(o.shippingFee)} className="input w-28" /></div>
              </div>
            )}
            <dl className="ml-auto grid max-w-xs grid-cols-2 gap-1 p-4 text-sm">
              <dt className="text-slate-500">Total qty</dt><dd className="text-right">{o.totalQty}</dd>
              <dt className="text-slate-500">Taxable value</dt><dd className="text-right">{inr(o.subtotal)}</dd>
              {o.discountTotal > 0 && <><dt className="text-slate-500">Savings vs list</dt><dd className="text-right text-emerald-700">−{inr(o.discountTotal)}</dd></>}
              <dt className="text-slate-500">GST</dt><dd className="text-right">{inr(o.taxTotal)}</dd>
              <dt className="text-slate-500">Shipping</dt><dd className="text-right">{inr(o.shippingFee)}</dd>
              <dt className="font-bold">Grand total</dt><dd className="text-right font-bold">{inr(o.grandTotal)}</dd>
              {!isQuote && <><dt className="text-slate-500">Paid</dt><dd className="text-right">{inr(o.amountPaid)}</dd><dt className="font-semibold">Balance due</dt><dd className={`text-right font-semibold ${due > 0 ? "text-amber-700" : ""}`}>{inr(due)}</dd></>}
              {showCost && <><dt className="text-slate-500">Gross margin</dt><dd className="text-right">{inr(profit)}</dd></>}
            </dl>
            {o.stockDeducted && <p className="border-t border-slate-100 p-3 text-xs text-slate-500">Stock has been deducted for this order, so items are locked. Use “Returned” to restock.</p>}
          </form>

          {!isQuote && can(v, "payments.view") && (
            <Section title="Payments">
              <table className="tbl mb-3">
                <thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {o.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="text-xs">{fmtDate(p.receivedAt, true)}</td><td className="text-xs">{p.type.toLowerCase()}</td><td className="text-xs">{p.method.replace("_", " ").toLowerCase()}</td>
                      <td className="font-mono text-xs">{p.reference ?? "—"}{p.notes && <span className="block font-sans text-slate-500">{p.notes}</span>}</td>
                      <td className={`text-right ${p.type === "REFUND" ? "text-red-700" : ""}`}>{p.type === "REFUND" ? "−" : ""}{inr(p.amount)}</td>
                      <td><Pill value={p.status} />{p.reconciled && <span className="ml-1 text-[11px] text-emerald-700">reconciled</span>}</td>
                      <td>{p.status === "PENDING" && can(v, "payments.edit") && (
                        <div className="flex gap-1">
                          <form action={reviewPayment}><input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="return" value={ret} /><button className="btn-primary btn-sm">Confirm</button></form>
                          <form action={reviewPayment}><input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="decision" value="reject" /><input type="hidden" name="return" value={ret} /><button className="btn-ghost btn-sm">Reject</button></form>
                        </div>
                      )}</td>
                    </tr>
                  ))}
                  {o.payments.length === 0 && <tr><td colSpan={7} className="text-center text-sm text-slate-500">No payments yet.</td></tr>}
                </tbody>
              </table>
              {can(v, "payments.edit") && (
                <form action={recordPayment} className="grid gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-6">
                  <input type="hidden" name="orderId" value={o.id} /><input type="hidden" name="return" value={ret} />
                  <select name="type" className="input" aria-label="Type"><option value="RECEIPT">Receipt</option><option value="REFUND">Refund</option></select>
                  <input name="amount" required placeholder="Amount ₹" defaultValue={due > 0 ? rupees(due) : ""} className="input" aria-label="Amount" />
                  <select name="method" className="input" defaultValue={o.paymentMethod && PAYMENT_METHODS.some(([k]) => k === o.paymentMethod) ? o.paymentMethod : "UPI"} aria-label="Method">{PAYMENT_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input name="reference" placeholder="UTR / ref no." className="input" aria-label="Reference" />
                  <input name="receivedAt" type="datetime-local" defaultValue={toIstLocal(new Date())} className="input" aria-label="Received at" />
                  <button className="btn-primary btn-sm">Record</button>
                </form>
              )}
            </Section>
          )}

          <Section title="History">
            <ol className="space-y-2 text-sm">
              {o.statusLogs.map((l) => (
                <li key={l.id} className="flex gap-3"><span className="w-36 shrink-0 text-xs text-slate-500">{fmtDate(l.createdAt, true)}</span><span><Pill value={l.status} /> {l.note}{l.user && <span className="text-xs text-slate-500"> — {l.user.name}</span>}</span></li>
              ))}
            </ol>
          </Section>
        </div>

        <div className="space-y-5">
          {!isQuote && can(v, "orders.edit") && !["CANCELLED", "RETURNED"].includes(o.status) && (
            <Section title="Update status">
              <form action={updateOrderStatus} className="space-y-3">
                <input type="hidden" name="id" value={o.id} />
                <select name="status" className="input" defaultValue={nextStatuses[0] ?? ""} aria-label="New status">
                  {nextStatuses.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  <option value="CANCELLED">Cancelled</option>
                  {o.stockDeducted && <option value="RETURNED">Returned (restock)</option>}
                </select>
                <input name="note" placeholder="Note (courier, tracking no., reason…)" className="input" aria-label="Note" />
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notify" defaultChecked /> Notify customer on WhatsApp{cloud ? "" : " (opens WhatsApp)"}</label>
                {!o.invoiceNumber && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="invoice" defaultChecked /> Issue GST invoice when accepted / dispatched</label>}
                <button className="btn-primary w-full">Update</button>
              </form>
              {!o.invoiceNumber && !["DRAFT", "CANCELLED"].includes(o.status) && (
                <form action={generateInvoice} className="mt-2"><input type="hidden" name="id" value={o.id} /><button className="btn-ghost btn-sm w-full">Issue GST invoice now</button></form>
              )}
            </Section>
          )}

          {isQuote && can(v, "quotations.edit") && o.quoteStatus !== "CONVERTED" && (
            <Section title="Quotation">
              <p className="mb-3 text-sm text-slate-600">Valid until <b>{fmtDate(o.quoteValidUntil)}</b>. Adjust prices on the left, then send it to the buyer.</p>
              <div className="space-y-2">
                <form action={setQuoteStatus} className="space-y-2">
                  <input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="SENT" />
                  <input type="date" name="validUntil" defaultValue={toIstLocal(o.quoteValidUntil).slice(0, 10)} className="input" aria-label="Valid until" />
                  <button className="btn-primary w-full">Send quotation on WhatsApp</button>
                </form>
                <form action={convertQuote}><input type="hidden" name="id" value={o.id} /><button className="btn-ghost w-full">Accept & convert to order</button></form>
                <form action={setQuoteStatus}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="status" value="REJECTED" /><button className="btn-ghost w-full text-red-700">Mark rejected</button></form>
              </div>
            </Section>
          )}

          <Section title="Customer">
            <p className="text-sm"><b>{o.businessName || o.contactName}</b>{o.businessName && <><br />{o.contactName}</>}<br />{o.mobile}{o.email && <><br />{o.email}</>}{o.gstin && <><br />GSTIN {o.gstin}</>}</p>
            {o.customer && <Link href={`/admin/customers/${o.customer.id}`} className="mt-1 inline-block text-xs text-brand underline">Customer profile →</Link>}
            {o.addrLine1 && <p className="mt-2 text-sm text-slate-600">{[o.addrLine1, o.addrLine2, o.city, o.state, o.pincode].filter(Boolean).join(", ")}</p>}
            <p className="mt-2 text-xs text-slate-500">Tier: {o.priceTier.toLowerCase()} · Rep: {o.salesRep?.name ?? "—"}{o.catalogue && <> · via <Link className="underline" href={`/admin/catalogues/${o.catalogue.id}`}>{o.catalogue.name}</Link></>}{o.reseller && <> · reseller {o.reseller.name} ({o.reseller.resellerCode}, {o.reseller.resellerMargin}%)</>}</p>
            {o.notes && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">Buyer note: {o.notes}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {(["summary", "confirm", "status"] as const).filter((k) => !isQuote || k === "summary").map((k) => (
                <form key={k} action={sendOrderWhatsApp}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="kind" value={k} /><button className="btn-ghost btn-sm">WhatsApp {k === "summary" ? "summary" : k === "confirm" ? "confirmation" : "status"}</button></form>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-slate-500">{cloud ? "Messages are sent through the WhatsApp Cloud API." : "WhatsApp Cloud API not configured: buttons open WhatsApp with the message ready to send."}</p>
          </Section>

          {editPerm && (
            <Section title="Edit details">
              <form action={saveOrderDetails} className="space-y-2 text-sm">
                <input type="hidden" name="id" value={o.id} />
                <input name="contactName" defaultValue={o.contactName} className="input" aria-label="Contact name" />
                <input name="businessName" defaultValue={o.businessName ?? ""} placeholder="Business name" className="input" aria-label="Business name" />
                <input name="mobile" defaultValue={o.mobile} className="input" aria-label="Mobile" />
                <input name="email" defaultValue={o.email ?? ""} placeholder="Email" className="input" aria-label="Email" />
                <input name="gstin" defaultValue={o.gstin ?? ""} placeholder="GSTIN" className="input" aria-label="GSTIN" />
                <input name="addrLine1" defaultValue={o.addrLine1 ?? ""} placeholder="Address line 1" className="input" aria-label="Address line 1" />
                <input name="addrLine2" defaultValue={o.addrLine2 ?? ""} placeholder="Address line 2" className="input" aria-label="Address line 2" />
                <div className="grid grid-cols-3 gap-2">
                  <input name="city" defaultValue={o.city ?? ""} placeholder="City" className="input" aria-label="City" />
                  <input name="state" defaultValue={o.state ?? ""} placeholder="State" className="input" aria-label="State" />
                  <input name="pincode" defaultValue={o.pincode ?? ""} placeholder="PIN" className="input" aria-label="PIN code" />
                </div>
                <select name="paymentMethod" defaultValue={o.paymentMethod ?? ""} className="input" aria-label="Payment method"><option value="">Payment method…</option>{[...PAYMENT_METHODS, ["CREDIT", "Credit (pay later)"] as [string, string]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                {can(v, "customers.all") && <select name="salesRepId" defaultValue={o.salesRepId ?? ""} className="input" aria-label="Sales rep"><option value="">No sales rep</option>{reps.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
                <textarea name="adminNotes" defaultValue={o.adminNotes ?? ""} placeholder="Internal notes (not shown to the buyer)" className="input min-h-20" aria-label="Internal notes" />
                <button className="btn-ghost btn-sm">Save details</button>
              </form>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
