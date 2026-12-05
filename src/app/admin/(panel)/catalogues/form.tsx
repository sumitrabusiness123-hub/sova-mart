import type { Catalogue } from "@prisma/client";
import { prisma } from "@/lib/db";
import { rupees } from "@/lib/money";
import { toIstLocal } from "@/lib/utils";
import { Check, Field, Section, Select } from "@/components/admin-ui";
import { saveCatalogue } from "./actions";

export const CATALOGUE_TYPES: [string, string][] = [
  ["GENERAL", "General"], ["CUSTOMER_SPECIFIC", "Customer-specific"], ["PRIVATE", "Private"], ["PUBLIC", "Public"], ["SEASONAL", "Seasonal"],
  ["FESTIVAL", "Festival"], ["NEW_ARRIVAL", "New arrival"], ["DISCOUNT", "Discount / offer"], ["LOCATION", "Location-based"], ["PRICE_BASED", "Price-based"],
  ["CATEGORY_BASED", "Category-based"], ["B2B_ONLY", "B2B only"], ["B2C", "B2C / retail"],
];
export const VISIBILITY: [string, string][] = [
  ["PUBLIC", "Public — anyone with the link"], ["PASSWORD", "Password protected"], ["OTP", "OTP verified mobile"],
  ["APPROVED_ONLY", "Approved customers only"], ["SELECTED", "Selected customers / groups only"],
];
const d = toIstLocal;

export async function CatalogueForm({ c }: { c?: Catalogue | null }) {
  const customers = await prisma.customer.findMany({ where: { status: "APPROVED" }, orderBy: { name: "asc" }, select: { id: true, name: true, businessName: true }, take: 500 });
  return (
    <form action={saveCatalogue} className="grid gap-5 lg:grid-cols-3">
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className="space-y-5 lg:col-span-2">
        <Section title="Details">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="name" label="Catalogue name" defaultValue={c?.name} required className="sm:col-span-2" maxLength={160} />
            <Field name="slug" label="URL slug" defaultValue={c?.slug} hint="Leave empty to generate from the name." />
            <Select name="type" label="Catalogue type" options={CATALOGUE_TYPES} defaultValue={c?.type ?? "GENERAL"} />
            <Field name="description" label="Description" type="textarea" defaultValue={c?.description} className="sm:col-span-2" maxLength={2000} />
            <Select name="layout" label="Layout" options={[["GRID", "Grid"], ["LIST", "List (dense, for bulk ordering)"], ["MAGAZINE", "Magazine (large images)"]]} defaultValue={c?.layout ?? "GRID"} />
            <Field name="location" label="Location (for location-based)" defaultValue={c?.location} />
          </div>
        </Section>
        <Section title="Access">
          <div className="grid gap-3 sm:grid-cols-2">
            <Select name="visibility" label="Who can open it" options={VISIBILITY} defaultValue={c?.visibility ?? "PUBLIC"} />
            <Field name="password" label={c?.passwordHash ? "New password (leave empty to keep)" : "Password (for password-protected)"} type="password" maxLength={128} />
            <Select name="forCustomerId" label="Made for customer (optional)" options={[["", "— none —"], ...customers.map((x): [string, string] => [x.id, x.businessName ? `${x.businessName} (${x.name})` : x.name])]} defaultValue={c?.forCustomerId} />
            <p className="self-end text-xs text-slate-500">Add more customers or groups, or block specific buyers, on the <b>Access rules</b> tab after saving. Private wholesale prices are never shown to buyers who fail these checks.</p>
          </div>
        </Section>
        <Section title="Ordering rules">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field name="moq" label="Min. total quantity" type="number" min={0} defaultValue={c?.moq} />
            <Field name="minOrderValue" label="Min. order value (₹)" defaultValue={c?.minOrderValue ? rupees(c.minOrderValue) : ""} />
            <Field name="discountPercent" label="Catalogue discount %" type="number" step="0.01" min={0} max={90} defaultValue={c?.discountPercent ?? 0} hint="Applied on top of the buyer's tier price." />
          </div>
        </Section>
        <Section title="SEO">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="seoTitle" label="SEO title" defaultValue={c?.seoTitle} maxLength={120} />
            <Field name="seoDescription" label="SEO description" defaultValue={c?.seoDescription} maxLength={300} />
          </div>
        </Section>
      </div>
      <div className="space-y-5">
        <Section title="Publish">
          <div className="space-y-3">
            <Check name="isActive" label="Active" defaultChecked={c?.isActive ?? true} />
            <Check name="isFeatured" label="Featured on homepage" defaultChecked={c?.isFeatured} />
            <Field name="validFrom" label="Valid from" type="datetime-local" defaultValue={d(c?.validFrom)} />
            <Field name="validUntil" label="Valid until (expiry)" type="datetime-local" defaultValue={d(c?.validUntil)} hint="Times are IST. Buyers see a countdown." />
            <button className="btn-primary w-full">{c ? "Save catalogue" : "Create catalogue"}</button>
          </div>
        </Section>
        <Section title="Images">
          <div className="space-y-3 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c?.coverImage && <div><img src={c.coverImage} alt="" className="h-24 w-full rounded-lg object-cover" /><Check name="removeCover" label="Remove cover" /></div>}
            <label className="label" htmlFor="cov">Cover image</label><input id="cov" type="file" name="coverImageFile" accept="image/*" className="text-sm" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {c?.bannerImage && <div><img src={c.bannerImage} alt="" className="h-16 w-full rounded-lg object-cover" /><Check name="removeBanner" label="Remove banner" /></div>}
            <label className="label" htmlFor="ban">Banner image</label><input id="ban" type="file" name="bannerImageFile" accept="image/*" className="text-sm" />
          </div>
        </Section>
      </div>
    </form>
  );
}
