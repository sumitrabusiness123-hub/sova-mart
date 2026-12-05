import { handler, limit, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { checkCatalogueAccess, getBuyer } from "@/lib/buyer";
import { catalogueCards } from "@/lib/catalog";
import { getSetting } from "@/lib/settings";
import { cataloguePdf } from "@/lib/pdf";
import { siteUrl } from "@/lib/utils";

export const GET = handler(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  await limit("pdf", 20, 600);
  const { id } = await params;
  const cat = await prisma.catalogue.findFirst({ where: { OR: [{ id }, { slug: id }] }, include: { access: true } });
  if (!cat) throw new ApiError(404, "Catalogue not found.");
  const buyer = await getBuyer();
  // Same access rules as the web page: a PDF can never leak a private catalogue or prices.
  if (!(await checkCatalogueAccess(cat, buyer)).ok) throw new ApiError(403, "You do not have access to this catalogue.");
  const cards = await catalogueCards(buyer, cat.id, cat.discountPercent);
  const pdf = await cataloguePdf({
    name: cat.name, description: cat.description, cover: cat.coverImage, url: siteUrl(`/c/${cat.slug}`),
    business: await getSetting("business"), cards, showPrices: buyer.showPrices,
  });
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${cat.slug}.pdf"`, "Cache-Control": "private, no-store" },
  });
});
