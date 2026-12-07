import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate, siteUrl } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";

export default async function Page() {
  const { customer: c, user } = await requireCustomer();
  if (c.type !== "RESELLER" && user.role !== "RESELLER") redirect("/account");
  if (c.status !== "APPROVED" || !c.resellerCode) return <p className="card p-6 text-slate-600">Your reseller account is being set up. Our team will assign your catalogues and referral code after approval.</p>;
  const [catalogues, orders] = await Promise.all([
    prisma.catalogue.findMany({ where: { isActive: true, OR: [{ forCustomerId: c.id }, { access: { some: { mode: "ALLOW", customerId: c.id } } }, ...(c.restrictToCatalogues ? [] : [{ visibility: "PUBLIC" as const, type: { notIn: ["PRIVATE" as const, "CUSTOMER_SPECIFIC" as const] } }])] } }),
    prisma.order.findMany({ where: { resellerId: c.id }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  const sales = orders.filter((o) => !["DRAFT", "CANCELLED", "RETURNED"].includes(o.status)).reduce((s, o) => s + o.grandTotal, 0);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Reseller tools</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs text-slate-500">Your referral code</p><p className="text-2xl font-bold">{c.resellerCode}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Orders via your links</p><p className="text-2xl font-bold">{orders.length}</p></div>
        <div className="card p-4"><p className="text-xs text-slate-500">Sales via your links</p><p className="text-2xl font-bold">{inr(sales)}</p>{c.resellerMargin > 0 && <p className="text-xs text-slate-500">Margin {c.resellerMargin}% ≈ {inr(Math.round((sales * c.resellerMargin) / 100))}</p>}</div>
      </div>
      <div className="card p-5">
        <h2 className="mb-3 font-bold">Share catalogues with your customers</h2>
        <p className="mb-3 text-sm text-slate-600">Orders placed through these links are credited to you.</p>
        <ul className="divide-y divide-slate-100">
          {catalogues.map((cat) => {
            const link = siteUrl(`/r/${c.resellerCode}?to=/c/${cat.slug}`);
            return (
              <li key={cat.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><p className="font-semibold">{cat.name}</p><p className="break-all text-xs text-slate-500">{link}</p></div>
                <a className="btn-wa btn-sm" target="_blank" rel="noopener noreferrer" href={waLink("", `Browse the *${cat.name}* catalogue: ${link}`)}>Share on WhatsApp</a>
              </li>
            );
          })}
          {catalogues.length === 0 && <li className="py-3 text-sm text-slate-500">No catalogues assigned yet.</li>}
        </ul>
      </div>
      <div className="card overflow-x-auto">
        <h2 className="p-4 font-bold">Orders from your customers</h2>
        <table className="tbl"><tbody>
          {orders.map((o) => <tr key={o.id}><td>{o.number}</td><td>{o.contactName}</td><td>{fmtDate(o.createdAt)}</td><td>{o.status.toLowerCase()}</td><td className="text-right">{inr(o.grandTotal)}</td></tr>)}
          {orders.length === 0 && <tr><td className="p-6 text-center text-slate-500">No orders yet.</td></tr>}
        </tbody></table>
      </div>
    </div>
  );
}
