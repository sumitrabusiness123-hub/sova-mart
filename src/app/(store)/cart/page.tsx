import type { Metadata } from "next";
import { CartView } from "@/components/cart-view";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };

export default async function Page() {
  const business = await getSetting("business");
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 text-3xl font-extrabold text-slate-900">Your cart</h1>
      <CartView whatsapp={business.whatsapp} />
    </div>
  );
}
