import "server-only";
import path from "node:path";
import fs from "node:fs";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { Order, OrderItem } from "@prisma/client";
import type { BusinessSettings } from "./settings";
import type { ProductCard } from "./catalog";
import { imageForPdf } from "./storage";
import { fmtDate } from "./utils";

const FONT = path.join(process.cwd(), "assets/fonts/DejaVuSans.ttf");
const FONT_BOLD = path.join(process.cwd(), "assets/fonts/DejaVuSans-Bold.ttf");
const hasFont = fs.existsSync(FONT);
const BRAND = "#2b3a67";
const ACCENT = "#ff7a59";

/** ₹ when the bundled font is available, otherwise "Rs." */
function money(paise: number) {
  const v = (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (hasFont ? "₹" : "Rs. ") + v;
}

function newDoc(opts: PDFKit.PDFDocumentOptions = {}) {
  const doc = new PDFDocument({ size: "A4", margin: 36, bufferPages: true, ...opts });
  if (hasFont) {
    doc.registerFont("Body", FONT);
    doc.registerFont("Bold", FONT_BOLD);
  } else {
    doc.registerFont("Body", "Helvetica");
    doc.registerFont("Bold", "Helvetica-Bold");
  }
  doc.font("Body");
  return doc;
}

function toBuffer(doc: PDFKit.PDFDocument): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

function footer(doc: PDFKit.PDFDocument, text: string) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.font("Body").fontSize(7).fillColor("#94a3b8")
      .text(`${text}  ·  Page ${i + 1} of ${range.count}`, 36, doc.page.height - 28, { width: doc.page.width - 72, align: "center", lineBreak: false });
  }
}

// ───────────────────────── Catalogue PDF ─────────────────────────

export async function cataloguePdf(opts: {
  name: string; description: string | null; cover: string | null; url: string; business: BusinessSettings; cards: ProductCard[]; showPrices: boolean;
}): Promise<Buffer> {
  const doc = newDoc({ margin: 30 });
  const W = doc.page.width, H = doc.page.height;

  // Cover page
  doc.rect(0, 0, W, H).fill(BRAND);
  const cover = await imageForPdf(opts.cover, 1200);
  if (cover) {
    doc.save();
    doc.opacity(0.35).image(cover, 0, 0, { width: W, height: H * 0.6, cover: [W, H * 0.6] } as PDFKit.Mixins.ImageOption);
    doc.restore();
  }
  doc.fillColor(ACCENT).font("Bold").fontSize(12).text(opts.business.name.toUpperCase(), 40, H * 0.62, { characterSpacing: 2 });
  doc.fillColor("#ffffff").font("Bold").fontSize(34).text(opts.name, 40, H * 0.62 + 24, { width: W - 80 });
  if (opts.description) doc.font("Body").fontSize(12).fillColor("#e2e8f0").text(opts.description, { width: W - 80 });
  doc.moveDown(1).fontSize(10).fillColor("#cbd5e1").text(`${opts.cards.length} products  ·  ${fmtDate(new Date())}`);
  const qr = await QRCode.toBuffer(opts.url, { margin: 1, width: 240 });
  doc.image(qr, W - 140, H - 160, { width: 100 });
  doc.fontSize(8).fillColor("#cbd5e1").text("Scan to order online", W - 150, H - 55, { width: 120, align: "center" });
  doc.fontSize(9).fillColor("#e2e8f0").text([opts.business.phone, opts.business.email, opts.business.address].filter(Boolean).join("  ·  "), 40, H - 55, { width: W - 220 });

  // Product grid: 3 columns × 3 rows
  const cols = 3, rows = 3, gap = 12, margin = 30;
  const cw = (W - margin * 2 - gap * (cols - 1)) / cols;
  const ch = (H - margin * 2 - 30 - gap * (rows - 1)) / rows;
  for (let i = 0; i < opts.cards.length; i++) {
    if (i % (cols * rows) === 0) {
      doc.addPage({ margin: 30 });
      doc.font("Bold").fontSize(11).fillColor(BRAND).text(opts.name, margin, margin, { lineBreak: false });
      doc.font("Body").fontSize(8).fillColor("#64748b").text(opts.business.name, margin, margin + 2, { width: W - margin * 2, align: "right" });
    }
    const k = i % (cols * rows);
    const x = margin + (k % cols) * (cw + gap);
    const y = margin + 24 + Math.floor(k / cols) * (ch + gap);
    const c = opts.cards[i];
    doc.roundedRect(x, y, cw, ch, 8).lineWidth(0.6).strokeColor("#e2e8f0").stroke();
    const imgH = ch * 0.6;
    const img = await imageForPdf(c.image, 500);
    if (img) doc.image(img, x + 6, y + 6, { fit: [cw - 12, imgH - 6], align: "center", valign: "center" });
    else doc.rect(x + 6, y + 6, cw - 12, imgH - 6).fill("#f1f5f9");
    let ty = y + imgH + 6;
    doc.font("Bold").fontSize(9).fillColor("#0f172a").text(c.name, x + 8, ty, { width: cw - 16, height: 24, ellipsis: true });
    ty += 24;
    doc.font("Body").fontSize(7).fillColor("#64748b").text(`SKU ${c.sku}  ·  MOQ ${c.moq}${c.packSize > 1 ? `  ·  ${c.packType.toLowerCase()} of ${c.packSize}` : ""}`, x + 8, ty, { width: cw - 16 });
    ty += 12;
    if (opts.showPrices && c.price !== null) {
      doc.font("Bold").fontSize(12).fillColor(BRAND).text(money(c.price), x + 8, ty, { continued: !!(c.mrp && c.mrp > c.price) });
      if (c.mrp && c.mrp > c.price) doc.font("Body").fontSize(8).fillColor("#94a3b8").text(`  MRP ${money(c.mrp)}`, { strike: true } as PDFKit.Mixins.TextOptions);
      if (c.bulkFrom) doc.font("Body").fontSize(7).fillColor("#047857").text(`${money(c.bulkFrom.price)} for ${c.bulkFrom.minQty}+ units`, x + 8, ty + 16);
    } else {
      doc.font("Body").fontSize(8).fillColor("#64748b").text("Price on request", x + 8, ty);
    }
  }
  footer(doc, `${opts.business.name} · ${opts.url}`);
  return toBuffer(doc);
}

// ───────────────────────── Order documents ─────────────────────────

export type DocType = "quotation" | "proforma" | "invoice" | "challan";
const TITLES: Record<DocType, string> = { quotation: "QUOTATION", proforma: "PROFORMA INVOICE", invoice: "TAX INVOICE", challan: "DELIVERY CHALLAN" };

function amountInWords(paise: number): string {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n: number) => (n < 20 ? a[n] : `${b[Math.floor(n / 10)]}${n % 10 ? " " + a[n % 10] : ""}`);
  const three = (n: number) => (n >= 100 ? `${a[Math.floor(n / 100)]} Hundred${n % 100 ? " " + two(n % 100) : ""}` : two(n));
  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thousand) parts.push(`${two(thousand)} Thousand`);
    if (rest) parts.push(three(rest));
    return parts.join(" ");
  };
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${words(r)}${p ? ` and ${two(p)} Paise` : ""} Only`;
}

export async function orderPdf(order: Order & { items: OrderItem[] }, type: DocType, b: BusinessSettings): Promise<Buffer> {
  const doc = newDoc();
  const W = doc.page.width;
  const left = 36, right = W - 36, width = right - left;
  const intra = !order.state || order.state.trim().toLowerCase() === b.state.trim().toLowerCase();
  const showPrices = type !== "challan";

  // Header
  doc.font("Bold").fontSize(18).fillColor(BRAND).text(b.legalName || b.name, left, 36);
  doc.font("Body").fontSize(8.5).fillColor("#334155").text(b.address, { width: width * 0.6 });
  doc.text([b.phone && `Phone: ${b.phone}`, b.email && `Email: ${b.email}`].filter(Boolean).join("  ·  "));
  if (b.gstin) doc.text(`GSTIN: ${b.gstin}${b.stateCode ? `  ·  State: ${b.state} (${b.stateCode})` : ""}`);
  doc.font("Bold").fontSize(14).fillColor(ACCENT).text(TITLES[type], left, 36, { width, align: "right" });
  const docNo = type === "invoice" ? order.invoiceNumber ?? order.number : order.number;
  const docDate = type === "invoice" ? order.invoiceDate ?? new Date() : order.placedAt ?? order.createdAt;
  doc.font("Body").fontSize(9).fillColor("#0f172a")
    .text(`No: ${docNo}`, left, 58, { width, align: "right" })
    .text(`Date: ${fmtDate(docDate)}`, { width, align: "right" });
  if (type !== "quotation") doc.text(`Order: ${order.number}`, { width, align: "right" });
  if (type === "quotation" && order.quoteValidUntil) doc.text(`Valid until: ${fmtDate(order.quoteValidUntil)}`, { width, align: "right" });

  // Parties
  let y = 120;
  doc.moveTo(left, y).lineTo(right, y).strokeColor("#e2e8f0").stroke();
  y += 8;
  doc.font("Bold").fontSize(8).fillColor("#64748b").text(type === "challan" ? "DELIVER TO" : "BILL TO", left, y);
  doc.font("Bold").fontSize(10).fillColor("#0f172a").text(order.businessName || order.contactName, left, y + 11, { width: width / 2 - 10 });
  doc.font("Body").fontSize(8.5).fillColor("#334155");
  if (order.businessName) doc.text(order.contactName, { width: width / 2 - 10 });
  doc.text(`Mobile: ${order.mobile}`, { width: width / 2 - 10 });
  if (order.gstin) doc.text(`GSTIN: ${order.gstin}`, { width: width / 2 - 10 });
  const addr = [order.addrLine1, order.addrLine2, order.city, order.state, order.pincode].filter(Boolean).join(", ");
  doc.font("Bold").fontSize(8).fillColor("#64748b").text("SHIP TO", left + width / 2, y);
  doc.font("Body").fontSize(8.5).fillColor("#334155").text(addr || "—", left + width / 2, y + 11, { width: width / 2 });
  if (order.state) doc.text(`Place of supply: ${order.state}`, { width: width / 2 });
  y = Math.max(doc.y, y + 60) + 10;

  // Items table
  const cols = showPrices
    ? [{ k: "#", w: 22 }, { k: "Item", w: 170 }, { k: "HSN", w: 46 }, { k: "Qty", w: 38, r: true }, { k: "Rate", w: 62, r: true }, { k: "Taxable", w: 70, r: true }, { k: "GST", w: 55, r: true }, { k: "Amount", w: 60, r: true }]
    : [{ k: "#", w: 25 }, { k: "Item", w: 300 }, { k: "SKU", w: 100 }, { k: "Qty", w: 98, r: true }];
  const drawHead = () => {
    doc.rect(left, y, width, 18).fill(BRAND);
    let x = left;
    doc.font("Bold").fontSize(8).fillColor("#ffffff");
    for (const c of cols) { doc.text(c.k, x + 3, y + 5, { width: c.w - 6, align: c.r ? "right" : "left" }); x += c.w; }
    y += 20;
  };
  drawHead();
  const hsnSummary = new Map<string, { taxable: number; tax: number; rate: number }>();
  order.items.forEach((it, idx) => {
    const taxable = it.lineTotal - it.taxAmount;
    const hk = `${it.hsnCode || "-"}|${it.gstRate}`;
    const h = hsnSummary.get(hk) ?? { taxable: 0, tax: 0, rate: it.gstRate };
    h.taxable += taxable; h.tax += it.taxAmount; hsnSummary.set(hk, h);
    const name = `${it.name}${it.variantName ? ` (${it.variantName})` : ""}${showPrices ? `\nSKU ${it.sku}` : ""}`;
    const cells = showPrices
      ? [String(idx + 1), name, it.hsnCode || "", String(it.qty), money(it.unitPrice), money(taxable), `${money(it.taxAmount)}\n${it.gstRate}%`, money(it.lineTotal)]
      : [String(idx + 1), name, it.sku, String(it.qty)];
    doc.font("Body").fontSize(8);
    const rowH = Math.max(...cells.map((c, i) => doc.heightOfString(c, { width: cols[i].w - 6 }))) + 8;
    if (y + rowH > doc.page.height - 160) { doc.addPage(); y = 36; drawHead(); }
    let x = left;
    doc.fillColor("#0f172a");
    cells.forEach((c, i) => { doc.text(c, x + 3, y + 4, { width: cols[i].w - 6, align: cols[i].r ? "right" : "left" }); x += cols[i].w; });
    y += rowH;
    doc.moveTo(left, y).lineTo(right, y).strokeColor("#f1f5f9").stroke();
  });

  // Totals
  y += 8;
  if (y > doc.page.height - 200) { doc.addPage(); y = 36; }
  const tx = left + width * 0.55, tw = width * 0.45;
  const row = (label: string, value: string, bold = false) => {
    doc.font(bold ? "Bold" : "Body").fontSize(bold ? 10 : 8.5).fillColor("#0f172a");
    doc.text(label, tx, y, { width: tw * 0.55 });
    doc.text(value, tx + tw * 0.55, y, { width: tw * 0.45, align: "right" });
    y += bold ? 16 : 13;
  };
  if (showPrices) {
    row("Taxable value", money(order.subtotal));
    if (intra) { row("CGST", money(Math.floor(order.taxTotal / 2))); row("SGST", money(order.taxTotal - Math.floor(order.taxTotal / 2))); }
    else row("IGST", money(order.taxTotal));
    if (order.shippingFee) row("Shipping", money(order.shippingFee));
    row("Grand total", money(order.grandTotal), true);
    if (order.amountPaid > 0 && type !== "quotation") { row("Paid", money(order.amountPaid)); row("Balance due", money(Math.max(0, order.grandTotal - order.amountPaid)), true); }
    doc.font("Body").fontSize(8).fillColor("#334155").text(amountInWords(order.grandTotal), left, y + 4, { width });
    y = doc.y + 8;

    // HSN-wise tax summary (required on GST invoices)
    if (type === "invoice" || type === "proforma") {
      doc.font("Bold").fontSize(8).fillColor("#64748b").text("HSN SUMMARY", left, y); y += 12;
      for (const [k, h] of hsnSummary) {
        const [hsn] = k.split("|");
        doc.font("Body").fontSize(8).fillColor("#334155").text(
          `${hsn}  ·  ${h.rate}%  ·  Taxable ${money(h.taxable)}  ·  ${intra ? `CGST ${money(Math.floor(h.tax / 2))} + SGST ${money(h.tax - Math.floor(h.tax / 2))}` : `IGST ${money(h.tax)}`}`,
          left, y, { width },
        );
        y += 12;
      }
    }
  } else {
    row("Total quantity", String(order.totalQty), true);
  }

  // Payment details & terms
  y += 8;
  if (showPrices && (b.bankAccountNo || b.upiId) && type !== "invoice") {
    doc.font("Bold").fontSize(8).fillColor("#64748b").text("PAYMENT DETAILS", left, y);
    doc.font("Body").fontSize(8).fillColor("#334155");
    if (b.upiId) doc.text(`UPI: ${b.upiId}`);
    if (b.bankAccountNo) doc.text(`Bank: ${b.bankName} · A/c ${b.bankAccountNo} · IFSC ${b.bankIfsc} · ${b.bankAccountName}`);
    y = doc.y + 8;
  }
  if (b.invoiceTerms) doc.font("Body").fontSize(7.5).fillColor("#64748b").text(`Terms: ${b.invoiceTerms}`, left, y, { width: width * 0.6 });
  doc.font("Bold").fontSize(8).fillColor("#0f172a").text(`For ${b.legalName || b.name}`, left + width * 0.6, y, { width: width * 0.4, align: "right" });
  doc.font("Body").fontSize(7.5).fillColor("#64748b").text("Authorised signatory", left + width * 0.6, y + 34, { width: width * 0.4, align: "right" });
  if (type === "challan") doc.text("Received the above goods in good condition.  Receiver's signature: ____________________", left, y + 34, { width: width * 0.6 });
  footer(doc, type === "invoice" ? "This is a computer-generated invoice." : `${TITLES[type]} · ${order.number}`);
  return toBuffer(doc);
}

// ───────────────────────── Generic table (reports) ─────────────────────────

export async function tablePdf(title: string, subtitle: string, columns: string[], rows: (string | number)[][]): Promise<Buffer> {
  const doc = newDoc({ layout: columns.length > 6 ? "landscape" : "portrait" });
  const W = doc.page.width, left = 36, width = W - 72;
  doc.font("Bold").fontSize(16).fillColor(BRAND).text(title, left, 36);
  doc.font("Body").fontSize(9).fillColor("#64748b").text(subtitle);
  let y = doc.y + 10;
  const cw = width / columns.length;
  const head = () => {
    doc.rect(left, y, width, 18).fill(BRAND);
    doc.font("Bold").fontSize(7.5).fillColor("#fff");
    columns.forEach((c, i) => doc.text(c, left + i * cw + 3, y + 5, { width: cw - 6, lineBreak: false, ellipsis: true }));
    y += 20;
  };
  head();
  doc.font("Body").fontSize(7.5);
  for (const r of rows) {
    const h = Math.max(...r.map((c) => doc.heightOfString(String(c ?? ""), { width: cw - 6 }))) + 6;
    if (y + h > doc.page.height - 40) { doc.addPage(); y = 36; head(); doc.font("Body").fontSize(7.5); }
    doc.fillColor("#0f172a");
    r.forEach((c, i) => doc.text(String(c ?? ""), left + i * cw + 3, y + 3, { width: cw - 6 }));
    y += h;
    doc.moveTo(left, y).lineTo(left + width, y).strokeColor("#f1f5f9").stroke();
  }
  if (rows.length === 0) doc.fillColor("#64748b").text("No data for this period.", left, y + 6);
  footer(doc, `${title} · generated ${fmtDate(new Date(), true)}`);
  return toBuffer(doc);
}
