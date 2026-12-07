import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate, toIstLocal } from "@/lib/utils";
import { Empty, Flash, PageHead, Pager, Pill, Section, Stat, qs } from "@/components/admin-ui";
import { recordPayment, reviewPayment, toggleReconciled } from "./actions";
import { PAYMENT_METHODS } from "./methods";
import { outstandingByCustomer } from "@/lib/reports";

type SP = { tab?: string; status?: string; method?: string; rec?: string; customer?: string; q?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("payments.view");
  const sp = await searchParams;
  const tab = sp.tab === "outstanding" ? "outstanding" : "payments";
  const editable = can(v, "payments.edit");
  const [pending, unrec, monthIn, customers] = await Promise.all([
    prisma.payment.count({ where: { status: "PENDING" } }),
    prisma.payment.count({ where: { status: "CONFIRMED", reconciled: false, type: "RECEIPT" } }),
    prisma.payment.aggregate({ where: { status: "CONFIRMED", type: "RECEIPT", receivedAt: { gte: new Date(Date.now() - 30 * 86400000) } }, _sum: { amount: true } }),
    editable ? prisma.customer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true, mobile: true }, take: 2000 }) : [],
  ]);
  const ret = qs("/admin/payments", { tab: sp.tab, status: sp.status, rec: sp.rec, q: sp.q });

  return (
    <div>
      <PageHead title="Payments" sub="Receipts, refunds, buyer-submitted UPI references and customer outstanding." actions={can(v, "reports.view") && <a className="btn-ghost btn-sm" href="/admin/reports/export?report=outstanding&format=xlsx">Outstanding (Excel)</a>} />
      <Flash sp={sp} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Stat label="Awaiting confirmation" value={pending} tone={pending ? "warn" : "ok"} href="/admin/payments?status=PENDING" />
        <Stat label="Not reconciled" value={unrec} href="/admin/payments?rec=no" hint="Match against bank statement" />
        <Stat label="Received (30 days)" value={inr(monthIn._sum.amount ?? 0)} />
      </div>
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {[["payments", "Payments"], ["outstanding", "Outstanding by customer"]].map(([k, l]) => (
          <Link key={k} href={`/admin/payments?tab=${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500"}`}>{l}</Link>
        ))}
      </div>
      {tab === "payments" ? (
        <div className="grid gap-5 xl:grid-cols-3">
          <div className="xl:col-span-2"><PaymentList sp={sp} editable={editable} ret={ret} /></div>
          {editable && (
            <Section title="Record payment">
              <form action={recordPayment} id="record" className="space-y-3">
                <input type="hidden" name="return" value={ret} />
                <div><label className="label" htmlFor="ty">Type</label><select id="ty" name="type" className="input"><option value="RECEIPT">Receipt</option><option value="REFUND">Refund</option></select></div>
                <div><label className="label" htmlFor="on">Order / invoice number</label><input id="on" name="orderNumber" className="input font-mono" placeholder="SM-2612-0001 (optional)" /></div>
                <div><label className="label" htmlFor="cu">…or on account for customer</label>
                  <select id="cu" name="customerId" className="input" defaultValue={sp.customer ?? ""}><option value="">—</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.businessName || c.name} · {c.mobile}</option>)}</select></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><label className="label" htmlFor="am">Amount ₹</label><input id="am" name="amount" required className="input" /></div>
                  <div><label className="label" htmlFor="me">Method</label><select id="me" name="method" className="input">{PAYMENT_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
                </div>
                <div><label className="label" htmlFor="rf">Reference (UTR / cheque no.)</label><input id="rf" name="reference" className="input" /></div>
                <div><label className="label" htmlFor="ra">Received at</label><input id="ra" name="receivedAt" type="datetime-local" defaultValue={toIstLocal(new Date())} className="input" /></div>
                <div><label className="label" htmlFor="nt">Notes</label><input id="nt" name="notes" className="input" /></div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="reconciled" /> Already reconciled with bank statement</label>
                <button className="btn-primary w-full">Record</button>
              </form>
            </Section>
          )}
        </div>
      ) : <Outstanding />}
    </div>
  );
}

async function PaymentList({ sp, editable, ret }: { sp: SP; editable: boolean; ret: string }) {
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.PaymentWhereInput = {};
  if (sp.status) where.status = sp.status;
  if (sp.method) where.method = sp.method;
  if (sp.rec === "no") { where.reconciled = false; where.status = "CONFIRMED"; where.type = "RECEIPT"; }
  if (sp.customer) where.customerId = sp.customer;
  if (sp.q) where.OR = [{ reference: { contains: sp.q, mode: "insensitive" } }, { order: { number: { contains: sp.q, mode: "insensitive" } } }, { customer: { name: { contains: sp.q, mode: "insensitive" } } }];
  const per = 50;
  const [total, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({ where, orderBy: { receivedAt: "desc" }, skip: (page - 1) * per, take: per, include: { order: { select: { id: true, number: true } }, customer: { select: { id: true, name: true, businessName: true } } } }),
  ]);
  return (
    <>
      <form className="mb-3 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Reference, order, customer" className="input max-w-xs" />
        <select name="status" defaultValue={sp.status} className="input w-auto"><option value="">Any status</option><option>PENDING</option><option>CONFIRMED</option><option>FAILED</option></select>
        <select name="method" defaultValue={sp.method} className="input w-auto"><option value="">Any method</option>{PAYMENT_METHODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Date</th><th>Customer / order</th><th>Method</th><th>Reference</th><th className="text-right">Amount</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td className="whitespace-nowrap text-xs">{fmtDate(p.receivedAt, true)}</td>
                <td className="text-sm">{p.customer ? <Link className="hover:text-brand" href={`/admin/customers/${p.customer.id}?tab=ledger`}>{p.customer.businessName || p.customer.name}</Link> : "—"}{p.order && <Link className="block font-mono text-xs text-slate-500 hover:text-brand" href={`/admin/orders/${p.order.id}`}>{p.order.number}</Link>}</td>
                <td className="text-xs">{p.type === "REFUND" ? "Refund · " : ""}{p.method.replace("_", " ").toLowerCase()}</td>
                <td className="font-mono text-xs">{p.reference}{p.notes && <span className="block font-sans text-slate-500">{p.notes}</span>}</td>
                <td className={`text-right font-semibold ${p.type === "REFUND" ? "text-red-700" : ""}`}>{p.type === "REFUND" ? "−" : ""}{inr(p.amount)}</td>
                <td><Pill value={p.status} />{p.status === "CONFIRMED" && <span className={`block text-[11px] ${p.reconciled ? "text-emerald-700" : "text-slate-500"}`}>{p.reconciled ? "reconciled" : "unreconciled"}</span>}</td>
                <td>{editable && (p.status === "PENDING" ? (
                  <div className="flex gap-1">
                    <form action={reviewPayment}><input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="return" value={ret} /><button className="btn-primary btn-sm">Confirm</button></form>
                    <form action={reviewPayment}><input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="decision" value="reject" /><input type="hidden" name="return" value={ret} /><button className="btn-ghost btn-sm">Reject</button></form>
                  </div>
                ) : p.status === "CONFIRMED" && (
                  <form action={toggleReconciled}><input type="hidden" name="paymentId" value={p.id} /><input type="hidden" name="return" value={ret} /><button className="text-xs text-brand underline">{p.reconciled ? "Unreconcile" : "Reconcile"}</button></form>
                ))}</td>
              </tr>
            ))}
            {rows.length === 0 && <Empty cols={7}>No payments.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/payments", { ...sp, ok: undefined, err: undefined, page: p })} />
      </div>
    </>
  );
}

async function Outstanding() {
  const rows = await outstandingByCustomer();
  const total = rows.reduce((s, r) => s + Number(r.outstanding), 0);
  const now = Date.now();
  return (
    <div className="card overflow-x-auto">
      <p className="p-3 text-sm">Total outstanding: <b>{inr(total)}</b></p>
      <table className="tbl">
        <thead><tr><th>Customer</th><th className="text-right">Billed</th><th className="text-right">Paid</th><th className="text-right">Outstanding</th><th className="text-right">Credit limit</th><th>Oldest bill</th><th></th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const out = Number(r.outstanding);
            const days = r.oldest ? Math.floor((now - new Date(r.oldest).getTime()) / 86400000) : 0;
            return (
              <tr key={r.id}>
                <td><Link className="font-semibold hover:text-brand" href={`/admin/customers/${r.id}?tab=ledger`}>{r.businessName || r.name}</Link><span className="block text-xs text-slate-500">{r.mobile}</span></td>
                <td className="text-right">{inr(Number(r.billed))}</td><td className="text-right">{inr(Number(r.paid))}</td>
                <td className={`text-right font-bold ${out > 0 ? "text-amber-700" : "text-emerald-700"}`}>{inr(out)}</td>
                <td className={`text-right ${r.creditLimit && out > r.creditLimit ? "font-bold text-red-600" : ""}`}>{r.creditLimit ? inr(r.creditLimit) : "—"}</td>
                <td className="text-xs">{r.oldest ? `${fmtDate(r.oldest)} (${days} days)` : ""}</td>
                <td><Link className="text-xs text-brand underline" href={`/admin/payments?customer=${r.id}#record`}>Record payment</Link></td>
              </tr>
            );
          })}
          {rows.length === 0 && <Empty cols={7}>No outstanding balances.</Empty>}
        </tbody>
      </table>
    </div>
  );
}
