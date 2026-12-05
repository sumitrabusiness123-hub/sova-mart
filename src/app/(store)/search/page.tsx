import type { Metadata } from "next";
import { ProductListing } from "@/components/product-listing";
import { getViewer } from "@/lib/auth";
import { track } from "@/lib/analytics";

export const metadata: Metadata = { title: "Search", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = String(sp.q || "").slice(0, 80);
  if (q) await track(await getViewer(), "SEARCH", { meta: { q } });
  return <ProductListing sp={{ ...sp, q }} basePath="/search" title={q ? `Results for “${q}”` : "Search products"} />;
}
