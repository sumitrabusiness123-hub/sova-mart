"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { bool, randomToken, str } from "@/lib/utils";
import { DEFAULT_SECTIONS, FONT_OPTIONS, getSetting, saveSetting, THEME_PRESETS, type SiteDesign } from "@/lib/settings";
import { saveImage, UploadError } from "@/lib/storage";

const back = (m: string, kind: "ok" | "err" = "ok") => redirect(`/admin/design?${kind}=${encodeURIComponent(m)}`);
const color = (v: FormDataEntryValue | null, def: string) => { const s = str(v, 9); return /^#[0-9a-fA-F]{6}$/.test(s) ? s : def; };
const safeLink = (s: string) => (s.startsWith("/") || /^https:\/\//.test(s) ? s : "");

export async function saveDraft(fd: FormData) {
  const v = await requireStaff("design.edit");
  const d = await getSetting("site.draft");
  const preset = str(fd.get("preset"), 20);
  let theme = { ...d.theme };
  if (preset && preset !== d.theme.preset && THEME_PRESETS[preset]) theme = { ...THEME_PRESETS[preset] };
  else theme = {
    preset: preset || "custom", primary: color(fd.get("primary"), d.theme.primary), accent: color(fd.get("accent"), d.theme.accent),
    background: color(fd.get("background"), d.theme.background), font: FONT_OPTIONS.includes(str(fd.get("font"))) ? str(fd.get("font")) : d.theme.font,
    radius: Math.max(0, Math.min(32, parseInt(str(fd.get("radius")), 10) || 0)),
  };
  let logo = d.logo;
  try {
    const f = fd.get("logoFile");
    if (f instanceof File && f.size > 0) logo = await saveImage(f, { maxWidth: 600 });
  } catch (e) { back(e instanceof UploadError ? e.message : "Logo upload failed", "err"); }
  if (bool(fd.get("removeLogo"))) logo = "";

  const lines = (k: string, max = 4000) => str(fd.get(k), max).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const headerLinks = lines("headerLinks").slice(0, 8).map((l) => { const [label, href] = l.split("|").map((x) => x.trim()); return { label: (label || "").slice(0, 30), href: safeLink(href || "") }; }).filter((l) => l.label && l.href);
  const testimonials = lines("testimonials", 8000).slice(0, 12).map((l) => { const [name, business, ...text] = l.split("|").map((x) => x.trim()); return { name: name || "", business: business || "", text: text.join(" | ").slice(0, 400) }; }).filter((t) => t.name && t.text);
  const order = DEFAULT_SECTIONS.map((s) => s.key).sort((a, b) => (parseInt(str(fd.get(`order_${a}`)), 10) || 0) - (parseInt(str(fd.get(`order_${b}`)), 10) || 0));
  const sections = order.map((key) => ({ key, title: str(fd.get(`title_${key}`), 60) || DEFAULT_SECTIONS.find((s) => s.key === key)!.title, enabled: bool(fd.get(`on_${key}`)) }));
  const banners = d.banners.map((b) => ({
    ...b, title: str(fd.get(`b_title_${b.id}`), 80), subtitle: str(fd.get(`b_sub_${b.id}`), 160), cta: str(fd.get(`b_cta_${b.id}`), 30),
    link: safeLink(str(fd.get(`b_link_${b.id}`), 300)), active: bool(fd.get(`b_on_${b.id}`)),
  }));

  const next: SiteDesign = {
    ...d, logo, theme, headerLinks, testimonials, sections, banners,
    announcement: str(fd.get("announcement"), 200), heroTitle: str(fd.get("heroTitle"), 120), heroSubtitle: str(fd.get("heroSubtitle"), 300),
    promo: { title: str(fd.get("promoTitle"), 80), text: str(fd.get("promoText"), 200), cta: str(fd.get("promoCta"), 30), link: safeLink(str(fd.get("promoLink"), 300)) },
    bulkPromo: { title: str(fd.get("bulkTitle"), 80), text: str(fd.get("bulkText"), 400), cta: str(fd.get("bulkCta"), 30), link: safeLink(str(fd.get("bulkLink"), 300)) },
    footerAbout: str(fd.get("footerAbout"), 500),
    social: Object.fromEntries((["facebook", "instagram", "youtube", "x", "linkedin"] as const).map((k) => [k, /^https:\/\//.test(str(fd.get(`social_${k}`), 300)) ? str(fd.get(`social_${k}`), 300) : ""])) as SiteDesign["social"],
  };
  await saveSetting("site.draft", next);
  await audit(v.user.id, "design.draft", "Setting", "site.draft");
  if (fd.get("intent") === "publish") return publishNow(v.user.id);
  revalidatePath("/", "layout");
  back("Draft saved. Turn on preview to see it on the live site (only you see it).");
}

async function publishNow(userId: string) {
  await saveSetting("site.published", await getSetting("site.draft"));
  await audit(userId, "design.publish", "Setting", "site.published");
  revalidatePath("/", "layout");
  back("Published — visitors now see the new design.");
}

export async function publishDesign() {
  const v = await requireStaff("design.edit");
  await publishNow(v.user.id);
}

export async function discardDraft() {
  const v = await requireStaff("design.edit");
  await saveSetting("site.draft", await getSetting("site.published"));
  await audit(v.user.id, "design.discard", "Setting", "site.draft");
  revalidatePath("/", "layout");
  back("Draft reset to the published design.");
}

export async function togglePreview() {
  await requireStaff("design.edit");
  const jar = await cookies();
  const on = jar.get("sm_preview")?.value === "1";
  if (on) jar.delete("sm_preview");
  else jar.set("sm_preview", "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 8 });
  revalidatePath("/", "layout");
  back(on ? "Preview off — you see the published site." : "Preview on — the storefront shows your draft (only for you).");
}

export async function addBanner(fd: FormData) {
  const v = await requireStaff("design.edit");
  const f = fd.get("image");
  if (!(f instanceof File) || f.size === 0) back("Choose a banner image.", "err");
  let image = "";
  try { image = await saveImage(f as File, { maxWidth: 2000 }); } catch (e) { back(e instanceof UploadError ? e.message : "Upload failed", "err"); }
  const d = await getSetting("site.draft");
  d.banners = [...d.banners, { id: randomToken(6), image, title: str(fd.get("title"), 80), subtitle: str(fd.get("subtitle"), 160), cta: str(fd.get("cta"), 30), link: safeLink(str(fd.get("link"), 300)), active: true }].slice(0, 10);
  await saveSetting("site.draft", d);
  await audit(v.user.id, "design.banner_add", "Setting", "site.draft");
  back("Banner added to the draft.");
}

export async function bannerAction(fd: FormData) {
  await requireStaff("design.edit");
  const d = await getSetting("site.draft");
  const [op, id] = str(fd.get("bannerOp"), 40).split(":");
  const i = d.banners.findIndex((b) => b.id === id);
  if (i < 0) back("Banner not found.", "err");
  if (op === "remove") d.banners.splice(i, 1);
  if (op === "up" && i > 0) [d.banners[i - 1], d.banners[i]] = [d.banners[i], d.banners[i - 1]];
  if (op === "down" && i < d.banners.length - 1) [d.banners[i + 1], d.banners[i]] = [d.banners[i], d.banners[i + 1]];
  await saveSetting("site.draft", d);
  back("Banners updated in the draft.");
}
