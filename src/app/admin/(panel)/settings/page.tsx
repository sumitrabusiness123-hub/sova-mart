import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can, requireStaff } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { rupees, toPaise } from "@/lib/money";
import { bool, int, str } from "@/lib/utils";
import { getSetting, saveSetting, type CommerceSettings } from "@/lib/settings";
import { isCloudApiConfigured } from "@/lib/whatsapp";
import { devEcho, smsConfigured, whatsappOtpConfigured } from "@/lib/otp";
import { Check, Field, Flash, PageHead, Section } from "@/components/admin-ui";

async function saveBusiness(fd: FormData) {
  "use server";
  const v = await requireStaff("settings.edit");
  const cur = await getSetting("business");
  const g = (k: keyof typeof cur, max = 300) => str(fd.get(k), max);
  const gstin = g("gstin", 15).toUpperCase();
  if (gstin && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) redirect("/admin/settings?err=GSTIN+format+is+not+valid");
  const wa = g("whatsapp", 20).replace(/\D/g, "");
  if (wa && !/^(91)?[6-9]\d{9}$/.test(wa)) redirect("/admin/settings?err=WhatsApp+number+must+be+an+Indian+mobile+number");
  const upi = g("upiId", 80);
  if (upi && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upi)) redirect("/admin/settings?err=UPI+ID+looks+invalid+(name@bank)");
  const prefix = (k: "orderPrefix" | "quotePrefix" | "invoicePrefix") => (g(k, 8).toUpperCase().replace(/[^A-Z0-9]/g, "") || cur[k]);
  await saveSetting("business", {
    name: g("name", 80) || cur.name, legalName: g("legalName", 120), tagline: g("tagline", 160), gstin, pan: g("pan", 10).toUpperCase(),
    state: g("state", 60), stateCode: g("stateCode", 2) || (gstin ? gstin.slice(0, 2) : cur.stateCode), address: g("address", 400), phone: g("phone", 30),
    whatsapp: wa ? (wa.length === 10 ? `91${wa}` : wa) : "", email: g("email", 120), hours: g("hours", 80), upiId: upi, upiName: g("upiName", 80),
    bankName: g("bankName", 80), bankAccountName: g("bankAccountName", 120), bankAccountNo: g("bankAccountNo", 30), bankIfsc: g("bankIfsc", 11).toUpperCase(),
    orderPrefix: prefix("orderPrefix"), quotePrefix: prefix("quotePrefix"), invoicePrefix: prefix("invoicePrefix"), invoiceTerms: g("invoiceTerms", 1000),
  });
  await audit(v.user.id, "settings.business", "Setting", "business");
  revalidatePath("/", "layout");
  redirect("/admin/settings?ok=Business+details+saved");
}

async function saveCommerce(fd: FormData) {
  "use server";
  const v = await requireStaff("settings.edit");
  const pick = <T extends string>(k: string, opts: readonly T[], def: T) => (opts.includes(str(fd.get(k)) as T) ? (str(fd.get(k)) as T) : def);
  const c: CommerceSettings = {
    minOrderValue: toPaise(fd.get("minOrderValue")) ?? 0, minTotalQty: Math.max(0, int(fd.get("minTotalQty"))),
    pricesIncludeGst: bool(fd.get("pricesIncludeGst")), showPricesToGuests: bool(fd.get("showPricesToGuests")), allowGuestOrders: bool(fd.get("allowGuestOrders")),
    autoApproveCustomers: bool(fd.get("autoApproveCustomers")), shippingFee: toPaise(fd.get("shippingFee")) ?? 0, freeShippingAbove: toPaise(fd.get("freeShippingAbove")) ?? 0,
    stockReserveOn: pick("stockReserveOn", ["PLACED", "ACCEPTED", "NONE"] as const, "PLACED"), stockDeductOn: pick("stockDeductOn", ["ACCEPTED", "DISPATCHED", "DELIVERED"] as const, "DISPATCHED"),
    allowBackorder: bool(fd.get("allowBackorder")), quoteValidityDays: Math.min(365, Math.max(1, int(fd.get("quoteValidityDays"), 15))),
    paymentMethods: { UPI: bool(fd.get("pm_UPI")), BANK_TRANSFER: bool(fd.get("pm_BANK_TRANSFER")), GATEWAY: bool(fd.get("pm_GATEWAY")) && !!process.env.RAZORPAY_KEY_ID, COD: bool(fd.get("pm_COD")), CREDIT: bool(fd.get("pm_CREDIT")) },
    advancePercent: Math.min(100, Math.max(0, int(fd.get("advancePercent")))),
  };
  if (!Object.values(c.paymentMethods).some(Boolean)) redirect("/admin/settings?err=Enable+at+least+one+payment+method");
  await saveSetting("commerce", c);
  await audit(v.user.id, "settings.commerce", "Setting", "commerce", c);
  revalidatePath("/", "layout");
  redirect("/admin/settings?ok=Ordering+rules+saved");
}

const Status = ({ ok, label, hint }: { ok: boolean; label: string; hint: string }) => (
  <li className="flex items-start gap-2 text-sm"><span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${ok ? "bg-emerald-500" : "bg-slate-300"}`} aria-hidden /><span><b>{label}</b>: {ok ? "configured" : "not configured"}<span className="block text-xs text-slate-500">{hint}</span></span></li>
);

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const v = await requireStaff("settings.edit");
  const sp = await searchParams;
  const [b, c] = await Promise.all([getSetting("business"), getSetting("commerce")]);
  return (
    <div>
      <PageHead title="Settings" />
      <Flash sp={sp} />
      <div className="grid gap-5 xl:grid-cols-3">
        <form action={saveBusiness} className="space-y-5 xl:col-span-2">
          <Section title="Business details (shown on invoices, quotations and the website)">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field name="name" label="Display name" required defaultValue={b.name} />
              <Field name="legalName" label="Legal name" defaultValue={b.legalName} />
              <Field name="tagline" label="Tagline" defaultValue={b.tagline} className="sm:col-span-2" />
              <Field name="gstin" label="GSTIN" defaultValue={b.gstin} />
              <Field name="pan" label="PAN" defaultValue={b.pan} />
              <Field name="state" label="State" defaultValue={b.state} hint="Decides CGST+SGST (same state) vs IGST." />
              <Field name="stateCode" label="State code" defaultValue={b.stateCode} />
              <Field name="address" label="Address" type="textarea" defaultValue={b.address} className="sm:col-span-2" />
              <Field name="phone" label="Phone" defaultValue={b.phone} />
              <Field name="whatsapp" label="WhatsApp number (orders are sent here)" defaultValue={b.whatsapp} />
              <Field name="email" label="Email" type="email" defaultValue={b.email} />
              <Field name="hours" label="Business hours" defaultValue={b.hours} />
            </div>
          </Section>
          <Section title="Payment details shown to buyers">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field name="upiId" label="UPI ID" defaultValue={b.upiId} hint="Used for the UPI QR code on order pages." />
              <Field name="upiName" label="UPI payee name" defaultValue={b.upiName} />
              <Field name="bankName" label="Bank" defaultValue={b.bankName} />
              <Field name="bankAccountName" label="Account name" defaultValue={b.bankAccountName} />
              <Field name="bankAccountNo" label="Account number" defaultValue={b.bankAccountNo} />
              <Field name="bankIfsc" label="IFSC" defaultValue={b.bankIfsc} />
            </div>
          </Section>
          <Section title="Numbering & documents">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field name="orderPrefix" label="Order prefix" defaultValue={b.orderPrefix} hint="SM-2612-0001" />
              <Field name="quotePrefix" label="Quotation prefix" defaultValue={b.quotePrefix} />
              <Field name="invoicePrefix" label="Invoice prefix" defaultValue={b.invoicePrefix} hint="INV/26-27/0001 — restarts each financial year." />
              <Field name="invoiceTerms" label="Invoice terms & conditions" type="textarea" defaultValue={b.invoiceTerms} className="sm:col-span-3" />
            </div>
            <button className="btn-primary btn-sm mt-3">Save business details</button>
          </Section>
        </form>

        <div className="space-y-5">
          <Section title="Integrations">
            <ul className="space-y-3">
              <Status ok={isCloudApiConfigured()} label="WhatsApp Cloud API" hint="WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID. Without it WhatsApp uses click-to-chat links." />
              <Status ok={smsConfigured()} label="SMS OTP (MSG91)" hint="MSG91_AUTH_KEY, MSG91_OTP_TEMPLATE_ID." />
              <Status ok={whatsappOtpConfigured()} label="WhatsApp OTP template" hint="WHATSAPP_OTP_TEMPLATE with the Cloud API." />
              <Status ok={!!process.env.RAZORPAY_KEY_ID && !!process.env.RAZORPAY_KEY_SECRET} label="Payment gateway (Razorpay)" hint="RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET. Without it buyers pay by UPI/bank and submit the reference." />
              <Status ok={!!process.env.S3_BUCKET} label="Object storage (S3/R2)" hint="Without it images are stored on the server disk in UPLOAD_DIR." />
            </ul>
            {devEcho() && <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">OTP development echo is ON — codes are shown on screen. Turn off OTP_DEV_ECHO in production.</p>}
            <p className="mt-3 text-xs text-slate-500">Secrets are set as server environment variables (see .env.example) and are never shown here.</p>
          </Section>
          {can(v, "backup.run") && (
            <Section title="Backup">
              <p className="text-sm text-slate-600">Download a JSON export of all business data (products, customers, orders, payments, stock, settings). Uploaded images are not included.</p>
              <a href="/admin/settings/backup" className="btn-ghost btn-sm mt-3">Download backup</a>
              <p className="mt-2 text-xs text-slate-500">For full database backups use <code>npm run db:backup</code> on the server (pg_dump). See docs/BACKUP.md.</p>
            </Section>
          )}
        </div>

        <form action={saveCommerce} className="xl:col-span-3">
          <Section title="Ordering, pricing & stock rules">
            <div className="grid gap-x-6 gap-y-3 md:grid-cols-3">
              <Field name="minOrderValue" label="Minimum order amount (MOA) ₹" defaultValue={c.minOrderValue ? rupees(c.minOrderValue) : ""} />
              <Field name="minTotalQty" label="Minimum total quantity" type="number" min={0} defaultValue={c.minTotalQty} />
              <Field name="quoteValidityDays" label="Quotation validity (days)" type="number" min={1} defaultValue={c.quoteValidityDays} />
              <Field name="shippingFee" label="Shipping fee ₹" defaultValue={c.shippingFee ? rupees(c.shippingFee) : ""} />
              <Field name="freeShippingAbove" label="Free shipping above ₹ (0 = never)" defaultValue={c.freeShippingAbove ? rupees(c.freeShippingAbove) : ""} />
              <Field name="advancePercent" label="Advance payment % requested" type="number" min={0} max={100} defaultValue={c.advancePercent} hint="Shown on the order page; 0 = full payment." />
              <div><label className="label" htmlFor="sr">Reserve stock when</label><select id="sr" name="stockReserveOn" defaultValue={c.stockReserveOn} className="input"><option value="PLACED">Order placed</option><option value="ACCEPTED">Order accepted</option><option value="NONE">Never reserve</option></select></div>
              <div><label className="label" htmlFor="sd">Deduct stock when</label><select id="sd" name="stockDeductOn" defaultValue={c.stockDeductOn} className="input"><option value="ACCEPTED">Accepted</option><option value="DISPATCHED">Dispatched</option><option value="DELIVERED">Delivered</option></select></div>
              <div className="space-y-2 pt-6">
                <Check name="allowBackorder" label="Allow ordering more than available stock" defaultChecked={c.allowBackorder} />
                <Check name="pricesIncludeGst" label="Prices include GST" defaultChecked={c.pricesIncludeGst} />
              </div>
              <div className="space-y-2">
                <p className="label">Buyers</p>
                <Check name="showPricesToGuests" label="Show retail prices to visitors" defaultChecked={c.showPricesToGuests} />
                <Check name="allowGuestOrders" label="Allow guest checkout (retail prices)" defaultChecked={c.allowGuestOrders} />
                <Check name="autoApproveCustomers" label="Auto-approve new registrations" defaultChecked={c.autoApproveCustomers} />
                <p className="text-xs text-slate-500">Wholesale, distributor, dealer and reseller prices are only ever shown to approved customers of that tier.</p>
              </div>
              <div className="space-y-2 md:col-span-2">
                <p className="label">Payment methods at checkout</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Check name="pm_UPI" label="UPI (QR + reference)" defaultChecked={c.paymentMethods.UPI} />
                  <Check name="pm_BANK_TRANSFER" label="Bank transfer" defaultChecked={c.paymentMethods.BANK_TRANSFER} />
                  <Check name="pm_COD" label="Cash on delivery" defaultChecked={c.paymentMethods.COD} />
                  <Check name="pm_CREDIT" label="Credit (approved customers with a credit limit)" defaultChecked={c.paymentMethods.CREDIT} />
                  <Check name="pm_GATEWAY" label={`Online gateway${process.env.RAZORPAY_KEY_ID ? "" : " (needs Razorpay keys)"}`} defaultChecked={c.paymentMethods.GATEWAY} />
                </div>
              </div>
            </div>
            <button className="btn-primary btn-sm mt-4">Save ordering rules</button>
          </Section>
        </form>
      </div>
    </div>
  );
}
