import { prisma } from "@/lib/db";
import { requireCustomer } from "@/lib/auth";
import { Notice } from "@/components/store-ui";
import { deleteAddress, saveAddress, setDefaultAddress } from "../actions";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { customer } = await requireCustomer();
  const { ok, err } = await searchParams;
  const list = await prisma.address.findMany({ where: { customerId: customer.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] });
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold">Saved addresses</h1>
      {ok && <Notice kind="ok">{ok}</Notice>}
      {err && <Notice kind="error">{err}</Notice>}
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((a) => (
          <div key={a.id} className="card p-4 text-sm">
            <p className="font-bold">{a.label} {a.isDefault && <span className="badge bg-brand text-white">Default</span>}</p>
            <p>{a.name} · {a.phone}</p>
            <p className="text-slate-600">{a.line1}{a.line2 ? `, ${a.line2}` : ""}, {a.city}, {a.state} {a.pincode}</p>
            <div className="mt-2 flex gap-2">
              {!a.isDefault && <form action={setDefaultAddress}><input type="hidden" name="id" value={a.id} /><button className="btn-ghost btn-sm">Make default</button></form>}
              <form action={deleteAddress}><input type="hidden" name="id" value={a.id} /><button className="btn-ghost btn-sm text-red-600">Delete</button></form>
            </div>
          </div>
        ))}
      </div>
      <form action={saveAddress} className="card grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="font-bold sm:col-span-2">Add an address</h2>
        {[["label", "Label (Shop, Godown…)"], ["name", "Contact name"], ["phone", "Phone"], ["line1", "Address line 1"], ["line2", "Address line 2"], ["city", "City"], ["state", "State"], ["pincode", "PIN code"]].map(([n, l]) => (
          <div key={n}><label className="label" htmlFor={`ad-${n}`}>{l}</label><input id={`ad-${n}`} name={n} className="input" required={["name", "line1", "city", "state", "pincode"].includes(n)} /></div>
        ))}
        <button className="btn-primary sm:w-fit">Save address</button>
      </form>
    </div>
  );
}
