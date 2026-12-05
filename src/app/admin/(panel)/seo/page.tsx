import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { siteUrl, str } from "@/lib/utils";
import { getSetting, saveSetting } from "@/lib/settings";
import { saveImage, UploadError } from "@/lib/storage";
import { Field, Flash, PageHead, Section } from "@/components/admin-ui";

async function saveSeo(fd: FormData) {
  "use server";
  const v = await requireStaff("seo.edit");
  const cur = await getSetting("seo");
  let ogImage = cur.ogImage;
  try {
    const f = fd.get("ogFile");
    if (f instanceof File && f.size > 0) ogImage = await saveImage(f, { maxWidth: 1200 });
  } catch (e) { redirect(`/admin/seo?err=${encodeURIComponent(e instanceof UploadError ? e.message : "Upload failed")}`); }
  await saveSetting("seo", {
    title: str(fd.get("title"), 80) || cur.title, description: str(fd.get("description"), 300), keywords: str(fd.get("keywords"), 300), ogImage,
    robotsDisallow: str(fd.get("robotsDisallow"), 2000), googleVerification: str(fd.get("googleVerification"), 100).replace(/[^\w-]/g, ""),
  });
  await audit(v.user.id, "settings.seo", "Setting", "seo");
  revalidatePath("/", "layout");
  redirect("/admin/seo?ok=SEO+settings+saved");
}

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaff("seo.edit");
  const sp = await searchParams;
  const s = await getSetting("seo");
  return (
    <div>
      <PageHead title="SEO" sub="Site-wide search and social sharing settings. Products, categories, catalogues and pages also have their own SEO title and description." />
      <Flash sp={sp} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Section title="Defaults" className="lg:col-span-2">
          <form action={saveSeo} className="space-y-3">
            <Field name="title" label="Site title" defaultValue={s.title} maxLength={80} hint="Aim for 50–60 characters." />
            <Field name="description" label="Meta description" type="textarea" defaultValue={s.description} maxLength={300} hint="Aim for 140–160 characters." />
            <Field name="keywords" label="Keywords" defaultValue={s.keywords} />
            <div>
              <label className="label" htmlFor="og">Social sharing image (1200×630)</label><input id="og" type="file" name="ogFile" accept="image/*" className="text-sm" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.ogImage && <img src={s.ogImage} alt="Current sharing image" className="mt-2 h-24 rounded-lg" />}
            </div>
            <Field name="googleVerification" label="Google Search Console verification code" defaultValue={s.googleVerification} />
            <Field name="robotsDisallow" label="Extra paths to hide from search engines (one per line, starting with /)" type="textarea" defaultValue={s.robotsDisallow} />
            <button className="btn-primary btn-sm">Save</button>
          </form>
        </Section>
        <Section title="Generated automatically">
          <ul className="space-y-2 text-sm">
            <li><a className="text-brand underline" href="/sitemap.xml" target="_blank">sitemap.xml</a> — public products, categories, public catalogues and pages.</li>
            <li><a className="text-brand underline" href="/robots.txt" target="_blank">robots.txt</a> — admin, account, cart and API are always excluded.</li>
            <li>Product schema (JSON-LD) with price only when the price is public, Organization schema on the homepage, Open Graph and Twitter cards on every page.</li>
            <li>Private and password-protected catalogues are <b>noindex</b> and never listed in the sitemap.</li>
            <li className="text-xs text-slate-500">Submit {siteUrl("/sitemap.xml")} in Google Search Console.</li>
          </ul>
        </Section>
      </div>
    </div>
  );
}
