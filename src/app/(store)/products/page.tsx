import type { Metadata } from "next";
import { ProductListing } from "@/components/product-listing";

export const metadata: Metadata = { title: "All products", alternates: { canonical: "/products" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <ProductListing sp={await searchParams} basePath="/products" title="All products" />;
}
