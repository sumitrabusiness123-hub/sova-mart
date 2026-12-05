import "server-only";
import { cache } from "react";
import { prisma } from "./db";

// ───────── Business details (invoices, contact, payment instructions) ─────────
export type BusinessSettings = {
  name: string;
  legalName: string;
  tagline: string;
  gstin: string;
  pan: string;
  state: string;
  stateCode: string;
  address: string;
  phone: string;
  whatsapp: string; // digits with country code, e.g. 919332500230
  email: string;
  hours: string;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccountName: string;
  bankAccountNo: string;
  bankIfsc: string;
  orderPrefix: string;
  quotePrefix: string;
  invoicePrefix: string;
  invoiceTerms: string;
};

export const DEFAULT_BUSINESS: BusinessSettings = {
  name: "Sova Mart",
  legalName: "Sova Mart",
  tagline: "Wholesale catalogues for retailers, resellers & distributors",
  gstin: "",
  pan: "",
  state: "West Bengal",
  stateCode: "19",
  address: "Dhupguri, Jalpaiguri, West Bengal",
  phone: "+91 93325 00230",
  whatsapp: "919332500230",
  email: "",
  hours: "Mon–Sat, 10:00–19:00",
  upiId: "",
  upiName: "Sova Mart",
  bankName: "",
  bankAccountName: "",
  bankAccountNo: "",
  bankIfsc: "",
  orderPrefix: "SM",
  quotePrefix: "SQ",
  invoicePrefix: "INV",
  invoiceTerms: "Goods once sold will not be taken back without prior approval. Subject to Jalpaiguri jurisdiction.",
};

// ───────── Commerce rules ─────────
export type CommerceSettings = {
  minOrderValue: number; // paise (MOA)
  minTotalQty: number;
  pricesIncludeGst: boolean;
  showPricesToGuests: boolean; // retail prices only; wholesale prices are never shown to guests
  allowGuestOrders: boolean;
  autoApproveCustomers: boolean;
  shippingFee: number; // paise
  freeShippingAbove: number; // paise, 0 = never free
  stockReserveOn: "PLACED" | "ACCEPTED" | "NONE";
  stockDeductOn: "ACCEPTED" | "DISPATCHED" | "DELIVERED";
  allowBackorder: boolean;
  quoteValidityDays: number;
  paymentMethods: { UPI: boolean; BANK_TRANSFER: boolean; GATEWAY: boolean; COD: boolean; CREDIT: boolean };
  advancePercent: number; // 0 = full payment expected; e.g. 30 for part/advance payment
};

export const DEFAULT_COMMERCE: CommerceSettings = {
  minOrderValue: 0,
  minTotalQty: 0,
  pricesIncludeGst: false,
  showPricesToGuests: true,
  allowGuestOrders: true,
  autoApproveCustomers: false,
  shippingFee: 0,
  freeShippingAbove: 0,
  stockReserveOn: "PLACED",
  stockDeductOn: "DISPATCHED",
  allowBackorder: true,
  quoteValidityDays: 15,
  paymentMethods: { UPI: true, BANK_TRANSFER: true, GATEWAY: false, COD: true, CREDIT: true },
  advancePercent: 0,
};

// ───────── Website design (draft / published) ─────────
export type Banner = { id: string; title: string; subtitle: string; image: string; link: string; cta: string; active: boolean };
export type Testimonial = { name: string; business: string; text: string };
export type HomeSection = { key: string; title: string; enabled: boolean };

export type SiteDesign = {
  logo: string;
  theme: { primary: string; accent: string; background: string; font: string; radius: number; preset: string };
  announcement: string;
  headerLinks: { label: string; href: string }[];
  heroTitle: string;
  heroSubtitle: string;
  banners: Banner[];
  promo: { title: string; text: string; cta: string; link: string };
  bulkPromo: { title: string; text: string; cta: string; link: string };
  sections: HomeSection[];
  testimonials: Testimonial[];
  footerAbout: string;
  social: { facebook: string; instagram: string; youtube: string; x: string; linkedin: string };
};

export const DEFAULT_SECTIONS: HomeSection[] = [
  { key: "banners", title: "Promotional banners", enabled: true },
  { key: "catalogues", title: "Featured catalogues", enabled: true },
  { key: "latest", title: "Latest products", enabled: true },
  { key: "newArrivals", title: "New arrivals", enabled: true },
  { key: "bestsellers", title: "Wholesale bestsellers", enabled: true },
  { key: "offers", title: "Special wholesale offers", enabled: true },
  { key: "categories", title: "Shop by category", enabled: true },
  { key: "brands", title: "Featured brands", enabled: true },
  { key: "bulk", title: "Bulk order promotion", enabled: true },
  { key: "testimonials", title: "What our buyers say", enabled: true },
];

export const THEME_PRESETS: Record<string, SiteDesign["theme"]> = {
  sova: { preset: "sova", primary: "#2b3a67", accent: "#ff7a59", background: "#fffdf8", font: "Inter", radius: 14 },
  emerald: { preset: "emerald", primary: "#065f46", accent: "#f59e0b", background: "#f8fafc", font: "Poppins", radius: 12 },
  royal: { preset: "royal", primary: "#4c1d95", accent: "#ec4899", background: "#faf7ff", font: "Montserrat", radius: 16 },
  classic: { preset: "classic", primary: "#111827", accent: "#dc2626", background: "#ffffff", font: "Lato", radius: 6 },
};
export const FONT_OPTIONS = ["System", "Inter", "Poppins", "Montserrat", "Lato", "Mukta", "Nunito"];

export const DEFAULT_DESIGN: SiteDesign = {
  logo: "",
  theme: THEME_PRESETS.sova,
  announcement: "Wholesale prices unlock after account approval · Bulk orders get slab pricing",
  headerLinks: [
    { label: "Products", href: "/products" },
    { label: "Catalogues", href: "/catalogues" },
    { label: "Categories", href: "/categories" },
    { label: "Quick order", href: "/account/quick-order" },
  ],
  heroTitle: "Wholesale catalogues, ordered in minutes.",
  heroSubtitle: "Browse live catalogues, see your own wholesale price, order in bulk by size and colour, and confirm on WhatsApp.",
  banners: [],
  promo: { title: "Special wholesale offers", text: "Limited-period prices on selected lines.", cta: "View offers", link: "/products?offers=1" },
  bulkPromo: {
    title: "Ordering 100+ pieces?",
    text: "Get slab pricing, carton rates and a dedicated sales representative. Request a quotation and we'll respond within one working day.",
    cta: "Request a bulk quote",
    link: "/register",
  },
  sections: DEFAULT_SECTIONS,
  testimonials: [],
  footerAbout: "Sova Mart supplies retailers, resellers and distributors across India with curated wholesale catalogues.",
  social: { facebook: "", instagram: "", youtube: "", x: "", linkedin: "" },
};

// ───────── SEO ─────────
export type SeoSettings = { title: string; description: string; keywords: string; ogImage: string; robotsDisallow: string; googleVerification: string };
export const DEFAULT_SEO: SeoSettings = {
  title: "Sova Mart – Wholesale Catalogue Shopping",
  description: "Order wholesale products from live digital catalogues. Slab pricing, MOQ-based bulk ordering and WhatsApp ordering for retailers, resellers and distributors.",
  keywords: "wholesale, B2B, catalogue, bulk order, reseller, distributor, India",
  ogImage: "",
  robotsDisallow: "",
  googleVerification: "",
};

// ───────── WhatsApp message templates ─────────
export type WhatsAppSettings = {
  supportNumber: string;
  greeting: string;
  orderTemplate: string;
  statusTemplate: string;
  quoteTemplate: string;
  catalogueTemplate: string;
  sendAutomatically: boolean; // only used when the Cloud API is configured
};
export const DEFAULT_WHATSAPP: WhatsAppSettings = {
  supportNumber: "",
  greeting: "Hello Sova Mart, I have an enquiry.",
  orderTemplate: "Thank you {name}! Your order {number} for {total} has been received. We will confirm it shortly.",
  statusTemplate: "Hello {name}, your order {number} is now *{status}*. Track it here: {link}",
  quoteTemplate: "Hello {name}, here is your quotation {number} for {total}, valid until {validUntil}. View: {link}",
  catalogueTemplate: "Hello! Browse our *{catalogue}* catalogue with live wholesale prices: {link}",
  sendAutomatically: false,
};

const DEFAULTS = {
  business: DEFAULT_BUSINESS,
  commerce: DEFAULT_COMMERCE,
  "site.published": DEFAULT_DESIGN,
  "site.draft": DEFAULT_DESIGN,
  seo: DEFAULT_SEO,
  whatsapp: DEFAULT_WHATSAPP,
};
type SettingKey = keyof typeof DEFAULTS;
type SettingValue<K extends SettingKey> = (typeof DEFAULTS)[K];

function merge<T>(def: T, val: unknown): T {
  if (!val || typeof val !== "object" || Array.isArray(val)) return def;
  const out: Record<string, unknown> = { ...(def as Record<string, unknown>) };
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const d = (def as Record<string, unknown>)[k];
    out[k] = d && typeof d === "object" && !Array.isArray(d) ? merge(d, v) : v;
  }
  return out as T;
}

export const getSetting = cache(async <K extends SettingKey>(key: K): Promise<SettingValue<K>> => {
  const row = await prisma.setting.findUnique({ where: { key } });
  return merge(DEFAULTS[key], row?.value) as SettingValue<K>;
});

export async function saveSetting<K extends SettingKey>(key: K, value: SettingValue<K>) {
  await prisma.setting.upsert({ where: { key }, create: { key, value: value as object }, update: { value: value as object } });
}
