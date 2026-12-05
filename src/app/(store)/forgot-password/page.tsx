import type { Metadata } from "next";
import { otpEnabled } from "@/lib/otp";
import { ForgotPasswordForm } from "@/components/forms-client";

export const metadata: Metadata = { title: "Reset password", robots: { index: false } };

export default function Page() {
  return (
    <div className="container-x max-w-md py-12">
      <div className="card p-6">
        <h1 className="mb-4 text-2xl font-extrabold">Reset your password</h1>
        <ForgotPasswordForm otpEnabled={otpEnabled()} />
      </div>
    </div>
  );
}
