import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";
import { Empty, PageHead, Pager, qs } from "@/components/admin-ui";

type SP = { tab?: string; q?: string; entity?: string; page?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("audit.view");
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const per = 60;
  const tab = sp.tab === "errors" ? "errors" : "audit";
  const where: Prisma.AuditLogWhereInput = {};
  if (sp.q) where.OR = [{ action: { contains: sp.q, mode: "insensitive" } }, { entityId: sp.q }, { user: { name: { contains: sp.q, mode: "insensitive" } } }];
  if (sp.entity) where.entity = sp.entity;
  const [total, rows, entities, errTotal, errors] = await Promise.all([
    tab === "audit" ? prisma.auditLog.count({ where }) : 0,
    tab === "audit" ? prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per, include: { user: { select: { name: true, role: true } } } }) : [],
    prisma.auditLog.groupBy({ by: ["entity"], _count: true, orderBy: { entity: "asc" } }),
    tab === "errors" ? prisma.errorLog.count() : 0,
    tab === "errors" ? prisma.errorLog.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per }) : [],
  ]);
  return (
    <div>
      <PageHead title="Audit & error logs" sub="Who changed what, and server errors (without customer secrets)." />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {[["audit", "Audit log"], ["errors", "Error log"]].map(([k, l]) => <Link key={k} href={`/admin/audit?tab=${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500"}`}>{l}</Link>)}
      </div>
      {tab === "audit" ? (
        <>
          <form className="mb-3 flex flex-wrap gap-2">
            <input name="q" defaultValue={sp.q} placeholder="Action, user or record id" className="input max-w-xs" />
            <select name="entity" defaultValue={sp.entity} className="input w-auto"><option value="">All records</option>{entities.map((e) => <option key={e.entity} value={e.entity}>{e.entity} ({e._count})</option>)}</select>
            <button className="btn-primary btn-sm">Filter</button>
          </form>
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Details</th><th>IP</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs">{fmtDate(r.createdAt, true)}</td>
                    <td className="text-sm">{r.user?.name ?? "system / visitor"}</td>
                    <td className="font-mono text-xs">{r.action}</td>
                    <td className="text-xs">{r.entity}{r.entityId && <span className="block font-mono text-slate-500">{r.entityId}</span>}</td>
                    <td className="max-w-md truncate font-mono text-[11px] text-slate-500" title={r.details ? JSON.stringify(r.details) : ""}>{r.details ? JSON.stringify(r.details) : ""}</td>
                    <td className="text-xs">{r.ip}</td>
                  </tr>
                ))}
                {rows.length === 0 && <Empty cols={6}>No entries.</Empty>}
              </tbody>
            </table>
            <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/audit", { ...sp, page: p })} />
          </div>
        </>
      ) : (
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>When</th><th>Message</th><th>Context</th></tr></thead>
            <tbody>
              {errors.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap text-xs">{fmtDate(e.createdAt, true)}</td>
                  <td className="text-sm">{e.message}{e.stack && <details className="mt-1"><summary className="cursor-pointer text-xs text-slate-500">Stack</summary><pre className="max-w-3xl overflow-x-auto whitespace-pre-wrap text-[11px]">{e.stack}</pre></details>}</td>
                  <td className="font-mono text-[11px] text-slate-500">{e.context ? JSON.stringify(e.context) : ""}</td>
                </tr>
              ))}
              {errors.length === 0 && <Empty cols={3}>No errors logged.</Empty>}
            </tbody>
          </table>
          <Pager page={page} pages={Math.ceil(errTotal / per)} href={(p) => qs("/admin/audit", { ...sp, page: p })} />
        </div>
      )}
    </div>
  );
}
