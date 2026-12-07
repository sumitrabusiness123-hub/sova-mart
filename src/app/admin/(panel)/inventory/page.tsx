import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate } from "@/lib/utils";
import { lowStockProducts, MOVEMENT_TYPES } from "@/lib/inventory";
import { Check, Empty, Field, Flash, PageHead, Pager, Pill, Section, Stat, qs } from "@/components/admin-ui";
import { saveWarehouse, stockEntry, stockTransfer } from "./actions";

type SP = { tab?: string; q?: string; low?: string; wh?: string; type?: string; page?: string; edit?: string; ok?: string; err?: string };
const TABS: [string, string][] = [["levels", "Stock levels"], ["entry", "Stock entry"], ["ledger", "Ledger"], ["warehouses", "Warehouses"]];

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  const v = await requireStaff("inventory.view");
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "levels";
  const edit = can(v, "inventory.edit");
  const warehouses = await prisma.warehouse.findMany({ orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
  const [totals, low] = await Promise.all([
    prisma.stockLevel.aggregate({ where: { warehouse: { isActive: true } }, _sum: { onHand: true, reserved: true, damaged: true } }),
    lowStockProducts(500),
  ]);
  const valuation = can(v, "products.cost")
    ? (await prisma.$queryRaw<{ v: bigint | null }[]>`SELECT SUM(s."onHand" * p."purchasePrice") AS v FROM "StockLevel" s JOIN "ProductVariant" pv ON pv.id = s."variantId" JOIN "Product" p ON p.id = pv."productId" JOIN "Warehouse" w ON w.id = s."warehouseId" WHERE w."isActive" = true AND s."onHand" > 0`)[0]?.v
    : null;

  return (
    <div>
      <PageHead title="Inventory" sub="Every change is a ledger entry: opening, purchase, sale, return, damage, transfers and order reservations." actions={can(v, "reports.view") && <>
        <a className="btn-ghost btn-sm" href="/admin/reports/export?report=stock&format=xlsx">Stock report (Excel)</a>
        <a className="btn-ghost btn-sm" href="/admin/reports/export?report=low-stock&format=xlsx">Low stock (Excel)</a>
      </>} />
      <Flash sp={sp} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="On hand" value={totals._sum.onHand ?? 0} />
        <Stat label="Reserved for orders" value={totals._sum.reserved ?? 0} />
        <Stat label="Available" value={(totals._sum.onHand ?? 0) - (totals._sum.reserved ?? 0)} />
        <Stat label="Low-stock products" value={low.length} tone={low.length ? "warn" : "ok"} href="/admin/inventory?low=1" />
        {valuation !== null && <Stat label="Stock value (cost)" value={inr(Number(valuation ?? 0))} />}
      </div>
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin/inventory?tab=${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{l}</Link>
        ))}
      </div>
      {tab === "levels" && <Levels sp={sp} warehouses={warehouses} lowIds={new Set(low.map((l) => l.id))} />}
      {tab === "entry" && (edit ? <Entry warehouses={warehouses} /> : <p className="text-sm text-slate-500">You can view stock but not record entries.</p>)}
      {tab === "ledger" && <Ledger sp={sp} warehouses={warehouses} />}
      {tab === "warehouses" && <Warehouses warehouses={warehouses} edit={edit} sp={sp} />}
    </div>
  );
}

type W = Awaited<ReturnType<typeof prisma.warehouse.findMany>>;

async function Levels({ sp, warehouses, lowIds }: { sp: SP; warehouses: W; lowIds: Set<string> }) {
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.ProductVariantWhereInput = { isActive: true, product: { status: { not: "ARCHIVED" } } };
  if (sp.q) where.OR = [{ sku: { contains: sp.q, mode: "insensitive" } }, { barcode: sp.q }, { product: { name: { contains: sp.q, mode: "insensitive" } } }, { product: { sku: { contains: sp.q, mode: "insensitive" } } }];
  if (sp.low) where.productId = { in: [...lowIds] };
  const per = 50;
  const [total, variants] = await Promise.all([
    prisma.productVariant.count({ where }),
    prisma.productVariant.findMany({ where, orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }], skip: (page - 1) * per, take: per, include: { stock: true, product: { select: { id: true, name: true, minStockAlert: true } } } }),
  ]);
  const active = warehouses.filter((w) => w.isActive);
  return (
    <>
      <form className="mb-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="tab" value="levels" />
        <input name="q" defaultValue={sp.q} placeholder="Product, SKU or barcode" className="input max-w-xs" />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="low" value="1" defaultChecked={!!sp.low} /> Low stock only</label>
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>Product / variant</th><th>SKU</th>{active.map((w) => <th key={w.id} className="text-right">{w.code}</th>)}<th className="text-right">Reserved</th><th className="text-right">Damaged</th><th className="text-right">Available</th></tr></thead>
          <tbody>
            {variants.map((vr) => {
              const onHand = (wid: string) => vr.stock.find((s) => s.warehouseId === wid)?.onHand ?? 0;
              const act = vr.stock.filter((s) => active.some((w) => w.id === s.warehouseId));
              const reserved = act.reduce((a, s) => a + s.reserved, 0), damaged = act.reduce((a, s) => a + s.damaged, 0);
              const avail = act.reduce((a, s) => a + s.onHand, 0) - reserved;
              return (
                <tr key={vr.id}>
                  <td><Link href={`/admin/products/${vr.product.id}`} className="font-medium hover:text-brand">{vr.product.name}</Link>{vr.name !== "Default" && <span className="text-slate-500"> · {vr.name}</span>}</td>
                  <td className="font-mono text-xs">{vr.sku}</td>
                  {active.map((w) => <td key={w.id} className="text-right">{onHand(w.id)}</td>)}
                  <td className="text-right text-slate-500">{reserved || ""}</td>
                  <td className="text-right text-slate-500">{damaged || ""}</td>
                  <td className={`text-right font-bold ${avail <= 0 ? "text-red-600" : lowIds.has(vr.product.id) ? "text-amber-600" : ""}`}>{avail}</td>
                </tr>
              );
            })}
            {variants.length === 0 && <Empty cols={5 + active.length}>Nothing matches.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/inventory", { ...sp, ok: undefined, err: undefined, page: p })} />
      </div>
    </>
  );
}

function Entry({ warehouses }: { warehouses: W }) {
  const opts = warehouses.filter((w) => w.isActive);
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Section title="Record stock" className="lg:col-span-2">
        <form action={stockEntry} className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="t">Entry type</label>
            <select id="t" name="type" className="input">
              <option value="PURCHASE">{MOVEMENT_TYPES.PURCHASE} (+)</option><option value="OPENING">{MOVEMENT_TYPES.OPENING} (sets balance)</option>
              <option value="ADJUSTMENT">{MOVEMENT_TYPES.ADJUSTMENT} (±)</option><option value="RETURN">{MOVEMENT_TYPES.RETURN} (+)</option><option value="DAMAGED">{MOVEMENT_TYPES.DAMAGED} (−)</option>
            </select></div>
          <div><label className="label" htmlFor="w">Warehouse</label><select id="w" name="warehouseId" className="input">{opts.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
          <Field name="reference" label="Reference (bill / GRN no.)" />
          <Field name="note" label="Note" />
          <div className="sm:col-span-2">
            <label className="label" htmlFor="ln">Lines: SKU quantity [unit cost ₹]</label>
            <textarea id="ln" name="lines" required className="input min-h-40 font-mono" placeholder={"TOY-101 120 85.50\nTS-001-M-RED 40"} />
          </div>
          <Check name="updateCost" label="Update product purchase price from unit cost (purchase entries)" className="sm:col-span-2" />
          <div><button className="btn-primary">Record entries</button></div>
        </form>
      </Section>
      <Section title="Transfer between warehouses">
        {opts.length < 2 ? <p className="text-sm text-slate-500">Add a second warehouse to transfer stock.</p> : (
          <form action={stockTransfer} className="space-y-3">
            <div><label className="label" htmlFor="f">From</label><select id="f" name="fromId" className="input">{opts.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
            <div><label className="label" htmlFor="to">To</label><select id="to" name="toId" className="input" defaultValue={opts[1]?.id}>{opts.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
            <Field name="sku" label="SKU" required />
            <Field name="qty" label="Quantity" type="number" min={1} required />
            <button className="btn-primary btn-sm">Transfer</button>
          </form>
        )}
      </Section>
    </div>
  );
}

async function Ledger({ sp, warehouses }: { sp: SP; warehouses: W }) {
  const page = Math.max(1, parseInt(sp.page || "1", 10) || 1);
  const where: Prisma.StockMovementWhereInput = {};
  if (sp.q) where.OR = [{ variant: { sku: { contains: sp.q, mode: "insensitive" } } }, { reference: { contains: sp.q, mode: "insensitive" } }, { variant: { product: { name: { contains: sp.q, mode: "insensitive" } } } }];
  if (sp.wh) where.warehouseId = sp.wh;
  if (sp.type) where.type = sp.type;
  const per = 60;
  const [total, rows] = await Promise.all([
    prisma.stockMovement.count({ where }),
    prisma.stockMovement.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * per, take: per, include: { variant: { select: { sku: true, name: true, product: { select: { name: true } } } }, warehouse: { select: { code: true } }, user: { select: { name: true } } } }),
  ]);
  return (
    <>
      <form className="mb-3 flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="ledger" />
        <input name="q" defaultValue={sp.q} placeholder="SKU, product or reference" className="input max-w-xs" />
        <select name="type" defaultValue={sp.type} className="input w-auto"><option value="">All types</option>{Object.entries(MOVEMENT_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <select name="wh" defaultValue={sp.wh} className="input w-auto"><option value="">All warehouses</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
        <button className="btn-primary btn-sm">Filter</button>
      </form>
      <div className="card overflow-x-auto">
        <table className="tbl">
          <thead><tr><th>When</th><th>Type</th><th>Item</th><th>WH</th><th className="text-right">Change</th><th className="text-right">On hand after</th><th className="text-right">Reserved after</th><th>Reference</th><th>By</th></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap text-xs">{fmtDate(m.createdAt, true)}</td>
                <td><Pill value={m.type} tone={["SALE", "DAMAGED", "TRANSFER_OUT"].includes(m.type) ? "red" : ["RESERVE", "RELEASE"].includes(m.type) ? "slate" : "green"} /></td>
                <td className="text-sm">{m.variant.product.name}{m.variant.name !== "Default" && ` · ${m.variant.name}`}<span className="block font-mono text-xs text-slate-500">{m.variant.sku}</span></td>
                <td className="text-xs">{m.warehouse.code}</td>
                <td className={`text-right font-semibold ${m.qty < 0 ? "text-red-600" : ""}`}>{m.qty > 0 ? "+" : ""}{m.qty}</td>
                <td className="text-right">{m.onHandAfter}</td><td className="text-right text-slate-500">{m.reservedAfter}</td>
                <td className="text-xs">{m.reference}{m.note && <span className="block text-slate-500">{m.note}</span>}{m.unitCost ? <span className="block text-slate-500">@ {inr(m.unitCost)}</span> : null}</td>
                <td className="text-xs">{m.user?.name ?? "system"}</td>
              </tr>
            ))}
            {rows.length === 0 && <Empty cols={9}>No movements.</Empty>}
          </tbody>
        </table>
        <Pager page={page} pages={Math.ceil(total / per)} href={(p) => qs("/admin/inventory", { ...sp, ok: undefined, err: undefined, page: p })} />
      </div>
    </>
  );
}

function Warehouses({ warehouses, edit, sp }: { warehouses: W; edit: boolean; sp: SP }) {
  const w = warehouses.find((x) => x.id === sp.edit);
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="card overflow-x-auto lg:col-span-2">
        <table className="tbl">
          <thead><tr><th>Warehouse</th><th>Code</th><th>Address</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {warehouses.map((x) => (
              <tr key={x.id}><td className="font-semibold">{x.name}{x.isDefault && <span className="ml-2 badge bg-blue-100 text-blue-800">default</span>}</td><td className="font-mono">{x.code}</td><td className="text-sm">{x.address}</td><td><Pill value={x.isActive ? "ACTIVE" : "ARCHIVED"} /></td>
                <td>{edit && <Link className="text-xs font-semibold text-brand" href={`/admin/inventory?tab=warehouses&edit=${x.id}`}>Edit</Link>}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="p-3 text-xs text-slate-500">Orders reserve and deduct stock from the default warehouse. Inactive warehouses are excluded from available stock.</p>
      </div>
      {edit && (
        <Section title={w ? `Edit ${w.name}` : "New warehouse"}>
          <form action={saveWarehouse} className="space-y-3" key={w?.id ?? "new"}>
            {w && <input type="hidden" name="id" value={w.id} />}
            <Field name="name" label="Name" required defaultValue={w?.name} />
            <Field name="code" label="Code" required defaultValue={w?.code} />
            <Field name="address" label="Address" type="textarea" defaultValue={w?.address} />
            <Check name="isActive" label="Active" defaultChecked={w?.isActive ?? true} />
            <Check name="isDefault" label="Default (used for orders)" defaultChecked={w?.isDefault} />
            <button className="btn-primary btn-sm">Save</button>
          </form>
        </Section>
      )}
    </div>
  );
}
