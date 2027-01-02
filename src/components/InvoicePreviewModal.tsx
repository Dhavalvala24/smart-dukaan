import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MessageCircle,
  Printer,
  Receipt,
  Share2,
  X,
} from 'lucide-react';
import type { Invoice, Shop } from '../types/models';
import { formatINR, formatReadableDate } from '../utils/money';
import {
  buildWhatsAppInvoiceUrl,
  download80mmReceiptPDF,
  downloadA4InvoicePDF,
  normalizeWhatsAppPhone,
  shareInvoicePDFOnWhatsApp,
} from '../utils/pdfInvoice';

interface Props {
  shop: Shop;
  invoice: Invoice;
  onClose: () => void;
}

export function InvoicePreviewModal({ shop, invoice, onClose }: Props) {
  const [formatMode, setFormatMode] = useState<'a4' | '80mm'>('a4');
  const [whatsappPhone, setWhatsappPhone] = useState(invoice.customerPhone || '');
  const [copied, setCopied] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [downloadingType, setDownloadingType] = useState<'a4' | '80mm' | null>(null);
  const [shareHint, setShareHint] = useState<'shared' | 'downloaded' | 'opened_chat' | null>(null);

  const normalizedPhone = normalizeWhatsAppPhone(whatsappPhone);
  const hasValidPhone = normalizedPhone.length >= 10;
  const hasIncompletePhone = whatsappPhone.replace(/\D/g, '').length > 0 && !hasValidPhone;
  const waUrl = buildWhatsAppInvoiceUrl(shop, invoice, whatsappPhone);

  const handleOpenWhatsAppWithPhone = () => {
    setShareHint('opened_chat');
    // Download the selected PDF in the background so the user can attach it
    // directly inside the opened WhatsApp chat without blocking the link navigation.
    void handleDownloadPdf(formatMode);
  };

  const handleCopySummary = async () => {
    const summary = `${shop.name} — Invoice ${invoice.invoiceNumber} (${formatReadableDate(
      invoice.dateKey
    )}) · Total: ${formatINR(invoice.grandTotalPaise)} · Paid: ${formatINR(
      invoice.paidPaise
    )}${invoice.balanceDuePaise > 0 ? ` · Due: ${formatINR(invoice.balanceDuePaise)}` : ''}`;
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSharePdfOnWhatsApp = async () => {
    setSharingPdf(true);
    setShareHint(null);
    try {
      const outcome = await shareInvoicePDFOnWhatsApp(shop, invoice, formatMode);
      if (outcome === 'shared') {
        setShareHint('shared');
      } else if (outcome === 'downloaded') {
        setShareHint('downloaded');
      }
    } finally {
      setSharingPdf(false);
    }
  };

  const handleDownloadPdf = async (type: 'a4' | '80mm') => {
    setDownloadingType(type);
    try {
      if (type === 'a4') {
        await downloadA4InvoicePDF(shop, invoice);
      } else {
        await download80mmReceiptPDF(shop, invoice);
      }
    } finally {
      setDownloadingType(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#15803D]/10 text-[#15803D] flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-[#172033] truncate">
                Invoice {invoice.invoiceNumber}
              </h3>
              <p className="text-xs text-[#64748B]">
                {formatReadableDate(invoice.dateKey)} · {invoice.customerName} ·{' '}
                {invoice.status.toUpperCase()}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setFormatMode('a4')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  formatMode === 'a4'
                    ? 'bg-white text-[#172033] shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                A4 GST
              </button>
              <button
                type="button"
                onClick={() => setFormatMode('80mm')}
                className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  formatMode === '80mm'
                    ? 'bg-white text-[#172033] shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                80mm Receipt
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="p-2 text-[#64748B] hover:text-[#172033] rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Preview Body */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
          <div
            className={`mx-auto bg-white border border-slate-200 rounded-lg overflow-hidden ${
              formatMode === '80mm' ? 'max-w-xs font-mono text-xs' : 'max-w-2xl text-sm'
            }`}
          >
            {/* Emerald Banner matching the generated PDF */}
            <div
              className={`bg-[#15803D] text-white ${
                formatMode === '80mm'
                  ? 'px-4 py-3 text-center'
                  : 'px-6 py-5 flex justify-between items-start gap-4'
              }`}
            >
              <div>
                <div className="text-lg font-bold tracking-tight">{shop.name}</div>
                {(shop.address || shop.city) && (
                  <div className="text-xs text-emerald-100 mt-0.5">
                    {[shop.address, shop.city, shop.state, shop.pincode]
                      .filter(Boolean)
                      .join(', ')}
                  </div>
                )}
                <div className="text-[11px] text-emerald-50 mt-0.5">
                  {[
                    shop.phone ? `Ph: ${shop.phone}` : '',
                    shop.gstEnabled && shop.gstin ? `GSTIN: ${shop.gstin}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </div>
              </div>
              <div
                className={
                  formatMode === '80mm'
                    ? 'mt-2 pt-2 border-t border-white/25'
                    : 'bg-white text-[#172033] rounded-lg px-3.5 py-2 text-right shrink-0'
                }
              >
                <div
                  className={`text-[11px] font-bold ${
                    formatMode === '80mm' ? 'text-emerald-100' : 'text-[#15803D]'
                  }`}
                >
                  {shop.gstEnabled ? 'TAX INVOICE' : 'RETAIL INVOICE'}
                </div>
                <div className="font-mono font-bold text-sm mt-0.5">#{invoice.invoiceNumber}</div>
                <div
                  className={`text-[11px] ${
                    formatMode === '80mm' ? 'text-emerald-100' : 'text-[#64748B]'
                  }`}
                >
                  {formatReadableDate(invoice.dateKey)}
                </div>
              </div>
            </div>
            <div className="h-1 bg-[#22C55E]" />

            <div className={formatMode === '80mm' ? 'p-4' : 'p-6'}>
              {/* Customer Row */}
              <div className="pb-3 border-b border-slate-100 flex justify-between text-xs gap-3">
                <div>
                  <div className="text-[10px] font-bold text-[#15803D] uppercase tracking-wider">
                    Bill To
                  </div>
                  <div className="font-semibold text-[#172033] mt-0.5">{invoice.customerName}</div>
                  {invoice.customerPhone && (
                    <div className="text-[#64748B]">{invoice.customerPhone}</div>
                  )}
                </div>
                <div className="text-right">
                  <div className="text-[10px] font-bold text-[#15803D] uppercase tracking-wider">
                    Payment Mode
                  </div>
                  <div className="font-semibold text-[#172033] uppercase mt-0.5">
                    {invoice.paymentMode} · {invoice.status}
                  </div>
                  {invoice.upiRef && (
                    <div className="text-[#64748B] font-mono text-[11px]">UTR: {invoice.upiRef}</div>
                  )}
                </div>
              </div>

              {/* Items Table */}
              <table className="w-full mt-3 text-xs">
                <thead>
                  <tr className="bg-[#172033] text-white">
                    <th className="text-left py-2 px-2 font-semibold rounded-l-md">Item</th>
                    <th className="text-right py-2 px-2 font-semibold">Qty</th>
                    {formatMode === 'a4' && (
                      <>
                        <th className="text-right py-2 px-2 font-semibold">Rate</th>
                        <th className="text-right py-2 px-2 font-semibold">GST</th>
                      </>
                    )}
                    <th className="text-right py-2 px-2 font-semibold rounded-r-md">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.items.map((item, idx) => (
                    <tr key={`${item.productId}_${idx}`} className={idx % 2 === 1 ? 'bg-slate-50/70' : ''}>
                      <td className="py-2 px-2 text-[#172033] font-medium">
                        <div>{item.name}</div>
                        {formatMode === '80mm' && (
                          <div className="text-[11px] text-[#64748B]">
                            @{formatINR(item.unitPricePaise)}/{item.unit}
                            {item.gstRate > 0 ? ` · GST ${item.gstRate}%` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-[#172033]">
                        {item.quantity} {item.unit}
                      </td>
                      {formatMode === 'a4' && (
                        <>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#64748B]">
                            {formatINR(item.unitPricePaise)}
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums text-[#64748B]">
                            {item.gstRate}%
                          </td>
                        </>
                      )}
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#172033]">
                        {formatINR(item.lineTotalPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Totals */}
              <div className="mt-4 pt-3 border-t border-slate-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#64748B]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.subtotalPaise)}</span>
                </div>
                {invoice.itemDiscountPaise + invoice.overallDiscountPaise > 0 && (
                  <div className="flex justify-between text-[#15803D]">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">
                      -{formatINR(invoice.itemDiscountPaise + invoice.overallDiscountPaise)}
                    </span>
                  </div>
                )}
                {invoice.totalGstPaise > 0 && (
                  <>
                    {invoice.isInterstate ? (
                      <div className="flex justify-between text-[#64748B]">
                        <span>IGST</span>
                        <span className="font-mono tabular-nums">{formatINR(invoice.igstPaise)}</span>
                      </div>
                    ) : (
                      <>
                        <div className="flex justify-between text-[#64748B]">
                          <span>CGST</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(invoice.cgstPaise)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#64748B]">
                          <span>SGST</span>
                          <span className="font-mono tabular-nums">
                            {formatINR(invoice.sgstPaise)}
                          </span>
                        </div>
                      </>
                    )}
                  </>
                )}
                <div className="flex justify-between items-center text-sm font-bold bg-[#15803D] text-white px-3 py-2 rounded-lg mt-2">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(invoice.grandTotalPaise)}
                  </span>
                </div>
                <div className="flex justify-between text-[#64748B] pt-1">
                  <span>Paid</span>
                  <span className="font-mono tabular-nums">{formatINR(invoice.paidPaise)}</span>
                </div>
                {invoice.balanceDuePaise > 0 && (
                  <div className="flex justify-between font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-md">
                    <span>Balance Due (Udhaar)</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(invoice.balanceDuePaise)}
                    </span>
                  </div>
                )}
              </div>

              {shop.upiId && (
                <div className="mt-4 text-center text-[11px] font-medium text-[#15803D]">
                  UPI QR included automatically on downloaded & shared PDF ({shop.upiId})
                </div>
              )}

              <div className="mt-4 pt-3 border-t border-dashed border-slate-200 text-center text-[11px] text-[#64748B]">
                {shop.receiptFooter || 'Thank you for shopping with us!'}
              </div>
            </div>
          </div>
        </div>

        {/* Share Feedback Banners */}
        {shareHint === 'opened_chat' && hasValidPhone && (
          <div className="px-6 py-2.5 bg-emerald-50 border-t border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
            <span>
              Opening WhatsApp chat for <span className="font-mono font-semibold">+{normalizedPhone}</span> and downloading your {formatMode.toUpperCase()} PDF — attach the PDF inside the chat to send.
            </span>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Chat Again
            </a>
          </div>
        )}
        {shareHint === 'downloaded' && (
          <div className="px-6 py-2.5 bg-emerald-50 border-t border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
            <span>
              PDF downloaded ({formatMode.toUpperCase()}). Open WhatsApp below and attach the downloaded PDF to send it directly.
            </span>
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open WhatsApp Chat
            </a>
          </div>
        )}
        {shareHint === 'shared' && (
          <div className="px-6 py-2 bg-emerald-50 border-t border-emerald-200 text-xs text-emerald-900">
            Invoice PDF shared successfully!
          </div>
        )}
        {hasIncompletePhone && (
          <div className="px-6 py-2 bg-amber-50 border-t border-amber-200 text-xs text-amber-800">
            Enter a valid 10-digit WhatsApp number (e.g. 9876543210) to open a chat directly with that customer.
          </div>
        )}

        {/* Footer Actions: PDF Download, Print, WhatsApp Sharing */}
        <div className="px-6 py-4 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="tel"
              inputMode="tel"
              value={whatsappPhone}
              onChange={(e) => setWhatsappPhone(e.target.value)}
              placeholder="Customer WhatsApp #"
              aria-label="Customer WhatsApp phone number"
              className="w-44 px-3 py-2 text-xs border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#15803D]"
            />
            {hasValidPhone ? (
              <>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleOpenWhatsAppWithPhone}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  Share on WhatsApp
                </a>
                <button
                  type="button"
                  disabled={sharingPdf}
                  onClick={handleSharePdfOnWhatsApp}
                  title="Share PDF file via device share menu"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {sharingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                  Share PDF
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={sharingPdf}
                onClick={handleSharePdfOnWhatsApp}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                {sharingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <MessageCircle className="w-4 h-4" />
                )}
                {sharingPdf ? 'Preparing PDF...' : `Share ${formatMode.toUpperCase()} PDF on WhatsApp`}
              </button>
            )}
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#15803D]" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={downloadingType !== null}
              onClick={() => handleDownloadPdf('a4')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172033] border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {downloadingType === 'a4' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              A4 PDF
            </button>
            <button
              type="button"
              disabled={downloadingType !== null}
              onClick={() => handleDownloadPdf('80mm')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172033] border border-slate-200 hover:bg-slate-50 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {downloadingType === '80mm' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              80mm PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
