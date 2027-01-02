import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import type { Invoice, Shop } from '../types/models';
import { formatINR, formatReadableDate } from './money';

function formatRsPlain(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  const isNeg = safe < 0;
  const rupees = Math.abs(safe) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${isNeg ? '-' : ''}Rs. ${formatted}`;
}

function formatNumPlain(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe / 100);
}

function safeFileBase(invoiceNumber: string): string {
  return (invoiceNumber || 'Invoice').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function numberToIndianWords(num: number): string {
  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
  };

  const threeDigits = (n: number): string => {
    if (n < 100) return twoDigits(n);
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${ones[h]} Hundred${rem ? ` ${twoDigits(rem)}` : ''}`;
  };

  let n = Math.floor(Math.abs(num));
  if (n === 0) return 'Zero';

  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (n) parts.push(threeDigits(n));

  return parts.join(' ').trim();
}

function amountInWordsINR(paise: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(paise) ? paise : 0));
  const rupees = Math.floor(safe / 100);
  const remPaise = safe % 100;
  const rsWords = numberToIndianWords(rupees);
  if (remPaise > 0) {
    return `Rupees ${rsWords} and ${numberToIndianWords(remPaise)} Paise Only`;
  }
  return `Rupees ${rsWords} Only`;
}

async function generateUpiQrDataUrl(shop: Shop, invoice: Invoice): Promise<string | null> {
  if (!shop.upiId?.trim()) return null;
  const targetPaise =
    invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise;
  if (targetPaise <= 0) return null;
  const amount = (targetPaise / 100).toFixed(2);
  const upiUri = `upi://pay?pa=${encodeURIComponent(shop.upiId.trim())}&pn=${encodeURIComponent(
    shop.upiMerchantName || shop.name || 'Smart Dukaan'
  )}&am=${amount}&cu=INR&tn=${encodeURIComponent(`Invoice ${invoice.invoiceNumber}`)}`;
  try {
    return await QRCode.toDataURL(upiUri, {
      width: 240,
      margin: 1,
      color: { dark: '#172033', light: '#FFFFFF' },
    });
  } catch {
    return null;
  }
}

function getStatusColors(status: Invoice['status']): {
  bg: [number, number, number];
  fg: [number, number, number];
  label: string;
} {
  if (status === 'paid') return { bg: [220, 252, 231], fg: [21, 128, 61], label: 'PAID' };
  if (status === 'partial') return { bg: [254, 243, 199], fg: [180, 83, 9], label: 'PARTIAL' };
  if (status === 'cancelled') return { bg: [241, 245, 249], fg: [100, 116, 139], label: 'CANCELLED' };
  return { bg: [254, 226, 226], fg: [185, 28, 28], label: status === 'held' ? 'DRAFT' : 'UNPAID' };
}

/**
 * Generate a premium A4 Tax / Retail Invoice PDF Blob.
 */
export async function generateA4InvoicePDFBlob(
  shop: Shop,
  invoice: Invoice
): Promise<{ blob: Blob; filename: string }> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  const qrDataUrl = await generateUpiQrDataUrl(shop, invoice);

  const drawHeaderBanner = (isContinuation = false) => {
    // Deep Emerald Banner
    doc.setFillColor(21, 128, 61);
    doc.rect(0, 0, pageWidth, isContinuation ? 18 : 37, 'F');
    // Fresh green accent bar
    doc.setFillColor(34, 197, 94);
    doc.rect(0, isContinuation ? 18 : 37, pageWidth, 1.8, 'F');

    if (isContinuation) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(255, 255, 255);
      doc.text(shop.name || 'Smart Dukaan', margin, 11.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Invoice #${invoice.invoiceNumber} (Continued)`, pageWidth - margin, 11.5, {
        align: 'right',
      });
      return;
    }

    // Left: Shop branding
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.setTextColor(255, 255, 255);
    const shopNameLines = doc.splitTextToSize(shop.name || 'Smart Dukaan', 112);
    doc.text(shopNameLines.slice(0, 2), margin, 13.5);

    let sy = 13.5 + (Math.min(shopNameLines.length, 2) - 1) * 7 + 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(220, 252, 231);

    const addrLine = [shop.address, shop.city, shop.state, shop.pincode].filter(Boolean).join(', ');
    if (addrLine) {
      const wrappedAddr = doc.splitTextToSize(addrLine, 115);
      doc.text(wrappedAddr.slice(0, 2), margin, sy);
      sy += wrappedAddr.slice(0, 2).length * 3.8;
    }
    const contactParts = [
      shop.phone ? `Ph: ${shop.phone}` : '',
      shop.gstEnabled && shop.gstin ? `GSTIN: ${shop.gstin}` : '',
    ].filter(Boolean);
    if (contactParts.length > 0) {
      doc.text(contactParts.join('   |   '), margin, Math.min(sy, 32.5));
    }

    // Right: Invoice Title Card inside Banner
    const cardW = 64;
    const cardX = pageWidth - margin - cardW;
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(cardX, 6.5, cardW, 24.5, 2.5, 2.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(21, 128, 61);
    doc.text(shop.gstEnabled ? 'TAX INVOICE' : 'RETAIL INVOICE', cardX + 4, 12.5);

    const st = getStatusColors(invoice.status);
    doc.setFillColor(st.bg[0], st.bg[1], st.bg[2]);
    doc.roundedRect(cardX + cardW - 21, 8.8, 17, 5, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(st.fg[0], st.fg[1], st.fg[2]);
    doc.text(st.label, cardX + cardW - 12.5, 12.2, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(23, 32, 51);
    doc.text(`#${invoice.invoiceNumber}`, cardX + 4, 19.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Date: ${formatReadableDate(invoice.dateKey)}`, cardX + 4, 25);
    const totalQtyText = `${invoice.items.length} item${invoice.items.length === 1 ? '' : 's'} (${invoice.itemCount} qty)`;
    doc.text(totalQtyText, cardX + 4, 29);
  };

  const drawTableHeader = (yPos: number) => {
    doc.setFillColor(23, 32, 51);
    doc.roundedRect(margin, yPos, contentWidth, 8.5, 1.5, 1.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('#', margin + 3, yPos + 5.5);
    doc.text('ITEM DESCRIPTION', margin + 10, yPos + 5.5);
    doc.text('HSN', margin + 88, yPos + 5.5);
    doc.text('QTY', margin + 111, yPos + 5.5, { align: 'right' });
    doc.text('RATE', margin + 131, yPos + 5.5, { align: 'right' });
    doc.text('DISC', margin + 148, yPos + 5.5, { align: 'right' });
    doc.text('GST', margin + 163, yPos + 5.5, { align: 'right' });
    doc.text('AMOUNT', pageWidth - margin - 3, yPos + 5.5, { align: 'right' });
    return yPos + 9;
  };

  drawHeaderBanner(false);

  // Info Cards Row
  let y = 45;
  const infoCardGap = 5;
  const infoCardW = (contentWidth - infoCardGap) / 2;
  const infoCardH = 22;

  // Bill To Card
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, infoCardW, infoCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(21, 128, 61);
  doc.text('BILLED TO', margin + 4, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(23, 32, 51);
  doc.text((invoice.customerName || 'Walk-in Customer').slice(0, 38), margin + 4, y + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    invoice.customerPhone ? `Phone: ${invoice.customerPhone}` : 'Walk-in Retail Customer',
    margin + 4,
    y + 16.5
  );

  // Payment & Invoice Info Card
  const rx = margin + infoCardW + infoCardGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rx, y, infoCardW, infoCardH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(21, 128, 61);
  doc.text('PAYMENT & TAX DETAILS', rx + 4, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 32, 51);
  doc.text(`Mode: ${invoice.paymentMode.toUpperCase()}`, rx + 4, y + 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  const splitParts: string[] = [];
  if (invoice.cashPaidPaise > 0) splitParts.push(`Cash ${formatRsPlain(invoice.cashPaidPaise)}`);
  if (invoice.upiPaidPaise > 0) splitParts.push(`UPI ${formatRsPlain(invoice.upiPaidPaise)}`);
  if (invoice.otherPaidPaise > 0) splitParts.push(`Other ${formatRsPlain(invoice.otherPaidPaise)}`);
  const paySub =
    splitParts.length > 0 ? splitParts.join(' · ') : `Credit / Udhaar`;
  doc.text(paySub.slice(0, 56), rx + 4, y + 16);

  if (invoice.upiRef) {
    doc.text(`UTR / Ref: ${invoice.upiRef}`, rx + 4, y + 20);
  } else if (shop.gstEnabled) {
    doc.text(
      `Supply: ${invoice.isInterstate ? 'Interstate (IGST)' : 'Intrastate (CGST + SGST)'}`,
      rx + 4,
      y + 20
    );
  }

  y += infoCardH + 6;
  y = drawTableHeader(y);

  // Item Rows with zebra striping & auto-wrap
  doc.setLineWidth(0.2);
  invoice.items.forEach((item, idx) => {
    const nameLines = doc.splitTextToSize(item.name || 'Item', 74);
    const rowH = Math.max(8, nameLines.length * 4.2 + 3.2);

    if (y + rowH > pageHeight - 36) {
      doc.addPage();
      drawHeaderBanner(true);
      y = drawTableHeader(24);
    }

    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentWidth, rowH, 'F');
    }

    const textY = y + 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(String(idx + 1), margin + 3, textY);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 32, 51);
    doc.text(nameLines, margin + 10, textY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(item.hsn || '-', margin + 88, textY);

    doc.setFontSize(8.2);
    doc.setTextColor(23, 32, 51);
    doc.text(`${item.quantity} ${item.unit}`, margin + 111, textY, { align: 'right' });
    doc.text(formatNumPlain(item.unitPricePaise), margin + 131, textY, { align: 'right' });
    doc.setTextColor(item.discountPaise > 0 ? 21 : 100, item.discountPaise > 0 ? 128 : 116, item.discountPaise > 0 ? 61 : 139);
    doc.text(
      item.discountPaise > 0 ? `-${formatNumPlain(item.discountPaise)}` : '-',
      margin + 148,
      textY,
      { align: 'right' }
    );
    doc.setTextColor(100, 116, 139);
    doc.text(item.gstRate > 0 ? `${item.gstRate}%` : '-', margin + 163, textY, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 32, 51);
    doc.text(formatNumPlain(item.lineTotalPaise), pageWidth - margin - 3, textY, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH, pageWidth - margin, y + rowH);
    y += rowH;
  });

  // Ensure bottom summary section fits comfortably
  const summaryBlockH = qrDataUrl ? 84 : 68;
  if (y + summaryBlockH > pageHeight - 22) {
    doc.addPage();
    drawHeaderBanner(true);
    y = 26;
  } else {
    y += 7;
  }

  // Bottom Left Column: Amount in Words + GST Slab Table + UPI QR
  const leftW = 104;
  let ly = y;

  // Amount in words card
  const words = amountInWordsINR(invoice.grandTotalPaise);
  const wordLines = doc.splitTextToSize(words, leftW - 8);
  const wordsBoxH = Math.max(15, wordLines.length * 4 + 8);
  doc.setFillColor(240, 253, 244);
  doc.setDrawColor(187, 247, 208);
  doc.roundedRect(margin, ly, leftW, wordsBoxH, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(21, 128, 61);
  doc.text('AMOUNT IN WORDS', margin + 4, ly + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(23, 32, 51);
  doc.text(wordLines, margin + 4, ly + 9.8);
  ly += wordsBoxH + 4;

  // GST Slab Breakdown (when tax applies)
  if (invoice.totalGstPaise > 0) {
    const slabMap = new Map<number, { taxable: number; gst: number }>();
    for (const item of invoice.items) {
      if (item.gstRate <= 0) continue;
      const cur = slabMap.get(item.gstRate) || { taxable: 0, gst: 0 };
      cur.taxable += item.taxablePaise;
      cur.gst += item.gstPaise;
      slabMap.set(item.gstRate, cur);
    }
    const slabs = Array.from(slabMap.entries()).sort((a, b) => a[0] - b[0]);
    if (slabs.length > 0) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      const gstBoxH = 10 + slabs.length * 4.8;
      doc.roundedRect(margin, ly, leftW, gstBoxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text('TAX SLAB', margin + 3.5, ly + 5);
      doc.text('TAXABLE', margin + 38, ly + 5, { align: 'right' });
      if (invoice.isInterstate) {
        doc.text('IGST', margin + 72, ly + 5, { align: 'right' });
      } else {
        doc.text('CGST', margin + 58, ly + 5, { align: 'right' });
        doc.text('SGST', margin + 78, ly + 5, { align: 'right' });
      }
      doc.text('TOTAL TAX', margin + leftW - 3.5, ly + 5, { align: 'right' });

      let sy = ly + 9.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(23, 32, 51);
      for (const [rate, vals] of slabs) {
        doc.text(`GST ${rate}%`, margin + 3.5, sy);
        doc.text(formatNumPlain(vals.taxable), margin + 38, sy, { align: 'right' });
        if (invoice.isInterstate) {
          doc.text(formatNumPlain(vals.gst), margin + 72, sy, { align: 'right' });
        } else {
          const half = Math.floor(vals.gst / 2);
          doc.text(formatNumPlain(half), margin + 58, sy, { align: 'right' });
          doc.text(formatNumPlain(vals.gst - half), margin + 78, sy, { align: 'right' });
        }
        doc.text(formatNumPlain(vals.gst), margin + leftW - 3.5, sy, { align: 'right' });
        sy += 4.8;
      }
      ly += gstBoxH + 4;
    }
  }

  // Embedded Dynamic UPI QR Card
  if (qrDataUrl && shop.upiId) {
    const qrBoxH = 27;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, ly, leftW, qrBoxH, 2, 2, 'FD');

    doc.addImage(qrDataUrl, 'PNG', margin + 3.5, ly + 3, 21, 21);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(21, 128, 61);
    doc.text(
      invoice.balanceDuePaise > 0 ? 'Scan to Pay Balance Due' : 'Pay via UPI QR',
      margin + 28,
      ly + 8.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(23, 32, 51);
    doc.text(
      formatRsPlain(invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise),
      margin + 28,
      ly + 14.5
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`UPI ID: ${shop.upiId}`.slice(0, 38), margin + 28, ly + 19.5);
    doc.text('GPay · PhonePe · Paytm · BHIM', margin + 28, ly + 23.5);
    ly += qrBoxH + 4;
  }

  // Optional Invoice Notes
  if (invoice.notes?.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('NOTES', margin + 1, ly + 3);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(23, 32, 51);
    const noteLines = doc.splitTextToSize(invoice.notes.trim(), leftW - 2);
    doc.text(noteLines.slice(0, 3), margin + 1, ly + 7.2);
    ly += noteLines.slice(0, 3).length * 3.8 + 4;
  }

  // Bottom Right Column: Totals Box + Signatory
  const rightX = margin + leftW + 6;
  const rightW = contentWidth - leftW - 6;
  let ry = y;

  const totalsRows: Array<{ label: string; value: string; color?: [number, number, number] }> = [
    { label: 'Subtotal', value: formatRsPlain(invoice.subtotalPaise) },
  ];
  const totalDisc = invoice.itemDiscountPaise + invoice.overallDiscountPaise;
  if (totalDisc > 0) {
    totalsRows.push({
      label: 'Total Discount',
      value: `- ${formatRsPlain(totalDisc)}`,
      color: [21, 128, 61],
    });
  }
  totalsRows.push({ label: 'Taxable Value', value: formatRsPlain(invoice.taxablePaise) });
  if (invoice.totalGstPaise > 0) {
    if (invoice.isInterstate) {
      totalsRows.push({ label: 'IGST', value: formatRsPlain(invoice.igstPaise) });
    } else {
      totalsRows.push({ label: 'CGST', value: formatRsPlain(invoice.cgstPaise) });
      totalsRows.push({ label: 'SGST', value: formatRsPlain(invoice.sgstPaise) });
    }
  }

  const boxInnerTop = ry;
  const rowsHeight = totalsRows.length * 6.2 + 5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX, boxInnerTop, rightW, rowsHeight + 23 + (invoice.balanceDuePaise > 0 ? 11 : 0), 2, 2, 'FD');

  ry += 6.5;
  for (const row of totalsRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(row.label, rightX + 4, ry);
    doc.setFont('helvetica', 'bold');
    const c = row.color || [23, 32, 51];
    doc.setTextColor(c[0], c[1], c[2]);
    doc.text(row.value, rightX + rightW - 4, ry, { align: 'right' });
    ry += 6.2;
  }

  // Grand Total Highlight Bar
  ry += 1;
  doc.setFillColor(21, 128, 61);
  doc.rect(rightX, ry - 3, rightW, 11, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('GRAND TOTAL', rightX + 4, ry + 4);
  doc.setFontSize(11);
  doc.text(formatRsPlain(invoice.grandTotalPaise), rightX + rightW - 4, ry + 4.2, {
    align: 'right',
  });
  ry += 13;

  // Paid Row
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Paid (${invoice.paymentMode.toUpperCase()})`, rightX + 4, ry);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(23, 32, 51);
  doc.text(formatRsPlain(invoice.paidPaise), rightX + rightW - 4, ry, { align: 'right' });

  // Balance Due (Udhaar) Banner
  if (invoice.balanceDuePaise > 0) {
    ry += 5;
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(252, 211, 77);
    doc.roundedRect(rightX + 2.5, ry - 2, rightW - 5, 8.5, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(180, 83, 9);
    doc.text('Balance Due (Udhaar)', rightX + 5, ry + 3.5);
    doc.text(formatRsPlain(invoice.balanceDuePaise), rightX + rightW - 5, ry + 3.5, {
      align: 'right',
    });
    ry += 11;
  } else {
    ry += 8;
  }

  // Authorised Signatory
  const sigY = Math.max(ry + 12, ly + 8);
  if (sigY < pageHeight - 24) {
    doc.setDrawColor(203, 213, 225);
    doc.line(rightX + 8, sigY + 11, rightX + rightW - 4, sigY + 11);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`For ${(shop.name || 'Smart Dukaan').slice(0, 26)}`, rightX + rightW - 4, sigY, {
      align: 'right',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text('Authorised Signatory', rightX + rightW - 4, sigY + 15, { align: 'right' });
  }

  // Footers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 16, pageWidth - margin, pageHeight - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      (shop.receiptFooter || 'Thank you for shopping with us! Visit again.').slice(0, 72),
      margin,
      pageHeight - 10.5
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(21, 128, 61);
    doc.text('Smart Dukaan', pageWidth - margin, pageHeight - 10.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Computer generated invoice · Page ${p} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 6,
      { align: 'center' }
    );
  }

  return {
    blob: doc.output('blob'),
    filename: `${safeFileBase(invoice.invoiceNumber)}_Invoice.pdf`,
  };
}

/**
 * Generate a crisp 80mm Thermal POS Receipt PDF Blob.
 */
export async function generate80mmReceiptPDFBlob(
  shop: Shop,
  invoice: Invoice
): Promise<{ blob: Blob; filename: string }> {
  const qrDataUrl = await generateUpiQrDataUrl(shop, invoice);
  const dynamicHeight =
    98 +
    invoice.items.length * 10.5 +
    (invoice.totalGstPaise > 0 ? 10 : 0) +
    (invoice.balanceDuePaise > 0 ? 8 : 0) +
    (qrDataUrl ? 34 : 0);
  const height = Math.max(135, dynamicHeight);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [80, height] });
  const center = 40;

  // Top Emerald Bar
  doc.setFillColor(21, 128, 61);
  doc.rect(0, 0, 80, 4, 'F');

  let y = 10.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(23, 32, 51);
  doc.text((shop.name || 'Smart Dukaan').slice(0, 26), center, y, { align: 'center' });
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  const addr = [shop.address, shop.city].filter(Boolean).join(', ');
  if (addr) {
    const addrLines = doc.splitTextToSize(addr, 70);
    doc.text(addrLines.slice(0, 2), center, y, { align: 'center' });
    y += addrLines.slice(0, 2).length * 3.4;
  }
  if (shop.phone) {
    doc.text(`Ph: ${shop.phone}`, center, y, { align: 'center' });
    y += 3.5;
  }
  if (shop.gstEnabled && shop.gstin) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(23, 32, 51);
    doc.text(`GSTIN: ${shop.gstin}`, center, y, { align: 'center' });
    y += 3.8;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(4, y, 76, y);
  doc.setLineDashPattern([], 0);
  y += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(21, 128, 61);
  doc.text(shop.gstEnabled ? 'TAX INVOICE' : 'RETAIL RECEIPT', center, y, { align: 'center' });
  y += 4.5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(23, 32, 51);
  doc.text(`Bill: ${invoice.invoiceNumber}`, 4, y);
  doc.setFont('helvetica', 'normal');
  doc.text(formatReadableDate(invoice.dateKey), 76, y, { align: 'right' });
  y += 3.8;

  doc.text(`Cust: ${(invoice.customerName || 'Walk-in').slice(0, 24)}`, 4, y);
  doc.setFont('helvetica', 'bold');
  doc.text(invoice.paymentMode.toUpperCase(), 76, y, { align: 'right' });
  y += 3.8;

  doc.setLineDashPattern([1, 1], 0);
  doc.line(4, y, 76, y);
  doc.setLineDashPattern([], 0);
  y += 4.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(23, 32, 51);
  doc.text('ITEM', 4, y);
  doc.text('QTY', 46, y, { align: 'right' });
  doc.text('AMT', 76, y, { align: 'right' });
  y += 2;
  doc.setDrawColor(226, 232, 240);
  doc.line(4, y, 76, y);
  y += 3.8;

  for (const item of invoice.items) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(23, 32, 51);
    doc.text((item.name || 'Item').slice(0, 25), 4, y);
    doc.setFont('helvetica', 'normal');
    doc.text(`${item.quantity}`, 46, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.text(formatNumPlain(item.lineTotalPaise), 76, y, { align: 'right' });
    y += 3.4;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(100, 116, 139);
    const meta = `@${formatNumPlain(item.unitPricePaise)}/${item.unit}${
      item.discountPaise > 0 ? `  Disc -${formatNumPlain(item.discountPaise)}` : ''
    }${item.gstRate > 0 ? `  GST ${item.gstRate}%` : ''}`;
    doc.text(meta, 5, y);
    y += 4.4;
  }

  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(4, y, 76, y);
  doc.setLineDashPattern([], 0);
  y += 4.2;

  const line = (label: string, val: string, bold = false, accent = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(bold ? 8.8 : 7.4);
    doc.setTextColor(accent ? 21 : 23, accent ? 128 : 32, accent ? 61 : 51);
    doc.text(label, 4, y);
    doc.text(val, 76, y, { align: 'right' });
    y += bold ? 5.2 : 3.9;
  };

  line('Subtotal', formatRsPlain(invoice.subtotalPaise));
  const disc = invoice.itemDiscountPaise + invoice.overallDiscountPaise;
  if (disc > 0) line('Discount', `-${formatRsPlain(disc)}`, false, true);
  if (invoice.totalGstPaise > 0) {
    if (invoice.isInterstate) {
      line('IGST', formatRsPlain(invoice.igstPaise));
    } else {
      line('CGST', formatRsPlain(invoice.cgstPaise));
      line('SGST', formatRsPlain(invoice.sgstPaise));
    }
  }

  y += 1;
  doc.setFillColor(21, 128, 61);
  doc.roundedRect(4, y - 3.5, 72, 7.5, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text('GRAND TOTAL', 7, y + 1.3);
  doc.text(formatRsPlain(invoice.grandTotalPaise), 73, y + 1.3, { align: 'right' });
  y += 7.5;

  line('Paid', formatRsPlain(invoice.paidPaise));
  if (invoice.balanceDuePaise > 0) {
    line('Balance Due', formatRsPlain(invoice.balanceDuePaise), true);
  }

  if (qrDataUrl && shop.upiId) {
    y += 2;
    doc.addImage(qrDataUrl, 'PNG', center - 12, y, 24, 24);
    y += 26.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(21, 128, 61);
    doc.text(`Scan & Pay: ${shop.upiId}`.slice(0, 42), center, y, { align: 'center' });
    y += 4;
  }

  y += 2;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text((shop.receiptFooter || 'Thank you! Visit again.').slice(0, 44), center, y, {
    align: 'center',
  });
  y += 3.5;
  doc.setFontSize(6.2);
  doc.text('Powered by Smart Dukaan', center, y, { align: 'center' });

  return {
    blob: doc.output('blob'),
    filename: `${safeFileBase(invoice.invoiceNumber)}_80mm.pdf`,
  };
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadA4InvoicePDF(shop: Shop, invoice: Invoice): Promise<void> {
  const { blob, filename } = await generateA4InvoicePDFBlob(shop, invoice);
  triggerBlobDownload(blob, filename);
}

export async function download80mmReceiptPDF(shop: Shop, invoice: Invoice): Promise<void> {
  const { blob, filename } = await generate80mmReceiptPDFBlob(shop, invoice);
  triggerBlobDownload(blob, filename);
}

/**
 * Normalize a phone number for wa.me links.
 * Strips non-digits, removes a leading trunk '0' on 11-digit local numbers,
 * and prefixes India country code '91' for standard 10-digit mobile numbers.
 */
export function normalizeWhatsAppPhone(phone?: string): string {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const trimmed = digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits;
  return trimmed.length === 10 ? `91${trimmed}` : trimmed;
}

/**
 * Build customer-friendly WhatsApp invoice message text.
 */
export function buildWhatsAppInvoiceMessage(
  shop: Shop,
  invoice: Invoice,
  includePdfNote = true
): string {
  const itemLines = invoice.items
    .map(
      (i, idx) =>
        `${idx + 1}. ${i.name} (${i.quantity} ${i.unit}) - ${formatINR(i.lineTotalPaise)}`
    )
    .join('\n');

  const lines: string[] = [];
  if (shop.whatsappTemplate?.trim()) {
    const customIntro = shop.whatsappTemplate
      .replaceAll('{customerName}', invoice.customerName || 'Customer')
      .replaceAll('{shopName}', shop.name || 'Smart Dukaan')
      .replaceAll('{invoiceNumber}', invoice.invoiceNumber)
      .replaceAll('{grandTotal}', formatINR(invoice.grandTotalPaise));
    lines.push(customIntro, '');
  } else {
    lines.push(`*${shop.name}*`);
    lines.push(`Invoice: *${invoice.invoiceNumber}* | Date: ${formatReadableDate(invoice.dateKey)}`);
    lines.push(`Customer: ${invoice.customerName}`, '');
  }

  lines.push(itemLines, '');
  lines.push(`Grand Total: *${formatINR(invoice.grandTotalPaise)}*`);
  lines.push(`Paid (${invoice.paymentMode.toUpperCase()}): ${formatINR(invoice.paidPaise)}`);

  if (invoice.balanceDuePaise > 0) {
    lines.push(`Balance Due (Udhaar): *${formatINR(invoice.balanceDuePaise)}*`);
  }
  if (shop.upiId && invoice.balanceDuePaise > 0) {
    lines.push(`Pay via UPI: ${shop.upiId}`);
  }
  lines.push('');
  if (includePdfNote) {
    lines.push('PDF invoice attached.');
  }
  lines.push(shop.receiptFooter || 'Thank you for shopping with us!');
  return lines.join('\n');
}

export function buildWhatsAppInvoiceUrl(
  shop: Shop,
  invoice: Invoice,
  phoneOverride?: string,
  options?: { includePdfNote?: boolean }
): string {
  const targetPhone = phoneOverride !== undefined ? phoneOverride : invoice.customerPhone;
  const formattedPhone = normalizeWhatsAppPhone(targetPhone);
  const text = encodeURIComponent(
    buildWhatsAppInvoiceMessage(shop, invoice, options?.includePdfNote ?? true)
  );
  return formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${text}`
    : `https://wa.me/?text=${text}`;
}

/**
 * Shares the actual generated PDF invoice file using the native Web Share API
 * (attaches the PDF directly in WhatsApp on Android Chrome / mobile browsers).
 * On desktop browsers that do not support sharing files directly, downloads
 * the PDF immediately so the user can attach it inside WhatsApp in one step.
 */
export async function shareInvoicePDFOnWhatsApp(
  shop: Shop,
  invoice: Invoice,
  format: 'a4' | '80mm'
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { blob, filename } =
    format === '80mm'
      ? await generate80mmReceiptPDFBlob(shop, invoice)
      : await generateA4InvoicePDFBlob(shop, invoice);

  const file = new File([blob], filename, { type: 'application/pdf' });
  const text = buildWhatsAppInvoiceMessage(shop, invoice);

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [file] }))) {
    try {
      await nav.share({
        title: `${shop.name} — Invoice ${invoice.invoiceNumber}`,
        text,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to PDF download if the share target rejected files
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export function buildWhatsAppUdhaarReminderUrl(
  shop: Shop,
  customerName: string,
  customerPhone: string | undefined,
  outstandingPaise: number
): string {
  const msg = [
    `Namaste ${customerName},`,
    `This is a gentle reminder from *${shop.name}* regarding your pending Udhaar balance of *${formatINR(outstandingPaise)}*.`,
    shop.upiId ? `You can settle easily via UPI: ${shop.upiId}` : '',
    'Thank you for your continued support!',
  ]
    .filter(Boolean)
    .join('\n');

  const formattedPhone = normalizeWhatsAppPhone(customerPhone);
  return formattedPhone
    ? `https://wa.me/${formattedPhone}?text=${encodeURIComponent(msg)}`
    : `https://wa.me/?text=${encodeURIComponent(msg)}`;
}
