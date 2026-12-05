import { requireStaff } from "@/lib/auth";
import { Flash, PageHead } from "@/components/admin-ui";
import { ProductForm } from "../form";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("products.edit");
  return (<div><PageHead title="New product" /><Flash sp={await searchParams} /><ProductForm product={null} viewer={v} /></div>);
}
