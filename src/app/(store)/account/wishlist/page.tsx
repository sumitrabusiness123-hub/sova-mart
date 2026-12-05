import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { getBuyer } from "@/lib/buyer";
import { cardInclude, toCards } from "@/lib/catalog";
import { ProductGrid } from "@/components/store-ui";

export default async function Page() {
  const { customer } = await requireCustomer();
  const buyer = await getBuyer();
  const items = await prisma.wishlistItem.findMany({ where: { customerId: customer.id, product: { status: "ACTIVE" } }, include: { product: { include: cardInclude(buyer) } }, orderBy: { createdAt: "desc" } });
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold">Wishlist</h1>
      <ProductGrid cards={await toCards(items.map((i) => i.product), buyer)} />
    </div>
  );
}
