import { GST_RATES, PRODUCT_UNITS, type Product, type ProductUnit } from '../types/models';
import { getCategoryImage } from './assets';
import { downloadCSV, rupeesToPaise } from './money';
import type { ProductInput } from '../firebase/repository';

export const PRODUCT_IMPORT_HEADERS = [
  'Name',
  'Category',
  'Brand',
  'Barcode',
  'SKU',
  'PurchasePrice',
  'SellingPrice',
  'MRP',
  'Unit',
  'Stock',
  'MinStock',
  'GST%',
  'HSN',
  'ExpiryDate',
] as const;

export function downloadProductImportTemplate(shopName = 'smart_dukaan'): void {
  const safeName = shopName.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'smart_dukaan';
  downloadCSV(`${safeName}_product_import_template.csv`, [...PRODUCT_IMPORT_HEADERS], []);
}

/**
 * RFC-4180 aware parser supporting both CSV (comma) and TSV (tab) pasted from
 * Excel, Google Sheets, or exported distributor price lists.
 */
export function parseDelimitedRows(rawText: string): { rows: string[][]; delimiter: string } {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const firstNonEmpty = cleaned.split(/\r?\n/).find((l) => l.trim().length > 0) || '';
  const tabCount = (firstNonEmpty.match(/\t/g) || []).length;
  const commaCount = (firstNonEmpty.match(/,/g) || []).length;
  const delimiter = tabCount >= 1 && tabCount >= commaCount ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);

  return { rows, delimiter };
}

type FieldKey =
  | 'name'
  | 'categoryName'
  | 'brand'
  | 'barcode'
  | 'sku'
  | 'purchasePrice'
  | 'sellingPrice'
  | 'mrp'
  | 'unit'
  | 'stock'
  | 'minStock'
  | 'gstRate'
  | 'hsn'
  | 'expiryDate';

const HEADER_ALIASES: Record<FieldKey, string[]> = {
  name: ['name', 'product', 'productname', 'item', 'itemname', 'title', 'description'],
  categoryName: ['category', 'categoryname', 'group', 'dept', 'department'],
  brand: ['brand', 'company', 'manufacturer', 'make'],
  barcode: ['barcode', 'ean', 'upc', 'ean13', 'ean8', 'code', 'barcodeno'],
  sku: ['sku', 'skucode', 'itemcode', 'productcode', 'partno'],
  purchasePrice: ['purchaseprice', 'purchase', 'cost', 'costprice', 'buyprice', 'buyingprice', 'ptr', 'landingcost'],
  sellingPrice: ['sellingprice', 'selling', 'saleprice', 'price', 'rate', 'sp', 'retailprice'],
  mrp: ['mrp', 'maxretailprice', 'listprice'],
  unit: ['unit', 'uom', 'measure', 'packunit'],
  stock: ['stock', 'currentstock', 'qty', 'quantity', 'openingstock', 'available', 'count'],
  minStock: ['minstock', 'minimumstock', 'reorder', 'reorderlevel', 'alertstock'],
  gstRate: ['gst', 'gstrate', 'gst%', 'tax', 'tax%', 'taxrate'],
  hsn: ['hsn', 'hsncode', 'sac'],
  expiryDate: ['expiry', 'expirydate', 'exp', 'expdate', 'bestbefore'],
};

const TEMPLATE_ORDER: FieldKey[] = [
  'name',
  'categoryName',
  'brand',
  'barcode',
  'sku',
  'purchasePrice',
  'sellingPrice',
  'mrp',
  'unit',
  'stock',
  'minStock',
  'gstRate',
  'hsn',
  'expiryDate',
];

function normalizeHeader(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9%]/g, '');
}

function normalizeUnit(raw: string): ProductUnit {
  const val = raw.trim().toLowerCase();
  if (!val) return 'PCS';
  const exact = PRODUCT_UNITS.find((u) => u.toLowerCase() === val);
  if (exact) return exact;
  if (['pc', 'piece', 'pieces', 'nos', 'no', 'unit', 'units', 'ea'].includes(val)) return 'PCS';
  if (['kg', 'kgs', 'kilo', 'kilogram', 'kilograms'].includes(val)) return 'KG';
  if (['g', 'gm', 'gms', 'gram', 'grams'].includes(val)) return 'G';
  if (['l', 'ltr', 'liter', 'litre', 'litres', 'liters'].includes(val)) return 'Litre';
  if (['ml', 'millilitre', 'milliliter'].includes(val)) return 'ML';
  if (['pkt', 'pack', 'packet', 'packets', 'pouch'].includes(val)) return 'Packet';
  if (['box', 'boxes', 'carton', 'ctn', 'case'].includes(val)) return 'Box';
  if (['btl', 'bottle', 'bottles', 'can', 'jar'].includes(val)) return 'Bottle';
  if (['doz', 'dz', 'dozen'].includes(val)) return 'Dozen';
  if (['bnd', 'bundle', 'bundles'].includes(val)) return 'Bundle';
  return 'PCS';
}

function parseGstRate(raw: string, defaultGstRate: number): number {
  const stripped = raw.replace(/%/g, '').trim();
  if (!stripped) return defaultGstRate;
  const num = parseFloat(stripped);
  if (!Number.isFinite(num)) return defaultGstRate;
  const clamped = Math.min(28, Math.max(0, num));
  // Snap to closest standard Indian GST slab only if within 0.01, else keep numeric value
  const exactSlab = GST_RATES.find((r) => Math.abs(r - clamped) < 0.01);
  return exactSlab !== undefined ? exactSlab : Math.round(clamped * 100) / 100;
}

function parseMoney(raw: string): number {
  const cleaned = raw.replace(/[₹$,\s]/g, '').replace(/^rs\.?/i, '');
  if (!cleaned) return 0;
  return rupeesToPaise(cleaned);
}

export interface ParsedImportRow {
  rowNumber: number;
  product: ProductInput & { existingProductId?: string };
  status: 'new' | 'duplicate' | 'error';
  duplicateReason?: string;
  error?: string;
}

export interface ParseImportSummary {
  rows: ParsedImportRow[];
  detectedHeader: boolean;
  delimiter: string;
}

export function parseProductsFromText(
  rawText: string,
  existingProducts: Product[],
  defaultGstRate = 0
): ParseImportSummary {
  const { rows: rawRows, delimiter } = parseDelimitedRows(rawText);
  if (rawRows.length === 0) {
    return { rows: [], detectedHeader: false, delimiter };
  }

  // Detect whether row 0 is a header row
  const headerMap = new Map<number, FieldKey>();
  let matchedHeaderCols = 0;
  rawRows[0].forEach((cell, idx) => {
    const norm = normalizeHeader(cell);
    if (!norm) return;
    for (const [key, aliases] of Object.entries(HEADER_ALIASES) as Array<[FieldKey, string[]]>) {
      if (aliases.includes(norm)) {
        if (!Array.from(headerMap.values()).includes(key)) {
          headerMap.set(idx, key);
          matchedHeaderCols++;
        }
        break;
      }
    }
  });

  const detectedHeader = matchedHeaderCols >= 2;
  const dataRows = detectedHeader ? rawRows.slice(1) : rawRows;

  // Build existing lookup maps
  const byBarcode = new Map<string, Product>();
  const bySku = new Map<string, Product>();
  for (const p of existingProducts) {
    if (p.barcode && p.barcode.trim()) {
      byBarcode.set(p.barcode.trim().toLowerCase(), p);
    }
    if (p.sku && p.sku.trim()) {
      bySku.set(p.sku.trim().toLowerCase(), p);
    }
  }

  const seenBarcodesInFile = new Set<string>();
  const parsed: ParsedImportRow[] = [];

  dataRows.forEach((cols, i) => {
    const rowNumber = detectedHeader ? i + 2 : i + 1;
    const get = (field: FieldKey): string => {
      if (detectedHeader) {
        for (const [colIdx, key] of headerMap.entries()) {
          if (key === field) return cols[colIdx] ?? '';
        }
        return '';
      }
      const colIdx = TEMPLATE_ORDER.indexOf(field);
      return colIdx >= 0 ? (cols[colIdx] ?? '') : '';
    };

    const name = get('name').trim();
    const categoryName = get('categoryName').trim() || 'General';
    const brand = get('brand').trim();
    const barcode = get('barcode').trim();
    const sku = get('sku').trim();
    const purchasePricePaise = parseMoney(get('purchasePrice'));
    const sellingRaw = get('sellingPrice');
    const mrpRaw = get('mrp');
    const sellingPricePaise = parseMoney(sellingRaw || mrpRaw);
    const mrpPaise = parseMoney(mrpRaw || sellingRaw);
    const unit = normalizeUnit(get('unit'));
    const stockRaw = get('stock').replace(/[^0-9.]/g, '');
    const minStockRaw = get('minStock').replace(/[^0-9.]/g, '');
    const currentStock = stockRaw ? Math.max(0, parseFloat(stockRaw) || 0) : 0;
    const minStock = minStockRaw ? Math.max(0, parseFloat(minStockRaw) || 0) : 5;
    const gstRate = parseGstRate(get('gstRate'), defaultGstRate);
    const hsn = get('hsn').trim();
    const expiryDate = get('expiryDate').trim();

    let error: string | undefined;
    if (!name) {
      error = 'Missing product name';
    } else if (sellingPricePaise <= 0 && mrpPaise <= 0) {
      error = 'Missing selling price / MRP';
    }

    let existingProduct: Product | undefined;
    let duplicateReason: string | undefined;
    const bKey = barcode.toLowerCase();
    const sKey = sku.toLowerCase();

    if (!error && bKey && byBarcode.has(bKey)) {
      existingProduct = byBarcode.get(bKey);
      duplicateReason = `Matches barcode "${existingProduct!.name}"`;
    } else if (!error && sKey && bySku.has(sKey)) {
      existingProduct = bySku.get(sKey);
      duplicateReason = `Matches SKU "${existingProduct!.name}"`;
    } else if (!error && bKey && seenBarcodesInFile.has(bKey)) {
      duplicateReason = 'Repeated barcode inside this file';
    }
    if (bKey) seenBarcodesInFile.add(bKey);

    parsed.push({
      rowNumber,
      product: {
        name,
        categoryName,
        brand,
        barcode,
        sku,
        purchasePricePaise,
        sellingPricePaise,
        mrpPaise: mrpPaise || sellingPricePaise,
        unit,
        currentStock,
        minStock,
        gstRate,
        hsn,
        expiryDate,
        imageUrl: getCategoryImage(categoryName),
        existingProductId: existingProduct?.id,
      },
      status: error ? 'error' : existingProduct ? 'duplicate' : 'new',
      duplicateReason,
      error,
    });
  });

  return { rows: parsed, detectedHeader, delimiter };
}

/**
 * Play a crisp short beep sound using the Web Audio API on barcode scans.
 */
export function playScanBeep(tone: 'success' | 'error' = 'success'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = tone === 'success' ? 'sine' : 'square';
    osc.frequency.value = tone === 'success' ? 1040 : 280;
    gain.gain.value = tone === 'success' ? 0.08 : 0.05;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    const dur = tone === 'success' ? 0.09 : 0.16;
    osc.stop(ctx.currentTime + dur);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, dur * 1000 + 80);
  } catch {
    // Ignore audio errors when autoplay is blocked
  }

  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(tone === 'success' ? 60 : [60, 40, 60]);
    } catch {
      // Ignore vibration failures
    }
  }
}
