import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, type Viewer } from "@/lib/auth";
import { rupees, inr } from "@/lib/money";
import { availableByVariant } from "@/lib/inventory";
import { Check, Field, Section, Select } from "@/components/admin-ui";
import { ProductEditorExtras } from "@/components/admin/product-editor";
import { deleteProduct, duplicateProduct, saveCustomerPricesForProduct, saveProduct } from "./actions";

type Full = Prisma.ProductGetPayload<{ include: { images: true; variants: true; slabs: true; groupPrices: true; customerPrices: { include: { customer: true } } } }>;

export async function ProductForm({ product, viewer }: { product: Full | null; viewer: Viewer }) {
  const [cats, brands, groups, customers] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ parentId: "asc" }, { name: "asc" }], include: { parent: true } }),
    prisma.brand.findMany({ orderBy: { name: "asc" } }),
    prisma.customerGroup.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } }),
    product ? prisma.customer.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true }, take: 500 }) : Promise.resolve([]),
  ]);
  const p = product;
  const stock = p ? await availableByVariant(p.variants.map((v) => v.id)) : new Map();
  const showCost = can(viewer, "products.cost");
  const catOptions: [string, string][] = [["", "—"], ...cats.map((c) => [c.id, c.parent ? `${c.parent.name} › ${c.name}` : c.name] as [string, string])];
  const activeVariants = p?.variants.filter((v) => v.isActive || v.name !== "Default").sort((a, b) => a.sortOrder - b.sortOrder) ?? [];
  const isSimple = activeVariants.length === 1 && !activeVariants[0].options;

  return (
    <div className="space-y-6">
      <form action={saveProduct} encType="multipart/form-data" className="space-y-6">
        {p && <input type="hidden" name="id" value={p.id} />}
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="space-y-6">
            <Section title="Basic information">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field name="name" label="Product name" defaultValue={p?.name} required className="sm:col-span-2" maxLength={200} />
                <Field name="sku" label="SKU / product code" defaultValue={p?.sku} required maxLength={60} />
                <Field name="barcode" label="Barcode" defaultValue={p?.barcode} maxLength={40} />
                <Select name="categoryId" label="Category" options={catOptions} defaultValue={p?.categoryId} />
                <Select name="subcategoryId" label="Subcategory" options={catOptions} defaultValue={p?.subcategoryId} />
                <Select name="brandId" label="Brand" options={[["", "—"], ...brands.map((b) => [b.id, b.name] as [string, string])]} defaultValue={p?.brandId} />
                <Field name="manufacturer" label="Manufacturer" defaultValue={p?.manufacturer} />
                <Field name="description" label="Description" type="textarea" defaultValue={p?.description} className="sm:col-span-2" maxLength={10000} />
              </div>
            </Section>

            <Section title="Prices (₹, per unit)">
              <div className="grid gap-3 sm:grid-cols-3">
                {showCost && <Field name="purchasePrice" label="Purchase price" defaultValue={rupees(p?.purchasePrice ?? 0)} />}
                {!showCost && <input type="hidden" name="purchasePrice" value={rupees(p?.purchasePrice ?? 0)} />}
                <Field name="retailPrice" label="Retail price / MRP" defaultValue={rupees(p?.retailPrice ?? 0)} required />
                <Field name="wholesalePrice" label="Wholesale price" defaultValue={rupees(p?.wholesalePrice ?? 0)} />
                <Field name="distributorPrice" label="Distributor price" defaultValue={rupees(p?.distributorPrice ?? 0)} />
                <Field name="dealerPrice" label="Dealer price" defaultValue={rupees(p?.dealerPrice ?? 0)} />
                <Field name="resellerPrice" label="Reseller price" defaultValue={rupees(p?.resellerPrice ?? 0)} />
                <Field name="discountPercent" label="Retail discount %" type="number" step="0.01" min={0} max={90} defaultValue={p?.discountPercent ?? 0} />
                <Field name="hsnCode" label="HSN code" defaultValue={p?.hsnCode} maxLength={12} />
                <Select name="gstRate" label="GST rate" options={["0", "0.25", "3", "5", "12", "18", "28"].map((r) => [r, `${r}%`])} defaultValue={String(p?.gstRate ?? 18)} />
              </div>
              <p className="mt-2 text-xs text-slate-500">Empty tier prices fall back to the wholesale price, then retail. Special prices for individual customers are set below (after saving) or on the customer's page.</p>
            </Section>

            <Section title="Ordering rules">
              <div className="grid gap-3 sm:grid-cols-4">
                <Field name="moq" label="MOQ (pieces)" type="number" min={1} defaultValue={p?.moq ?? 1} />
                <Select name="packType" label="Sold as" options={[["PIECE", "Piece"], ["PACK", "Pack"], ["CARTON", "Carton"], ["SET", "Set"]]} defaultValue={p?.packType ?? "PIECE"} />
                <Field name="packSize" label="Pack / set size" type="number" min={1} defaultValue={p?.packSize ?? 1} hint="Order in multiples of this" />
                <Field name="unitsPerCarton" label="Units per carton" type="number" min={0} defaultValue={p?.unitsPerCarton} />
              </div>
            </Section>

            <ProductEditorExtras
              isNew={!p}
              baseSku={p?.sku ?? ""}
              initialOptionNames={Array.isArray(p?.optionNames) ? (p!.optionNames as string[]) : []}
              initialVariants={isSimple || !p ? (p ? [{ id: activeVariants[0].id, sku: activeVariants[0].sku, name: "Default", options: null, priceAdjust: "", barcode: activeVariants[0].barcode ?? "", isActive: true, stock: stock.get(activeVariants[0].id)?.available }] : []) :
                activeVariants.map((v) => ({ id: v.id, sku: v.sku, name: v.name, options: (v.options as Record<string, string>) ?? null, priceAdjust: v.priceAdjust ? rupees(v.priceAdjust) : "", barcode: v.barcode ?? "", isActive: v.isActive, stock: stock.get(v.id)?.available }))}
              initialSlabs={p?.slabs.sort((a, b) => a.minQty - b.minQty).map((s) => ({ tier: s.tier, minQty: s.minQty, price: rupees(s.price) })) ?? []}
              initialGroupPrices={p?.groupPrices.map((g) => ({ groupId: g.groupId, price: rupees(g.price) })) ?? []}
              groups={groups}
            />

            <Section title="Shipping & media">
              <div className="grid gap-3 sm:grid-cols-4">
                <Field name="weightGrams" label="Weight (g)" type="number" min={0} defaultValue={p?.weightGrams} />
                <Field name="lengthCm" label="Length (cm)" type="number" step="0.1" defaultValue={p?.lengthCm} />
                <Field name="widthCm" label="Width (cm)" type="number" step="0.1" defaultValue={p?.widthCm} />
                <Field name="heightCm" label="Height (cm)" type="number" step="0.1" defaultValue={p?.heightCm} />
                <Field name="shippingInfo" label="Shipping information" defaultValue={p?.shippingInfo} className="sm:col-span-4" />
                <Field name="videoUrl" label="Video link (YouTube or MP4)" defaultValue={p?.videoUrl} className="sm:col-span-2" />
                <div className="sm:col-span-2"><label className="label" htmlFor="vf">…or upload a short video (MP4/WebM, 25 MB)</label><input id="vf" type="file" name="videoFile" accept="video/mp4,video/webm" className="text-sm" /></div>
              </div>
            </Section>
          </div>

          <div className="space-y-6">
            <Section title="Publish">
              <div className="space-y-3">
                <Select name="status" label="Status" options={[["ACTIVE", "Active (visible)"], ["DRAFT", "Draft (hidden)"], ["ARCHIVED", "Archived"]]} defaultValue={p?.status ?? "ACTIVE"} />
                <Check name="isFeatured" label="Featured product" defaultChecked={p?.isFeatured} />
                <Check name="isNewArrival" label="New arrival" defaultChecked={p?.isNewArrival ?? !p} />
                <Check name="isBestseller" label="Wholesale bestseller" defaultChecked={p?.isBestseller} />
                <Field name="minStockAlert" label="Low-stock alert at" type="number" min={0} defaultValue={p?.minStockAlert ?? 0} />
                <button className="btn-primary w-full">{p ? "Save changes" : "Create product"}</button>
                {p && <Link href={`/product/${p.slug}`} target="_blank" className="btn-ghost w-full">View in store ↗</Link>}
              </div>
            </Section>
            <Section title="Images">
              {p && p.images.length > 0 && (
                <ul className="mb-3 space-y-2">
                  {p.images.sort((a, b) => a.sortOrder - b.sortOrder).map((im) => (
                    <li key={im.id} className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={im.url} alt="" className="h-14 w-14 rounded-lg object-cover" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <input name={`img_alt_${im.id}`} defaultValue={im.alt ?? ""} placeholder="Alt text" className="input py-1 text-xs" aria-label="Alt text" />
                        <div className="flex items-center gap-2 text-xs">
                          <label>Order <input type="number" name={`img_sort_${im.id}`} defaultValue={im.sortOrder} className="w-14 rounded border border-slate-300 px-1" /></label>
                          <label className="text-red-600"><input type="checkbox" name={`img_del_${im.id}`} /> Delete</label>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <label className="label" htmlFor="imgs">Add images</label>
              <input id="imgs" type="file" name="images" multiple accept="image/*" className="text-sm" />
              <p className="mt-1 text-xs text-slate-500">Multiple files allowed. Compressed automatically.</p>
            </Section>
            <Section title="SEO">
              <div className="space-y-3">
                <Field name="slug" label="URL slug" defaultValue={p?.slug} hint="/product/<slug>" />
                <Field name="seoTitle" label="Meta title" defaultValue={p?.seoTitle} maxLength={120} />
                <Field name="seoDescription" label="Meta description" type="textarea" defaultValue={p?.seoDescription} maxLength={300} />
              </div>
            </Section>
          </div>
        </div>
      </form>

      {p && (
        <div className="grid gap-6 lg:grid-cols-2">
          {can(viewer, "pricing.edit") && (
            <Section title="Customer-specific prices">
              <table className="tbl mb-3"><tbody>
                {p.customerPrices.map((cp) => <tr key={cp.customerId}><td>{cp.customer.businessName || cp.customer.name}</td><td className="text-right font-semibold">{inr(cp.price)}</td></tr>)}
                {p.customerPrices.length === 0 && <tr><td className="text-slate-500">No special prices.</td></tr>}
              </tbody></table>
              <form action={saveCustomerPricesForProduct} className="flex flex-wrap gap-2">
                <input type="hidden" name="productId" value={p.id} />
                <select name="customerId" className="input max-w-xs" required aria-label="Customer"><option value="">Choose customer…</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.businessName || c.name}</option>)}</select>
                <input name="price" className="input w-28" placeholder="₹ (0 = remove)" aria-label="Price" />
                <button className="btn-ghost btn-sm">Save</button>
              </form>
            </Section>
          )}
          <Section title="Danger zone">
            <div className="flex flex-wrap gap-2">
              <form action={duplicateProduct}><input type="hidden" name="id" value={p.id} /><button className="btn-ghost btn-sm">Duplicate product</button></form>
              {can(viewer, "products.delete") && <form action={deleteProduct}><input type="hidden" name="id" value={p.id} /><button className="btn-danger btn-sm">Delete product</button></form>}
              <Link href={`/admin/inventory?q=${encodeURIComponent(p.sku)}`} className="btn-ghost btn-sm">Stock & ledger</Link>
            </div>
            <p className="mt-2 text-xs text-slate-500">Products that appear on orders are archived instead of deleted, to keep invoices intact.</p>
          </Section>
        </div>
      )}
    </div>
  );
}
