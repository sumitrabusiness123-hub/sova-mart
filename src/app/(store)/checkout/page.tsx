import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getBuyer } from "@/lib/buyer";
import { getSetting } from "@/lib/settings";
import { customerOutstanding } from "@/lib/orders";
import { CheckoutForm } from "@/components/checkout-form";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

const LABELS: Record<string, string> = { UPI: "UPI", BANK_TRANSFER: "Bank transfer (NEFT/RTGS/IMPS)", GATEWAY: "Online payment (cards / netbanking)", COD: "Cash on delivery", CREDIT: "Credit (pay later)" };

export default async function Page() {
  const [buyer, commerce] = await Promise.all([getBuyer(), getSetting("commerce")]);
  const c = buyer.viewer.customer;
  const addresses = c ? await prisma.address.findMany({ where: { customerId: c.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }) : [];
  const methods = Object.entries(commerce.paymentMethods)
    .filter(([k, on]) => on && (k !== "CREDIT" || (c?.creditEnabled && buyer.approved)) && (k !== "GATEWAY" || !!process.env.RAZORPAY_KEY_ID))
    .map(([k]) => ({ value: k, label: LABELS[k] ?? k }));
  const outstanding = c?.creditEnabled ? await customerOutstanding(c.id) : 0;
  return (
    <div className="container-x py-8">
      <h1 className="mb-6 text-3xl font-extrabold text-slate-900">Checkout</h1>
      <CheckoutForm
        loggedIn={!!c}
        guestOrders={commerce.allowGuestOrders}
        methods={methods}
        advancePercent={commerce.advancePercent}
        credit={c?.creditEnabled ? { limit: c.creditLimit, outstanding } : null}
        contact={{ name: c?.name ?? "", businessName: c?.businessName ?? "", mobile: c?.mobile ?? "", whatsapp: c?.whatsapp ?? "", email: c?.email ?? "", gstin: c?.gstin ?? "" }}
        addresses={addresses.map((a) => ({ id: a.id, label: a.label, line1: a.line1, line2: a.line2 ?? "", city: a.city, state: a.state, pincode: a.pincode }))}
      />
    </div>
  );
}
