import Link from "next/link";
import { getViewer } from "@/lib/auth";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const v = await getViewer();
  const links = [
    ["/account", "Overview"], ["/account/orders", "Orders & quotes"], ["/catalogues", "My catalogues"], ["/account/quick-order", "Quick order"],
    ["/account/wishlist", "Wishlist"], ["/account/addresses", "Addresses"], ["/account/payments", "Payments & ledger"], ["/account/profile", "Profile"],
    ...(v.customer?.type === "RESELLER" || v.user?.role === "RESELLER" ? [["/account/reseller", "Reseller tools"]] : []),
  ];
  return (
    <div className="container-x grid gap-6 py-8 lg:grid-cols-[220px_1fr]">
      {v.customer ? (
        <nav className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col" aria-label="Account">
          {links.map(([h, l]) => <Link key={h} href={h} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-white hover:text-brand">{l}</Link>)}
          <form action="/api/auth/logout" method="post"><button className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-white">Log out</button></form>
        </nav>
      ) : <div />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
