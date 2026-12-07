import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { getSetting } from "@/lib/settings";
import { staffLogin } from "./actions";

export const metadata: Metadata = { title: "Admin login", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const v = await getViewer();
  if (v.isStaff) redirect("/admin");
  const { err } = await searchParams;
  const b = await getSetting("business");
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <form action={staffLogin} className="card w-full max-w-sm space-y-4 p-6">
        <div>
          <p className="text-lg font-extrabold uppercase tracking-wide text-brand">{b.name}</p>
          <h1 className="text-xl font-bold">Staff login</h1>
        </div>
        {err && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}
        <div><label className="label" htmlFor="e">Email</label><input id="e" name="email" type="email" required className="input" autoComplete="username" /></div>
        <div><label className="label" htmlFor="p">Password</label><input id="p" name="password" type="password" required className="input" autoComplete="current-password" /></div>
        <button className="btn-primary w-full">Log in</button>
        <p className="text-center text-xs text-slate-500">Buyers log in at <a href="/login" className="text-brand underline">/login</a></p>
      </form>
    </div>
  );
}
