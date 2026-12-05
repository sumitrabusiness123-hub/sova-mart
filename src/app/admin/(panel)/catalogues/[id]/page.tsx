import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireStaff, can } from "@/lib/auth";
import { inr, rupees } from "@/lib/money";
import { siteUrl } from "@/lib/utils";
import { waLink, fill } from "@/lib/whatsapp";
import { getSetting } from "@/lib/settings";
import { Empty, Flash, PageHead, Pill, Section, qs } from "@/components/admin-ui";
import { CatalogueForm } from "../form";
import {
  addAccessRule, addProductsToCatalogue, deleteCatalogue, duplicateCatalogue, regenerateShareLink, removeAccessRule,
  sendCatalogueWhatsApp, updateCatalogueProducts,
} from "../actions";

type SP = { tab?: string; pq?: string; pc?: string; ok?: string; err?: string };
const TABS: [string, string][] = [["details", "Details"], ["products", "Products"], ["access", "Access rules"], ["share", "Share"]];

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SP> }) {
  const v = await requireStaff("catalogues.view");
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([k]) => k === sp.tab) ? sp.tab! : "details";
  const c = await prisma.catalogue.findUnique({
    where: { id },
    include: {
      products: { orderBy: { sortOrder: "asc" }, include: { product: { select: { id: true, name: true, sku: true, wholesalePrice: true, retailPrice: true, moq: true, status: true, images: { take: 1, orderBy: { sortOrder: "asc" } } } } } },
      access: { include: { customer: { select: { name: true, businessName: true, mobile: true } }, group: { select: { name: true } } } },
      _count: { select: { orders: true, events: true } },
    },
  });
  if (!c) notFound();
  const edit = can(v, "catalogues.edit");
  const link = siteUrl(`/c/${c.slug}`);
  const short = siteUrl(`/s/${c.shareToken}`);

  return (
    <div>
      <PageHead title={c.name} sub={<>{link} · {c.viewCount} views · {c._count.orders} orders</>} actions={<>
        <a href={`/c/${c.slug}`} target="_blank" className="btn-ghost btn-sm">Preview ↗</a>
        <a href={`/api/catalogues/${c.id}/pdf`} className="btn-ghost btn-sm">PDF</a>
        {edit && <form action={duplicateCatalogue}><input type="hidden" name="id" value={c.id} /><button className="btn-ghost btn-sm">Duplicate</button></form>}
      </>} />
      <Flash sp={sp} />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {TABS.map(([k, l]) => (
          <Link key={k} href={`/admin/catalogues/${c.id}?tab=${k}`} className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === k ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {l}{k === "products" ? ` (${c.products.length})` : k === "access" ? ` (${c.access.length})` : ""}
          </Link>
        ))}
      </div>

      {tab === "details" && (
        <>
          {edit ? <CatalogueForm c={c} /> : <p className="text-sm text-slate-500">You can view but not edit catalogues.</p>}
          {edit && (
            <form action={deleteCatalogue} className="mt-6">
              <input type="hidden" name="id" value={c.id} />
              <button className="text-sm font-semibold text-red-600 hover:underline">Delete this catalogue</button>
              <span className="ml-2 text-xs text-slate-500">Orders keep their history; share links stop working.</span>
            </form>
          )}
        </>
      )}

      {tab === "products" && <ProductsTab c={c} sp={sp} edit={edit} />}
      {tab === "access" && <AccessTab c={c} edit={edit} />}
      {tab === "share" && <ShareTab c={c} link={link} short={short} canWa={can(v, "whatsapp.manage")} edit={edit} />}
    </div>
  );
}

type Cat = NonNullable<Awaited<ReturnType<typeof loadType>>>;
async function loadType(id: string) {
  return prisma.catalogue.findUnique({
    where: { id },
    include: {
      products: { include: { product: { select: { id: true, name: true, sku: true, wholesalePrice: true, retailPrice: true, moq: true, status: true, images: { take: 1 } } } } },
      access: { include: { customer: { select: { name: true, businessName: true, mobile: true } }, group: { select: { name: true } } } },
      _count: { select: { orders: true, events: true } },
    },
  });
}

async function ProductsTab({ c, sp, edit }: { c: Cat; sp: SP; edit: boolean }) {
  const inIds = c.products.map((p) => p.productId);
  const [cats, candidates] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    edit
      ? prisma.product.findMany({
          where: {
            id: { notIn: inIds }, status: { not: "ARCHIVED" },
            ...(sp.pq ? { OR: [{ name: { contains: sp.pq, mode: "insensitive" as const } }, { sku: { contains: sp.pq, mode: "insensitive" as const } }] } : {}),
            ...(sp.pc ? { OR: [{ categoryId: sp.pc }, { subcategoryId: sp.pc }] } : {}),
          },
          orderBy: { name: "asc" }, take: 60, select: { id: true, name: true, sku: true, wholesalePrice: true, status: true },
        })
      : [],
  ]);
  return (
    <div className="grid gap-5 xl:grid-cols-5">
      <form action={updateCatalogueProducts} className="card overflow-x-auto xl:col-span-3">
        <input type="hidden" name="id" value={c.id} />
        <div className="flex items-center justify-between border-b border-slate-100 p-3">
          <h2 className="font-bold">In this catalogue</h2>
          {edit && c.products.length > 0 && <button className="btn-primary btn-sm">Save changes</button>}
        </div>
        <table className="tbl">
          <thead><tr><th>Order</th><th>Product</th><th className="text-right">Wholesale</th><th>Catalogue price ₹</th><th>MOQ</th><th>Remove</th></tr></thead>
          <tbody>
            {c.products.map((cp) => (
              <tr key={cp.productId}>
                <td><input name={`sort_${cp.productId}`} type="number" defaultValue={cp.sortOrder} className="input w-16" aria-label="Sort order" disabled={!edit} /></td>
                <td>
                  <Link href={`/admin/products/${cp.productId}`} className="font-medium hover:text-brand">{cp.product.name}</Link>
                  <p className="font-mono text-xs text-slate-500">{cp.product.sku} {cp.product.status !== "ACTIVE" && <Pill value={cp.product.status} />}</p>
                </td>
                <td className="text-right">{inr(cp.product.wholesalePrice)}</td>
                <td><input name={`price_${cp.productId}`} defaultValue={cp.price ? rupees(cp.price) : ""} placeholder="tier price" className="input w-28" aria-label="Catalogue price" disabled={!edit} /></td>
                <td><input name={`moq_${cp.productId}`} type="number" min={0} defaultValue={cp.moq ?? ""} placeholder={String(cp.product.moq)} className="input w-20" aria-label="MOQ" disabled={!edit} /></td>
                <td><input type="checkbox" name={`rm_${cp.productId}`} aria-label="Remove" disabled={!edit} /></td>
              </tr>
            ))}
            {c.products.length === 0 && <Empty cols={6}>No products yet — add some from the right.</Empty>}
          </tbody>
        </table>
        <p className="p-3 text-xs text-slate-500">A catalogue price applies only when it is lower than the buyer’s own tier/group price, so special catalogue rates never increase what a buyer pays.</p>
      </form>

      {edit && (
        <div className="space-y-4 xl:col-span-2">
          <Section title="Add products">
            <form className="mb-3 flex flex-wrap gap-2">
              <input type="hidden" name="tab" value="products" />
              <input name="pq" defaultValue={sp.pq} placeholder="Search name or SKU" className="input flex-1" />
              <select name="pc" defaultValue={sp.pc} className="input w-auto"><option value="">All categories</option>{cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <button className="btn-ghost btn-sm">Find</button>
            </form>
            <form action={addProductsToCatalogue}>
              <input type="hidden" name="id" value={c.id} />
              <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {candidates.map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
                    <input type="checkbox" name="productIds" value={p.id} />
                    <span className="flex-1">{p.name} <span className="font-mono text-xs text-slate-500">{p.sku}</span></span>
                    <span className="text-xs text-slate-500">{inr(p.wholesalePrice)}</span>
                  </label>
                ))}
                {candidates.length === 0 && <p className="p-4 text-center text-sm text-slate-500">No more products match.</p>}
              </div>
              <button className="btn-primary btn-sm mt-3">Add selected</button>
            </form>
          </Section>
          <Section title="Add a whole category">
            <form action={addProductsToCatalogue} className="flex gap-2">
              <input type="hidden" name="id" value={c.id} />
              <select name="categoryId" className="input" required defaultValue=""><option value="" disabled>Choose category…</option>{cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <button className="btn-ghost btn-sm">Add all active</button>
            </form>
          </Section>
        </div>
      )}
    </div>
  );
}

async function AccessTab({ c, edit }: { c: Cat; edit: boolean }) {
  const [customers, groups] = await Promise.all([
    prisma.customer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true, mobile: true }, take: 1000 }),
    prisma.customerGroup.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Rules">
        <p className="mb-3 text-xs text-slate-500">
          <b>Allow</b> rules decide who may open a “Selected customers” catalogue and which catalogues a restricted reseller sees. <b>Block</b> rules always win and hide this catalogue from a customer or whole group, whatever the visibility.
          Current visibility: <Pill value={c.visibility} />
        </p>
        <ul className="divide-y divide-slate-100">
          {c.access.map((r) => (
            <li key={r.id} className="flex items-center justify-between py-2 text-sm">
              <span><Pill value={r.mode} tone={r.mode === "BLOCK" ? "red" : "green"} /> {r.customer ? `${r.customer.businessName || r.customer.name} (${r.customer.mobile})` : `Group: ${r.group?.name}`}</span>
              {edit && <form action={removeAccessRule}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="ruleId" value={r.id} /><button className="text-xs text-red-600 hover:underline">Remove</button></form>}
            </li>
          ))}
          {c.access.length === 0 && <li className="py-3 text-sm text-slate-500">No rules.</li>}
        </ul>
      </Section>
      {edit && (
        <Section title="Add rule">
          <form action={addAccessRule} className="space-y-3">
            <input type="hidden" name="id" value={c.id} />
            <div><label className="label" htmlFor="m">Mode</label><select id="m" name="mode" className="input"><option value="ALLOW">Allow</option><option value="BLOCK">Block</option></select></div>
            <div><label className="label" htmlFor="cu">Customer</label><select id="cu" name="customerId" className="input" defaultValue=""><option value="">— or choose a group —</option>{customers.map((x) => <option key={x.id} value={x.id}>{x.businessName || x.name} · {x.mobile}</option>)}</select></div>
            <div><label className="label" htmlFor="gr">Group</label><select id="gr" name="groupId" className="input" defaultValue=""><option value="">—</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></div>
            <button className="btn-primary btn-sm">Add rule</button>
          </form>
        </Section>
      )}
    </div>
  );
}

async function ShareTab({ c, link, short, canWa, edit }: { c: Cat; link: string; short: string; canWa: boolean; edit: boolean }) {
  const wa = await getSetting("whatsapp");
  const text = fill(wa.catalogueTemplate, { catalogue: c.name, link: short });
  const customers = canWa ? await prisma.customer.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true }, take: 1000 }) : [];
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="Links">
        <dl className="space-y-3 text-sm">
          <div><dt className="label">Catalogue link</dt><dd><input readOnly value={link} className="input font-mono text-xs" aria-label="Catalogue link" /></dd></div>
          <div><dt className="label">Short share link</dt><dd><input readOnly value={short} className="input font-mono text-xs" aria-label="Short link" /></dd></div>
        </dl>
        {c.visibility !== "PUBLIC" && <p className="mt-3 text-xs text-amber-700">This catalogue is {c.visibility.replace("_", " ").toLowerCase()} — buyers opening the link must still pass that check.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <a className="btn-primary btn-sm" target="_blank" rel="noopener" href={waLink(null, text)}>Share on WhatsApp</a>
          <a className="btn-ghost btn-sm" href={`/api/catalogues/${c.id}/pdf`}>Download PDF</a>
          <a className="btn-ghost btn-sm" href={`/api/catalogues/${c.id}/qr?download=1`}>Download QR</a>
          {edit && <form action={regenerateShareLink}><input type="hidden" name="id" value={c.id} /><button className="btn-ghost btn-sm">New short link</button></form>}
        </div>
      </Section>
      <Section title="QR code">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/api/catalogues/${c.id}/qr`} alt={`QR code for ${c.name}`} className="h-48 w-48 rounded-lg border border-slate-200" />
      </Section>
      {canWa && (
        <Section title="Send to a customer on WhatsApp">
          <form action={sendCatalogueWhatsApp} className="flex flex-wrap gap-2">
            <input type="hidden" name="id" value={c.id} />
            <select name="customerId" className="input flex-1" required defaultValue=""><option value="" disabled>Choose customer…</option>{customers.map((x) => <option key={x.id} value={x.id}>{x.businessName || x.name}</option>)}</select>
            <button className="btn-primary btn-sm">Send</button>
          </form>
          <p className="mt-2 text-xs text-slate-500">Sent automatically only when the WhatsApp Cloud API is configured; otherwise WhatsApp opens with the message ready for you to send.</p>
          <p className="mt-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{text}</p>
        </Section>
      )}
      <Section title="Activity">
        <p className="text-sm text-slate-600">{c._count.events} tracked events (consented visitors only). <Link className="text-brand underline" href={qs("/admin/analytics", { catalogue: c.id })}>Open in buyer analytics →</Link></p>
      </Section>
    </div>
  );
}
