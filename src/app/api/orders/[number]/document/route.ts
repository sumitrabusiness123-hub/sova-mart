import { handler, ApiError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/auth";
import { canViewOrder } from "@/lib/order-access";
import { getSetting } from "@/lib/settings";
import { orderPdf, type DocType } from "@/lib/pdf";

/** Quotation, proforma invoice, GST tax invoice and delivery challan PDFs. */
export const GET = handler(async (req: Request, { params }: { params: Promise<{ number: string }> }) => {
  const { number } = await params;
  const url = new URL(req.url);
  const type = url.searchParams.get("type") as DocType;
  if (!["quotation", "proforma", "invoice", "challan"].includes(type)) throw new ApiError(400, "Unknown document type.");
  const order = await prisma.order.findUnique({ where: { number }, include: { items: true } });
  if (!order || !canViewOrder(await getViewer(), order, url.searchParams.get("t"))) throw new ApiError(404, "Order not found.");
  if (type === "invoice" && !order.invoiceNumber) throw new ApiError(409, "The tax invoice has not been issued yet.");
  if (type === "quotation" && order.kind !== "QUOTATION") throw new ApiError(400, "Not a quotation.");
  const pdf = await orderPdf(order, type, await getSetting("business"));
  const name = `${type}-${(type === "invoice" ? order.invoiceNumber! : order.number).replace(/[^\w-]/g, "_")}.pdf`;
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "private, no-store" } });
});
