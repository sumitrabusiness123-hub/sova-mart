import { requireStaff } from "@/lib/auth";
import { Flash, PageHead, Section } from "@/components/admin-ui";
import { PRODUCT_COLUMNS } from "@/lib/product-io";
import { importProductsAction } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; err?: string }> }) {
  await requireStaff("products.import");
  const sp = await searchParams;
  let report: { created: number; updated: number; errors: { row: number; sku: string; error: string }[] } | null = null;
  try { if (sp.r) report = JSON.parse(Buffer.from(sp.r, "base64url").toString()); } catch { report = null; }
  return (
    <div className="max-w-4xl space-y-4">
      <PageHead title="Import products" sub="Create or update products in bulk from Excel (.xlsx) or CSV. Rows are matched by SKU." />
      <Flash sp={sp} />
      {report && (
        <Section title="Import result">
          <p className="text-sm"><b>{report.created}</b> created · <b>{report.updated}</b> updated · <b className={report.errors.length ? "text-red-700" : ""}>{report.errors.length}</b> errors</p>
          {report.errors.length > 0 && <table className="tbl mt-3"><thead><tr><th>Row</th><th>SKU</th><th>Problem</th></tr></thead><tbody>{report.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td className="font-mono">{e.sku}</td><td className="text-red-700">{e.error}</td></tr>)}</tbody></table>}
        </Section>
      )}
      <Section title="Upload file">
        <form action={importProductsAction} className="flex flex-wrap items-center gap-3">
          <input type="file" name="file" accept=".xlsx,.csv" required className="text-sm" />
          <button className="btn-primary">Import</button>
          <a href="/admin/products/export?format=xlsx&template=1" className="text-sm text-brand underline">Download blank template</a>
          <a href="/admin/products/export?format=xlsx" className="text-sm text-brand underline">Export current products (edit & re-import)</a>
        </form>
      </Section>
      <Section title="Columns">
        <p className="mb-2 text-sm text-slate-600">Only <b>sku</b> (and <b>name</b> for new products) is required. Empty cells leave existing values unchanged. Prices are in rupees.</p>
        <p className="font-mono text-xs leading-6 text-slate-700">{PRODUCT_COLUMNS.join(", ")}</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li><b>category / subcategory / brand</b> — created automatically if they don't exist.</li>
          <li><b>pack_type</b> — PIECE, PACK, CARTON or SET; quantities must be multiples of <b>pack_size</b> (or units_per_carton).</li>
          <li><b>variant_options</b> — e.g. <code>Size:S|M|L;Colour:Red|Blue</code> creates every combination.</li>
          <li><b>price_slabs</b> — e.g. <code>10=105;50=95;100=85</code> or tier-specific <code>WHOLESALE:50=90</code>.</li>
          <li><b>image_urls</b> — public image links separated by <code>|</code>. For your own photos use Bulk images.</li>
          <li><b>stock</b> — sets on-hand stock of the main variant in the default warehouse (logged as an adjustment).</li>
          <li><b>status</b> — ACTIVE, DRAFT or ARCHIVED; <b>featured / new_arrival / bestseller</b> — yes/no.</li>
        </ul>
      </Section>
    </div>
  );
}
