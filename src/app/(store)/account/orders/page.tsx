import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { STATUS_LABEL } from "@/lib/orders";
import { orderToken } from "@/lib/order-access";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { respondToQuote } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { customer } = await requireCustomer();
  const { tab = "orders" } = await searchParams;
  const where = tab === "quotes" ? { kind: "QUOTATION" as const } : tab === "drafts" ? { kind: "ORDER" as const, status: "DRAFT" as const } : { kind: "ORDER" as const, status: { not: "DRAFT" as const } };
  const orders = await prisma.order.findMany({ where: { customerId: customer.id, ...where }, orderBy: { createdAt: "desc" }, take: 200 });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Orders & quotations</h1>
      <div className="flex gap-2">
        {[["orders", "Orders"], ["quotes", "Quotations"], ["drafts", "Drafts"]].map(([k, l]) => <Link key={k} href={`?tab=${k}`} className={`chip ${tab === k ? "chip-on" : ""}`}>{l}</Link>)}
      </div>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Number</th><th>Date</th><th>Status</th><th>Payment</th><th className="text-right">Qty</th><th className="text-right">Total</th><th></th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/order/${o.number}`} className="font-semibold text-brand">{o.number}</Link>{o.invoiceNumber && <p className="text-xs text-slate-500">Invoice {o.invoiceNumber}</p>}</td>
                <td>{fmtDate(o.createdAt)}</td>
                <td>{o.kind === "QUOTATION" ? o.quoteStatus?.toLowerCase() : STATUS_LABEL[o.status]}</td>
                <td>{o.kind === "ORDER" ? o.paymentStatus.toLowerCase() : "—"}</td>
                <td className="text-right">{o.totalQty}</td>
                <td className="text-right font-semibold">{inr(o.grandTotal)}</td>
                <td className="whitespace-nowrap text-right">
                  {o.kind === "QUOTATION" && o.quoteStatus === "SENT" && (
                    <form action={respondToQuote} className="inline-flex gap-1">
                      <input type="hidden" name="id" value={o.id} />
                      <button name="do" value="accept" className="btn-primary btn-sm">Accept</button>
                      <button name="do" value="reject" className="btn-ghost btn-sm">Decline</button>
                    </form>
                  )}
                  {o.invoiceNumber && <a className="btn-ghost btn-sm" href={`/api/orders/${o.number}/document?type=invoice&t=${orderToken(o.number)}`}>Invoice</a>}
                </td>
              </tr>
            ))}
            {orders.length === 0 && <tr><td colSpan={7} className="p-6 text-center text-slate-500">Nothing here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
