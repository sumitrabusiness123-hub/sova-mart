import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { Empty, Flash, PageHead, Pager, Pill, qs } from "@/components/admin-ui";

type SP = { q?: string; status?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("quotations.edit");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.OrderWhereInput = { kind: "QUOTATION" };
  if (!can(v, "customers.all")) where.OR = [{ salesRepId: v.user.id }, { customer: { assignedRepId: v.user.id } }];
  if (sp.q) where.AND = [{ OR: [{ number: { contains: sp.q, mode: "insensitive" } }, { contactName: { contains: sp.q, mode: "insensitive" } }, { businessName: { contains: sp.q, mode: "insensitive" } }, { mobile: { contains: sp.q } }] }];
  if (sp.status) where.quoteStatus = sp.status as Prisma.EnumQuoteStatusNullableFilter["equals"];
  const per = 40;
  const now = new Date();
  // Expire quotations that passed their validity date
  await prisma.order.updateMany({ where: { kind: "QUOTATION", quoteStatus: { in: ["REQUESTED", "SENT"] }, quoteValidUntil: { lt: now } }, data: { quoteStatus: "EXPIRED" } });
  const [total, quotes] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per }),
  ]);
  return (
    <div>
      <PageHead title="Quotations" sub="Buyers request quotes from the cart; you negotiate prices, send the quotation on WhatsApp and convert it to an order once accepted."
        actions={can(v, "orders.edit") && <Link href="/admin/orders/new?mode=QUOTE" className="btn-primary btn-sm">+ New quotation</Link>} />
      <Flash sp={sp} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[["", "All"], ["REQUESTED", "Requested"], ["SENT", "Sent"], ["ACCEPTED", "Accepted"], ["CONVERTED", "Converted"], ["REJECTED", "Rejected"], ["EXPIRED", "Expired"]].map(([s, l]) => (
          <Link key={s} href={qs("/admin/quotations", { ...sp, status: s, page: undefined, ok: undefined, err: undefined })} className={`chip ${(sp.status ?? "") === s ? "chip-on" : ""}`}>{l}</Link>
        ))}
      </div>
      <form className="mb-3 flex gap-2">{sp.status && <input type="hidden" name="status" value={sp.status} />}<input name="q" defaultValue={sp.q} placeholder="Number, name, mobile" className="input max-w-xs" /><button className="btn-primary btn-sm">Search</button></form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Quotation</th><th>Customer</th><th>Requested</th><th>Valid until</th><th className="text-right">Qty</th><th className="text-right">Total</th><th>Status</th></tr></thead>
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id}>
                <td><Link href={`/admin/quotations/${q.id}`} className="font-mono font-semibold hover:text-brand">{q.number}</Link></td>
                <td>{q.businessName || q.contactName}<p className="text-xs text-slate-500">{q.mobile}</p></td>
                <td className="text-xs">{fmtDate(q.createdAt, true)}</td>
                <td className="text-xs">{fmtDate(q.quoteValidUntil)}</td>
                <td className="text-right">{q.totalQty}</td>
                <td className="text-right font-semibold">{inr(q.grandTotal)}</td>
                <td><Pill value={q.quoteStatus ?? "REQUESTED"} /></td>
              </tr>
            ))}
            {quotes.length === 0 && <Empty cols={7}>No quotations.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/quotations", { ...sp, ok: undefined, err: undefined, page: p })} />
      </div>
    </div>
  );
}
