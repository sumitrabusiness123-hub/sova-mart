import { requireStaff } from "@/lib/auth";
import { Flash, PageHead } from "@/components/admin-ui";
import { CatalogueForm } from "../form";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  await requireStaff("catalogues.edit");
  return (
    <div>
      <PageHead title="New catalogue" />
      <Flash sp={await searchParams} />
      <CatalogueForm />
    </div>
  );
}
