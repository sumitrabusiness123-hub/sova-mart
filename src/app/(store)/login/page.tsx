import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { otpEnabled } from "@/lib/otp";
import { LoginForm } from "@/components/forms-client";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "";
  const v = await getViewer();
  if (v.user) redirect(safeNext || (v.isStaff ? "/admin" : "/account"));
  return (
    <div className="container-x max-w-md py-12">
      <div className="card p-6">
        <h1 className="mb-1 text-2xl font-extrabold">Buyer login</h1>
        <p className="mb-5 text-sm text-slate-500">Log in to see your wholesale prices and catalogues.</p>
        <LoginForm next={safeNext} otpEnabled={otpEnabled()} />
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">Staff? <a href="/admin/login" className="text-brand underline">Admin login</a></p>
    </div>
  );
}
