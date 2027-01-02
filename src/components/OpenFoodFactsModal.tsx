import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  ScanBarcode,
  Search,
  X,
} from 'lucide-react';
import type { Product } from '../types/models';
import {
  getBarcodeLookupUrl,
  getQuickBarcodeSearchUrl,
  lookupOpenFoodFactsByBarcode,
  searchOpenFoodFacts,
  type OpenFoodFactsProduct,
} from '../utils/openFoodFacts';
import { BarcodeScannerModal } from './BarcodeScannerModal';

interface Props {
  open: boolean;
  existingProducts: Product[];
  onClose: () => void;
  onSelectProduct: (item: OpenFoodFactsProduct) => void;
  /** Called if the user scans a barcode that wasn't found in Open Food Facts so they can add it manually. */
  onManualBarcode?: (barcode: string) => void;
}

export function OpenFoodFactsModal({
  open,
  existingProducts,
  onClose,
  onSelectProduct,
  onManualBarcode,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OpenFoodFactsProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [showScanner, setShowScanner] = useState(false);

  const existingBarcodeSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of existingProducts) {
      if (p.barcode && p.barcode.trim()) {
        set.add(p.barcode.trim().toLowerCase());
      }
    }
    return set;
  }, [existingProducts]);

  if (!open) return null;

  const runSearch = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setLoading(true);
    setError('');
    setSearched(true);
    try {
      const items = await searchOpenFoodFacts(clean);
      setResults(items);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reach Open Food Facts. Check internet connection and try again.'
      );
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleBarcodeScanned = async (barcode: string) => {
    setShowScanner(false);
    setQuery(barcode);
    setLoading(true);
    setError('');
    setSearched(true);
    try {
      const hit = await lookupOpenFoodFactsByBarcode(barcode);
      if (hit) {
        setResults([hit]);
      } else {
        setResults([]);
        setError(
          `Barcode "${barcode}" was not found automatically across the 3 lookup sites. You can check QuickBarcodeSearch.com or BarcodeLookup.com directly below.`
        );
      }
    } catch {
      setResults([]);
      setError('Could not look up that barcode right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-[#15803D]">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#172033]">Find Product Online</h3>
              <p className="text-[11px] text-[#64748B]">
                Checks Open Food Facts, QuickBarcodeSearch.com &amp; BarcodeLookup.com in order
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#64748B] hover:text-[#172033] rounded-lg hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Scan Bar */}
        <div className="p-4 border-b border-slate-100 space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch(query);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type product name, brand, or barcode (e.g. Maggi, Amul Butter)..."
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {loading ? 'Searching...' : 'Search'}
            </button>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#15803D] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4" />
              Scan
            </button>
          </form>
        </div>

        {/* Results */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading && (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#64748B]">
              <Loader2 className="w-6 h-6 animate-spin text-[#15803D]" />
              <span className="text-xs font-medium">Checking Open Food Facts, QuickBarcodeSearch &amp; BarcodeLookup...</span>
            </div>
          )}

          {!loading && error && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2.5">
              <p>{error}</p>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={getQuickBarcodeSearchUrl(query)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#172033] bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  QuickBarcodeSearch.com
                </a>
                <a
                  href={getBarcodeLookupUrl(query)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-[#172033] bg-white border border-amber-300 hover:bg-amber-100 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  BarcodeLookup.com
                </a>
                {onManualBarcode && /^\d{4,}$/.test(query.trim()) && (
                  <button
                    type="button"
                    onClick={() => {
                      onManualBarcode(query.trim());
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Manually with Barcode {query.trim()}
                  </button>
                )}
              </div>
            </div>
          )}

          {!loading && !searched && !error && (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-[#172033]">
                Search millions of packaged products
              </p>
              <p className="text-xs text-[#64748B] max-w-sm mx-auto">
                Type a product name or tap <strong>Scan</strong> to read its barcode. We&apos;ll
                auto-fill its name, brand, category, unit, and photo — then you just enter your
                price and stock.
              </p>
            </div>
          )}

          {!loading && searched && !error && results.length === 0 && (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#172033]">No matching products found</p>
              <p className="text-xs text-[#64748B]">
                Try a shorter search term, check QuickBarcodeSearch.com or BarcodeLookup.com, or add the item manually.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <a
                  href={getQuickBarcodeSearchUrl(query)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  QuickBarcodeSearch.com
                </a>
                <a
                  href={getBarcodeLookupUrl(query)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  BarcodeLookup.com
                </a>
              </div>
            </div>
          )}

          {!loading && results.length > 0 && (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {results.map((item, idx) => {
                const alreadyAdded =
                  Boolean(item.barcode) && existingBarcodeSet.has(item.barcode.toLowerCase());
                return (
                  <div
                    key={`${item.barcode || item.name}_${idx}`}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-lg object-cover bg-slate-100 border border-slate-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#172033] truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-[#64748B] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          {item.brand && <span>{item.brand}</span>}
                          <span>{item.categoryName}</span>
                          <span>{item.unit}</span>
                          {item.barcode && <span className="font-mono">{item.barcode}</span>}
                          <span className="text-[#15803D]">{item.source}</span>
                        </div>
                      </div>
                    </div>

                    {alreadyAdded ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-lg shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        In Shop
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectProduct(item);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Camera scanner inside Open Food Facts search */}
      <BarcodeScannerModal
        open={showScanner}
        title="Scan Barcode to Look Up Product"
        onClose={() => setShowScanner(false)}
        onScan={(code) => {
          void handleBarcodeScanned(code);
        }}
      />
    </div>
  );
}
