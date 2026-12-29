import type { DateRangePreset, InvoiceItem, Product } from '../types/models';

/**
 * Convert Rupees input (number or string) cleanly into integer paise.
 */
export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? parseFloat(rupees) : rupees;
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer paise back to Rupees number.
 */
export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/**
 * Format integer paise using Indian numbering system (₹1,24,500.00).
 */
export function formatINR(paise: number, showDecimals = true): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  const isNeg = safe < 0;
  const rupees = Math.abs(safe) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(rupees);
  return `${isNeg ? '-' : ''}₹${formatted}`;
}

export function formatNumberIN(value: number, maxDecimals = 2): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

/**
 * Get YYYY-MM-DD local date key.
 */
export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatReadableDate(dateKey: string): string {
  if (!dateKey || dateKey.length < 10) return dateKey;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getDateBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string
): { startKey: string; endKey: string; prevStartKey: string; prevEndKey: string } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const shiftDays = (base: Date, days: number) => {
    const d = new Date(base);
    d.setDate(d.getDate() + days);
    return d;
  };

  if (preset === 'today') {
    const k = toDateKey(today);
    const yest = toDateKey(shiftDays(today, -1));
    return { startKey: k, endKey: k, prevStartKey: yest, prevEndKey: yest };
  }

  if (preset === 'yesterday') {
    const yest = shiftDays(today, -1);
    const prev = shiftDays(today, -2);
    return {
      startKey: toDateKey(yest),
      endKey: toDateKey(yest),
      prevStartKey: toDateKey(prev),
      prevEndKey: toDateKey(prev),
    };
  }

  if (preset === 'last7') {
    const start = shiftDays(today, -6);
    const prevEnd = shiftDays(start, -1);
    const prevStart = shiftDays(prevEnd, -6);
    return {
      startKey: toDateKey(start),
      endKey: toDateKey(today),
      prevStartKey: toDateKey(prevStart),
      prevEndKey: toDateKey(prevEnd),
    };
  }

  if (preset === 'last30') {
    const start = shiftDays(today, -29);
    const prevEnd = shiftDays(start, -1);
    const prevStart = shiftDays(prevEnd, -29);
    return {
      startKey: toDateKey(start),
      endKey: toDateKey(today),
      prevStartKey: toDateKey(prevStart),
      prevEndKey: toDateKey(prevEnd),
    };
  }

  if (preset === 'thisMonth') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const prevEnd = new Date(today.getFullYear(), today.getMonth(), 0);
    return {
      startKey: toDateKey(start),
      endKey: toDateKey(today),
      prevStartKey: toDateKey(prevStart),
      prevEndKey: toDateKey(prevEnd),
    };
  }

  if (preset === 'lastMonth') {
    const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    const end = new Date(today.getFullYear(), today.getMonth(), 0);
    const prevStart = new Date(today.getFullYear(), today.getMonth() - 2, 1);
    const prevEnd = new Date(today.getFullYear(), today.getMonth() - 1, 0);
    return {
      startKey: toDateKey(start),
      endKey: toDateKey(end),
      prevStartKey: toDateKey(prevStart),
      prevEndKey: toDateKey(prevEnd),
    };
  }

  if (preset === 'thisYear') {
    const start = new Date(today.getFullYear(), 0, 1);
    const prevStart = new Date(today.getFullYear() - 1, 0, 1);
    const prevEnd = new Date(today.getFullYear() - 1, 11, 31);
    return {
      startKey: toDateKey(start),
      endKey: toDateKey(today),
      prevStartKey: toDateKey(prevStart),
      prevEndKey: toDateKey(prevEnd),
    };
  }

  // Custom date range
  const startKey = customStart && customStart.length === 10 ? customStart : toDateKey(today);
  const endKey = customEnd && customEnd.length === 10 ? customEnd : startKey;
  return {
    startKey: startKey <= endKey ? startKey : endKey,
    endKey: endKey >= startKey ? endKey : startKey,
    prevStartKey: startKey,
    prevEndKey: startKey,
  };
}

export interface CartDraftItem {
  product: Product;
  quantity: number;
  discountPaise: number;
}

export interface ComputedBillTotals {
  items: InvoiceItem[];
  itemCount: number;
  subtotalPaise: number;
  itemDiscountPaise: number;
  overallDiscountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  grandTotalPaise: number;
  estimatedCostPaise: number;
  estimatedProfitPaise: number;
}

/**
 * Pure, deterministic integer-paise POS billing & GST engine.
 * Supports fractional quantities (e.g. 0.5 KG, 1.25 Litre), per-item discounts,
 * overall bill discount distributed proportionally, and GST (CGST+SGST or IGST).
 */
export function computeBillTotals(
  cart: CartDraftItem[],
  overallDiscountPaiseInput: number,
  gstEnabled: boolean,
  isInterstate: boolean
): ComputedBillTotals {
  let subtotalPaise = 0;
  let itemDiscountPaise = 0;
  let itemCount = 0;
  let estimatedCostPaise = 0;

  const preItems = cart.map((entry) => {
    const qty = Math.max(0.01, Math.round(entry.quantity * 1000) / 1000);
    const lineGross = Math.round(entry.product.sellingPricePaise * qty);
    const lineDisc = Math.min(lineGross, Math.max(0, Math.round(entry.discountPaise)));
    const afterItemDisc = lineGross - lineDisc;
    const cost = Math.round(entry.product.purchasePricePaise * qty);

    subtotalPaise += lineGross;
    itemDiscountPaise += lineDisc;
    itemCount += qty;
    estimatedCostPaise += cost;

    return {
      entry,
      qty,
      lineGross,
      lineDisc,
      afterItemDisc,
    };
  });

  const netBeforeOverall = Math.max(0, subtotalPaise - itemDiscountPaise);
  const overallDiscountPaise = Math.min(netBeforeOverall, Math.max(0, Math.round(overallDiscountPaiseInput)));

  let taxablePaise = 0;
  let totalGstPaise = 0;

  const items: InvoiceItem[] = preItems.map((row) => {
    const share =
      netBeforeOverall > 0 ? Math.round((row.afterItemDisc / netBeforeOverall) * overallDiscountPaise) : 0;
    const lineTaxable = Math.max(0, row.afterItemDisc - share);
    const effectiveGstRate = gstEnabled ? Math.max(0, row.entry.product.gstRate || 0) : 0;
    const lineGst = Math.round((lineTaxable * effectiveGstRate) / 100);
    const lineTotal = lineTaxable + lineGst;

    taxablePaise += lineTaxable;
    totalGstPaise += lineGst;

    return {
      productId: row.entry.product.id,
      name: row.entry.product.name,
      categoryName: row.entry.product.categoryName,
      unit: row.entry.product.unit,
      hsn: row.entry.product.hsn || '',
      quantity: row.qty,
      purchasePricePaise: row.entry.product.purchasePricePaise,
      unitPricePaise: row.entry.product.sellingPricePaise,
      mrpPaise: row.entry.product.mrpPaise,
      discountPaise: row.lineDisc,
      gstRate: effectiveGstRate,
      taxablePaise: lineTaxable,
      gstPaise: lineGst,
      lineTotalPaise: lineTotal,
    };
  });

  const cgstPaise = isInterstate ? 0 : Math.floor(totalGstPaise / 2);
  const sgstPaise = isInterstate ? 0 : totalGstPaise - cgstPaise;
  const igstPaise = isInterstate ? totalGstPaise : 0;
  const grandTotalPaise = taxablePaise + totalGstPaise;
  const estimatedProfitPaise = taxablePaise - estimatedCostPaise;

  return {
    items,
    itemCount: Math.round(itemCount * 1000) / 1000,
    subtotalPaise,
    itemDiscountPaise,
    overallDiscountPaise,
    taxablePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalGstPaise,
    grandTotalPaise,
    estimatedCostPaise,
    estimatedProfitPaise,
  };
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadJSON(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
