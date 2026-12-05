import QRCode from "qrcode";
import { handler, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { siteUrl } from "@/lib/utils";

/** QR code PNG pointing at the catalogue link (the link itself still enforces access rules). */
export const GET = handler(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const cat = await prisma.catalogue.findFirst({ where: { OR: [{ id }, { slug: id }] }, select: { slug: true } });
  if (!cat) throw new ApiError(404, "Catalogue not found.");
  const size = Math.min(1200, Math.max(120, parseInt(new URL(req.url).searchParams.get("size") || "512", 10) || 512));
  const png = await QRCode.toBuffer(siteUrl(`/c/${cat.slug}`), { width: size, margin: 2, color: { dark: "#2b3a67" } });
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600", "Content-Disposition": `${new URL(req.url).searchParams.get("download") ? "attachment" : "inline"}; filename="${cat.slug}-qr.png"` } });
});
