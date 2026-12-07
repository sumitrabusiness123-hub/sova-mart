import { prisma } from "@/lib/db";
import { can, requireStaff } from "@/lib/auth";
import { getSetting } from "@/lib/settings";
import { Flash, PageHead, Section } from "@/components/admin-ui";
import { createAdminOrder } from "../actions";

const METHOD_LABEL: Record<string, string> = { UPI: "UPI", BANK_TRANSFER: "Bank transfer", GATEWAY: "Online payment", COD: "Cash on delivery", CREDIT: "Credit (pay later)" };

export default async function Page({ searchParams }: { searchParams: Promise<{ customer?: string; mode?: string; ok?: string; err?: string }> }) {
  const v = await requireStaff("orders.edit");
  const sp = await searchParams;
  const [customers, catalogues, commerce] = await Promise.all([
    prisma.customer.findMany({
      where: { status: { notIn: ["REJECTED", "SUSPENDED"] }, ...(can(v, "customers.all") ? {} : { assignedRepId: v.user.id }) },
      orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true, mobile: true, priceTier: true }, take: 2000,
    }),
    prisma.catalogue.findMany({ where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    getSetting("commerce"),
  ]);
  const methods = Object.entries(commerce.paymentMethods).filter(([, on]) => on).map(([k]) => k);
  return (
    <div>
      <PageHead title={sp.mode === "QUOTE" ? "New quotation" : "New order"} sub="For orders taken by phone, WhatsApp or in person. The customer’s own tier, group, special and slab prices are applied; you can adjust prices on the next screen." />
      <Flash sp={sp} />
      <form action={createAdminOrder} className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Section title="Customer">
            <select name="customerId" required defaultValue={sp.customer ?? ""} className="input" aria-label="Customer">
              <option value="" disabled>Choose customer…</option>
              {customers.map((c) => <option key={c.id} value={c.id}>{c.businessName ? `${c.businessName} (${c.name})` : c.name} · {c.mobile} · {c.priceTier.toLowerCase()}</option>)}
            </select>
            <p className="mt-2 text-xs text-slate-500">New buyer? Create them under Customers first.</p>
          </Section>
          <Section title="Items">
            <label className="label" htmlFor="lines">One line per item: SKU and quantity</label>
            <textarea id="lines" name="lines" required className="input min-h-48 font-mono" placeholder={"KT-SAREE-01 24\nTS-POLO-M-RED, 50\nBOTTLE-1L x 120"} />
            <p className="mt-2 text-xs text-slate-500">Use a variant SKU for a specific size/colour, or the product SKU for single-variant products. MOQ, pack multiples and stock rules are checked.</p>
          </Section>
        </div>
        <div className="space-y-5">
          <Section title="Options">
            <div className="space-y-3">
              <div><label className="label" htmlFor="mode">Create as</label>
                <select id="mode" name="mode" defaultValue={sp.mode === "QUOTE" ? "QUOTE" : "ORDER"} className="input"><option value="ORDER">Confirmed order</option><option value="QUOTE">Quotation</option><option value="DRAFT">Draft order</option></select></div>
              <div><label className="label" htmlFor="pm">Payment method</label>
                <select id="pm" name="paymentMethod" className="input">{methods.map((m) => <option key={m} value={m}>{METHOD_LABEL[m] ?? m}</option>)}</select></div>
              <div><label className="label" htmlFor="cat">Catalogue (for catalogue prices)</label>
                <select id="cat" name="catalogueId" className="input" defaultValue=""><option value="">— none —</option>{catalogues.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div><label className="label" htmlFor="a1">Delivery address (if the customer has none saved)</label><input id="a1" name="addrLine1" className="input" /></div>
              <div><label className="label" htmlFor="notes">Notes</label><textarea id="notes" name="notes" className="input min-h-20" /></div>
              <button className="btn-primary w-full">Create</button>
            </div>
          </Section>
        </div>
      </form>
    </div>
  );
}
