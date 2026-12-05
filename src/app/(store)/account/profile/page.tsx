import { requireCustomer } from "@/lib/auth";
import { Notice } from "@/components/store-ui";
import { changePassword, deleteMyData, updateProfile } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { customer: c } = await requireCustomer();
  const { ok, err } = await searchParams;
  const f = (name: string, label: string, value: string | null, extra: Record<string, unknown> = {}) => (
    <div><label className="label" htmlFor={name}>{label}</label><input id={name} name={name} defaultValue={value ?? ""} className="input" {...extra} /></div>
  );
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Profile</h1>
      {ok && <Notice kind="ok">{ok}</Notice>}
      {err && <Notice kind="error">{err}</Notice>}
      <form action={updateProfile} className="card grid gap-3 p-5 sm:grid-cols-2">
        {f("name", "Name", c.name, { required: true })}
        {f("businessName", "Business name", c.businessName)}
        <div><label className="label">Mobile (login)</label><input className="input bg-slate-50" value={c.mobile} readOnly /></div>
        {f("whatsapp", "WhatsApp", c.whatsapp)}
        {f("email", "Email", c.email, { type: "email" })}
        {f("gstin", "GSTIN", c.gstin)}
        {f("city", "City", c.city)}
        {f("state", "State", c.state)}
        {f("pincode", "PIN code", c.pincode)}
        <label className="flex items-start gap-2 text-sm text-slate-600 sm:col-span-2"><input type="checkbox" name="consent" defaultChecked={c.analyticsConsent} className="mt-1" /> Allow activity tracking so the sales team can recommend relevant products.</label>
        <button className="btn-primary sm:col-span-2 sm:w-fit">Save profile</button>
      </form>
      <form action={changePassword} className="card grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="font-bold sm:col-span-2">Change password</h2>
        <div><label className="label" htmlFor="cur">Current password</label><input id="cur" name="current" type="password" className="input" required autoComplete="current-password" /></div>
        <div><label className="label" htmlFor="np">New password</label><input id="np" name="password" type="password" className="input" required minLength={8} autoComplete="new-password" /></div>
        <button className="btn-ghost sm:w-fit">Change password</button>
      </form>
      <form action={deleteMyData} className="card p-5">
        <h2 className="font-bold">Privacy</h2>
        <p className="mb-3 text-sm text-slate-600">Delete the browsing activity we recorded for your account (catalogue and product views). Orders and invoices are kept for legal reasons.</p>
        <button className="btn-danger btn-sm">Delete my activity history</button>
      </form>
    </div>
  );
}
