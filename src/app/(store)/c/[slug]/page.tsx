import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { checkCatalogueAccess, getBuyer, isListed } from "@/lib/buyer";
import { catalogueCards } from "@/lib/catalog";
import { getSetting } from "@/lib/settings";
import { fill, waLink } from "@/lib/whatsapp";
import { track } from "@/lib/analytics";
import { inr } from "@/lib/money";
import { siteUrl } from "@/lib/utils";
import { LayoutSwitch, Notice, ProductGrid } from "@/components/store-ui";
import { CatalogueTimer, ShareButton, TrackedWaLink } from "@/components/store-client";
import { CatalogueUnlock } from "@/components/forms-client";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ layout?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const c = await prisma.catalogue.findUnique({ where: { slug: (await params).slug } });
  if (!c) return {};
  const listed = isListed(c) && c.visibility === "PUBLIC";
  return {
    title: c.seoTitle || c.name,
    description: c.seoDescription || c.description || undefined,
    alternates: { canonical: `/c/${c.slug}` },
    robots: listed ? undefined : { index: false, follow: false },
    openGraph: { title: c.name, description: c.description || undefined, images: c.coverImage ? [c.coverImage] : undefined },
  };
}

const REASONS: Record<string, string> = {
  inactive: "This catalogue is not available right now.",
  expired: "This catalogue is outside its validity period.",
  blocked: "Your account does not have access to this catalogue.",
  restricted: "This catalogue is not assigned to your account.",
  login: "Please log in with an approved wholesale account to open this catalogue.",
  approval: "Your account is awaiting approval. You can open this catalogue once approved.",
  not_selected: "This catalogue is shared with selected buyers only.",
};

export default async function Page({ params, searchParams }: P) {
  const { slug } = await params;
  const sp = await searchParams;
  const cat = await prisma.catalogue.findUnique({ where: { slug }, include: { access: true } });
  if (!cat) notFound();
  const buyer = await getBuyer();
  const access = await checkCatalogueAccess(cat, buyer);
  const shareUrl = siteUrl(`/c/${cat.slug}`);

  if (!access.ok) {
    return (
      <div className="container-x max-w-lg py-16">
        <div className="card p-6 text-center">
          <p className="text-3xl">🔒</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">{cat.name}</h1>
          {access.reason === "password" || access.reason === "otp" ? (
            <div className="mt-4 text-left"><CatalogueUnlock catalogueId={cat.id} mode={access.reason} /></div>
          ) : (
            <>
              <p className="mt-3 text-slate-600">{REASONS[access.reason]}</p>
              {(access.reason === "login" || access.reason === "approval") && !buyer.viewer.user && (
                <div className="mt-4 flex justify-center gap-2">
                  <Link href={`/login?next=/c/${cat.slug}`} className="btn-primary">Log in</Link>
                  <Link href="/register" className="btn-ghost">Register</Link>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  await track(buyer.viewer, "CATALOGUE_OPEN", { catalogueId: cat.id });
  const cards = await catalogueCards(buyer, cat.id, cat.discountPercent);
  const layout = (["GRID", "LIST", "MAGAZINE"].includes(sp.layout || "") ? sp.layout : cat.layout) as "GRID" | "LIST" | "MAGAZINE";
  const wa = await getSetting("whatsapp");
  const shareText = fill(wa.catalogueTemplate, { catalogue: cat.name, link: shareUrl });
  const now = new Date();

  return (
    <div>
      <CatalogueTimer catalogueId={cat.id} />
      <section className="relative overflow-hidden bg-brand text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {(cat.bannerImage || cat.coverImage) && <img src={(cat.bannerImage || cat.coverImage)!} alt="" className="absolute inset-0 h-full w-full object-cover opacity-35" />}
        <div className="container-x relative py-10 sm:py-14">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">{cat.type.replace(/_/g, " ")} catalogue</p>
          <h1 className="mt-1 text-3xl font-extrabold sm:text-5xl">{cat.name}</h1>
          {cat.description && <p className="mt-3 max-w-2xl text-white/85">{cat.description}</p>}
          <div className="mt-4 flex flex-wrap gap-2 text-xs">
            <span className="badge bg-white/15 px-3 py-1">{cards.length} products</span>
            {cat.discountPercent > 0 && <span className="badge bg-accent px-3 py-1">Extra {cat.discountPercent}% off</span>}
            {cat.minOrderValue ? <span className="badge bg-white/15 px-3 py-1">Min. order {inr(cat.minOrderValue)}</span> : null}
            {cat.moq ? <span className="badge bg-white/15 px-3 py-1">Min. {cat.moq} pcs total</span> : null}
            {cat.validUntil && <span className="badge bg-white/15 px-3 py-1">Valid till {cat.validUntil.toLocaleDateString("en-IN")}</span>}
            {cat.location && <span className="badge bg-white/15 px-3 py-1">📍 {cat.location}</span>}
          </div>
        </div>
      </section>
      <div className="container-x py-6">
        {buyer.viewer.isStaff && (!cat.isActive || (cat.validUntil && cat.validUntil < now)) && <div className="mb-4"><Notice kind="warn">Staff preview: this catalogue is not visible to buyers right now.</Notice></div>}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <TrackedWaLink href={waLink("", shareText)} catalogueId={cat.id} className="btn-wa btn-sm">Share on WhatsApp</TrackedWaLink>
            <ShareButton url={shareUrl} title={cat.name} />
            <a href={`/api/catalogues/${cat.id}/pdf`} className="btn-ghost btn-sm">Download PDF</a>
            <a href={`/api/catalogues/${cat.id}/qr`} target="_blank" className="btn-ghost btn-sm">QR code</a>
          </div>
          <LayoutSwitch current={layout} base={`/c/${cat.slug}`} />
        </div>
        {!buyer.showPrices && <div className="mb-4"><Notice>Log in with an approved account to see prices.</Notice></div>}
        <ProductGrid cards={cards} layout={layout} catalogueId={cat.id} />
      </div>
    </div>
  );
}
