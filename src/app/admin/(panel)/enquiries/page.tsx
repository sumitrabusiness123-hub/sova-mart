import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { fmtDate, optStr, str } from "@/lib/utils";
import { waLink } from "@/lib/whatsapp";
import { Empty, Flash, PageHead, Pager, Pill, qs } from "@/components/admin-ui";

async function updateEnquiry(fd: FormData) {
  "use server";
  const v = await requireStaff("enquiries.manage");
  const id = str(fd.get("id"), 40);
  const status = str(fd.get("status"));
  await prisma.enquiry.update({
    where: { id },
    data: { ...(["NEW", "IN_PROGRESS", "CLOSED"].includes(status) ? { status } : {}), assignedToId: optStr(fd.get("assignedToId"), 40) },
  });
  await audit(v.user.id, "enquiry.update", "Enquiry", id, { status });
  revalidatePath("/admin", "layout");
  redirect(`${str(fd.get("return"), 300).startsWith("/admin/enquiries") ? str(fd.get("return"), 300) : "/admin/enquiries"}`);
}

type SP = { status?: string; q?: string; page?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("enquiries.manage");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.EnquiryWhereInput = {};
  if (sp.status) where.status = sp.status;
  if (sp.q) where.OR = [{ name: { contains: sp.q, mode: "insensitive" } }, { mobile: { contains: sp.q } }, { message: { contains: sp.q, mode: "insensitive" } }];
  if (!can(v, "customers.all")) where.AND = [{ OR: [{ assignedToId: v.user.id }, { assignedToId: null }, { customer: { assignedRepId: v.user.id } }] }];
  const per = 40;
  const [total, items, staff] = await Promise.all([
    prisma.enquiry.count({ where }),
    prisma.enquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per, include: { product: { select: { name: true, sku: true, id: true } }, catalogue: { select: { name: true } }, customer: { select: { id: true, businessName: true } }, assignedTo: { select: { name: true } } } }),
    prisma.user.findMany({ where: { role: { notIn: ["CUSTOMER", "RESELLER"] }, isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const ret = qs("/admin/enquiries", { status: sp.status, q: sp.q, page: sp.page });
  return (
    <div>
      <PageHead title="Enquiries" sub="Product and catalogue enquiries from the website and WhatsApp buttons." />
      <Flash sp={sp} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[["", "All"], ["NEW", "New"], ["IN_PROGRESS", "In progress"], ["CLOSED", "Closed"]].map(([s, l]) => (
          <Link key={s} href={qs("/admin/enquiries", { status: s, q: sp.q })} className={`chip ${(sp.status ?? "") === s ? "chip-on" : ""}`}>{l}</Link>
        ))}
        <form className="ml-auto flex gap-2">{sp.status && <input type="hidden" name="status" value={sp.status} />}<input name="q" defaultValue={sp.q} placeholder="Search" className="input w-48" /><button className="btn-ghost btn-sm">Search</button></form>
      </div>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>When</th><th>From</th><th>About</th><th>Message</th><th>Assign / status</th></tr></thead>
          <tbody>
            {items.map((e) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap text-xs">{fmtDate(e.createdAt, true)}<br /><span className="text-slate-500">{e.channel.toLowerCase()}</span></td>
                <td>{e.customer ? <Link className="font-semibold hover:text-brand" href={`/admin/customers/${e.customer.id}`}>{e.customer.businessName || e.name}</Link> : <b>{e.name}</b>}<br />
                  <a className="text-xs text-brand underline" target="_blank" rel="noopener" href={waLink(e.mobile, `Hello ${e.name}, thank you for your enquiry${e.product ? ` about ${e.product.name}` : ""}.`)}>{e.mobile} · WhatsApp</a></td>
                <td className="text-sm">{e.product ? <Link className="hover:text-brand" href={`/admin/products/${e.product.id}`}>{e.product.name}</Link> : e.catalogue?.name ?? "General"}</td>
                <td className="max-w-sm whitespace-pre-wrap text-sm">{e.message || "—"}</td>
                <td>
                  <form action={updateEnquiry} className="flex flex-wrap items-center gap-1">
                    <input type="hidden" name="id" value={e.id} /><input type="hidden" name="return" value={ret} />
                    <select name="assignedToId" defaultValue={e.assignedToId ?? ""} className="input w-32 py-1 text-xs" aria-label="Assign"><option value="">Unassigned</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    <select name="status" defaultValue={e.status} className="input w-28 py-1 text-xs" aria-label="Status"><option value="NEW">New</option><option value="IN_PROGRESS">In progress</option><option value="CLOSED">Closed</option></select>
                    <button className="btn-ghost btn-sm">Save</button>
                    <Pill value={e.status} />
                  </form>
                </td>
              </tr>
            ))}
            {items.length === 0 && <Empty cols={5}>No enquiries.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/enquiries", { ...sp, ok: undefined, err: undefined, page: p })} />
      </div>
    </div>
  );
}
