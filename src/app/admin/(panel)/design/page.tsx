import { cookies } from "next/headers";
import { requireStaff } from "@/lib/auth";
import { FONT_OPTIONS, getSetting, THEME_PRESETS } from "@/lib/settings";
import { Check, Field, Flash, PageHead, Section } from "@/components/admin-ui";
import { addBanner, bannerAction, discardDraft, publishDesign, saveDraft, togglePreview } from "./actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaff("design.edit");
  const sp = await searchParams;
  const [d, pub] = await Promise.all([getSetting("site.draft"), getSetting("site.published")]);
  const preview = (await cookies()).get("sm_preview")?.value === "1";
  const unpublished = JSON.stringify(d) !== JSON.stringify(pub);

  return (
    <div>
      <PageHead title="Website design" sub={<>Edit a draft, preview it on the real storefront, then publish. {unpublished ? <b className="text-amber-700">The draft has unpublished changes.</b> : "Draft and live site are identical."}</>} actions={<>
        <form action={togglePreview}><button className="btn-ghost btn-sm">{preview ? "Turn preview off" : "Preview draft on site"}</button></form>
        {unpublished && <form action={discardDraft}><button className="btn-ghost btn-sm">Discard draft</button></form>}
        <form action={publishDesign}><button className="btn-primary btn-sm" disabled={!unpublished}>Publish</button></form>
      </>} />
      <Flash sp={sp} />

      <div className="grid gap-5 2xl:grid-cols-2">
        <form action={saveDraft} className="space-y-5">
          <Section title="Brand & theme">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-3">
                <span className="label">Preset</span>
                <div className="flex flex-wrap gap-2">
                  {Object.values(THEME_PRESETS).map((t) => (
                    <label key={t.preset} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm has-[:checked]:border-brand">
                      <input type="radio" name="preset" value={t.preset} defaultChecked={d.theme.preset === t.preset} />
                      <span className="h-4 w-4 rounded-full" style={{ background: t.primary }} /><span className="h-4 w-4 rounded-full" style={{ background: t.accent }} />{t.preset}
                    </label>
                  ))}
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm has-[:checked]:border-brand"><input type="radio" name="preset" value="custom" defaultChecked={!THEME_PRESETS[d.theme.preset]} />custom (below)</label>
                </div>
              </div>
              <div><label className="label" htmlFor="pc">Primary colour</label><input id="pc" type="color" name="primary" defaultValue={d.theme.primary} className="h-10 w-full rounded-lg" /></div>
              <div><label className="label" htmlFor="ac">Accent colour</label><input id="ac" type="color" name="accent" defaultValue={d.theme.accent} className="h-10 w-full rounded-lg" /></div>
              <div><label className="label" htmlFor="bg">Background</label><input id="bg" type="color" name="background" defaultValue={d.theme.background} className="h-10 w-full rounded-lg" /></div>
              <div><label className="label" htmlFor="ft">Font</label><select id="ft" name="font" defaultValue={d.theme.font} className="input">{FONT_OPTIONS.map((f) => <option key={f}>{f}</option>)}</select></div>
              <Field name="radius" label="Corner radius (px)" type="number" min={0} max={32} defaultValue={d.theme.radius} />
              <div>
                <label className="label" htmlFor="lg">Logo</label><input id="lg" type="file" name="logoFile" accept="image/*" className="text-sm" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {d.logo && <div className="mt-2 flex items-center gap-2"><img src={d.logo} alt="Current logo" className="h-8" /><Check name="removeLogo" label="Remove" /></div>}
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Choosing a different preset replaces the colours and font; choose “custom” to keep your own values.</p>
          </Section>

          <Section title="Header & hero">
            <div className="space-y-3">
              <Field name="announcement" label="Announcement bar" defaultValue={d.announcement} />
              <div><label className="label" htmlFor="hl">Header menu (one per line: Label | /link)</label><textarea id="hl" name="headerLinks" className="input min-h-24 font-mono text-sm" defaultValue={d.headerLinks.map((l) => `${l.label} | ${l.href}`).join("\n")} /></div>
              <Field name="heroTitle" label="Hero title (shown when there are no banners)" defaultValue={d.heroTitle} />
              <Field name="heroSubtitle" label="Hero subtitle" type="textarea" defaultValue={d.heroSubtitle} />
            </div>
          </Section>

          {d.banners.length > 0 && (
            <Section title="Banners">
              <div className="space-y-3">
                {d.banners.map((b) => (
                  <div key={b.id} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[120px_1fr]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={b.image} alt="" className="h-20 w-full rounded-lg object-cover" />
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input name={`b_title_${b.id}`} defaultValue={b.title} placeholder="Title" className="input" aria-label="Banner title" />
                      <input name={`b_sub_${b.id}`} defaultValue={b.subtitle} placeholder="Subtitle" className="input" aria-label="Banner subtitle" />
                      <input name={`b_cta_${b.id}`} defaultValue={b.cta} placeholder="Button text" className="input" aria-label="Button text" />
                      <input name={`b_link_${b.id}`} defaultValue={b.link} placeholder="/catalogues" className="input" aria-label="Banner link" />
                      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`b_on_${b.id}`} defaultChecked={b.active} /> Show</label>
                      <div className="flex gap-2 text-xs">
                        {(["up", "down", "remove"] as const).map((op) => <button key={op} formAction={bannerAction} name="bannerOp" value={`${op}:${b.id}`} className={op === "remove" ? "text-red-600" : "text-brand"}>{op === "up" ? "Move up" : op === "down" ? "Move down" : "Remove"}</button>)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Homepage sections">
            <p className="mb-2 text-xs text-slate-500">Turn sections on/off, rename them and set their order (lower first).</p>
            <table className="tbl">
              <thead><tr><th>Show</th><th>Order</th><th>Title</th></tr></thead>
              <tbody>
                {d.sections.map((s, i) => (
                  <tr key={s.key}>
                    <td><input type="checkbox" name={`on_${s.key}`} defaultChecked={s.enabled} aria-label={`Show ${s.title}`} /></td>
                    <td><input type="number" name={`order_${s.key}`} defaultValue={(i + 1) * 10} className="input w-20" aria-label="Order" /></td>
                    <td><input name={`title_${s.key}`} defaultValue={s.title} className="input" aria-label="Section title" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>

          <Section title="Promotions">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field name="promoTitle" label="Offers block title" defaultValue={d.promo.title} />
              <Field name="promoCta" label="Offers button" defaultValue={d.promo.cta} />
              <Field name="promoText" label="Offers text" defaultValue={d.promo.text} />
              <Field name="promoLink" label="Offers link" defaultValue={d.promo.link} />
              <Field name="bulkTitle" label="Bulk order block title" defaultValue={d.bulkPromo.title} />
              <Field name="bulkCta" label="Bulk button" defaultValue={d.bulkPromo.cta} />
              <Field name="bulkText" label="Bulk text" type="textarea" defaultValue={d.bulkPromo.text} />
              <Field name="bulkLink" label="Bulk link" defaultValue={d.bulkPromo.link} />
            </div>
          </Section>

          <Section title="Testimonials & footer">
            <div className="space-y-3">
              <div><label className="label" htmlFor="ts">Testimonials (one per line: Name | Business | Text)</label><textarea id="ts" name="testimonials" className="input min-h-28 text-sm" defaultValue={d.testimonials.map((t) => `${t.name} | ${t.business} | ${t.text}`).join("\n")} /></div>
              <p className="text-xs text-slate-500">Use only real feedback you have permission to publish.</p>
              <Field name="footerAbout" label="Footer about text" type="textarea" defaultValue={d.footerAbout} />
              <div className="grid gap-3 sm:grid-cols-2">
                {(["facebook", "instagram", "youtube", "x", "linkedin"] as const).map((k) => <Field key={k} name={`social_${k}`} label={`${k} URL`} defaultValue={d.social[k]} placeholder="https://" />)}
              </div>
            </div>
          </Section>

          <div className="sticky bottom-0 flex gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 backdrop-blur">
            <button className="btn-primary" name="intent" value="draft">Save draft</button>
            <button className="btn-ghost" name="intent" value="publish">Save & publish</button>
          </div>
        </form>

        <div className="space-y-5">
          <Section title="Add banner">
            <form action={addBanner} className="grid gap-2 sm:grid-cols-2">
              <input type="file" name="image" accept="image/*" required className="text-sm sm:col-span-2" aria-label="Banner image" />
              <input name="title" placeholder="Title" className="input" aria-label="Title" />
              <input name="subtitle" placeholder="Subtitle" className="input" aria-label="Subtitle" />
              <input name="cta" placeholder="Button text" className="input" aria-label="Button text" />
              <input name="link" placeholder="/catalogues/diwali" className="input" aria-label="Link" />
              <button className="btn-primary btn-sm">Upload banner</button>
            </form>
            <p className="mt-2 text-xs text-slate-500">Recommended 1600×600. Images are resized and converted to WebP.</p>
          </Section>
          <Section title={preview ? "Live preview (draft)" : "Live preview (published)"} actions={<a href="/" target="_blank" className="text-xs text-brand underline">Open in new tab ↗</a>}>
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <iframe src="/" title="Storefront preview" className="h-[900px] w-full" />
            </div>
            {!preview && <p className="mt-2 text-xs text-slate-500">Turn on “Preview draft on site” to see unpublished changes here.</p>}
          </Section>
        </div>
      </div>
    </div>
  );
}
