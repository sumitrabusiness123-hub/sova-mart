import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, fmtDate, optStr, slugify, str } from "@/lib/utils";
import { renderMarkdown } from "@/lib/markdown";
import { Check, Field, Flash, PageHead, Pill, Section } from "@/components/admin-ui";

const RESERVED = ["products", "catalogues", "categories", "category", "product", "c", "s", "r", "cart", "checkout", "login", "register", "account", "admin", "api", "order", "search", "media"];

async function savePage(fd: FormData) {
  "use server";
  const v = await requireStaff("design.edit");
  const id = optStr(fd.get("id"), 40);
  const title = str(fd.get("title"), 120);
  const slug = slugify(str(fd.get("slug"), 80) || title);
  const err = (m: string) => redirect(`/admin/pages?${id ? `edit=${id}&` : "new=1&"}err=${encodeURIComponent(m)}`);
  if (!title) err("Title is required.");
  if (!slug || RESERVED.includes(slug)) err("Choose a different URL slug.");
  if (await prisma.page.findFirst({ where: { slug, ...(id ? { id: { not: id } } : {}) } })) err("That slug is in use.");
  const data = { title, slug, content: str(fd.get("content"), 100000), isPublished: bool(fd.get("isPublished")), showInFooter: bool(fd.get("showInFooter")), seoTitle: optStr(fd.get("seoTitle"), 120), seoDescription: optStr(fd.get("seoDescription"), 300) };
  const p = id ? await prisma.page.update({ where: { id }, data }) : await prisma.page.create({ data });
  await audit(v.user.id, id ? "page.update" : "page.create", "Page", p.id, { slug });
  revalidatePath("/", "layout");
  redirect(`/admin/pages?edit=${p.id}&ok=Saved`);
}

async function deletePage(fd: FormData) {
  "use server";
  const v = await requireStaff("design.edit");
  const p = await prisma.page.delete({ where: { id: str(fd.get("id"), 40) } });
  await audit(v.user.id, "page.delete", "Page", p.id, { slug: p.slug });
  revalidatePath("/", "layout");
  redirect("/admin/pages?ok=Page+deleted");
}

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string; ok?: string; err?: string }> }) {
  await requireStaff("design.edit");
  const sp = await searchParams;
  const pages = await prisma.page.findMany({ orderBy: { title: "asc" } });
  const p = pages.find((x) => x.id === sp.edit);
  const editing = !!p || !!sp.new;
  return (
    <div>
      <PageHead title="Pages" sub="About, contact, terms, privacy, shipping, returns and any other content page. Written in Markdown." actions={<Link href="/admin/pages?new=1" className="btn-primary btn-sm">+ New page</Link>} />
      <Flash sp={sp} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="card overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>Page</th><th>Status</th></tr></thead>
            <tbody>
              {pages.map((x) => (
                <tr key={x.id} className={x.id === p?.id ? "bg-slate-50" : ""}>
                  <td><Link className="font-semibold hover:text-brand" href={`/admin/pages?edit=${x.id}`}>{x.title}</Link><span className="block text-xs text-slate-500">/pages/{x.slug} · {fmtDate(x.updatedAt)}</span></td>
                  <td><Pill value={x.isPublished ? "ACTIVE" : "DRAFT"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editing && (
          <div className="space-y-5 lg:col-span-2">
            <Section title={p ? `Edit “${p.title}”` : "New page"} actions={p && <a className="text-xs text-brand underline" href={`/pages/${p.slug}`} target="_blank">View ↗</a>}>
              <form action={savePage} className="space-y-3" key={p?.id ?? "new"}>
                {p && <input type="hidden" name="id" value={p.id} />}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field name="title" label="Title" required defaultValue={p?.title} />
                  <Field name="slug" label="URL slug" defaultValue={p?.slug} />
                </div>
                <div><label className="label" htmlFor="ct">Content (Markdown: # heading, **bold**, - list, [link](/products))</label><textarea id="ct" name="content" className="input min-h-80 font-mono text-sm" defaultValue={p?.content} /></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field name="seoTitle" label="SEO title" defaultValue={p?.seoTitle} />
                  <Field name="seoDescription" label="SEO description" defaultValue={p?.seoDescription} />
                </div>
                <div className="flex gap-4"><Check name="isPublished" label="Published" defaultChecked={p?.isPublished ?? true} /><Check name="showInFooter" label="Link in footer" defaultChecked={p?.showInFooter ?? true} /></div>
                <div className="flex gap-2"><button className="btn-primary btn-sm">Save page</button></div>
              </form>
              {p && <form action={deletePage} className="mt-3"><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600 hover:underline">Delete page</button></form>}
            </Section>
            {p && <Section title="Preview"><div className="prose-sm" dangerouslySetInnerHTML={{ __html: renderMarkdown(p.content) }} /></Section>}
          </div>
        )}
      </div>
    </div>
  );
}
