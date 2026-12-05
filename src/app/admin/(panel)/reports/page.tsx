import Link from "next/link";
import { requireStaff, can } from "@/lib/auth";
import { inr } from "@/lib/money";
import { parseRange, REPORTS } from "@/lib/reports";
import { PageHead, qs } from "@/components/admin-ui";
import { BarChart } from "@/components/bar-chart";

type SP = { report?: string; from?: string; to?: string; status?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("reports.view");
  const sp = await searchParams;
  const allowed = Object.entries(REPORTS).filter(([, d]) => !d.perm || can(v, d.perm));
  const key = allowed.some(([k]) => k === sp.report) ? sp.report! : "sales-daily";
  const def = REPORTS[key];
  const range = parseRange(sp.from, sp.to);
  const table = await def.run({ from: range.from, to: range.to, status: sp.status });
  const groups = [...new Set(allowed.map(([, d]) => d.group))];
  const exp = (format: string) => qs("/admin/reports/export", { report: key, format, from: range.fromStr, to: range.toStr, status: sp.status });
  const chart = (key === "sales-daily" || key === "sales-monthly") && table.rows.length > 1
    ? table.rows.filter((r) => r[0] !== "Total").map((r) => ({ label: String(r[0]).slice(key === "sales-daily" ? 5 : 0), value: Math.round(Number(r[5]) * 100) }))
    : null;
  const money = new Set(table.money ?? []);

  return (
    <div>
      <PageHead title="Reports" sub="Every report exports to Excel, CSV and PDF." />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="space-y-4 text-sm">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">{g}</p>
              {allowed.filter(([, d]) => d.group === g).map(([k, d]) => (
                <Link key={k} href={qs("/admin/reports", { report: k, from: sp.from, to: sp.to })} className={`block rounded-lg px-3 py-1.5 ${k === key ? "bg-brand font-semibold text-white" : "text-slate-700 hover:bg-slate-100"}`}>{d.label}</Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
            <form className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="report" value={key} />
              {def.dated && <>
                <div><label className="label" htmlFor="from">From</label><input id="from" type="date" name="from" defaultValue={range.fromStr} className="input" /></div>
                <div><label className="label" htmlFor="to">To</label><input id="to" type="date" name="to" defaultValue={range.toStr} className="input" /></div>
              </>}
              {key === "orders" && <div><label className="label" htmlFor="st">Status</label><select id="st" name="status" defaultValue={sp.status} className="input"><option value="">All</option><option value="open">Open</option><option value="DELIVERED">Delivered</option><option value="CANCELLED">Cancelled</option></select></div>}
              {(def.dated || key === "orders") && <button className="btn-primary btn-sm">Apply</button>}
            </form>
            <div className="ml-auto flex gap-2">
              <a className="btn-ghost btn-sm" href={exp("xlsx")}>Excel</a>
              <a className="btn-ghost btn-sm" href={exp("csv")}>CSV</a>
              <a className="btn-ghost btn-sm" href={exp("pdf")}>PDF</a>
            </div>
          </div>
          <h2 className="mb-1 text-lg font-bold">{table.title}</h2>
          {table.note && <p className="mb-3 text-xs text-slate-500">{table.note}</p>}
          {chart && <div className="card mb-4 p-4"><BarChart data={chart} label={`${table.title}: total sales per period`} format={(x) => inr(x, { whole: true })} /></div>}
          <div className="card overflow-x-auto">
            <table className="tbl">
              <thead><tr>{table.columns.map((c, i) => <th key={c} className={money.has(i) || typeof table.rows[0]?.[i] === "number" ? "text-right" : ""}>{c}</th>)}</tr></thead>
              <tbody>
                {table.rows.slice(0, 1000).map((r, i) => (
                  <tr key={i} className={r[0] === "Total" ? "font-bold" : ""}>
                    {r.map((c, j) => <td key={j} className={typeof c === "number" ? "text-right tabular-nums" : ""}>{money.has(j) && typeof c === "number" ? inr(Math.round(c * 100)) : c}</td>)}
                  </tr>
                ))}
                {table.rows.length === 0 && <tr><td colSpan={table.columns.length} className="p-8 text-center text-slate-500">No data for this selection.</td></tr>}
              </tbody>
            </table>
            {table.rows.length > 1000 && <p className="p-3 text-xs text-slate-500">Showing the first 1,000 rows. Export for the full report.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
