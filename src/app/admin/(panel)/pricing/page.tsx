import Link from "next/link";
import type { PriceTier } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { inr } from "@/lib/money";
import { fmtDate, toIstLocal } from "@/lib/utils";
import { computePrice, slabsFor, TIER_LABEL } from "@/lib/pricing";
import { getActivePromotions } from "@/lib/buyer";
import { Check, Field, Flash, PageHead, Pill, Section, Select } from "@/components/admin-ui";
import { deleteGroup, deletePromotion, saveGroup, savePromotion } from "./actions";

type SP = { group?: string; promo?: string; simSku?: string; simCustomer?: string; simTier?: string; simQty?: string; simCatalogue?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("pricing.edit");
  const sp = await searchParams;
  const [groups, promos, cats, customers, catalogues] = await Promise.all([
    prisma.customerGroup.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { customers: true, prices: true } } } }),
    prisma.promotion.findMany({ orderBy: { endsAt: "desc" }, include: { product: { select: { name: true, sku: true } }, category: { select: { name: true } } } }),
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.customer.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true }, take: 1000 }),
    prisma.catalogue.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const g = groups.find((x) => x.id === sp.group);
  const pr = promos.find((x) => x.id === sp.promo);
  const now = new Date();
  const sim = sp.simSku ? await simulate(sp) : null;

  return (
    <div>
      <PageHead title="Wholesale pricing" sub="Tier prices and quantity slabs are set on each product. Here you manage customer groups, time-bound promotions, and check exactly what a buyer would pay." />
      <Flash sp={sp} />

      <Section title="Price simulator" className="mb-5">
        <form className="grid gap-3 sm:grid-cols-6">
          <Field name="simSku" label="SKU" defaultValue={sp.simSku} required />
          <Select name="simCustomer" label="Customer" options={[["", "— by tier —"], ...customers.map((c): [string, string] => [c.id, c.businessName || c.name])]} defaultValue={sp.simCustomer} className="sm:col-span-2" />
          <Select name="simTier" label="Tier (no customer)" options={Object.entries(TIER_LABEL)} defaultValue={sp.simTier ?? "WHOLESALE"} />
          <Field name="simQty" label="Quantity" type="number" min={1} defaultValue={sp.simQty ?? "1"} />
          <Select name="simCatalogue" label="Via catalogue" options={[["", "— none —"], ...catalogues.map((c): [string, string] => [c.id, c.name])]} defaultValue={sp.simCatalogue} />
          <div className="sm:col-span-6"><button className="btn-primary btn-sm">Calculate</button></div>
        </form>
        {sim && ("error" in sim ? <p className="mt-3 text-sm text-red-700">{sim.error}</p> : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <p className="font-semibold">{sim.product} · {sim.who} · qty {sim.qty}</p>
              <p className="mt-2 text-3xl font-extrabold text-brand">{inr(sim.result.unitPrice)}<span className="text-sm font-medium text-slate-500"> / unit excl. GST</span></p>
              <p className="text-slate-600">Rule: <b>{sim.result.rule}</b> · tier list {inr(sim.result.listPrice)} · MRP {inr(sim.result.mrp)}</p>
              <p className="text-slate-600">Line: {inr(sim.result.unitPrice * sim.qty)} + GST {sim.gst}%</p>
            </div>
            <table className="tbl"><thead><tr><th>From qty</th><th className="text-right">Slab price</th></tr></thead>
              <tbody>{sim.slabs.map((s) => <tr key={s.minQty}><td>{s.minQty}+</td><td className="text-right">{inr(s.price)}</td></tr>)}{sim.slabs.length === 0 && <tr><td colSpan={2} className="text-slate-500">No slabs for this tier.</td></tr>}</tbody></table>
          </div>
        ))}
      </Section>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="card overflow-x-auto lg:col-span-3">
          <h2 className="p-3 font-bold">Customer groups</h2>
          <table className="tbl">
            <thead><tr><th>Group</th><th>Tier</th><th className="text-right">Discount</th><th className="text-right">Members</th><th className="text-right">Group prices</th><th></th></tr></thead>
            <tbody>
              {groups.map((x) => (
                <tr key={x.id}>
                  <td className="font-semibold">{x.name}{x.description && <span className="block text-xs font-normal text-slate-500">{x.description}</span>}</td>
                  <td>{x.priceTier ? TIER_LABEL[x.priceTier] : "—"}</td><td className="text-right">{x.discountPercent ? `${x.discountPercent}%` : "—"}</td>
                  <td className="text-right"><Link className="hover:text-brand" href={`/admin/customers?group=${x.id}`}>{x._count.customers}</Link></td><td className="text-right">{x._count.prices}</td>
                  <td className="whitespace-nowrap text-right"><Link href={`/admin/pricing?group=${x.id}`} className="text-xs font-semibold text-brand">Edit</Link>
                    <form action={deleteGroup} className="ml-3 inline"><input type="hidden" name="id" value={x.id} /><button className="text-xs text-red-600">Delete</button></form></td>
                </tr>
              ))}
              {groups.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No groups yet.</td></tr>}
            </tbody>
          </table>
          <p className="p-3 text-xs text-slate-500">Group-specific product prices are set in each product’s editor. A group discount applies when there is no group price for a product.</p>
        </div>
        <Section title={g ? `Edit “${g.name}”` : "New group"} className="lg:col-span-2">
          <form action={saveGroup} className="space-y-3" key={g?.id ?? "new"}>
            {g && <input type="hidden" name="id" value={g.id} />}
            <Field name="name" label="Name" required defaultValue={g?.name} />
            <Field name="description" label="Description" defaultValue={g?.description} />
            <Select name="priceTier" label="Default tier" options={[["", "— keep each member's tier —"], ...Object.entries(TIER_LABEL)]} defaultValue={g?.priceTier} />
            <Check name="applyTier" label="Apply this tier to all current members" />
            <Field name="discountPercent" label="Group discount %" type="number" step="0.01" min={0} max={90} defaultValue={g?.discountPercent ?? 0} />
            <button className="btn-primary btn-sm">Save group</button>
          </form>
        </Section>
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-5">
        <div className="card overflow-x-auto lg:col-span-3">
          <h2 className="p-3 font-bold">Promotions & offers</h2>
          <table className="tbl">
            <thead><tr><th>Promotion</th><th>Applies to</th><th className="text-right">Off</th><th>Period</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {promos.map((x) => {
                const live = x.isActive && x.startsAt <= now && x.endsAt >= now;
                return (
                  <tr key={x.id}>
                    <td className="font-semibold">{x.name}</td>
                    <td className="text-xs">{x.product ? `${x.product.name} (${x.product.sku})` : x.category ? `Category: ${x.category.name}` : "—"}</td>
                    <td className="text-right">{x.percentOff}%</td>
                    <td className="whitespace-nowrap text-xs">{fmtDate(x.startsAt, true)}<br />→ {fmtDate(x.endsAt, true)}</td>
                    <td><Pill value={live ? "ACTIVE" : x.endsAt < now ? "EXPIRED" : x.isActive ? "SCHEDULED" : "DRAFT"} tone={live ? "green" : "slate"} /></td>
                    <td className="whitespace-nowrap text-right"><Link href={`/admin/pricing?promo=${x.id}`} className="text-xs font-semibold text-brand">Edit</Link>
                      <form action={deletePromotion} className="ml-3 inline"><input type="hidden" name="id" value={x.id} /><button className="text-xs text-red-600">Delete</button></form></td>
                  </tr>
                );
              })}
              {promos.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No promotions.</td></tr>}
            </tbody>
          </table>
        </div>
        <Section title={pr ? `Edit “${pr.name}”` : "New promotion"} className="lg:col-span-2">
          <form action={savePromotion} className="space-y-3" key={pr?.id ?? "newp"}>
            {pr && <input type="hidden" name="id" value={pr.id} />}
            <Field name="name" label="Name" required defaultValue={pr?.name} placeholder="Diwali offer" />
            <Field name="percentOff" label="Discount %" type="number" step="0.01" min={0.01} max={90} required defaultValue={pr?.percentOff} />
            <Field name="sku" label="Product SKU" defaultValue={pr?.product?.sku} hint="Either one product…" />
            <Select name="categoryId" label="…or a whole category" options={[["", "—"], ...cats.map((c): [string, string] => [c.id, c.name])]} defaultValue={pr?.categoryId} />
            <div className="grid grid-cols-2 gap-3">
              <Field name="startsAt" label="Starts (IST)" type="datetime-local" required defaultValue={toIstLocal(pr?.startsAt ?? now)} />
              <Field name="endsAt" label="Ends (IST)" type="datetime-local" required defaultValue={toIstLocal(pr?.endsAt)} />
            </div>
            <Check name="isActive" label="Active" defaultChecked={pr?.isActive ?? true} />
            <button className="btn-primary btn-sm">Save promotion</button>
          </form>
        </Section>
      </div>
    </div>
  );
}

async function simulate(sp: SP) {
  const sku = sp.simSku!.trim().toUpperCase();
  const variant = await prisma.productVariant.findUnique({ where: { sku } });
  const product = await prisma.product.findFirst({ where: variant ? { id: variant.productId } : { sku }, include: { slabs: true } });
  if (!product) return { error: `No product or variant with SKU ${sku}.` };
  const customer = sp.simCustomer ? await prisma.customer.findUnique({ where: { id: sp.simCustomer }, include: { group: true } }) : null;
  const tier = (customer?.priceTier ?? sp.simTier ?? "WHOLESALE") as PriceTier;
  const qty = Math.max(1, parseInt(sp.simQty || "1", 10) || 1);
  const [cp, gp, catLink, catalogue, promos] = await Promise.all([
    customer ? prisma.customerPrice.findUnique({ where: { customerId_productId: { customerId: customer.id, productId: product.id } } }) : null,
    customer?.groupId ? prisma.groupPrice.findUnique({ where: { groupId_productId: { groupId: customer.groupId, productId: product.id } } }) : null,
    sp.simCatalogue ? prisma.catalogueProduct.findUnique({ where: { catalogueId_productId: { catalogueId: sp.simCatalogue, productId: product.id } } }) : null,
    sp.simCatalogue ? prisma.catalogue.findUnique({ where: { id: sp.simCatalogue } }) : null,
    getActivePromotions(),
  ]);
  if (sp.simCatalogue && !catLink) return { error: "That product is not in the selected catalogue." };
  const result = computePrice(product, variant?.priceAdjust ?? 0, qty, {
    tier, customerPrice: cp?.price, groupPrice: gp?.price, groupDiscount: customer?.group?.discountPercent ?? 0,
    catalogue: catalogue ? { price: catLink?.price, discountPercent: catalogue.discountPercent } : null,
    promotionPercent: Math.max(promos.byProduct.get(product.id) ?? 0, product.categoryId ? promos.byCategory.get(product.categoryId) ?? 0 : 0),
  });
  return {
    product: `${product.name}${variant && variant.name !== "Default" ? ` – ${variant.name}` : ""}`, who: customer ? `${customer.businessName || customer.name} (${TIER_LABEL[tier]})` : TIER_LABEL[tier],
    qty, result, gst: product.gstRate, slabs: slabsFor(product, tier),
  };
}
