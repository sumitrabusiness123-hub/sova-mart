import { requireStaff } from "@/lib/auth";
import { Flash, PageHead } from "@/components/admin-ui";
import { CustomerForm } from "../form";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("customers.edit");
  return (
    <div>
      <PageHead title="New customer" sub="Add a buyer you met offline. Give them a password now, or let them register later with the same mobile number." />
      <Flash sp={await searchParams} />
      <CustomerForm v={v} />
    </div>
  );
}
