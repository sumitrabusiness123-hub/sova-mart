import Link from "next/link";
import type { ProductCard as Card } from "@/lib/catalog";
import { inr } from "@/lib/money";
import { QuickAdd } from "./store-client";

export function PriceLine({ c }: { c: Card }) {
  if (c.price === null) return <Link href="/login" className="text-xs font-semibold text-brand underline">Log in to see price</Link>;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2">
      <span className="text-base font-bold text-slate-900">{inr(c.price)}</span>
      {c.mrp !== null && c.mrp > c.price && <span className="text-xs text-slate-400 line-through">{inr(c.mrp)}</span>}
      {c.bulkFrom && <span className="text-[11px] font-medium text-emerald-700">{inr(c.bulkFrom.price)} @ {c.bulkFrom.minQty}+</span>}
    </div>
  );
}

function Img({ src, alt, className }: { src: string | null; alt: string; className?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} loading="lazy" decoding="async" className={className} />
  ) : (
    <div className={`${className} flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-3xl font-bold text-slate-400`}>{alt.slice(0, 1)}</div>
  );
}

function Badges({ c }: { c: Card }) {
  return (
    <div className="absolute left-2 top-2 flex flex-col gap-1">
      {c.offer > 0 && <span className="badge bg-accent text-white">{c.offer}% off</span>}
      {c.isNew && <span className="badge bg-brand text-white">New</span>}
      {c.isBestseller && <span className="badge bg-amber-400 text-amber-950">Bestseller</span>}
    </div>
  );
}

function OrderInfo({ c }: { c: Card }) {
  return (
    <p className="text-[11px] text-slate-500">
      MOQ {c.moq}{c.packSize > 1 ? ` · ${c.packType.toLowerCase()} of ${c.packSize}` : ""}
    </p>
  );
}

function Action({ c, catalogueId }: { c: Card; catalogueId?: string }) {
  const href = `/product/${c.slug}${catalogueId ? `?c=${catalogueId}` : ""}`;
  if (c.hasVariants || !c.defaultVariantId) return <Link href={href} className="btn-primary btn-sm w-full">Choose options</Link>;
  return <QuickAdd variantId={c.defaultVariantId} qty={Math.max(c.moq, c.packSize)} catalogueId={catalogueId} label={`Add ${Math.max(c.moq, c.packSize)}`} />;
}

export function ProductGrid({ cards, layout = "GRID", catalogueId }: { cards: Card[]; layout?: "GRID" | "LIST" | "MAGAZINE"; catalogueId?: string }) {
  if (cards.length === 0) return <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-slate-500">No products found.</p>;
  const href = (c: Card) => `/product/${c.slug}${catalogueId ? `?c=${catalogueId}` : ""}`;
  if (layout === "LIST") {
    return (
      <div className="divide-y divide-slate-100 card">
        {cards.map((c) => (
          <div key={c.id} className="flex gap-4 p-3 fade-in">
            <Link href={href(c)} className="relative shrink-0"><Img src={c.image} alt={c.name} className="h-24 w-24 rounded-lg object-cover sm:h-28 sm:w-28" /></Link>
            <div className="min-w-0 flex-1">
              <Link href={href(c)} className="line-clamp-2 font-semibold text-slate-900 hover:text-brand">{c.name}</Link>
              <p className="text-xs text-slate-500">SKU {c.sku}{c.brand ? ` · ${c.brand}` : ""}</p>
              <div className="mt-1"><PriceLine c={c} /></div>
              <OrderInfo c={c} />
            </div>
            <div className="w-32 shrink-0 self-center"><Action c={c} catalogueId={catalogueId} /></div>
          </div>
        ))}
      </div>
    );
  }
  if (layout === "MAGAZINE") {
    return (
      <div className="grid gap-5 md:grid-cols-2">
        {cards.map((c, i) => (
          <article key={c.id} className={`card overflow-hidden fade-in ${i % 5 === 0 ? "md:col-span-2 md:grid md:grid-cols-2" : ""}`}>
            <Link href={href(c)} className="relative block"><Img src={c.image} alt={c.name} className={`w-full object-cover ${i % 5 === 0 ? "aspect-[4/3] md:h-full" : "aspect-[4/3]"}`} /><Badges c={c} /></Link>
            <div className="flex flex-col gap-2 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">{c.category || c.brand || "Collection"}</p>
              <Link href={href(c)} className="text-xl font-bold text-slate-900 hover:text-brand">{c.name}</Link>
              {c.description && <p className="line-clamp-3 text-sm text-slate-600">{c.description}</p>}
              <PriceLine c={c} />
              <OrderInfo c={c} />
              <div className="mt-auto max-w-48"><Action c={c} catalogueId={catalogueId} /></div>
            </div>
          </article>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
      {cards.map((c) => (
        <article key={c.id} className="card group flex flex-col overflow-hidden fade-in">
          <Link href={href(c)} className="relative block overflow-hidden">
            <Img src={c.image} alt={c.name} className="aspect-square w-full object-cover transition duration-300 group-hover:scale-105" />
            <Badges c={c} />
          </Link>
          <div className="flex flex-1 flex-col gap-1 p-3">
            <Link href={href(c)} className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900 hover:text-brand">{c.name}</Link>
            <p className="text-[11px] text-slate-400">SKU {c.sku}</p>
            <PriceLine c={c} />
            <OrderInfo c={c} />
            <div className="mt-auto pt-2"><Action c={c} catalogueId={catalogueId} /></div>
          </div>
        </article>
      ))}
    </div>
  );
}

export function LayoutSwitch({ current, base }: { current: string; base: string }) {
  const sep = base.includes("?") ? "&" : "?";
  return (
    <div className="flex gap-1 rounded-full border border-slate-200 bg-white p-1 text-xs" role="group" aria-label="Layout">
      {(["GRID", "LIST", "MAGAZINE"] as const).map((l) => (
        <Link key={l} href={`${base}${sep}layout=${l}`} className={`rounded-full px-3 py-1 font-semibold ${current === l ? "bg-brand text-white" : "text-slate-600"}`}>
          {l[0] + l.slice(1).toLowerCase()}
        </Link>
      ))}
    </div>
  );
}

export function Pager({ page, pages, base }: { page: number; pages: number; base: string }) {
  if (pages <= 1) return null;
  const sep = base.includes("?") ? "&" : "?";
  return (
    <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
      {page > 1 && <Link className="btn-ghost btn-sm" href={`${base}${sep}page=${page - 1}`}>← Previous</Link>}
      <span className="text-sm text-slate-500">Page {page} of {pages}</span>
      {page < pages && <Link className="btn-ghost btn-sm" href={`${base}${sep}page=${page + 1}`}>Next →</Link>}
    </nav>
  );
}

export function SectionHead({ title, href, sub }: { title: string; href?: string; sub?: string }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="h-section">{title}</h2>
        {sub && <p className="text-sm text-slate-500">{sub}</p>}
      </div>
      {href && <Link href={href} className="text-sm font-semibold text-brand hover:underline">View all →</Link>}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "error" | "ok" | "warn"; children: React.ReactNode }) {
  const cls = { info: "bg-blue-50 text-blue-900 border-blue-200", error: "bg-red-50 text-red-800 border-red-200", ok: "bg-emerald-50 text-emerald-800 border-emerald-200", warn: "bg-amber-50 text-amber-900 border-amber-200" }[kind];
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}
