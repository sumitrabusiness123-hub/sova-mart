import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { customerLedger } from "@/lib/orders";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";

export default async function Page() {
  const { customer } = await requireCustomer();
  const [ledger, payments] = await Promise.all([
    customerLedger(customer.id),
    prisma.payment.findMany({ where: { customerId: customer.id }, include: { order: { select: { number: true } } }, orderBy: { receivedAt: "desc" } }),
  ]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Payments & ledger</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-slate-500">Outstanding</p><p className="text-2xl font-bold">{inr(Math.max(0, ledger.outstanding))}</p></div>
        {ledger.outstanding < 0 && <div className="card p-4"><p className="text-xs text-slate-500">Advance / credit with us</p><p className="text-2xl font-bold text-emerald-700">{inr(-ledger.outstanding)}</p></div>}
        {customer.creditEnabled && <div className="card p-4"><p className="text-xs text-slate-500">Credit limit</p><p className="text-2xl font-bold">{inr(customer.creditLimit)}</p></div>}
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-bold">Account statement</h2>
        <table className="tbl">
          <thead><tr><th>Date</th><th>Particulars</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
          <tbody>
            {ledger.entries.map((e, i) => (
              <tr key={i}><td>{fmtDate(e.date)}</td><td>{e.kind === "ORDER" ? "Order" : e.kind === "REFUND" ? "Refund" : "Payment"} {e.ref}{e.note ? ` · ${e.note}` : ""}</td>
                <td className="text-right">{e.debit ? inr(e.debit) : ""}</td><td className="text-right">{e.credit ? inr(e.credit) : ""}</td><td className="text-right font-semibold">{inr(e.balance)}</td></tr>
            ))}
            {ledger.entries.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No transactions yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-bold">Payment history</h2>
        <table className="tbl">
          <thead><tr><th>Date</th><th>Order</th><th>Method</th><th>Reference</th><th>Status</th><th className="text-right">Amount</th></tr></thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}><td>{fmtDate(p.receivedAt)}</td><td>{p.order?.number ?? "—"}</td><td>{p.method.replace("_", " ")}{p.type === "REFUND" ? " (refund)" : ""}</td><td>{p.reference}</td><td>{p.status.toLowerCase()}</td><td className="text-right">{inr(p.amount)}</td></tr>
            ))}
            {payments.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No payments recorded.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
