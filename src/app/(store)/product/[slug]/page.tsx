import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { checkCatalogueAccess, getBuyer, priceForBuyer, productPricingInclude } from "@/lib/buyer";
import { productScope } from "@/lib/catalog";
import { slabsFor, TIER_LABEL } from "@/lib/pricing";
import { availableByVariant } from "@/lib/inventory";
import { getSetting } from "@/lib/settings";
import { waLink } from "@/lib/whatsapp";
import { track } from "@/lib/analytics";
import { inr } from "@/lib/money";
import { siteUrl } from "@/lib/utils";
import { BulkOrder } from "@/components/bulk-order";
import { EnquiryForm } from "@/components/forms-client";
import { ShareButton, TrackedWaLink, WishlistButton } from "@/components/store-client";
import { Gallery } from "@/components/gallery";

type P = { params: Promise<{ slug: string }>; searchParams: Promise<{ c?: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const p = await prisma.product.findUnique({ where: { slug: (await params).slug }, include: { images: { take: 1, orderBy: { sortOrder: "asc" } } } });
  if (!p || p.status !== "ACTIVE") return {};
  return {
    title: p.seoTitle || p.name,
    description: p.seoDescription || p.description?.slice(0, 160) || undefined,
    alternates: { canonical: `/product/${p.slug}` },
    openGraph: { title: p.name, description: p.description?.slice(0, 160) || undefined, images: p.images[0] ? [p.images[0].url] : undefined },
  };
}

function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

export default async function Page({ params, searchParams }: P) {
  const { slug } = await params;
  const { c: catalogueId } = await searchParams;
  const buyer = await getBuyer();
  const p = await prisma.product.findFirst({
    where: { slug, ...productScope(buyer) },
    include: {
      ...productPricingInclude(buyer),
      images: { orderBy: { sortOrder: "asc" } },
      variants: { where: { isActive: true }, orderBy: { sortOrder: "asc" } },
      brand: true, category: true, subcategory: true,
    },
  });
  if (!p) notFound();
  await track(buyer.viewer, "PRODUCT_VIEW", { productId: p.id, catalogueId: catalogueId || null });

  // Catalogue context: only honoured when the buyer may open that catalogue
  let catCtx: { price: number | null; discountPercent: number; moq: number | null } | null = null;
  let catName: string | null = null;
  if (catalogueId) {
    const cat = await prisma.catalogue.findUnique({ where: { id: catalogueId }, include: { access: true, products: { where: { productId: p.id } } } });
    if (cat && cat.products.length && (await checkCatalogueAccess(cat, buyer)).ok) {
      catCtx = { price: cat.products[0].price, discountPercent: cat.discountPercent, moq: cat.products[0].moq };
      catName = cat.name;
    }
  }
  const commerce = await getSetting("commerce");
  const business = await getSetting("business");
  const moq = catCtx?.moq ?? p.moq;
  const packSize = p.packType === "CARTON" && p.unitsPerCarton ? p.unitsPerCarton : p.packSize;
  const base = buyer.showPrices ? await priceForBuyer(buyer, p, Math.max(1, moq), 0, catCtx) : null;
  const slabs = buyer.showPrices ? slabsFor(p, buyer.tier) : [];
  const slabRows = await Promise.all(slabs.map(async (s, i) => ({
    range: `${s.minQty}${slabs[i + 1] ? `–${slabs[i + 1].minQty - 1}` : "+"}`,
    price: (await priceForBuyer(buyer, p, s.minQty, 0, catCtx)).unitPrice,
  })));
  const stock = commerce.allowBackorder ? null : await availableByVariant(p.variants.map((v) => v.id));
  const optionNames = Array.isArray(p.optionNames) ? (p.optionNames as string[]) : [];
  const variants = p.variants.map((v) => ({
    id: v.id, name: v.name, sku: v.sku, options: (v.options as Record<string, string>) ?? null,
    available: stock ? stock.get(v.id)?.available ?? 0 : null,
  }));
  const wished = buyer.viewer.customer
    ? !!(await prisma.wishlistItem.findUnique({ where: { customerId_productId: { customerId: buyer.viewer.customer.id, productId: p.id } } }))
    : false;
  const url = siteUrl(`/product/${p.slug}`);
  const waText = `Hello, I'm interested in:\n*${p.name}*\nSKU: ${p.sku}\n${url}\nPlease share wholesale price and availability.`;
  const yt = p.videoUrl ? youtubeId(p.videoUrl) : null;

  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.sku, gtin: p.barcode || undefined,
    description: p.description || undefined, image: p.images.map((i) => (i.url.startsWith("http") ? i.url : siteUrl(i.url))),
    brand: p.brand ? { "@type": "Brand", name: p.brand.name } : undefined, category: p.category?.name,
    offers: commerce.showPricesToGuests && p.retailPrice > 0 ? {
      "@type": "Offer", priceCurrency: "INR", price: (p.retailPrice / 100).toFixed(2), url,
      availability: "https://schema.org/InStock", seller: { "@type": "Organization", name: business.name },
    } : undefined,
  };

  return (
    <div className="container-x py-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <nav className="mb-4 text-xs text-slate-500" aria-label="Breadcrumb">
        <Link href="/">Home</Link> / {p.category ? <><Link href={`/category/${p.category.slug}`}>{p.category.name}</Link> / </> : null}<span className="text-slate-700">{p.name}</span>
      </nav>
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <Gallery images={p.images.map((i) => ({ url: i.url, alt: i.alt || p.name }))} name={p.name} />
          {(yt || (p.videoUrl && /\.(mp4|webm)$/i.test(p.videoUrl))) && (
            <div className="mt-4 overflow-hidden rounded-[var(--radius)] bg-black">
              {yt
                ? <iframe className="aspect-video w-full" src={`https://www.youtube-nocookie.com/embed/${yt}`} title={`${p.name} video`} loading="lazy" allowFullScreen />
                : <video className="aspect-video w-full" src={p.videoUrl!} controls preload="none" />}
            </div>
          )}
        </div>
        <div className="space-y-5">
          <div>
            {p.brand && <Link href={`/products?brand=${p.brand.slug}`} className="text-sm font-semibold uppercase tracking-wider text-accent">{p.brand.name}</Link>}
            <h1 className="mt-1 text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl">{p.name}</h1>
            <p className="mt-1 text-xs text-slate-500">SKU {p.sku}{p.barcode ? ` · Barcode ${p.barcode}` : ""}{catName ? ` · from catalogue “${catName}”` : ""}</p>
          </div>

          {base ? (
            <div className="card p-4">
              <div className="flex flex-wrap items-baseline gap-3">
                <span className="text-3xl font-extrabold text-slate-900">{inr(base.unitPrice)}</span>
                {base.mrp > base.unitPrice && <span className="text-slate-400 line-through">MRP {inr(base.mrp)}</span>}
                <span className="badge bg-emerald-100 text-emerald-800">{base.rule}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {commerce.pricesIncludeGst ? "Inclusive of" : "Excluding"} GST ({p.gstRate}%) · {TIER_LABEL[buyer.tier]} buyer
                {!buyer.approved && !buyer.viewer.isStaff && <> · <Link href={buyer.viewer.user ? "/account" : "/register"} className="font-semibold text-brand underline">Get wholesale prices</Link></>}
              </p>
              {slabRows.length > 0 && (
                <table className="mt-3 w-full max-w-sm text-sm">
                  <caption className="mb-1 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">Quantity pricing</caption>
                  <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Quantity</th><th className="py-1 text-right">Price per unit</th></tr></thead>
                  <tbody>{slabRows.map((r) => <tr key={r.range} className="border-t border-slate-100"><td className="py-1">{r.range}</td><td className="py-1 text-right font-semibold">{inr(r.price)}</td></tr>)}</tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="card p-4 text-sm"><Link href={`/login?next=/product/${p.slug}`} className="font-semibold text-brand underline">Log in</Link> or <Link href="/register" className="font-semibold text-brand underline">register</Link> to see prices.</div>
          )}

          <div className="card p-4">
            <BulkOrder productId={p.id} variants={variants} optionNames={optionNames} moq={moq} packSize={packSize}
              packLabel={p.packType.toLowerCase() + "s"} catalogueId={catCtx ? catalogueId : null} showPrices={buyer.showPrices} />
          </div>

          <div className="flex flex-wrap gap-2">
            <TrackedWaLink href={waLink(business.whatsapp, waText)} productId={p.id} className="btn-wa">Enquire on WhatsApp</TrackedWaLink>
            <WishlistButton productId={p.id} initial={wished} />
            <ShareButton url={url} title={p.name} />
          </div>

          {p.description && <div className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.description}</div>}

          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-slate-50 p-4 text-sm">
            {[
              ["Category", [p.category?.name, p.subcategory?.name].filter(Boolean).join(" › ")],
              ["Manufacturer", p.manufacturer],
              ["HSN code", p.hsnCode],
              ["GST", `${p.gstRate}%`],
              ["Minimum order", `${moq} pcs`],
              ["Pack", packSize > 1 ? `${p.packType.toLowerCase()} of ${packSize}` : "Single piece"],
              ["Weight", p.weightGrams ? `${p.weightGrams} g` : null],
              ["Dimensions", p.lengthCm ? `${p.lengthCm} × ${p.widthCm ?? "–"} × ${p.heightCm ?? "–"} cm` : null],
              ["Shipping", p.shippingInfo],
            ].filter(([, v]) => v).map(([k, v]) => (<div key={k as string}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium text-slate-800">{v}</dd></div>))}
          </dl>

          <div className="card p-4">
            <h2 className="mb-2 font-bold">Send an enquiry</h2>
            <EnquiryForm productId={p.id} catalogueId={catCtx ? catalogueId : undefined} defaults={{ name: buyer.viewer.customer?.name, mobile: buyer.viewer.customer?.mobile }} />
          </div>
        </div>
      </div>
    </div>
  );
}
