import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/** Short share link for a catalogue: /s/<token> → /c/<slug> */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const c = await prisma.catalogue.findUnique({ where: { shareToken: (await params).token }, select: { slug: true } });
  return NextResponse.redirect(new URL(c ? `/c/${c.slug}` : "/catalogues", req.url));
}
