import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { customerLedger, STATUS_LABEL } from "@/lib/orders";
import { TIER_LABEL } from "@/lib/pricing";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { Notice } from "@/components/store-ui";

export default async function Page({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const { customer } = await requireCustomer();
  const { welcome } = await searchParams;
  const [orders, counts, ledger] = await Promise.all([
    prisma.order.findMany({ where: { customerId: customer.id }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.order.groupBy({ by: ["kind"], where: { customerId: customer.id, status: { not: "DRAFT" } }, _count: true }),
    customerLedger(customer.id),
  ]);
  const statusBox = {
    PENDING: <Notice kind="warn">Your account is <b>awaiting approval</b>. You can browse and request quotations now; wholesale prices unlock once approved.</Notice>,
    APPROVED: <Notice kind="ok">Your account is approved · price tier: <b>{TIER_LABEL[customer.priceTier]}</b></Notice>,
    REJECTED: <Notice kind="error">Your account application was not approved. Please contact us for details.</Notice>,
    SUSPENDED: <Notice kind="error">Your account is suspended. Please contact us.</Notice>,
  }[customer.status];
  return (
    <div className="space-y-6">
      {welcome && <Notice kind="ok">Welcome to Sova Mart, {customer.name}! Your account has been created.</Notice>}
      <div>
        <h1 className="text-2xl font-extrabold">Hello, {customer.name.split(" ")[0]}</h1>
        <p className="text-sm text-slate-500">{customer.businessName} · {customer.mobile} · {customer.type.toLowerCase()}</p>
      </div>
      {statusBox}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-slate-500">Orders</p><p className="text-2xl font-bold">{counts.find((c) => c.kind === "ORDER")?._count ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Quotations</p><p className="text-2xl font-bold">{counts.find((c) => c.kind === "QUOTATION")?._count ?? 0}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Outstanding balance</p><p className="text-2xl font-bold">{inr(Math.max(0, ledger.outstanding))}</p>{customer.creditEnabled && <p className="text-xs text-slate-500">Credit limit {inr(customer.creditLimit)}</p>}</div>
      </div>
      <div className="card">
        <div className="flex items-center justify-between p-4"><h2 className="font-bold">Recent orders</h2><Link href="/account/orders" className="text-sm text-brand">View all →</Link></div>
        <table className="tbl">
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/order/${o.number}`} className="font-semibold text-brand">{o.number}</Link><p className="text-xs text-slate-500">{fmtDate(o.createdAt)}</p></td>
                <td>{o.kind === "QUOTATION" ? `Quote · ${o.quoteStatus?.toLowerCase()}` : STATUS_LABEL[o.status]}</td>
                <td className="text-right font-semibold">{inr(o.grandTotal)}</td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td className="p-6 text-center text-slate-500">No orders yet. <Link href="/catalogues" className="text-brand underline">Start browsing</Link></td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
