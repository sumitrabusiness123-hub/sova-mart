// Tiny dependency-free PDF writer (A4, Helvetica) used for invoices and reports.
import { formatINR, istDate } from './util.js';

const W = 595, H = 842, M = 40;

function clean(s) {
  return String(s ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}
const esc = (s) => clean(s).replace(/([\\()])/g, '\\$1');

// Approximate Helvetica glyph widths (per 1000 em) – good enough for right alignment and truncation.
function width(s, size, bold) {
  let w = 0;
  for (const ch of clean(s)) {
    if (/[0-9]/.test(ch)) w += 556;
    else if (/[ .,:;'|!il]/.test(ch)) w += 278;
    else if (/[A-Z]/.test(ch)) w += bold ? 722 : 667;
    else if (/[mwMW]/.test(ch)) w += 833;
    else w += bold ? 590 : 556;
  }
  return (w * size) / 1000;
}

export class PdfDoc {
  constructor() { this.pages = []; this.addPage(); }

  addPage() { this.ops = []; this.pages.push(this.ops); this.y = H - M; }

  ensure(space) { if (this.y - space < M + 20) { this.addPage(); return true; } return false; }

  color([r, g, b]) { return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`; }

  text(x, y, s, { size = 10, bold = false, color = [30, 30, 30], align = 'left', maxWidth } = {}) {
    let t = clean(s);
    if (maxWidth) while (t.length > 1 && width(t, size, bold) > maxWidth) t = t.slice(0, -2) + '.';
    let tx = x;
    if (align === 'right') tx = x - width(t, size, bold);
    else if (align === 'center') tx = x - width(t, size, bold) / 2;
    this.ops.push(`BT ${this.color(color)} rg /F${bold ? 2 : 1} ${size} Tf ${tx.toFixed(2)} ${y.toFixed(2)} Td (${esc(t)}) Tj ET`);
  }

  /** Word-wrapped paragraph starting at the current y. */
  paragraph(s, { x = M, size = 10, maxWidth = W - 2 * M, lineHeight = 1.4, ...opts } = {}) {
    for (const raw of clean(s).split('\n')) {
      let line = '';
      for (const word of raw.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (width(next, size, opts.bold) > maxWidth && line) {
          this.ensure(size * lineHeight); this.text(x, this.y, line, { size, ...opts }); this.y -= size * lineHeight; line = word;
        } else line = next;
      }
      this.ensure(size * lineHeight); this.text(x, this.y, line, { size, ...opts }); this.y -= size * lineHeight;
    }
  }

  line(x1, y1, x2, y2, { width: w = 0.5, color = [200, 200, 200] } = {}) {
    this.ops.push(`${this.color(color)} RG ${w} w ${x1} ${y1} m ${x2} ${y2} l S`);
  }

  rect(x, y, w, h, fill) { this.ops.push(`${this.color(fill)} rg ${x} ${y} ${w} ${h} re f`); }

  /** Table with column definitions {label, width, align}. Rows are arrays of strings. */
  table(columns, rows, { size = 9, header = [91, 60, 196] } = {}) {
    const rowH = size * 2;
    const drawHeader = () => {
      this.rect(M, this.y - rowH + size * 0.6, W - 2 * M, rowH, header);
      let x = M + 6;
      for (const c of columns) {
        this.text(c.align === 'right' ? x + c.width - 12 : x, this.y - size * 0.6, c.label, { size, bold: true, color: [255, 255, 255], align: c.align || 'left' });
        x += c.width;
      }
      this.y -= rowH;
    };
    drawHeader();
    rows.forEach((row, i) => {
      if (this.ensure(rowH + 4)) drawHeader();
      if (i % 2) this.rect(M, this.y - rowH + size * 0.6, W - 2 * M, rowH, [246, 244, 252]);
      let x = M + 6;
      row.forEach((cell, j) => {
        const c = columns[j];
        this.text(c.align === 'right' ? x + c.width - 12 : x, this.y - size * 0.6, cell, { size, align: c.align || 'left', maxWidth: c.width - 10 });
        x += c.width;
      });
      this.y -= rowH;
    });
    this.y -= 6;
  }

  toBuffer() {
    const objs = [];
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    const kids = [];
    this.pages.forEach((ops, i) => {
      const pageId = 5 + i * 2, contentId = 6 + i * 2;
      kids.push(`${pageId} 0 R`);
      const footer = `BT 0.5 0.5 0.5 rg /F1 8 Tf ${W / 2 - 20} 22 Td (Page ${i + 1} of ${this.pages.length}) Tj ET`;
      const data = ops.concat(footer).join('\n');
      objs[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
      objs[contentId] = `<< /Length ${Buffer.byteLength(data, 'latin1')} >>\nstream\n${data}\nendstream`;
    });
    objs[2] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${this.pages.length} >>`;
    let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offsets = [];
    for (let i = 1; i < objs.length; i++) {
      offsets[i] = Buffer.byteLength(out, 'latin1');
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }
}

function letterhead(doc, settings, title) {
  doc.rect(0, H - 70, W, 70, [91, 60, 196]);
  doc.text(M, H - 38, settings.store_name || 'Sova Mart', { size: 20, bold: true, color: [255, 255, 255] });
  doc.text(M, H - 55, settings.tagline || '', { size: 9, color: [235, 230, 255] });
  doc.text(W - M, H - 38, title, { size: 14, bold: true, color: [255, 197, 61], align: 'right' });
  doc.y = H - 92;
  const contact = [settings.address, settings.phone && `Phone: ${settings.phone}`, settings.email && `Email: ${settings.email}`, settings.gstin && `GSTIN: ${settings.gstin}`]
    .filter(Boolean).join('  |  ');
  doc.text(M, doc.y, contact, { size: 8, color: [90, 90, 90], maxWidth: W - 2 * M });
  doc.y -= 22;
}

export function invoicePdf(order, items, settings) {
  const doc = new PdfDoc();
  letterhead(doc, settings, 'TAX INVOICE');
  const top = doc.y;
  doc.text(M, top, 'Bill / Ship to', { size: 9, bold: true, color: [91, 60, 196] });
  [order.name, order.line1, order.line2, `${order.city}, ${order.state} - ${order.pincode}`, `Phone: ${order.phone}`, order.email]
    .filter(Boolean).forEach((l, i) => doc.text(M, top - 14 - i * 12, l, { size: 9 }));
  const meta = [['Invoice / Order No', order.order_no], ['Date', istDate(order.created_at)], ['Payment', order.payment_method === 'cod' ? 'Cash on Delivery' : 'UPI'],
    ['Payment status', order.payment_status], ['Order status', order.status]];
  meta.forEach(([k, v], i) => {
    doc.text(W - M - 200, top - i * 14, k, { size: 9, color: [100, 100, 100] });
    doc.text(W - M, top - i * 14, String(v), { size: 9, bold: true, align: 'right' });
  });
  doc.y = top - 100;
  doc.table(
    [{ label: '#', width: 26 }, { label: 'Item', width: 255 }, { label: 'SKU', width: 70 }, { label: 'Qty', width: 40, align: 'right' },
      { label: 'Price', width: 62, align: 'right' }, { label: 'Amount', width: 62, align: 'right' }],
    items.map((it, i) => [String(i + 1), it.title, it.sku || '-', String(it.qty), formatINR(it.price).replace('Rs. ', ''), formatINR(it.price * it.qty).replace('Rs. ', '')]),
  );
  const totals = [['Subtotal', order.subtotal], [`Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}`, -order.discount], ['Shipping', order.shipping]];
  doc.ensure(90);
  for (const [k, v] of totals) {
    doc.text(W - M - 150, doc.y, k, { size: 9 });
    doc.text(W - M, doc.y, (v < 0 ? '- ' : '') + formatINR(Math.abs(v)), { size: 9, align: 'right' });
    doc.y -= 14;
  }
  doc.line(W - M - 150, doc.y + 8, W - M, doc.y + 8, { color: [91, 60, 196] });
  doc.text(W - M - 150, doc.y - 4, 'Total', { size: 11, bold: true });
  doc.text(W - M, doc.y - 4, formatINR(order.total), { size: 11, bold: true, align: 'right' });
  doc.y -= 30;
  doc.paragraph('All prices are inclusive of applicable GST. This is a computer-generated invoice and does not require a signature.', { size: 8, color: [110, 110, 110] });
  doc.paragraph(`Thank you for shopping with ${settings.store_name || 'Sova Mart'}!`, { size: 10, bold: true, color: [91, 60, 196] });
  return doc.toBuffer();
}

export function salesReportPdf(report, settings) {
  const doc = new PdfDoc();
  letterhead(doc, settings, 'SALES REPORT');
  doc.text(M, doc.y, `Period: ${report.from} to ${report.to}  (excludes cancelled/returned orders)`, { size: 10, bold: true });
  doc.y -= 22;
  const t = report.totals;
  const kpis = [['Orders', String(t.orders)], ['Revenue', formatINR(t.revenue)], ['Items sold', String(t.items)], ['Avg order', formatINR(t.average)], ['Discounts', formatINR(t.discount)]];
  const boxW = (W - 2 * M - 4 * 8) / 5;
  kpis.forEach(([k, v], i) => {
    const x = M + i * (boxW + 8);
    doc.rect(x, doc.y - 34, boxW, 44, [246, 244, 252]);
    doc.text(x + 8, doc.y - 4, k, { size: 8, color: [100, 100, 100] });
    doc.text(x + 8, doc.y - 22, v, { size: 11, bold: true, maxWidth: boxW - 12 });
  });
  doc.y -= 60;
  doc.text(M, doc.y, 'Daily sales', { size: 11, bold: true }); doc.y -= 14;
  doc.table([{ label: 'Date', width: 160 }, { label: 'Orders', width: 120, align: 'right' }, { label: 'Items', width: 115, align: 'right' }, { label: 'Revenue', width: 120, align: 'right' }],
    report.daily.map((d) => [d.date, String(d.orders), String(d.items), formatINR(d.revenue)]));
  doc.ensure(60);
  doc.text(M, doc.y, 'Top products', { size: 11, bold: true }); doc.y -= 14;
  doc.table([{ label: 'Product', width: 330 }, { label: 'Qty', width: 80, align: 'right' }, { label: 'Revenue', width: 105, align: 'right' }],
    report.topProducts.map((p) => [p.title, String(p.qty), formatINR(p.revenue)]));
  doc.ensure(60);
  doc.text(M, doc.y, 'Sales by category', { size: 11, bold: true }); doc.y -= 14;
  doc.table([{ label: 'Category', width: 330 }, { label: 'Qty', width: 80, align: 'right' }, { label: 'Revenue', width: 105, align: 'right' }],
    report.byCategory.map((c) => [c.name, String(c.qty), formatINR(c.revenue)]));
  doc.paragraph(`Generated ${new Date().toISOString().replace('T', ' ').slice(0, 16)} UTC`, { size: 8, color: [120, 120, 120] });
  return doc.toBuffer();
}
