import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Plus,
  ScanBarcode,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { batchImportProducts, type ProductInput } from '../firebase/repository';
import { GST_RATES, PRODUCT_UNITS, type ProductUnit } from '../types/models';
import { getCategoryImage } from '../utils/assets';
import {
  downloadProductImportTemplate,
  parseProductsFromText,
  type ParsedImportRow,
} from '../utils/bulkImport';
import { formatINR, rupeesToPaise } from '../utils/money';
import { lookupOpenFoodFactsByBarcode } from '../utils/openFoodFacts';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface Props {
  open: boolean;
  onClose: () => void;
}

type ImportTab = 'csv' | 'paste' | 'grid';

interface GridRow {
  id: string;
  name: string;
  categoryName: string;
  barcode: string;
  purchaseRs: string;
  sellingRs: string;
  mrpRs: string;
  unit: ProductUnit;
  stock: string;
  gstRate: number;
}

function makeGridRow(defaultCategory = '', defaultGstRate = 0): GridRow {
  return {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    categoryName: defaultCategory,
    barcode: '',
    purchaseRs: '',
    sellingRs: '',
    mrpRs: '',
    unit: 'PCS',
    stock: '0',
    gstRate: defaultGstRate,
  };
}

export function BulkProductImportModal({ open, onClose }: Props) {
  const { activeShop, products, categories, pushToast } = useStore();

  const [tab, setTab] = useState<ImportTab>('csv');
  const [rawText, setRawText] = useState('');
  const [fileName, setFileName] = useState('');
  const [duplicateMode, setDuplicateMode] = useState<'skip' | 'update'>('skip');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const defaultCat = categories[0]?.name || 'General';
  const defaultGst = activeShop?.defaultGstRate ?? 0;

  const [gridRows, setGridRows] = useState<GridRow[]>(() =>
    Array.from({ length: 5 }, () => makeGridRow(defaultCat, defaultGst))
  );
  const [scanRowId, setScanRowId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return { rows: [] as ParsedImportRow[], detectedHeader: false, delimiter: ',' };
    return parseProductsFromText(rawText, products, defaultGst);
  }, [rawText, products, defaultGst]);

  const counts = useMemo(() => {
    let validNew = 0;
    let duplicates = 0;
    let errors = 0;
    for (const r of parsed.rows) {
      if (r.status === 'new') validNew++;
      else if (r.status === 'duplicate') duplicates++;
      else errors++;
    }
    return { validNew, duplicates, errors };
  }, [parsed.rows]);

  const gridFilledRows = useMemo(
    () => gridRows.filter((r) => r.name.trim().length > 0),
    [gridRows]
  );

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setFileName(file.name);
      setRawText(text);
    } catch {
      pushToast('Could not read the selected file.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleImportParsed = async () => {
    if (!activeShop) return;
    const toImport = parsed.rows
      .filter((r) => r.status === 'new' || r.status === 'duplicate')
      .map((r) => r.product);

    if (toImport.length === 0) {
      pushToast('No valid product rows found to import.', 'error');
      return;
    }

    setImporting(true);
    setProgress({ done: 0, total: toImport.length });
    try {
      const res = await batchImportProducts({
        shopId: activeShop.id,
        items: toImport,
        existingCategories: categories,
        duplicateMode,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const parts: string[] = [];
      if (res.createdCount > 0) parts.push(`${res.createdCount} added`);
      if (res.updatedCount > 0) parts.push(`${res.updatedCount} updated`);
      if (res.skippedCount > 0) parts.push(`${res.skippedCount} skipped`);
      if (res.categoriesCreatedCount > 0) parts.push(`${res.categoriesCreatedCount} new categories`);
      pushToast(`Import complete: ${parts.join(', ')}.`, 'success');
      setRawText('');
      setFileName('');
      setProgress(null);
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Bulk import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleImportGrid = async () => {
    if (!activeShop) return;
    if (gridFilledRows.length === 0) {
      pushToast('Enter at least one product name first.', 'error');
      return;
    }

    const items: Array<ProductInput & { existingProductId?: string }> = gridFilledRows.map((r) => {
      const cat = r.categoryName.trim() || defaultCat;
      const sellingPaise = rupeesToPaise(r.sellingRs || r.mrpRs || '0');
      const mrpPaise = rupeesToPaise(r.mrpRs || r.sellingRs || '0');
      const barcodeClean = r.barcode.trim();
      const existing = barcodeClean
        ? products.find((p) => (p.barcode || '').trim().toLowerCase() === barcodeClean.toLowerCase())
        : undefined;

      return {
        name: r.name.trim(),
        categoryName: cat,
        barcode: barcodeClean,
        purchasePricePaise: rupeesToPaise(r.purchaseRs || '0'),
        sellingPricePaise: sellingPaise,
        mrpPaise: mrpPaise || sellingPaise,
        unit: r.unit,
        currentStock: Math.max(0, parseFloat(r.stock) || 0),
        minStock: 5,
        gstRate: Number(r.gstRate) || 0,
        imageUrl: getCategoryImage(cat),
        existingProductId: existing?.id,
      };
    });

    setImporting(true);
    setProgress({ done: 0, total: items.length });
    try {
      const res = await batchImportProducts({
        shopId: activeShop.id,
        items,
        existingCategories: categories,
        duplicateMode,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const parts: string[] = [];
      if (res.createdCount > 0) parts.push(`${res.createdCount} added`);
      if (res.updatedCount > 0) parts.push(`${res.updatedCount} updated`);
      if (res.skippedCount > 0) parts.push(`${res.skippedCount} skipped`);
      pushToast(`Saved: ${parts.join(', ')}.`, 'success');
      setGridRows(Array.from({ length: 5 }, () => makeGridRow(defaultCat, defaultGst)));
      setProgress(null);
      onClose();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save products.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const updateGridRow = (id: string, patch: Partial<GridRow>) => {
    setGridRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const addGridRows = (count: number) => {
    setGridRows((prev) => [
      ...prev,
      ...Array.from({ length: count }, () => makeGridRow(defaultCat, defaultGst)),
    ]);
  };

  const removeGridRow = (id: string) => {
    setGridRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#172033]">Bulk Add Products</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Import 100–500+ products at once using CSV, Excel paste, or the Quick Add grid
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="p-1.5 text-[#64748B] hover:text-[#172033] rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'csv', label: 'Upload CSV', icon: FileSpreadsheet },
                { id: 'paste', label: 'Paste Excel/Sheets', icon: ClipboardPaste },
                { id: 'grid', label: 'Quick Add Grid', icon: Table2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    tab === item.id
                      ? 'bg-white text-[#15803D] shadow-sm'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              downloadProductImportTemplate(activeShop?.name || 'smart_dukaan');
              pushToast('Template downloaded. Open in Excel or Google Sheets.', 'info');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#15803D] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download CSV Template
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* TAB 1: UPLOAD CSV */}
          {tab === 'csv' && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full border-2 border-dashed border-slate-300 hover:border-[#15803D] bg-slate-50/70 hover:bg-emerald-50/40 rounded-xl p-6 text-center transition-colors cursor-pointer"
              >
                <Upload className="w-7 h-7 text-[#15803D] mx-auto mb-2" />
                <div className="text-sm font-semibold text-[#172033]">
                  {fileName ? `Selected: ${fileName}` : 'Tap to choose your CSV file'}
                </div>
                <p className="text-xs text-[#64748B] mt-1">
                  Export your Excel / Google Sheets list as CSV, then upload it here. Supports 500+
                  items with automatic category creation.
                </p>
              </button>
            </div>
          )}

          {/* TAB 2: PASTE FROM EXCEL / SHEETS */}
          {tab === 'paste' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-[#172033]">
                Copy rows from Excel or Google Sheets and paste below
              </label>
              <textarea
                rows={5}
                value={rawText}
                onChange={(e) => {
                  setRawText(e.target.value);
                  setFileName('');
                }}
                placeholder={
                  'Paste rows with header (Name, Category, Brand, Barcode, SKU, PurchasePrice, SellingPrice, MRP, Unit, Stock, MinStock, GST%, HSN, ExpiryDate)\nor tab-separated rows directly from Excel / Google Sheets...'
                }
                className="w-full px-3.5 py-2.5 text-xs font-mono border border-slate-200 rounded-xl focus:outline-none focus:border-[#15803D]"
              />
            </div>
          )}

          {/* PREVIEW TABLE (FOR CSV & PASTE) */}
          {(tab === 'csv' || tab === 'paste') && parsed.rows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#15803D]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {counts.validNew} New
                  </span>
                  {counts.duplicates > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {counts.duplicates} Duplicate Barcode/SKU
                    </span>
                  )}
                  {counts.errors > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-red-600">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {counts.errors} Invalid (will be skipped)
                    </span>
                  )}
                </div>

                {counts.duplicates > 0 && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#172033]">
                    <span className="text-[#64748B]">Duplicates:</span>
                    <select
                      value={duplicateMode}
                      onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
                      className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md font-medium"
                    >
                      <option value="skip">Skip existing</option>
                      <option value="update">Update existing</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[#64748B]">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Product</th>
                        <th className="py-2 px-3">Category</th>
                        <th className="py-2 px-3">Barcode</th>
                        <th className="py-2 px-3 text-right">Sell</th>
                        <th className="py-2 px-3 text-right">Stock</th>
                        <th className="py-2 px-3 text-right">GST</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsed.rows.slice(0, 150).map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={row.status === 'error' ? 'bg-red-50/50' : ''}
                        >
                          <td className="py-2 px-3 font-mono text-[#64748B]">{row.rowNumber}</td>
                          <td className="py-2 px-3 font-medium text-[#172033] max-w-[180px] truncate">
                            {row.product.name || '—'}
                          </td>
                          <td className="py-2 px-3 text-[#64748B]">{row.product.categoryName}</td>
                          <td className="py-2 px-3 font-mono text-[#64748B]">
                            {row.product.barcode || '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {formatINR(row.product.sellingPricePaise)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            {row.product.currentStock} {row.product.unit}
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{row.product.gstRate}%</td>
                          <td className="py-2 px-3">
                            {row.status === 'new' && (
                              <span className="text-[#15803D] font-semibold">Ready</span>
                            )}
                            {row.status === 'duplicate' && (
                              <span className="text-amber-700 font-semibold" title={row.duplicateReason}>
                                {duplicateMode === 'update' ? 'Update' : 'Skip'}
                              </span>
                            )}
                            {row.status === 'error' && (
                              <span className="text-red-600 font-semibold">{row.error}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parsed.rows.length > 150 && (
                  <div className="px-3 py-2 text-[11px] text-[#64748B] bg-slate-50 border-t border-slate-200">
                    Showing first 150 rows of {parsed.rows.length}. All valid rows will be imported.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: QUICK ADD GRID */}
          {tab === 'grid' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                <span>
                  Type fast across rows or tap the scan icon to read product barcodes straight into
                  each row.
                </span>
                <label className="inline-flex items-center gap-2 text-[#172033]">
                  <span className="text-[#64748B]">If barcode exists:</span>
                  <select
                    value={duplicateMode}
                    onChange={(e) => setDuplicateMode(e.target.value as 'skip' | 'update')}
                    className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md font-medium"
                  >
                    <option value="skip">Skip existing</option>
                    <option value="update">Update existing</option>
                  </select>
                </label>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[780px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[#64748B]">
                    <tr>
                      <th className="py-2 px-2 w-8 text-center">#</th>
                      <th className="py-2 px-2">Product Name *</th>
                      <th className="py-2 px-2 w-28">Category</th>
                      <th className="py-2 px-2 w-36">Barcode</th>
                      <th className="py-2 px-2 w-20">Buy ₹</th>
                      <th className="py-2 px-2 w-20">Sell ₹ *</th>
                      <th className="py-2 px-2 w-20">MRP ₹</th>
                      <th className="py-2 px-2 w-24">Unit</th>
                      <th className="py-2 px-2 w-18">Stock</th>
                      <th className="py-2 px-2 w-18">GST</th>
                      <th className="py-2 px-2 w-9" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gridRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-1.5 px-2 text-center font-mono text-[#64748B]">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            maxLength={140}
                            value={row.name}
                            onChange={(e) => updateGridRow(row.id, { name: e.target.value })}
                            placeholder="Product name"
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:border-[#15803D]"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            maxLength={60}
                            list="bulk-grid-cats"
                            value={row.categoryName}
                            onChange={(e) =>
                              updateGridRow(row.id, { categoryName: e.target.value })
                            }
                            placeholder="General"
                            className="w-full px-2 py-1.5 border border-slate-200 rounded-md focus:outline-none focus:border-[#15803D]"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              maxLength={64}
                              value={row.barcode}
                              onChange={(e) => updateGridRow(row.id, { barcode: e.target.value })}
                              placeholder="Scan/type"
                              className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded-md focus:outline-none focus:border-[#15803D]"
                            />
                            <button
                              type="button"
                              onClick={() => setScanRowId(row.id)}
                              title="Scan barcode with camera"
                              className="p-1.5 text-[#15803D] bg-emerald-50 hover:bg-emerald-100 rounded-md shrink-0 cursor-pointer"
                            >
                              <ScanBarcode className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.purchaseRs}
                            onChange={(e) => updateGridRow(row.id, { purchaseRs: e.target.value })}
                            placeholder="0"
                            className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded-md"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.sellingRs}
                            onChange={(e) => updateGridRow(row.id, { sellingRs: e.target.value })}
                            placeholder="0"
                            className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded-md focus:outline-none focus:border-[#15803D]"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.mrpRs}
                            onChange={(e) => updateGridRow(row.id, { mrpRs: e.target.value })}
                            placeholder="0"
                            className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded-md"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={row.unit}
                            onChange={(e) =>
                              updateGridRow(row.id, { unit: e.target.value as ProductUnit })
                            }
                            className="w-full px-1.5 py-1.5 bg-white border border-slate-200 rounded-md"
                          >
                            {PRODUCT_UNITS.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={row.stock}
                            onChange={(e) => updateGridRow(row.id, { stock: e.target.value })}
                            className="w-full px-2 py-1.5 font-mono border border-slate-200 rounded-md"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={row.gstRate}
                            onChange={(e) =>
                              updateGridRow(row.id, { gstRate: Number(e.target.value) })
                            }
                            className="w-full px-1 py-1.5 bg-white border border-slate-200 rounded-md font-mono"
                          >
                            {GST_RATES.map((g) => (
                              <option key={g} value={g}>
                                {g}%
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <button
                            type="button"
                            onClick={() => removeGridRow(row.id)}
                            aria-label="Remove row"
                            className="p-1 text-[#64748B] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <datalist id="bulk-grid-cats">
                  {categories.map((c) => (
                    <option key={c.id} value={c.name} />
                  ))}
                </datalist>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addGridRows(5)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add 5 Rows
                </button>
                <button
                  type="button"
                  onClick={() => addGridRows(10)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add 10 Rows
                </button>
              </div>
            </div>
          )}

          {/* Upload progress bar */}
          {progress && (
            <div className="space-y-1.5 pt-2">
              <div className="flex justify-between text-xs font-medium text-[#172033]">
                <span>Saving products to your catalog...</span>
                <span className="font-mono">
                  {progress.done} / {progress.total}
                </span>
              </div>
              <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#15803D] transition-all"
                  style={{
                    width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
          >
            Cancel
          </button>
          {tab === 'grid' ? (
            <button
              type="button"
              disabled={importing || gridFilledRows.length === 0}
              onClick={handleImportGrid}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {importing
                ? 'Saving...'
                : `Save ${gridFilledRows.length} Product${gridFilledRows.length === 1 ? '' : 's'}`}
            </button>
          ) : (
            <button
              type="button"
              disabled={
                importing ||
                counts.validNew + (duplicateMode === 'update' ? counts.duplicates : 0) === 0
              }
              onClick={handleImportParsed}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer"
            >
              {importing
                ? 'Importing...'
                : `Import ${
                    counts.validNew + (duplicateMode === 'update' ? counts.duplicates : 0)
                  } Product${
                    counts.validNew + (duplicateMode === 'update' ? counts.duplicates : 0) === 1
                      ? ''
                      : 's'
                  }`}
            </button>
          )}
        </div>
      </div>

      {/* Camera scanner for Quick Add Grid rows */}
      <BarcodeScannerModal
        open={scanRowId !== null}
        title="Scan Product Barcode"
        onClose={() => setScanRowId(null)}
        onScan={(code) => {
          const targetRowId = scanRowId;
          setScanRowId(null);
          if (!targetRowId) return;
          updateGridRow(targetRowId, { barcode: code });
          pushToast(`Barcode captured: ${code} — looking up details...`, 'info');
          void lookupOpenFoodFactsByBarcode(code).then((hit) => {
            if (!hit) return;
            setGridRows((prev) =>
              prev.map((r) => {
                if (r.id !== targetRowId) return r;
                return {
                  ...r,
                  name: r.name.trim() ? r.name : hit.name,
                  categoryName:
                    r.categoryName && r.categoryName !== defaultCat
                      ? r.categoryName
                      : hit.categoryName,
                  unit: r.unit === 'PCS' ? hit.unit : r.unit,
                };
              })
            );
            pushToast(`Auto-filled "${hit.name}" from ${hit.source}!`, 'success');
          });
        }}
      />
    </div>
  );
}
