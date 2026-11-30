/**
 * Pure Zero-Dependency PDF 1.4 Document Builder for CHINTAMANI (Stage 7).
 *
 * Generates real, spec-compliant, printable PDF documents stored privately in Backblaze B2:
 * 1. Tax Invoice / Bill of Supply PDF (with CGST+SGST vs. IGST breakdown when GST is enabled,
 *    or an honest "Bill of Supply — GST Registration Pending" when GST is locked OFF).
 * 2. Price-Free Gift Packing Slip PDF (strictly omits ALL rupee prices, totals, discounts,
 *    and payment figures while showcasing the editorial Gift Note and box contents).
 * 3. Credit Note PDF (linked to an original sequential invoice number).
 */

import { formatInrMinor } from './format-inr.ts';

function sanitizePdfText(input: string): string {
  // Convert INR symbol to "Rs." for Type1 standard Helvetica compatibility,
  // strip non-printable control chars, and escape PDF string delimiters.
  return input
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface PdfDrawOp {
  cmd: string;
}

class SimplePdfPage {
  private readonly ops: PdfDrawOp[] = [];
  public readonly width = 595; // A4 width in pt
  public readonly height = 842; // A4 height in pt

  public text(
    x: number,
    y: number,
    content: string,
    options: { font?: 'F1' | 'F2' | 'F3'; size?: number; gray?: number } = {},
  ): void {
    const font = options.font ?? 'F1';
    const size = options.size ?? 10;
    const gray = options.gray ?? 0.11;
    const safe = sanitizePdfText(content);
    this.ops.push({
      cmd: `${gray.toFixed(2)} g BT /${font} ${size} Tf ${x} ${y} Td (${safe}) Tj ET`,
    });
  }

  public rule(x1: number, y1: number, x2: number, y2: number, gray = 0.82, width = 0.7): void {
    this.ops.push({
      cmd: `${width} w ${gray.toFixed(2)} G ${x1} ${y1} m ${x2} ${y2} l S`,
    });
  }

  public box(x: number, y: number, w: number, h: number, strokeGray = 0.75, fillGray?: number): void {
    if (fillGray !== undefined) {
      this.ops.push({
        cmd: `${fillGray.toFixed(2)} g ${strokeGray.toFixed(2)} G 0.7 w ${x} ${y} ${w} ${h} re B`,
      });
    } else {
      this.ops.push({
        cmd: `${strokeGray.toFixed(2)} G 0.7 w ${x} ${y} ${w} ${h} re S`,
      });
    }
  }

  public buildPdfBuffer(): Buffer {
    const streamBody = this.ops.map((o) => o.cmd).join('\n');
    const streamBytes = Buffer.byteLength(streamBody, 'utf8');

    const objects: string[] = [
      '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
      '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width} ${this.height}] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>\nendobj\n`,
      '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
      '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
      '6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Times-Italic >>\nendobj\n',
      `7 0 obj\n<< /Length ${streamBytes} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    ];

    const header = '%PDF-1.4\n';
    const chunks: string[] = [header];
    const offsets: number[] = [0];
    let byteOffset = Buffer.byteLength(header, 'utf8');

    for (const obj of objects) {
      offsets.push(byteOffset);
      chunks.push(obj);
      byteOffset += Buffer.byteLength(obj, 'utf8');
    }

    const xrefStart = byteOffset;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) {
      xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }

    const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
    chunks.push(xref, trailer);

    return Buffer.from(chunks.join(''), 'utf8');
  }
}

export interface InvoicePdfInput {
  documentType: 'invoice' | 'credit_note';
  documentNumber: string;
  originalInvoiceNumber?: string;
  orderNumber: string;
  issuedAtIso: string;
  legalBusinessName: string;
  gstEnabled: boolean;
  gstin: string | null;
  sellerStateCode: string;
  registeredAddress: string;
  supplyType: 'none' | 'intra_state' | 'inter_state';
  buyerName: string;
  buyerAddressLine: string;
  buyerCityStatePin: string;
  buyerPhone: string;
  paymentMethodLabel: string;
  lines: ReadonlyArray<{
    sku: string;
    title: string;
    hsnCode: string;
    quantity: number;
    unitMrpMinor: number;
    allocatedDiscountMinor: number;
    taxableValueMinor: number;
    gstRateBps: number;
    cgstMinor: number;
    sgstMinor: number;
    igstMinor: number;
    lineNetMinor: number;
  }>;
  grossMerchandiseMinor: number;
  discountMinor: number;
  shippingFeeMinor: number;
  codFeeMinor: number;
  totalTaxableValueMinor: number;
  totalCgstMinor: number;
  totalSgstMinor: number;
  totalIgstMinor: number;
  grandTotalMinor: number;
}

export function buildTaxInvoicePdf(input: InvoicePdfInput): Buffer {
  const page = new SimplePdfPage();
  let y = 790;

  const titleLabel =
    input.documentType === 'credit_note'
      ? 'CREDIT NOTE'
      : input.gstEnabled
        ? 'TAX INVOICE'
        : 'BILL OF SUPPLY (NON-GST)';

  page.text(44, y, 'CHINTAMANI', { font: 'F2', size: 18, gray: 0.15 });
  page.text(360, y + 2, titleLabel, { font: 'F2', size: 13, gray: 0.25 });
  y -= 18;
  page.text(44, y, input.legalBusinessName, { font: 'F1', size: 9.5, gray: 0.35 });
  page.text(360, y, `Document No: ${input.documentNumber}`, { font: 'F2', size: 9.5 });
  y -= 14;
  page.text(44, y, input.registeredAddress.slice(0, 62), { font: 'F1', size: 8.5, gray: 0.4 });
  page.text(360, y, `Order Ref: ${input.orderNumber}`, { font: 'F1', size: 9 });
  y -= 13;
  page.text(
    44,
    y,
    input.gstEnabled && input.gstin
      ? `GSTIN: ${input.gstin}  |  Seller State Code: ${input.sellerStateCode}`
      : 'GST Status: Disabled pending registered GSTIN & accountant sign-off',
    { font: 'F1', size: 8.5, gray: 0.35 },
  );
  page.text(360, y, `Issued: ${input.issuedAtIso.slice(0, 10)} (IST)`, { font: 'F1', size: 8.5, gray: 0.35 });

  if (input.originalInvoiceNumber) {
    y -= 13;
    page.text(360, y, `Original Invoice: ${input.originalInvoiceNumber}`, { font: 'F1', size: 8.5 });
  }

  y -= 16;
  page.rule(44, y, 551, y, 0.75, 0.8);
  y -= 18;

  // Buyer block
  page.text(44, y, 'BILL / SHIP TO', { font: 'F2', size: 8.5, gray: 0.4 });
  page.text(360, y, 'PAYMENT & SUPPLY', { font: 'F2', size: 8.5, gray: 0.4 });
  y -= 14;
  page.text(44, y, input.buyerName, { font: 'F2', size: 10 });
  page.text(360, y, `Method: ${input.paymentMethodLabel}`, { font: 'F1', size: 9 });
  y -= 13;
  page.text(44, y, input.buyerAddressLine.slice(0, 58), { font: 'F1', size: 9, gray: 0.25 });
  page.text(
    360,
    y,
    `Supply Type: ${
      input.supplyType === 'intra_state'
        ? 'Intra-State (CGST + SGST)'
        : input.supplyType === 'inter_state'
          ? 'Inter-State (IGST)'
          : 'Tax-Inclusive MRP (Non-GST)'
    }`,
    { font: 'F1', size: 9, gray: 0.25 },
  );
  y -= 13;
  page.text(44, y, `${input.buyerCityStatePin}  |  ${input.buyerPhone}`, { font: 'F1', size: 9, gray: 0.25 });

  y -= 20;
  page.box(44, y - 4, 507, 18, 0.8, 0.95);
  page.text(50, y + 2, 'Item / SKU', { font: 'F2', size: 8.5 });
  page.text(245, y + 2, 'HSN', { font: 'F2', size: 8.5 });
  page.text(285, y + 2, 'Qty', { font: 'F2', size: 8.5 });
  page.text(318, y + 2, 'Taxable', { font: 'F2', size: 8.5 });
  page.text(392, y + 2, 'GST', { font: 'F2', size: 8.5 });
  page.text(468, y + 2, 'Line Total', { font: 'F2', size: 8.5 });
  y -= 20;

  for (const line of input.lines.slice(0, 14)) {
    const taxMinor = line.cgstMinor + line.sgstMinor + line.igstMinor;
    page.text(50, y, line.title.slice(0, 34), { font: 'F2', size: 8.5 });
    page.text(245, y, line.hsnCode, { font: 'F1', size: 8.5 });
    page.text(288, y, String(line.quantity), { font: 'F1', size: 8.5 });
    page.text(318, y, formatInrMinor(line.taxableValueMinor, { alwaysShowPaise: true }), { font: 'F1', size: 8.5 });
    page.text(
      392,
      y,
      input.gstEnabled
        ? `${(line.gstRateBps / 100).toFixed(0)}% (${formatInrMinor(taxMinor, { alwaysShowPaise: true })})`
        : 'Rs. 0.00',
      { font: 'F1', size: 8 },
    );
    page.text(468, y, formatInrMinor(line.lineNetMinor, { alwaysShowPaise: true }), { font: 'F2', size: 8.5 });
    y -= 12;
    page.text(50, y, `SKU: ${line.sku}`, { font: 'F1', size: 7.5, gray: 0.45 });
    y -= 13;
    page.rule(44, y + 4, 551, y + 4, 0.9, 0.4);
  }

  y -= 10;
  const totalsX = 330;
  const valX = 468;

  const drawTotalRow = (label: string, amountMinor: number, bold = false) => {
    page.text(totalsX, y, label, { font: bold ? 'F2' : 'F1', size: bold ? 10 : 9 });
    page.text(valX, y, formatInrMinor(amountMinor, { alwaysShowPaise: true }), {
      font: bold ? 'F2' : 'F1',
      size: bold ? 10 : 9,
    });
    y -= 15;
  };

  drawTotalRow('Merchandise Subtotal (MRP):', input.grossMerchandiseMinor);
  if (input.discountMinor > 0) {
    drawTotalRow('Promotional Discount:', -input.discountMinor);
  }
  if (input.gstEnabled) {
    drawTotalRow('Taxable Value:', input.totalTaxableValueMinor);
    if (input.supplyType === 'intra_state') {
      drawTotalRow('CGST:', input.totalCgstMinor);
      drawTotalRow('SGST:', input.totalSgstMinor);
    } else {
      drawTotalRow('IGST:', input.totalIgstMinor);
    }
  }
  drawTotalRow('Pan-India Shipping:', input.shippingFeeMinor);
  if (input.codFeeMinor > 0) {
    drawTotalRow('COD Handling Fee:', input.codFeeMinor);
  }
  page.rule(totalsX, y + 8, 551, y + 8, 0.6, 0.8);
  drawTotalRow(
    input.documentType === 'credit_note' ? 'Total Credit (INR):' : 'Grand Total (Tax-Inclusive):',
    input.grandTotalMinor,
    true,
  );

  // Footer
  page.rule(44, 86, 551, 86, 0.82, 0.6);
  page.text(
    44,
    70,
    'CHINTAMANI Sacred Craft  |  Country of Origin: India  |  Computer-generated document, no signature required.',
    { font: 'F1', size: 8, gray: 0.45 },
  );
  page.text(
    44,
    56,
    'All orders ship whole-order in protective packaging. Policy: placed orders are final once acknowledged.',
    { font: 'F1', size: 8, gray: 0.45 },
  );

  return page.buildPdfBuffer();
}

export interface GiftPackingSlipPdfInput {
  orderNumber: string;
  recipientName: string;
  senderName: string;
  giftMessage: string;
  shippingCityStatePin: string;
  estimatedDispatchDateIst: string;
  items: ReadonlyArray<{
    title: string;
    variantLabel: string;
    quantity: number;
    sku: string;
  }>;
}

/**
 * Generates a strictly PRICE-FREE Gift Packing Slip PDF.
 * Invariant: Zero rupee symbols, prices, discounts, totals, or payment amounts appear anywhere.
 */
export function buildPriceFreeGiftPackingSlipPdf(input: GiftPackingSlipPdfInput): Buffer {
  const page = new SimplePdfPage();
  let y = 785;

  page.text(44, y, 'CHINTAMANI', { font: 'F2', size: 20, gray: 0.15 });
  page.text(390, y + 3, 'GIFT PACKING SLIP', { font: 'F2', size: 11, gray: 0.35 });
  y -= 16;
  page.text(44, y, 'Contemporary Indian Sacred Craft  |  Price-Free Gift Enclosure', {
    font: 'F1',
    size: 9,
    gray: 0.45,
  });
  page.text(390, y, `Order Ref: ${input.orderNumber}`, { font: 'F1', size: 9, gray: 0.35 });

  y -= 22;
  page.rule(44, y, 551, y, 0.78, 0.8);

  // Editorial Gift Note Card Box
  y -= 155;
  page.box(44, y, 507, 138, 0.7, 0.97);
  let cardY = y + 114;
  page.text(64, cardY, 'A PERSONAL BLESSING FOR', { font: 'F2', size: 8.5, gray: 0.45 });
  cardY -= 18;
  page.text(64, cardY, input.recipientName, { font: 'F2', size: 15, gray: 0.12 });
  cardY -= 22;

  const messageLines = wrapText(input.giftMessage || 'Wishing peace, light, and auspicious beginnings.', 72).slice(0, 4);
  for (const line of messageLines) {
    page.text(64, cardY, line, { font: 'F3', size: 11.5, gray: 0.2 });
    cardY -= 15;
  }

  page.text(64, y + 14, `With warmth, ${input.senderName}`, { font: 'F2', size: 10, gray: 0.25 });

  // Contents section (strictly item names + quantities only — zero prices!)
  y -= 34;
  page.text(44, y, 'CURATED ITEMS IN THIS PARCEL (PRICES INTENTIONALLY OMITTED)', {
    font: 'F2',
    size: 9,
    gray: 0.35,
  });
  y -= 18;
  page.box(44, y - 4, 507, 18, 0.8, 0.95);
  page.text(52, y + 2, 'Item Description', { font: 'F2', size: 8.5 });
  page.text(365, y + 2, 'Specification', { font: 'F2', size: 8.5 });
  page.text(508, y + 2, 'Qty', { font: 'F2', size: 8.5 });
  y -= 20;

  for (const item of input.items.slice(0, 14)) {
    page.text(52, y, item.title.slice(0, 48), { font: 'F2', size: 9 });
    page.text(365, y, item.variantLabel.slice(0, 22), { font: 'F1', size: 8.5, gray: 0.3 });
    page.text(512, y, String(item.quantity), { font: 'F2', size: 9 });
    y -= 12;
    page.text(52, y, `Craft Code: ${item.sku}`, { font: 'F1', size: 7.5, gray: 0.45 });
    y -= 14;
    page.rule(44, y + 4, 551, y + 4, 0.9, 0.4);
  }

  page.rule(44, 86, 551, 86, 0.82, 0.6);
  page.text(
    44,
    70,
    `Destination: ${input.shippingCityStatePin}  |  Prepared for Dispatch: ${input.estimatedDispatchDateIst} (IST)`,
    { font: 'F1', size: 8.5, gray: 0.4 },
  );
  page.text(
    44,
    56,
    'Carefully hand-packed in protective cushioning. Tax invoice sent separately to the sender.',
    { font: 'F1', size: 8, gray: 0.45 },
  );

  return page.buildPdfBuffer();
}
