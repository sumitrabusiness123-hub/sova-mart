import { requireStaff } from "@/lib/auth";
import { OrderView } from "../view";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("orders.view");
  return <OrderView id={(await params).id} v={v} sp={await searchParams} />;
}
