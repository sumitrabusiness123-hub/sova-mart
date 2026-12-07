import { requireCustomer } from "@/lib/auth";
import { QuickOrder } from "@/components/quick-order";

export default async function Page() {
  await requireCustomer("/account/quick-order");
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Quick order</h1>
      <p className="text-sm text-slate-600">Type a SKU or product name, or paste many lines at once as <code className="rounded bg-slate-100 px-1">SKU, quantity</code>.</p>
      <QuickOrder />
    </div>
  );
}
