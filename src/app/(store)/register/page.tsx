import type { Metadata } from "next";
import Link from "next/link";
import { otpEnabled } from "@/lib/otp";
import { RegisterForm } from "@/components/forms-client";

export const metadata: Metadata = { title: "Register as a wholesale buyer", description: "Create a buyer account to unlock wholesale prices, private catalogues and bulk ordering." };

export default function Page() {
  return (
    <div className="container-x max-w-3xl py-10">
      <div className="grid gap-6 md:grid-cols-[1fr_1.6fr]">
        <div className="space-y-3">
          <h1 className="text-3xl font-extrabold text-brand">Register for wholesale access</h1>
          <ul className="space-y-2 text-sm text-slate-600">
            <li>✓ Your own price tier — retailer, wholesaler, distributor, dealer or reseller</li>
            <li>✓ Quantity slab pricing and private catalogues</li>
            <li>✓ Bulk ordering by size and colour</li>
            <li>✓ Order history, invoices and repeat orders</li>
          </ul>
          <p className="text-sm text-slate-500">Accounts are reviewed by our team, usually within one working day.</p>
          <p className="text-sm">Already registered? <Link href="/login" className="font-semibold text-brand underline">Log in</Link></p>
        </div>
        <div className="card p-6"><RegisterForm otpEnabled={otpEnabled()} /></div>
      </div>
    </div>
  );
}
