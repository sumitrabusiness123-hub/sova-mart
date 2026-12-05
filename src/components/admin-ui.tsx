import Link from "next/link";

export function PageHead({ title, sub, actions }: { title: string; sub?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
        {sub && <p className="text-sm text-slate-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Flash({ sp }: { sp: { ok?: string; err?: string } }) {
  if (!sp.ok && !sp.err) return null;
  return (
    <div role={sp.err ? "alert" : "status"} className={`mb-4 rounded-xl border px-4 py-3 text-sm ${sp.err ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
      {sp.err || sp.ok}
    </div>
  );
}

export function Stat({ label, value, hint, href, tone }: { label: string; value: React.ReactNode; hint?: string; href?: string; tone?: "warn" | "ok" }) {
  const body = (
    <div className={`card h-full p-4 ${href ? "transition hover:border-brand" : ""}`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-extrabold ${tone === "warn" ? "text-amber-600" : tone === "ok" ? "text-emerald-700" : "text-slate-900"}`}>{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

type FieldProps = { name: string; label: string; defaultValue?: string | number | null; type?: string; required?: boolean; placeholder?: string; hint?: string; className?: string; step?: string; min?: number; max?: number; maxLength?: number };
export function Field({ name, label, defaultValue, type = "text", required, placeholder, hint, className, step, min, max, maxLength }: FieldProps) {
  const id = `f-${name}`;
  return (
    <div className={className}>
      <label className="label" htmlFor={id}>{label}{required && " *"}</label>
      {type === "textarea" ? (
        <textarea id={id} name={name} defaultValue={defaultValue ?? ""} required={required} placeholder={placeholder} className="input min-h-24" maxLength={maxLength} />
      ) : (
        <input id={id} name={name} type={type} defaultValue={defaultValue ?? ""} required={required} placeholder={placeholder} className="input" step={step} min={min} max={max} maxLength={maxLength} />
      )}
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Select({ name, label, options, defaultValue, className, required }: { name: string; label: string; options: [string, string][]; defaultValue?: string | null; className?: string; required?: boolean }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={`s-${name}`}>{label}</label>
      <select id={`s-${name}`} name={name} defaultValue={defaultValue ?? ""} className="input" required={required}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

export function Check({ name, label, defaultChecked, className }: { name: string; label: string; defaultChecked?: boolean; className?: string }) {
  return (
    <label className={`flex items-center gap-2 text-sm text-slate-700 ${className ?? ""}`}>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="h-4 w-4 accent-[var(--brand)]" /> {label}
    </label>
  );
}

export function Section({ title, children, actions, className }: { title: string; children: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className ?? ""}`}>
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-bold text-slate-900">{title}</h2>{actions}</div>
      {children}
    </section>
  );
}

const TONES: Record<string, string> = {
  green: "bg-emerald-100 text-emerald-800", amber: "bg-amber-100 text-amber-900", red: "bg-red-100 text-red-800",
  blue: "bg-blue-100 text-blue-800", slate: "bg-slate-100 text-slate-700", violet: "bg-violet-100 text-violet-800",
};
const STATUS_TONE: Record<string, string> = {
  APPROVED: "green", ACTIVE: "green", DELIVERED: "green", PAID: "green", CONFIRMED: "green", ACCEPTED: "green", CONVERTED: "green", DONE: "green", CLOSED: "slate",
  PENDING: "amber", PENDING_CONFIRMATION: "amber", PARTIAL: "amber", NEW: "blue", REQUESTED: "blue", SENT: "violet", PROCESSING: "violet", PACKED: "violet", DISPATCHED: "violet", IN_PROGRESS: "violet", OPEN: "blue",
  REJECTED: "red", SUSPENDED: "red", CANCELLED: "red", RETURNED: "red", FAILED: "red", UNPAID: "red", EXPIRED: "slate", DRAFT: "slate", ARCHIVED: "slate", REFUNDED: "slate",
};
export function Pill({ value, tone }: { value: string; tone?: string }) {
  return <span className={`badge ${TONES[tone ?? STATUS_TONE[value] ?? "slate"]}`}>{value.replace(/_/g, " ").toLowerCase()}</span>;
}

export function Pager({ page, pages, href }: { page: number; pages: number; href: (p: number) => string }) {
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-end gap-2 p-3 text-sm">
      {page > 1 && <Link className="btn-ghost btn-sm" href={href(page - 1)}>← Prev</Link>}
      <span className="text-slate-500">Page {page} / {pages}</span>
      {page < pages && <Link className="btn-ghost btn-sm" href={href(page + 1)}>Next →</Link>}
    </div>
  );
}

export function Empty({ children, cols = 1 }: { children: React.ReactNode; cols?: number }) {
  return <tr><td colSpan={cols} className="p-8 text-center text-slate-500">{children}</td></tr>;
}

/** Build a query string from the current params with overrides. */
export function qs(base: string, params: Record<string, string | number | undefined | null>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}
