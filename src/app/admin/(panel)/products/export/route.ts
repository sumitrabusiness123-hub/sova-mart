import { requireStaff } from "@/lib/auth";
import { buildCsv, buildXlsx, download, XLSX_TYPE } from "@/lib/excel";
import { exportProductRows, PRODUCT_COLUMNS } from "@/lib/product-io";
import { audit } from "@/lib/audit";

export async function GET(req: Request) {
  const v = await requireStaff("products.import");
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "xlsx";
  const template = new URL(req.url).searchParams.get("template") === "1";
  const rows = template ? [] : await exportProductRows();
  await audit(v.user.id, "product.export", "Product", null, { format, rows: rows.length });
  const name = `sovamart-products-${template ? "template" : new Date().toISOString().slice(0, 10)}`;
  return format === "csv"
    ? download(buildCsv(PRODUCT_COLUMNS, rows), `${name}.csv`, "text/csv; charset=utf-8")
    : download(await buildXlsx("Products", PRODUCT_COLUMNS, rows), `${name}.xlsx`, XLSX_TYPE);
}
