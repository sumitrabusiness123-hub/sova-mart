"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { track } from "./cart-store";

export async function postJson<T = Record<string, unknown>>(url: string, body: unknown): Promise<{ ok: boolean; status: number; data: T & { error?: string; details?: string[] } }> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({ error: "Unexpected server response." }));
  return { ok: res.ok, status: res.status, data };
}

function Err({ msg, details }: { msg?: string | null; details?: string[] }) {
  if (!msg) return null;
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {msg}
      {details && details.length > 0 && <ul className="mt-1 list-disc pl-5">{details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
    </div>
  );
}

function OtpBox({ mobile, purpose, onCode }: { mobile: string; purpose: string; onCode?: (c: string) => void }) {
  const [state, setState] = useState<"idle" | "sent" | "busy">("idle");
  const [info, setInfo] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="space-y-2">
      <button type="button" className="btn-ghost btn-sm" disabled={state === "busy" || !/^\d{10}$/.test(mobile.replace(/\D/g, "").slice(-10))}
        onClick={async () => {
          setState("busy"); setErr("");
          const r = await postJson<{ devCode?: string; channel?: string }>("/api/auth/otp", { mobile, purpose });
          if (!r.ok) { setErr(r.data.error || "Could not send OTP."); setState("idle"); return; }
          setState("sent");
          setInfo(r.data.devCode ? `Development mode: your OTP is ${r.data.devCode}` : `OTP sent by ${r.data.channel === "whatsapp" ? "WhatsApp" : "SMS"}.`);
          if (r.data.devCode && onCode) onCode(r.data.devCode);
        }}>
        {state === "sent" ? "Resend OTP" : "Send OTP"}
      </button>
      {info && <p className="text-xs text-emerald-700">{info}</p>}
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}

export function CatalogueUnlock({ catalogueId, mode }: { catalogueId: string; mode: "password" | "otp" }) {
  const router = useRouter();
  const [pw, setPw] = useState("");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      const r = await postJson(`/api/catalogues/${catalogueId}/unlock`, mode === "password" ? { password: pw } : { mobile, code });
      setBusy(false);
      if (r.ok) router.refresh(); else setErr(r.data.error || "Could not unlock.");
    }}>
      {mode === "password" ? (
        <>
          <p className="text-sm text-slate-600">This catalogue is password protected.</p>
          <label className="label" htmlFor="cpw">Catalogue password</label>
          <input id="cpw" type="password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} required autoComplete="off" />
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">Verify your mobile number with a one-time password to open this catalogue.</p>
          <label className="label" htmlFor="cm">Mobile number</label>
          <input id="cm" className="input" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile" required />
          <OtpBox mobile={mobile} purpose="CATALOGUE" onCode={setCode} />
          <label className="label" htmlFor="co">OTP</label>
          <input id="co" className="input" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={6} />
        </>
      )}
      <Err msg={err} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Checking…" : "Open catalogue"}</button>
      {mode === "otp" && <p className="text-center text-xs text-slate-500">Have an account? <Link href="/login" className="text-brand underline">Log in</Link></p>}
    </form>
  );
}

export function LoginForm({ next, otpEnabled }: { next: string; otpEnabled: boolean }) {
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr("");
      const r = await postJson<{ redirect?: string }>("/api/auth/login", mode === "password" ? { mobile, password } : { mobile, code });
      setBusy(false);
      if (r.ok) window.location.href = next || r.data.redirect || "/account"; else setErr(r.data.error || "Login failed.");
    }}>
      {otpEnabled && (
        <div className="flex gap-1 rounded-full bg-slate-100 p-1 text-sm">
          {(["password", "otp"] as const).map((m) => (
            <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-full py-1.5 font-semibold ${mode === m ? "bg-white shadow" : "text-slate-500"}`}>
              {m === "password" ? "Password" : "OTP"}
            </button>
          ))}
        </div>
      )}
      <div>
        <label className="label" htmlFor="lm">Mobile number</label>
        <input id="lm" className="input" inputMode="numeric" autoComplete="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} required />
      </div>
      {mode === "password" ? (
        <div>
          <label className="label" htmlFor="lp">Password</label>
          <input id="lp" type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
      ) : (
        <div className="space-y-2">
          <OtpBox mobile={mobile} purpose="LOGIN" onCode={setCode} />
          <label className="label" htmlFor="lo">OTP</label>
          <input id="lo" className="input" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={6} />
        </div>
      )}
      <Err msg={err} />
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Log in"}</button>
      <div className="flex justify-between text-sm">
        <Link href="/forgot-password" className="text-brand hover:underline">Forgot password?</Link>
        <Link href="/register" className="text-brand hover:underline">Create account</Link>
      </div>
    </form>
  );
}

export function RegisterForm({ otpEnabled }: { otpEnabled: boolean }) {
  const [f, setF] = useState({ name: "", businessName: "", mobile: "", whatsapp: "", email: "", type: "RETAILER", gstin: "", city: "", state: "", password: "", code: "", consent: true });
  const [err, setErr] = useState<{ msg: string; details?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setErr(null);
      const r = await postJson("/api/auth/register", f);
      setBusy(false);
      if (r.ok) window.location.href = "/account?welcome=1"; else setErr({ msg: r.data.error || "Registration failed.", details: r.data.details });
    }}>
      <div><label className="label" htmlFor="rn">Your name *</label><input id="rn" className="input" value={f.name} onChange={set("name")} required maxLength={80} autoComplete="name" /></div>
      <div><label className="label" htmlFor="rb">Business name</label><input id="rb" className="input" value={f.businessName} onChange={set("businessName")} maxLength={120} autoComplete="organization" /></div>
      <div><label className="label" htmlFor="rm">Mobile number *</label><input id="rm" className="input" inputMode="numeric" value={f.mobile} onChange={set("mobile")} required autoComplete="tel" /></div>
      <div><label className="label" htmlFor="rw">WhatsApp number</label><input id="rw" className="input" inputMode="numeric" value={f.whatsapp} onChange={set("whatsapp")} placeholder="Same as mobile if empty" /></div>
      <div>
        <label className="label" htmlFor="rt">I am a *</label>
        <select id="rt" className="input" value={f.type} onChange={set("type")}>
          <option value="RETAILER">Retailer</option><option value="WHOLESALER">Wholesaler</option><option value="DISTRIBUTOR">Distributor</option>
          <option value="DEALER">Dealer</option><option value="RESELLER">Reseller</option><option value="INDIVIDUAL">Individual buyer</option>
        </select>
      </div>
      <div><label className="label" htmlFor="re">Email</label><input id="re" type="email" className="input" value={f.email} onChange={set("email")} autoComplete="email" /></div>
      <div><label className="label" htmlFor="rg">GSTIN</label><input id="rg" className="input uppercase" value={f.gstin} onChange={set("gstin")} maxLength={15} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label" htmlFor="rc">City</label><input id="rc" className="input" value={f.city} onChange={set("city")} /></div>
        <div><label className="label" htmlFor="rs">State</label><input id="rs" className="input" value={f.state} onChange={set("state")} /></div>
      </div>
      <div className="sm:col-span-2"><label className="label" htmlFor="rp">Password *</label><input id="rp" type="password" className="input" value={f.password} onChange={set("password")} required minLength={8} autoComplete="new-password" /><p className="mt-1 text-xs text-slate-500">At least 8 characters with letters and numbers.</p></div>
      {otpEnabled && (
        <div className="sm:col-span-2 space-y-2 rounded-xl bg-slate-50 p-3">
          <p className="text-sm font-semibold">Verify your mobile number</p>
          <OtpBox mobile={f.mobile} purpose="REGISTER" onCode={(c) => setF((x) => ({ ...x, code: c }))} />
          <input className="input max-w-40" inputMode="numeric" placeholder="OTP" value={f.code} onChange={set("code")} required maxLength={6} aria-label="OTP" />
        </div>
      )}
      <label className="flex items-start gap-2 text-sm text-slate-600 sm:col-span-2">
        <input type="checkbox" checked={f.consent} onChange={set("consent")} className="mt-1" />
        Allow Sova Mart to record which catalogues and products I view so the sales team can offer relevant products. You can change this anytime in your profile.
      </label>
      <div className="sm:col-span-2"><Err msg={err?.msg} details={err?.details} /></div>
      <button className="btn-primary sm:col-span-2" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
    </form>
  );
}

export function ForgotPasswordForm({ otpEnabled }: { otpEnabled: boolean }) {
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  if (!otpEnabled) return <p className="text-sm text-slate-600">Password reset by OTP is not configured. Please contact us on WhatsApp and our team will reset your password.</p>;
  if (done) return <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Password changed. <Link href="/login" className="font-semibold underline">Log in</Link></p>;
  return (
    <form className="space-y-3" onSubmit={async (e) => {
      e.preventDefault(); setErr("");
      const r = await postJson("/api/auth/reset", { mobile, code, password });
      if (r.ok) setDone(true); else setErr(r.data.error || "Could not reset password.");
    }}>
      <label className="label" htmlFor="fm">Registered mobile</label>
      <input id="fm" className="input" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} required />
      <OtpBox mobile={mobile} purpose="RESET" onCode={setCode} />
      <label className="label" htmlFor="fo">OTP</label>
      <input id="fo" className="input" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} required maxLength={6} />
      <label className="label" htmlFor="fp">New password</label>
      <input id="fp" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
      <Err msg={err} />
      <button className="btn-primary w-full">Reset password</button>
    </form>
  );
}

export function EnquiryForm({ productId, catalogueId, defaults }: { productId?: string; catalogueId?: string; defaults?: { name?: string; mobile?: string } }) {
  const [f, setF] = useState({ name: defaults?.name || "", mobile: defaults?.mobile || "", message: "", website: "" });
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [err, setErr] = useState("");
  if (state === "done") return <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Thank you! Our team will contact you shortly.</p>;
  return (
    <form className="space-y-2" onSubmit={async (e) => {
      e.preventDefault(); setState("busy"); setErr("");
      const r = await postJson("/api/enquiries", { ...f, productId, catalogueId });
      if (r.ok) { setState("done"); track("ENQUIRY", { productId, catalogueId }); } else { setState("idle"); setErr(r.data.error || "Could not send."); }
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input" placeholder="Your name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required aria-label="Your name" />
        <input className="input" placeholder="Mobile number" inputMode="numeric" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} required aria-label="Mobile" />
      </div>
      <textarea className="input min-h-20" placeholder="Quantity needed, colours, delivery city…" value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} maxLength={1000} aria-label="Message" />
      <input type="text" tabIndex={-1} autoComplete="off" className="hidden" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} aria-hidden />
      <Err msg={err} />
      <button className="btn-primary" disabled={state === "busy"}>Send enquiry</button>
    </form>
  );
}
