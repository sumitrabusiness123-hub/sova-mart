import Link from "next/link";
import { prisma } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { getDesign } from "@/lib/design";
import { getViewer } from "@/lib/auth";
import { waLink } from "@/lib/whatsapp";
import { CartBadge, ConsentBanner, RegisterSW, TrackedWaLink } from "@/components/store-client";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const [{ design, preview }, business, viewer, pages, cats, wa] = await Promise.all([
    getDesign(), getSetting("business"), getViewer(),
    prisma.page.findMany({ where: { isPublished: true, showInFooter: true }, select: { slug: true, title: true }, orderBy: { title: "asc" } }),
    prisma.category.findMany({ where: { isActive: true, parentId: null }, orderBy: { sortOrder: "asc" }, take: 8, select: { name: true, slug: true } }),
    getSetting("whatsapp"),
  ]);
  const waNum = wa.supportNumber || business.whatsapp;
  const social = Object.entries(design.social).filter(([, v]) => !!v);

  return (
    <>
      {preview && (
        <div className="no-print sticky top-0 z-[60] flex items-center justify-center gap-3 bg-amber-400 px-4 py-2 text-sm font-semibold text-amber-950">
          Preview mode — you are seeing unpublished design changes.
          <Link href="/admin/design" className="underline">Back to editor</Link>
        </div>
      )}
      {design.announcement && <div className="bg-brand px-4 py-2 text-center text-xs font-medium text-white/90">{design.announcement}</div>}
      <header className="sticky top-0 z-40 border-b border-slate-200/70 bg-[color-mix(in_srgb,var(--bg)_92%,transparent)] backdrop-blur">
        <div className="container-x flex h-16 items-center gap-3">
          <details className="relative lg:hidden">
            <summary className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full hover:bg-slate-100" aria-label="Menu">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </summary>
            <nav className="absolute left-0 top-12 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
              {design.headerLinks.map((l) => <Link key={l.href + l.label} href={l.href} className="block rounded-lg px-3 py-2 font-medium hover:bg-slate-50">{l.label}</Link>)}
              <hr className="my-2 border-slate-100" />
              {cats.map((c) => <Link key={c.slug} href={`/category/${c.slug}`} className="block rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">{c.name}</Link>)}
            </nav>
          </details>
          <Link href="/" className="flex shrink-0 items-center gap-2 font-extrabold tracking-wide text-brand" aria-label={`${business.name} home`}>
            {design.logo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={design.logo} alt={business.name} className="h-9 w-auto" />
              : <><span className="h-3.5 w-3.5 rounded-full bg-accent" /> <span className="text-lg uppercase">{business.name.replace(/\s+/g, "")}</span></>}
          </Link>
          <form action="/search" className="mx-2 hidden flex-1 md:block" role="search">
            <input name="q" type="search" placeholder="Search products, SKUs, categories…" className="input rounded-full bg-white/90" aria-label="Search" />
          </form>
          <nav className="hidden items-center gap-5 text-sm font-semibold text-slate-700 lg:flex">
            {design.headerLinks.map((l) => <Link key={l.href + l.label} href={l.href} className="hover:text-brand">{l.label}</Link>)}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <Link href="/search" className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-slate-100 md:hidden" aria-label="Search">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </Link>
            <Link href={viewer.isStaff ? "/admin" : viewer.user ? "/account" : "/login"} className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold hover:bg-slate-100">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>
              <span className="hidden sm:inline">{viewer.isStaff ? "Admin" : viewer.user ? viewer.user.name.split(" ")[0] : "Login"}</span>
            </Link>
            <CartBadge />
          </div>
        </div>
      </header>

      <main className="min-h-[60vh]">{children}</main>

      <footer className="mt-16 border-t border-slate-200 bg-white">
        <div className="container-x grid gap-8 py-12 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-lg font-extrabold uppercase tracking-wide text-brand">{business.name}</p>
            <p className="mt-2 text-sm text-slate-600">{design.footerAbout}</p>
            {social.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-3 text-sm">
                {social.map(([k, v]) => <a key={k} href={v} target="_blank" rel="noopener noreferrer" className="font-semibold capitalize text-brand hover:underline">{k}</a>)}
              </div>
            )}
          </div>
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-900">Shop</p>
            <ul className="space-y-2 text-sm text-slate-600">
              <li><Link href="/products">All products</Link></li>
              <li><Link href="/catalogues">Catalogues</Link></li>
              <li><Link href="/products?flag=new">New arrivals</Link></li>
              <li><Link href="/products?flag=offers">Offers</Link></li>
              <li><Link href="/categories">Categories</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-900">Buyers</p>
            <ul className="space-y-2 text-sm text-slate-600">
              <li><Link href="/register">Register for wholesale prices</Link></li>
              <li><Link href="/account">My account</Link></li>
              <li><Link href="/account/orders">Track orders</Link></li>
              <li><Link href="/account/quick-order">Quick order</Link></li>
              {pages.map((p) => <li key={p.slug}><Link href={`/pages/${p.slug}`}>{p.title}</Link></li>)}
            </ul>
          </div>
          <div>
            <p className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-900">Contact</p>
            <address className="space-y-1 text-sm not-italic text-slate-600">
              <p>{business.address}</p>
              {business.phone && <p><a href={`tel:${business.phone.replace(/\s/g, "")}`}>{business.phone}</a></p>}
              {business.email && <p><a href={`mailto:${business.email}`}>{business.email}</a></p>}
              {business.hours && <p>{business.hours}</p>}
              {business.gstin && <p>GSTIN: {business.gstin}</p>}
            </address>
          </div>
        </div>
        <div className="border-t border-slate-100 py-4 text-center text-xs text-slate-500">© {new Date().getFullYear()} {business.legalName}. All rights reserved.</div>
      </footer>

      {waNum && (
        <TrackedWaLink href={waLink(waNum, wa.greeting)} label="Chat on WhatsApp"
          className="no-print fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition hover:scale-105">
          <svg width="30" height="30" viewBox="0 0 32 32" fill="currentColor" aria-hidden><path d="M16 3a13 13 0 0 0-11.2 19.6L3 29l6.6-1.7A13 13 0 1 0 16 3Zm0 23.6c-2 0-4-.6-5.7-1.6l-.4-.2-3.9 1 1-3.8-.3-.4A10.6 10.6 0 1 1 16 26.6Zm5.8-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7 0a8.7 8.7 0 0 1-4.3-3.8c-.3-.6.3-.5 1-1.7.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6a1.2 1.2 0 0 0-.9.4 3.7 3.7 0 0 0-1.1 2.7 6.5 6.5 0 0 0 1.3 3.4 14.8 14.8 0 0 0 5.7 5c2.1.9 2.9 1 4 .8a3.4 3.4 0 0 0 2.2-1.6 2.8 2.8 0 0 0 .2-1.6c-.1-.2-.3-.3-.6-.5Z" /></svg>
        </TrackedWaLink>
      )}
      <ConsentBanner />
      <RegisterSW />
    </>
  );
}
