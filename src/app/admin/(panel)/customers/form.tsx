import type { Customer } from "@prisma/client";
import { prisma } from "@/lib/db";
import { can, type Viewer } from "@/lib/auth";
import { rupees } from "@/lib/money";
import { STAFF_ROLES } from "@/lib/rbac";
import { TIER_LABEL } from "@/lib/pricing";
import { Check, Field, Section, Select } from "@/components/admin-ui";
import { saveCustomer } from "./actions";

export const CUSTOMER_TYPES: [string, string][] = [["RETAILER", "Retailer"], ["WHOLESALER", "Wholesaler"], ["DISTRIBUTOR", "Distributor"], ["DEALER", "Dealer"], ["RESELLER", "Reseller"], ["INDIVIDUAL", "Individual buyer"]];

export async function CustomerForm({ v, c }: { v: Viewer; c?: Customer | null }) {
  const [groups, reps] = await Promise.all([
    prisma.customerGroup.findMany({ orderBy: { name: "asc" } }),
    prisma.user.findMany({ where: { role: { in: STAFF_ROLES }, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const pricing = can(v, "pricing.edit") || can(v, "customers.approve");
  return (
    <form action={saveCustomer} className="grid gap-5 lg:grid-cols-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="space-y-5 lg:col-span-2">
        <Section title="Contact & business">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="name" label="Contact name" required defaultValue={c?.name} maxLength={80} />
            <Field name="businessName" label="Business name" defaultValue={c?.businessName} maxLength={120} />
            <Field name="mobile" label="Mobile" required defaultValue={c?.mobile} placeholder="10-digit" />
            <Field name="whatsapp" label="WhatsApp (if different)" defaultValue={c?.whatsapp} />
            <Field name="email" label="Email" type="email" defaultValue={c?.email} />
            <Select name="type" label="Customer type" options={CUSTOMER_TYPES} defaultValue={c?.type ?? "RETAILER"} />
            <Field name="gstin" label="GSTIN" defaultValue={c?.gstin} maxLength={15} />
            <Field name="city" label="City" defaultValue={c?.city} />
            <Field name="state" label="State" defaultValue={c?.state} hint="Used to choose CGST+SGST or IGST on invoices." />
            <Field name="pincode" label="PIN code" defaultValue={c?.pincode} maxLength={6} />
            <Field name="notes" label="Internal notes" type="textarea" defaultValue={c?.notes} className="sm:col-span-2" maxLength={4000} />
          </div>
        </Section>
        {pricing && (
          <Section title="Pricing, credit & reseller">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select name="priceTier" label="Price tier" options={Object.entries(TIER_LABEL)} defaultValue={c?.priceTier ?? "RETAIL"} />
              <Select name="groupId" label="Pricing group" options={[["", "— none —"], ...groups.map((g): [string, string] => [g.id, g.discountPercent ? `${g.name} (−${g.discountPercent}%)` : g.name])]} defaultValue={c?.groupId} />
              <Check name="creditEnabled" label="Allow orders on credit" defaultChecked={c?.creditEnabled} className="self-end pb-2" />
              <Field name="creditLimit" label="Credit limit (₹)" defaultValue={c?.creditLimit ? rupees(c.creditLimit) : ""} hint="New credit orders are refused once outstanding + order exceeds this." />
              <Field name="resellerCode" label="Reseller code" defaultValue={c?.resellerCode} hint="Referral link: /r/CODE. Orders via the link are credited to this reseller." />
              <Field name="resellerMargin" label="Reseller margin %" type="number" step="0.01" min={0} max={90} defaultValue={c?.resellerMargin ?? 0} />
              <Check name="restrictToCatalogues" label="Only show catalogues assigned to this customer" defaultChecked={c?.restrictToCatalogues} className="sm:col-span-2" />
            </div>
          </Section>
        )}
      </div>
      <div className="space-y-5">
        <Section title="Account">
          <div className="space-y-3">
            {can(v, "customers.all") && <Select name="assignedRepId" label="Sales representative" options={[["", "— unassigned —"], ...reps.map((r): [string, string] => [r.id, r.name])]} defaultValue={c?.assignedRepId} />}
            <Field name="password" label={c?.userId ? "Reset login password" : "Create login password (optional)"} type="password" hint="Min. 8 characters with letters and numbers. Logs the customer out everywhere." />
            {!c && can(v, "customers.approve") && <Check name="approve" label="Approve immediately" defaultChecked />}
            <button className="btn-primary w-full">{c ? "Save customer" : "Create customer"}</button>
          </div>
        </Section>
      </div>
    </form>
  );
}
