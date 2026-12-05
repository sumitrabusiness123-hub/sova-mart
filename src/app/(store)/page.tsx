import Link from "next/link";
import { prisma } from "@/lib/db";
import { getDesign } from "@/lib/design";
import { getSetting } from "@/lib/settings";
import { getBuyer } from "@/lib/buyer";
import { listProducts } from "@/lib/catalog";
import { waLink } from "@/lib/whatsapp";
import { siteUrl } from "@/lib/utils";
import { ProductGrid, SectionHead } from "@/components/store-ui";
import { TrackedWaLink } from "@/components/store-client";

export default async function Home() {
  const [{ design }, business, buyer] = await Promise.all([getDesign(), getSetting("business"), getBuyer()]);
  const now = new Date();
  const [catalogues, latest, newArrivals, bestsellers, offers, categories, brands] = await Promise.all([
    prisma.catalogue.findMany({
      where: { isActive: true, type: { notIn: ["PRIVATE", "CUSTOMER_SPECIFIC"] }, OR: [{ validUntil: null }, { validUntil: { gte: now } }] },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }], take: 6, include: { _count: { select: { products: true } } },
    }),
    listProducts(buyer, { sort: "new", perPage: 10 }),
    listProducts(buyer, { flag: "new", perPage: 10 }),
    listProducts(buyer, { flag: "bestseller", perPage: 10 }),
    listProducts(buyer, { flag: "offers", perPage: 10 }),
    prisma.category.findMany({ where: { isActive: true, parentId: null }, orderBy: { sortOrder: "asc" }, take: 12, include: { _count: { select: { products: true } } } }),
    prisma.brand.findMany({ where: { isFeatured: true }, take: 12 }),
  ]);
  const banners = design.banners.filter((b) => b.active);

  const blocks: Record<string, React.ReactNode> = {
    banners: banners.length > 0 && (
      <div className="no-scrollbar flex snap-x snap-mandatory gap-4 overflow-x-auto">
        {banners.map((b) => (
          <Link key={b.id} href={b.link || "/products"} className="relative block aspect-[16/7] min-w-[88%] snap-start overflow-hidden rounded-[var(--radius)] bg-brand sm:min-w-[60%]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {b.image && <img src={b.image} alt={b.title} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />}
            <div className="absolute inset-0 bg-gradient-to-r from-black/60 to-transparent" />
            <div className="relative flex h-full max-w-md flex-col justify-end p-6 text-white">
              <p className="text-2xl font-extrabold leading-tight sm:text-3xl">{b.title}</p>
              {b.subtitle && <p className="mt-1 text-sm text-white/85">{b.subtitle}</p>}
              {b.cta && <span className="btn-accent mt-3 w-fit">{b.cta}</span>}
            </div>
          </Link>
        ))}
      </div>
    ),
    catalogues: catalogues.length > 0 && (
      <>
        <SectionHead title="Featured catalogues" href="/catalogues" sub="Curated collections with live wholesale pricing" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalogues.map((c) => (
            <Link key={c.id} href={`/c/${c.slug}`} className="card group overflow-hidden fade-in">
              <div className="relative aspect-[16/9] overflow-hidden bg-gradient-to-br from-brand to-accent">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.coverImage && <img src={c.coverImage} alt={c.name} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />}
                {c.visibility !== "PUBLIC" && <span className="badge absolute right-3 top-3 bg-white/90 text-slate-800">🔒 Members</span>}
              </div>
              <div className="p-4">
                <p className="font-bold text-slate-900 group-hover:text-brand">{c.name}</p>
                <p className="text-xs text-slate-500">{c._count.products} products · {c.type.replace(/_/g, " ").toLowerCase()}</p>
              </div>
            </Link>
          ))}
        </div>
      </>
    ),
    latest: latest.cards.length > 0 && (<><SectionHead title="Latest products" href="/products" /><ProductGrid cards={latest.cards} /></>),
    newArrivals: newArrivals.cards.length > 0 && (<><SectionHead title="New arrivals" href="/products?flag=new" /><ProductGrid cards={newArrivals.cards} /></>),
    bestsellers: bestsellers.cards.length > 0 && (<><SectionHead title="Wholesale bestsellers" href="/products?flag=bestseller" /><ProductGrid cards={bestsellers.cards} /></>),
    offers: offers.cards.length > 0 && (
      <div className="rounded-[var(--radius)] bg-accent/10 p-4 sm:p-6">
        <SectionHead title={design.promo.title || "Special wholesale offers"} href={design.promo.link || "/products?flag=offers"} sub={design.promo.text} />
        <ProductGrid cards={offers.cards} />
      </div>
    ),
    categories: categories.length > 0 && (
      <>
        <SectionHead title="Shop by category" href="/categories" />
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {categories.map((c) => (
            <Link key={c.id} href={`/category/${c.slug}`} className="card flex flex-col items-center gap-2 p-3 text-center transition hover:-translate-y-0.5 hover:border-brand">
              {c.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={c.image} alt="" loading="lazy" className="h-16 w-16 rounded-full object-cover" />
                : <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand/10 text-xl font-bold text-brand">{c.name[0]}</span>}
              <span className="text-xs font-semibold leading-tight text-slate-800 sm:text-sm">{c.name}</span>
              <span className="text-[11px] text-slate-400">{c._count.products} items</span>
            </Link>
          ))}
        </div>
      </>
    ),
    brands: brands.length > 0 && (
      <>
        <SectionHead title="Featured brands" />
        <div className="no-scrollbar flex gap-3 overflow-x-auto">
          {brands.map((b) => (
            <Link key={b.id} href={`/products?brand=${b.slug}`} className="card flex h-20 min-w-36 items-center justify-center px-4 hover:border-brand">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {b.logo ? <img src={b.logo} alt={b.name} className="max-h-12 max-w-28 object-contain" loading="lazy" /> : <span className="font-bold text-slate-700">{b.name}</span>}
            </Link>
          ))}
        </div>
      </>
    ),
    bulk: (
      <div className="grid items-center gap-6 rounded-[var(--radius)] bg-brand p-6 text-white sm:p-10 md:grid-cols-[1.4fr_1fr]">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">Bulk orders</p>
          <h2 className="mt-1 text-2xl font-extrabold sm:text-3xl">{design.bulkPromo.title}</h2>
          <p className="mt-2 text-white/80">{design.bulkPromo.text}</p>
        </div>
        <div className="flex flex-wrap gap-3 md:justify-end">
          <Link href={design.bulkPromo.link || "/register"} className="btn-accent">{design.bulkPromo.cta || "Request a quote"}</Link>
          {business.whatsapp && (
            <TrackedWaLink href={waLink(business.whatsapp, "Hello, I would like to place a bulk order.")} className="btn bg-white text-brand">WhatsApp us</TrackedWaLink>
          )}
        </div>
      </div>
    ),
    testimonials: design.testimonials.length > 0 && (
      <>
        <SectionHead title="What our buyers say" />
        <div className="grid gap-4 md:grid-cols-3">
          {design.testimonials.map((t, i) => (
            <figure key={i} className="card p-5">
              <blockquote className="text-slate-700">“{t.text}”</blockquote>
              <figcaption className="mt-3 text-sm font-semibold text-slate-900">{t.name}<span className="block text-xs font-normal text-slate-500">{t.business}</span></figcaption>
            </figure>
          ))}
        </div>
      </>
    ),
  };

  const orgLd = {
    "@context": "https://schema.org", "@type": "Organization", name: business.name, url: siteUrl(),
    telephone: business.phone, address: { "@type": "PostalAddress", streetAddress: business.address, addressRegion: business.state, addressCountry: "IN" },
  };
  const siteLd = { "@context": "https://schema.org", "@type": "WebSite", url: siteUrl(), potentialAction: { "@type": "SearchAction", target: `${siteUrl()}/search?q={q}`, "query-input": "required name=q" } };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([orgLd, siteLd]) }} />
      <section className="relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-accent/20 blur-3xl" />
        <div className="container-x relative py-12 sm:py-20">
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">{business.tagline}</p>
          <h1 className="mt-2 max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight text-brand sm:text-6xl">{design.heroTitle}</h1>
          <p className="mt-4 max-w-2xl text-lg text-slate-600">{design.heroSubtitle}</p>
          <form action="/search" className="mt-6 flex max-w-xl gap-2" role="search">
            <input name="q" type="search" className="input rounded-full px-5 py-3 text-base" placeholder="Search by product, SKU or category" aria-label="Search" />
            <button className="btn-primary px-6">Search</button>
          </form>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/catalogues" className="btn-accent">Browse catalogues</Link>
            {!buyer.viewer.user && <Link href="/register" className="btn-ghost">Register for wholesale prices</Link>}
            {buyer.viewer.customer?.status === "PENDING" && <span className="badge bg-amber-100 px-3 py-2 text-amber-900">Your account is awaiting approval</span>}
          </div>
        </div>
      </section>
      <div className="container-x space-y-14">
        {design.sections.filter((s) => s.enabled && blocks[s.key]).map((s) => <section key={s.key}>{blocks[s.key]}</section>)}
      </div>
    </>
  );
}
