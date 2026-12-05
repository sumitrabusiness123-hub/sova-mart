import Link from "next/link";
import { requireStaff, can } from "@/lib/auth";
import { ROLE_LABEL, type Permission } from "@/lib/rbac";
import { prisma } from "@/lib/db";
import { staffLogout } from "../login/actions";

export const metadata = { title: "Admin", robots: { index: false } };

const NAV: { group: string; items: [string, string, Permission][] }[] = [
  { group: "Overview", items: [["/admin", "Dashboard", "dashboard.view"], ["/admin/analytics", "Buyer analytics", "analytics.view"], ["/admin/reports", "Reports", "reports.view"]] },
  { group: "Catalogue", items: [["/admin/products", "Products", "products.view"], ["/admin/catalogues", "Catalogues", "catalogues.view"], ["/admin/categories", "Categories & brands", "categories.edit"], ["/admin/pricing", "Wholesale pricing", "pricing.edit"]] },
  { group: "Sales", items: [["/admin/orders", "Orders", "orders.view"], ["/admin/quotations", "Quotations", "quotations.edit"], ["/admin/enquiries", "Enquiries", "enquiries.manage"], ["/admin/customers", "Customers", "customers.view"], ["/admin/resellers", "Resellers", "resellers.manage"], ["/admin/whatsapp", "WhatsApp", "whatsapp.manage"]] },
  { group: "Operations", items: [["/admin/inventory", "Inventory", "inventory.view"], ["/admin/payments", "Payments", "payments.view"]] },
  { group: "Website", items: [["/admin/design", "Website design", "design.edit"], ["/admin/pages", "Pages", "design.edit"], ["/admin/seo", "SEO", "seo.edit"]] },
  { group: "System", items: [["/admin/users", "Users & roles", "users.manage"], ["/admin/settings", "Settings", "settings.edit"], ["/admin/audit", "Audit & errors", "audit.view"]] },
];

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const v = await requireStaff();
  const [pendingCustomers, newOrders, newEnquiries] = await Promise.all([
    can(v, "customers.approve") ? prisma.customer.count({ where: { status: "PENDING" } }) : 0,
    can(v, "orders.view") ? prisma.order.count({ where: { kind: "ORDER", status: { in: ["NEW", "PENDING_CONFIRMATION"] } } }) : 0,
    can(v, "enquiries.manage") ? prisma.enquiry.count({ where: { status: "NEW" } }) : 0,
  ]);
  const badges: Record<string, number> = { "/admin/customers": pendingCustomers, "/admin/orders": newOrders, "/admin/enquiries": newEnquiries };
  const nav = (
    <nav className="space-y-4 text-sm">
      {NAV.map((g) => {
        const items = g.items.filter(([, , p]) => can(v, p));
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">{g.group}</p>
            {items.map(([href, label]) => (
              <Link key={href} href={href} className="flex items-center justify-between rounded-lg px-3 py-1.5 font-medium text-slate-200 hover:bg-white/10">
                {label}{badges[href] ? <span className="rounded-full bg-accent px-1.5 text-[11px] font-bold text-white">{badges[href]}</span> : null}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );
  return (
    <div className="min-h-screen bg-slate-100 lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="hidden bg-[#1c2540] p-4 lg:block">
        <Link href="/admin" className="mb-6 block px-3 text-lg font-extrabold uppercase tracking-wide text-white">Sova<span className="text-accent">Mart</span> <span className="text-xs font-medium normal-case text-slate-400">admin</span></Link>
        {nav}
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4">
          <details className="relative lg:hidden">
            <summary className="cursor-pointer list-none rounded-lg px-2 py-1 font-bold text-brand">☰ Menu</summary>
            <div className="absolute left-0 top-10 z-50 max-h-[80vh] w-64 overflow-auto rounded-xl bg-[#1c2540] p-3 shadow-xl">{nav}</div>
          </details>
          <Link href="/" target="_blank" className="text-sm font-medium text-slate-600 hover:text-brand">View store ↗</Link>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-slate-600 sm:inline">{v.user.name} · <span className="text-slate-400">{ROLE_LABEL[v.user.role]}</span></span>
            <form action={staffLogout}><button className="btn-ghost btn-sm">Log out</button></form>
          </div>
        </header>
        <main className="p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}
