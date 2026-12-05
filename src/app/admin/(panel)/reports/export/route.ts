import { can, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { buildCsv, buildXlsx, download, XLSX_TYPE } from "@/lib/excel";
import { tablePdf } from "@/lib/pdf";
import { parseRange, REPORTS } from "@/lib/reports";
import { getSetting } from "@/lib/settings";

/** Download any report as Excel, CSV or PDF. Permission-checked per report. */
export async function GET(req: Request) {
  const v = await requireStaff("reports.view");
  const url = new URL(req.url);
  const key = url.searchParams.get("report") || "";
  const def = REPORTS[key];
  if (!def) return new Response("Unknown report", { status: 404 });
  if (def.perm && !can(v, def.perm)) return new Response("Forbidden", { status: 403 });
  const range = parseRange(url.searchParams.get("from"), url.searchParams.get("to"));
  const table = await def.run({ from: range.from, to: range.to, status: url.searchParams.get("status") || undefined });
  const format = url.searchParams.get("format");
  const stamp = def.dated ? `${range.fromStr}_to_${range.toStr}` : new Date().toISOString().slice(0, 10);
  const name = `sovamart-${key}-${stamp}`;
  await audit(v.user.id, "report.export", "Report", key, { format, rows: table.rows.length });
  if (format === "csv") return download(buildCsv(table.columns, table.rows), `${name}.csv`, "text/csv; charset=utf-8");
  if (format === "pdf") {
    const b = await getSetting("business");
    const sub = `${b.name}${def.dated ? ` · ${range.fromStr} to ${range.toStr}` : ""}${table.note ? ` · ${table.note}` : ""}`;
    return download(await tablePdf(table.title, sub, table.columns, table.rows), `${name}.pdf`, "application/pdf");
  }
  return download(await buildXlsx(table.title, table.columns, table.rows), `${name}.xlsx`, XLSX_TYPE);
}
