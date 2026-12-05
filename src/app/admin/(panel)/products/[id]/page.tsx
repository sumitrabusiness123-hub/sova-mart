import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { Flash, PageHead } from "@/components/admin-ui";
import { ProductForm } from "../form";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("products.view");
  const p = await prisma.product.findUnique({
    where: { id: (await params).id },
    include: { images: true, variants: true, slabs: true, groupPrices: true, customerPrices: { include: { customer: true } } },
  });
  if (!p) notFound();
  return (<div><PageHead title={p.name} sub={`SKU ${p.sku} · ${p.viewCount} views`} /><Flash sp={await searchParams} /><ProductForm product={p} viewer={v} /></div>);
}
