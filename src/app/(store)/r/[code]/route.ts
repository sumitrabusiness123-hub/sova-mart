import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** Reseller referral link: /r/<code>?to=/c/slug — remembers the reseller for 30 days so orders are attributed to them. */
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const url = new URL(req.url);
  const to = url.searchParams.get("to") || "/";
  const dest = to.startsWith("/") && !to.startsWith("//") ? to : "/";
  const reseller = await prisma.customer.findFirst({ where: { resellerCode: code, status: "APPROVED" }, select: { id: true } });
  const res = NextResponse.redirect(new URL(dest, req.url));
  if (reseller) res.cookies.set("sm_ref", code, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30, secure: process.env.NODE_ENV === "production" });
  return res;
}
