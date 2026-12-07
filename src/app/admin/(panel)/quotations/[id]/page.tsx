import { requireStaff } from "@/lib/auth";
import { OrderView } from "../../orders/view";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("quotations.edit");
  return <OrderView id={(await params).id} v={v} sp={await searchParams} />;
}
