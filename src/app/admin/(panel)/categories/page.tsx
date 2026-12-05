import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { Check, Field, Flash, PageHead, Pill, Section } from "@/components/admin-ui";
import { deleteBrand, deleteCategory, saveBrand, saveCategory } from "./actions";

type SP = { edit?: string; brand?: string; ok?: string; err?: string };

export default async function Page({ searchParams }: { searchParams: Promise<SP> }) {
  await requireStaff("categories.edit");
  const sp = await searchParams;
  const [cats, brands] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { products: true, subProducts: true } } } }),
    prisma.brand.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { products: true } } } }),
  ]);
  const editing = cats.find((c) => c.id === sp.edit);
  const editingBrand = brands.find((b) => b.id === sp.brand);
  const roots = cats.filter((c) => !c.parentId);
  const childrenOf = (id: string) => cats.filter((c) => c.parentId === id);

  return (
    <div>
      <PageHead title="Categories & brands" sub="Categories nest one level (category → subcategory). They drive storefront navigation, filters and category promotions." />
      <Flash sp={sp} />
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="card overflow-x-auto lg:col-span-3">
          <table className="tbl">
            <thead><tr><th>Category</th><th className="text-right">Products</th><th>Order</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {roots.flatMap((r) => [r, ...childrenOf(r.id)]).concat(cats.filter((c) => c.parentId && !cats.some((p) => p.id === c.parentId))).map((c) => (
                <tr key={c.id}>
                  <td className={c.parentId ? "pl-8" : "font-semibold"}>{c.parentId ? "↳ " : ""}{c.name}<span className="block text-xs font-normal text-slate-500">/category/{c.slug}</span></td>
                  <td className="text-right">{c._count.products + c._count.subProducts}</td>
                  <td>{c.sortOrder}</td>
                  <td><Pill value={c.isActive ? "ACTIVE" : "DRAFT"} /></td>
                  <td className="whitespace-nowrap text-right">
                    <Link href={`/admin/categories?edit=${c.id}`} className="text-xs font-semibold text-brand hover:underline">Edit</Link>
                    <form action={deleteCategory} className="ml-3 inline"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600 hover:underline">Delete</button></form>
                  </td>
                </tr>
              ))}
              {cats.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-slate-500">No categories yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <Section title={editing ? `Edit “${editing.name}”` : "New category"} className="lg:col-span-2" actions={editing && <Link href="/admin/categories" className="text-xs text-slate-500">Cancel</Link>}>
          <form action={saveCategory} className="space-y-3" key={editing?.id ?? "new"}>
            {editing && <input type="hidden" name="id" value={editing.id} />}
            <Field name="name" label="Name" required defaultValue={editing?.name} />
            <Field name="slug" label="Slug" defaultValue={editing?.slug} hint="Leave empty to generate." />
            <div>
              <label className="label" htmlFor="parent">Parent category</label>
              <select id="parent" name="parentId" className="input" defaultValue={editing?.parentId ?? ""}>
                <option value="">— top level —</option>
                {roots.filter((r) => r.id !== editing?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <Field name="description" label="Description" type="textarea" defaultValue={editing?.description} />
            <div className="grid grid-cols-2 gap-3">
              <Field name="sortOrder" label="Sort order" type="number" defaultValue={editing?.sortOrder ?? 0} />
              <Check name="isActive" label="Active" defaultChecked={editing?.isActive ?? true} className="self-end pb-2" />
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {editing?.image && <div className="flex items-center gap-3"><img src={editing.image} alt="" className="h-12 w-12 rounded-lg object-cover" /><Check name="removeImage" label="Remove image" /></div>}
            <div><label className="label" htmlFor="ci">Image</label><input id="ci" type="file" name="imageFile" accept="image/*" className="text-sm" /></div>
            <Field name="seoTitle" label="SEO title" defaultValue={editing?.seoTitle} />
            <Field name="seoDescription" label="SEO description" defaultValue={editing?.seoDescription} />
            <button className="btn-primary btn-sm">{editing ? "Save category" : "Add category"}</button>
          </form>
        </Section>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-bold">Brands</h2>
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="card overflow-x-auto lg:col-span-3">
          <table className="tbl">
            <thead><tr><th>Brand</th><th className="text-right">Products</th><th>Featured</th><th></th></tr></thead>
            <tbody>
              {brands.map((b) => (
                <tr key={b.id}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <td className="flex items-center gap-2">{b.logo && <img src={b.logo} alt="" className="h-8 w-8 rounded object-contain" />}{b.name}</td>
                  <td className="text-right">{b._count.products}</td>
                  <td>{b.isFeatured ? "Yes" : ""}</td>
                  <td className="whitespace-nowrap text-right">
                    <Link href={`/admin/categories?brand=${b.id}`} className="text-xs font-semibold text-brand hover:underline">Edit</Link>
                    <form action={deleteBrand} className="ml-3 inline"><input type="hidden" name="id" value={b.id} /><button className="text-xs text-red-600 hover:underline">Delete</button></form>
                  </td>
                </tr>
              ))}
              {brands.length === 0 && <tr><td colSpan={4} className="p-6 text-center text-slate-500">No brands yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <Section title={editingBrand ? `Edit “${editingBrand.name}”` : "New brand"} className="lg:col-span-2">
          <form action={saveBrand} className="space-y-3" key={editingBrand?.id ?? "new-brand"}>
            {editingBrand && <input type="hidden" name="id" value={editingBrand.id} />}
            <Field name="name" label="Brand name" required defaultValue={editingBrand?.name} />
            <div><label className="label" htmlFor="bl">Logo</label><input id="bl" type="file" name="logoFile" accept="image/*" className="text-sm" /></div>
            <Check name="isFeatured" label="Show in “Shop by brand” on the homepage" defaultChecked={editingBrand?.isFeatured} />
            <button className="btn-primary btn-sm">{editingBrand ? "Save brand" : "Add brand"}</button>
          </form>
        </Section>
      </div>
    </div>
  );
}
