import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { customerLedger, STATUS_LABEL } from "@/lib/orders";
import { TIER_LABEL } from "@/lib/pricing";
import { waLink } from "@/lib/whatsapp";
import { Empty, Flash, PageHead, Pill, Section, Stat } from "@/components/admin-ui";
import { CustomerForm } from "../form";
import { customerScope } from "../scope";
import { addFollowUp, completeFollowUp, deleteCustomer, removeCustomerPrice, saveCustomerPrice, setCustomerStatus } from "../actions";

type SP = { tab?: string; ok?: string; err?: string };
const TABS: [string, string][] = [["overview", "Overview"], ["profile", "Profile"], ["orders", "Orders"], ["ledger", "Ledger"], ["pricing", "Special prices"], ["activity", "Activity"], ["followups", "Follow-ups"]];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const v = await requireStaff("customers.view");
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "overview";
  const c = await prisma.customer.findFirst({
    where: { id, ...customerScope(v) },
    include: { group: true, assignedRep: { select: { name: true } }, user: { select: { lastLoginAt: true, isActive: true } }, addresses: true, _count: { select: { orders: true, events: true, wishlist: true } } },
  });
  if (!c) notFound();
  const [stats, ledger, openFollowUps] = await Promise.all([
    prisma.order.aggregate({ where: { customerId: c.id, kind: "ORDER", status: { notIn: ["DRAFT", "CANCELLED"] } }, _sum: { grandTotal: true }, _count: true, _max: { placedAt: true } }),
    can(v, "payments.view") ? customerLedger(c.id) : null,
    prisma.followUp.count({ where: { customerId: c.id, status: "OPEN" } }),
  ]);
  const approve = can(v, "customers.approve");

  return (
    <div>
      <PageHead
        title={c.businessName || c.name}
        sub={<>{c.businessName ? `${c.name} · ` : ""}{c.mobile} · {c.type.toLowerCase()} · <b>{TIER_LABEL[c.priceTier]}</b> pricing{c.group ? ` · ${c.group.name}` : ""} · <Pill value={c.status} /></>}
        actions={<>
          <a className="btn-ghost btn-sm" target="_blank" rel="noopener" href={waLink(c.whatsapp || c.mobile, `Hello ${c.name},`)}>WhatsApp</a>
          <a className="btn-ghost btn-sm" href={`tel:+91${c.mobile}`}>Call</a>
          {can(v, "orders.edit") && <Link className="btn-primary btn-sm" href={`/admin/orders/new?customer=${c.id}`}>+ Order for customer</Link>}
        </>}
      />
      <Flash sp={sp} />

      {approve && (
        <div className="card mb-4 flex flex-wrap items-center gap-2 p-3 text-sm">
          <span className="font-semibold">Account status:</span>
          {c.status !== "APPROVED" && (
            <form action={setCustomerStatus} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="id" value={c.id} /><input type="hidden" name="status" value="APPROVED" />
              <select name="priceTier" defaultValue={c.priceTier === "RETAIL" && c.type !== "RETAILER" && c.type !== "INDIVIDUAL" ? ({ WHOLESALER: "WHOLESALE", DISTRIBUTOR: "DISTRIBUTOR", DEALER: "DEALER", RESELLER: "RESELLER" } as Record<string, string>)[c.type] : c.priceTier} className="input w-auto" aria-label="Approve with tier">
                {Object.entries(TIER_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="notify" defaultChecked /> Notify on WhatsApp</label>
              <button className="btn-primary btn-sm">Approve</button>
            </form>
          )}
          {c.status === "PENDING" && <StatusBtn id={c.id} status="REJECTED" label="Reject" />}
          {c.status === "APPROVED" && <StatusBtn id={c.id} status="SUSPENDED" label="Suspend" />}
          {(c.status === "REJECTED" || c.status === "SUSPENDED") && <StatusBtn id={c.id} status="PENDING" label="Move back to pending" />}
          <span className="ml-auto text-xs text-slate-500">{c.userId ? `Has login · last seen ${c.user?.lastLoginAt ? fmtDate(c.user.lastLoginAt, true) : "never"}` : "No login yet (lead)"}</span>
        </div>
      )}

      <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin/customers/${c.id}?tab=${k}`} className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {l}{k === "followups" && openFollowUps ? ` (${openFollowUps})` : ""}
          </Link>
        ))}
      </div>

      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Orders" value={stats._count} hint={stats._max.placedAt ? `Last ${fmtDate(stats._max.placedAt)}` : "No orders yet"} />
            <Stat label="Lifetime value" value={inr(stats._sum.grandTotal ?? 0)} />
            {ledger && <Stat label="Outstanding" value={inr(ledger.outstanding)} tone={ledger.outstanding > 0 ? "warn" : "ok"} hint={c.creditEnabled ? `Credit limit ${inr(c.creditLimit)}` : "No credit"} />}
            <Stat label="Tracked events" value={c._count.events} hint={c.analyticsConsent ? "Consented" : "No analytics consent"} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Details">
              <dl className="grid grid-cols-3 gap-y-2 text-sm">
                <dt className="text-slate-500">GSTIN</dt><dd className="col-span-2">{c.gstin || "—"}</dd>
                <dt className="text-slate-500">Email</dt><dd className="col-span-2">{c.email || "—"}</dd>
                <dt className="text-slate-500">Location</dt><dd className="col-span-2">{[c.city, c.state, c.pincode].filter(Boolean).join(", ") || "—"}</dd>
                <dt className="text-slate-500">Sales rep</dt><dd className="col-span-2">{c.assignedRep?.name || "—"}</dd>
                <dt className="text-slate-500">Reseller</dt><dd className="col-span-2">{c.resellerCode ? `${c.resellerCode} · ${c.resellerMargin}% margin${c.restrictToCatalogues ? " · restricted to assigned catalogues" : ""}` : "—"}</dd>
                <dt className="text-slate-500">Joined</dt><dd className="col-span-2">{fmtDate(c.createdAt)}{c.approvedAt ? ` · approved ${fmtDate(c.approvedAt)}` : ""}</dd>
              </dl>
              {c.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{c.notes}</p>}
            </Section>
            <Section title="Addresses">
              {c.addresses.length ? c.addresses.map((a) => (
                <p key={a.id} className="mb-2 text-sm"><b>{a.label}{a.isDefault ? " (default)" : ""}</b><br />{a.name}, {a.phone}<br />{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.pincode}</p>
              )) : <p className="text-sm text-slate-500">No saved addresses.</p>}
            </Section>
          </div>
        </div>
      )}

      {tab === "profile" && (
        <>
          {can(v, "customers.edit") ? <CustomerForm v={v} c={c} /> : <p className="text-sm text-slate-500">You can’t edit customers.</p>}
          {approve && <form action={deleteCustomer} className="mt-6"><input type="hidden" name="id" value={c.id} /><button className="text-sm font-semibold text-red-600 hover:underline">Delete customer</button><span className="ml-2 text-xs text-slate-500">Only possible when there are no orders.</span></form>}
        </>
      )}

      {tab === "orders" && <OrdersTab customerId={c.id} />}

      {tab === "ledger" && (ledger ? (
        <div className="card overflow-x-auto">
          <div className="flex items-center justify-between p-3"><h2 className="font-bold">Account ledger</h2><span className="text-sm">Outstanding: <b>{inr(ledger.outstanding)}</b></span></div>
          <table className="tbl">
            <thead><tr><th>Date</th><th>Entry</th><th>Reference</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
            <tbody>
              {ledger.entries.map((e, i) => (
                <tr key={i}><td>{fmtDate(e.date)}</td><td>{e.kind.toLowerCase()}{e.note ? ` · ${e.note}` : ""}</td><td className="font-mono text-xs">{e.ref}</td><td className="text-right">{e.debit ? inr(e.debit) : ""}</td><td className="text-right">{e.credit ? inr(e.credit) : ""}</td><td className="text-right font-semibold">{inr(e.balance)}</td></tr>
              ))}
              {ledger.entries.length === 0 && <Empty cols={6}>No billable orders or payments yet.</Empty>}
            </tbody>
          </table>
          {can(v, "payments.edit") && <p className="p-3 text-sm"><Link href={`/admin/payments?customer=${c.id}#record`} className="text-brand underline">Record a payment →</Link></p>}
        </div>
      ) : <p className="text-sm text-slate-500">You don’t have access to payments.</p>)}

      {tab === "pricing" && <PricingTab customerId={c.id} canEdit={can(v, "pricing.edit")} />}
      {tab === "activity" && <ActivityTab customerId={c.id} consent={c.analyticsConsent} />}
      {tab === "followups" && <FollowUpsTab customerId={c.id} />}
    </div>
  );
}

function StatusBtn({ id, status, label }: { id: string; status: string; label: string }) {
  return <form action={setCustomerStatus}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><button className={`btn-ghost btn-sm ${status === "PENDING" ? "" : "text-red-700"}`}>{label}</button></form>;
}

async function OrdersTab({ customerId }: { customerId: string }) {
  const orders = await prisma.order.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <div className="card overflow-x-auto">
      <table className="tbl">
        <thead><tr><th>Number</th><th>Date</th><th>Kind</th><th className="text-right">Qty</th><th className="text-right">Total</th><th>Status</th><th>Payment</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td><Link className="font-mono font-semibold hover:text-brand" href={o.kind === "QUOTATION" ? `/admin/quotations/${o.id}` : `/admin/orders/${o.id}`}>{o.number}</Link></td>
              <td>{fmtDate(o.createdAt)}</td><td className="text-xs">{o.kind.toLowerCase()}</td><td className="text-right">{o.totalQty}</td><td className="text-right">{inr(o.grandTotal)}</td>
              <td><Pill value={o.kind === "QUOTATION" ? o.quoteStatus ?? "REQUESTED" : o.status} />{o.kind === "ORDER" && <span className="sr-only">{STATUS_LABEL[o.status]}</span>}</td>
              <td><Pill value={o.paymentStatus} /></td>
            </tr>
          ))}
          {orders.length === 0 && <Empty cols={7}>No orders yet.</Empty>}
        </tbody>
      </table>
    </div>
  );
}

async function PricingTab({ customerId, canEdit }: { customerId: string; canEdit: boolean }) {
  const prices = await prisma.customerPrice.findMany({ where: { customerId }, include: { product: { select: { id: true, name: true, sku: true, wholesalePrice: true, retailPrice: true } } } });
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="card overflow-x-auto lg:col-span-2">
        <table className="tbl">
          <thead><tr><th>Product</th><th className="text-right">Retail</th><th className="text-right">Wholesale</th><th className="text-right">Special price</th><th></th></tr></thead>
          <tbody>
            {prices.map((p) => (
              <tr key={p.productId}>
                <td>{p.product.name}<span className="block font-mono text-xs text-slate-500">{p.product.sku}</span></td>
                <td className="text-right">{inr(p.product.retailPrice)}</td><td className="text-right">{inr(p.product.wholesalePrice)}</td>
                <td className="text-right font-bold">{inr(p.price)}</td>
                <td>{canEdit && <form action={removeCustomerPrice}><input type="hidden" name="id" value={customerId} /><input type="hidden" name="productId" value={p.productId} /><button className="text-xs text-red-600 hover:underline">Remove</button></form>}</td>
              </tr>
            ))}
            {prices.length === 0 && <Empty cols={5}>No customer-specific prices. The customer’s tier, group and slab prices apply.</Empty>}
          </tbody>
        </table>
      </div>
      {canEdit && (
        <Section title="Set special price">
          <form action={saveCustomerPrice} className="space-y-3">
            <input type="hidden" name="id" value={customerId} />
            <div><label className="label" htmlFor="sku">Product SKU</label><input id="sku" name="sku" required className="input font-mono" /></div>
            <div><label className="label" htmlFor="pr">Price per unit (₹, excl. GST)</label><input id="pr" name="price" required className="input" /></div>
            <button className="btn-primary btn-sm">Save price</button>
            <p className="text-xs text-slate-500">A customer price overrides tier and group prices. Quantity slabs still apply when they are lower.</p>
          </form>
        </Section>
      )}
    </div>
  );
}

async function ActivityTab({ customerId, consent }: { customerId: string; consent: boolean }) {
  const [events, top] = await Promise.all([
    prisma.activityEvent.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 100, include: { product: { select: { name: true } }, catalogue: { select: { name: true } } } }),
    prisma.activityEvent.groupBy({ by: ["productId"], where: { customerId, productId: { not: null }, type: { in: ["PRODUCT_VIEW", "PRODUCT_CLICK", "ADD_TO_CART"] } }, _count: true, orderBy: { _count: { productId: "desc" } }, take: 10 }),
  ]);
  const names = new Map((await prisma.product.findMany({ where: { id: { in: top.map((t) => t.productId!) } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="card overflow-x-auto lg:col-span-2">
        {!consent && <p className="border-b border-slate-100 p-3 text-xs text-slate-500">This customer has not opted in to analytics on their account; only events recorded while they accepted the cookie banner appear.</p>}
        <table className="tbl">
          <thead><tr><th>When</th><th>Event</th><th>Detail</th></tr></thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}><td className="whitespace-nowrap text-xs">{fmtDate(e.createdAt, true)}</td><td><Pill value={e.type} tone="blue" /></td><td className="text-sm">{e.product?.name || e.catalogue?.name || ""}{e.durationSec ? ` · ${e.durationSec}s` : ""}{e.meta && typeof e.meta === "object" && "q" in e.meta ? ` “${String((e.meta as { q: unknown }).q)}”` : ""}</td></tr>
            ))}
            {events.length === 0 && <Empty cols={3}>No activity recorded.</Empty>}
          </tbody>
        </table>
      </div>
      <Section title="Most interested in">
        <ol className="list-decimal space-y-1 pl-5 text-sm">{top.map((t) => <li key={t.productId}>{names.get(t.productId!)} <span className="text-slate-500">({t._count})</span></li>)}</ol>
        {top.length === 0 && <p className="text-sm text-slate-500">No product interest yet.</p>}
      </Section>
    </div>
  );
}

async function FollowUpsTab({ customerId }: { customerId: string }) {
  const [items, staff] = await Promise.all([
    prisma.followUp.findMany({ where: { customerId }, orderBy: [{ status: "desc" }, { dueAt: "asc" }], include: { assignedTo: { select: { name: true } } } }),
    prisma.user.findMany({ where: { role: { notIn: ["CUSTOMER", "RESELLER"] }, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const now = new Date();
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="card lg:col-span-2">
        <ul className="divide-y divide-slate-100">
          {items.map((f) => (
            <li key={f.id} className="flex items-start gap-3 p-3 text-sm">
              <form action={completeFollowUp}><input type="hidden" name="followUpId" value={f.id} /><button className={`mt-0.5 h-5 w-5 rounded border ${f.status === "DONE" ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300"}`} aria-label={f.status === "DONE" ? "Reopen" : "Mark done"}>{f.status === "DONE" ? "✓" : ""}</button></form>
              <div className="flex-1">
                <p className={f.status === "DONE" ? "text-slate-400 line-through" : ""}>{f.note}</p>
                <p className={`text-xs ${f.status === "OPEN" && f.dueAt < now ? "font-semibold text-red-600" : "text-slate-500"}`}>Due {fmtDate(f.dueAt, true)}{f.assignedTo ? ` · ${f.assignedTo.name}` : ""}</p>
              </div>
            </li>
          ))}
          {items.length === 0 && <li className="p-6 text-center text-sm text-slate-500">No follow-ups.</li>}
        </ul>
      </div>
      <Section title="Schedule follow-up">
        <form action={addFollowUp} className="space-y-3">
          <input type="hidden" name="id" value={customerId} />
          <div><label className="label" htmlFor="fn">Note</label><textarea id="fn" name="note" required className="input min-h-20" placeholder="Call about Diwali stock…" /></div>
          <div><label className="label" htmlFor="fd">Due</label><input id="fd" type="datetime-local" name="dueAt" required className="input" /></div>
          <div><label className="label" htmlFor="fa">Assign to</label><select id="fa" name="assignedToId" className="input"><option value="">Me</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <button className="btn-primary btn-sm">Add</button>
        </form>
      </Section>
    </div>
  );
}
