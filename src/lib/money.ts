// Money is stored as integer paise. These helpers convert for display and input.
const fmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function inr(paise: number | null | undefined, opts: { whole?: boolean } = {}): string {
  const v = (paise ?? 0) / 100;
  if (opts.whole || Number.isInteger(v)) return fmt0.format(v);
  return fmt.format(v);
}
/** Plain "Rs. 1,234.00" — used in PDFs/CSV where the ₹ glyph may be unavailable. */
export function rs(paise: number | null | undefined): string {
  return "Rs. " + ((paise ?? 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Parse a rupee amount typed by a person ("1,250.50", "₹ 99") into paise. Returns null when empty/invalid. */
export function toPaise(input: unknown): number | null {
  if (input === null || input === undefined) return null;
  const s = String(input).replace(/[₹,\s]|rs\.?/gi, "").trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}
export function rupees(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "";
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}
