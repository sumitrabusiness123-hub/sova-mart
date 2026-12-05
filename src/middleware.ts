import { NextResponse, type NextRequest } from "next/server";

/**
 * CSRF protection for the JSON API: state-changing requests must come from this site's own pages.
 * (Server Actions used by the admin panel have Next.js' built-in origin check.)
 */
export function middleware(req: NextRequest) {
  const { method, nextUrl } = req;
  if (nextUrl.pathname.startsWith("/api/") && !nextUrl.pathname.startsWith("/api/webhooks/") && !["GET", "HEAD", "OPTIONS"].includes(method)) {
    const origin = req.headers.get("origin") || req.headers.get("referer");
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    let ok = false;
    try { ok = !!origin && !!host && new URL(origin).host === host; } catch { ok = false; }
    if (!ok) return NextResponse.json({ error: "Cross-site request blocked." }, { status: 403 });
  }
  const res = NextResponse.next();
  if (nextUrl.pathname.startsWith("/admin") || nextUrl.pathname.startsWith("/account")) {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "private, no-store");
  }
  return res;
}

export const config = { matcher: ["/api/:path*", "/admin/:path*", "/account/:path*"] };
