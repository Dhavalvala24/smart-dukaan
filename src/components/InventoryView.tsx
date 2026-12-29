import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, SlidersHorizontal, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { adjustProductStock } from '../firebase/repository';
import type { MovementType, Product } from '../types/models';
import { formatINR, formatReadableDate, toDateKey } from '../utils/money';

export function InventoryView() {
  const { activeShop, products, movements, pushToast } = useStore();

  const [tab, setTab] = useState<'all' | 'low' | 'out' | 'expiry' | 'history'>('all');
  const [modalProduct, setModalProduct] = useState<Product | null>(null);
  const [moveType, setMoveType] = useState<MovementType>('purchase');
  const [qtyInput, setQtyInput] = useState('');
  const [refInput, setRefInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => {
    const todayKey = toDateKey();
    const soonDate = new Date();
    soonDate.setDate(soonDate.getDate() + 30);
    const soonKey = toDateKey(soonDate);

    let costValuePaise = 0;
    let retailValuePaise = 0;
    const low: Product[] = [];
    const out: Product[] = [];
    const expiring: Product[] = [];

    for (const p of products) {
      costValuePaise += Math.round(p.purchasePricePaise * p.currentStock);
      retailValuePaise += Math.round(p.sellingPricePaise * p.currentStock);
      if (p.currentStock <= 0) out.push(p);
      else if (p.currentStock <= p.minStock) low.push(p);

      if (p.expiryDate && p.expiryDate <= soonKey && p.expiryDate >= todayKey) {
        expiring.push(p);
      } else if (p.expiryDate && p.expiryDate < todayKey) {
        expiring.push(p);
      }
    }

    return { costValuePaise, retailValuePaise, low, out, expiring };
  }, [products]);

  const displayedProducts = useMemo(() => {
    if (tab === 'low') return summary.low;
    if (tab === 'out') return summary.out;
    if (tab === 'expiry') return summary.expiring;
    return products;
  }, [tab, products, summary]);

  const openAdjustModal = (p: Product, defaultType: MovementType) => {
    setModalProduct(p);
    setMoveType(defaultType);
    setQtyInput('');
    setRefInput('');
    setNotesInput('');
  };

  const handleSubmitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !modalProduct) return;
    const raw = parseFloat(qtyInput);
    if (!Number.isFinite(raw) || raw <= 0) {
      pushToast('Enter a valid quantity greater than 0.', 'error');
      return;
    }

    let delta = raw;
    if (moveType === 'stock_out') {
      delta = -raw;
    } else if (moveType === 'adjustment') {
      // Exact target stock adjustment
      delta = raw - modalProduct.currentStock;
    }

    setSaving(true);
    try {
      await adjustProductStock(
        activeShop.id,
        modalProduct.id,
        moveType,
        delta,
        notesInput.trim() || `${moveType.replace('_', ' ')} entry`,
        refInput.trim()
      );
      pushToast(`Stock updated for ${modalProduct.name}`, 'success');
      setModalProduct(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Stock update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#172033] tracking-tight">Inventory Management</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Stock valuation, purchase entries, expiry alerts, and complete stock movement audit trail
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Stock Value (Cost)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#172033] mt-1">
            {formatINR(summary.costValuePaise)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            Retail value {formatINR(summary.retailValuePaise)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Low Stock Alerts</div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {summary.low.length}
          </div>
          <div className="text-xs text-[#64748B] mt-1">At or below minimum threshold</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Out of Stock</div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {summary.out.length}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Needs immediate restocking</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Expiry Alerts (30d)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#172033] mt-1">
            {summary.expiring.length}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Expired or expiring soon</div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'all', label: `All Stock (${products.length})` },
            { id: 'low', label: `Low Stock (${summary.low.length})` },
            { id: 'out', label: `Out of Stock (${summary.out.length})` },
            { id: 'expiry', label: `Expiry Alerts (${summary.expiring.length})` },
            { id: 'history', label: `Movement Audit Log (${movements.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
              tab === item.id
                ? 'bg-white text-[#172033] shadow-sm'
                : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Stock List vs Movement Audit Table */}
      {tab !== 'history' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                  <th className="py-3 px-4 font-semibold">Product</th>
                  <th className="py-3 px-3 font-semibold text-right">Current Stock</th>
                  <th className="py-3 px-3 font-semibold text-right">Min Stock</th>
                  <th className="py-3 px-3 font-semibold text-right">Stock Value</th>
                  <th className="py-3 px-3 font-semibold">Expiry</th>
                  <th className="py-3 px-4 font-semibold text-right">Stock Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#64748B]">
                      No items in this inventory category.
                    </td>
                  </tr>
                ) : (
                  displayedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="text-sm font-semibold text-[#172033]">{p.name}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {p.categoryName} {p.sku ? `· ${p.sku}` : ''}
                        </div>
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums ${
                          p.currentStock <= 0
                            ? 'text-red-600'
                            : p.currentStock <= p.minStock
                              ? 'text-amber-700'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                        {p.minStock} {p.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#172033]">
                        {formatINR(Math.round(p.purchasePricePaise * p.currentStock))}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#64748B]">
                        {p.expiryDate ? formatReadableDate(p.expiryDate) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'purchase')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#15803D] bg-[#15803D]/10 hover:bg-[#15803D]/15 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <ArrowDownLeft className="w-3 h-3" /> Stock In
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'stock_out')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <ArrowUpRight className="w-3 h-3" /> Out
                          </button>
                          <button
                            type="button"
                            onClick={() => openAdjustModal(p, 'adjustment')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
                          >
                            <SlidersHorizontal className="w-3 h-3" /> Adjust
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                  <th className="py-3 px-4 font-semibold">Date</th>
                  <th className="py-3 px-3 font-semibold">Product</th>
                  <th className="py-3 px-3 font-semibold">Movement Type</th>
                  <th className="py-3 px-3 font-semibold text-right">Change</th>
                  <th className="py-3 px-3 font-semibold text-right">Before → After</th>
                  <th className="py-3 px-4 font-semibold">Reference / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-[#64748B]">
                      No stock movements recorded yet.
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 px-4 font-mono text-[#64748B]">
                        {formatReadableDate(m.dateKey)}
                      </td>
                      <td className="py-3 px-3 font-semibold text-[#172033]">{m.productName}</td>
                      <td className="py-3 px-3 capitalize text-[#64748B]">
                        {m.type.replace('_', ' ')}
                      </td>
                      <td
                        className={`py-3 px-3 text-right font-mono font-bold tabular-nums ${
                          m.quantityDelta >= 0 ? 'text-[#15803D]' : 'text-red-600'
                        }`}
                      >
                        {m.quantityDelta >= 0 ? '+' : ''}
                        {m.quantityDelta} {m.unit}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                        {m.previousStock} → {m.newStock}
                      </td>
                      <td className="py-3 px-4 text-[#64748B]">
                        {[m.referenceId, m.notes].filter(Boolean).join(' · ') || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STOCK ADJUSTMENT / PURCHASE MODAL */}
      {modalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#172033]">Update Stock</h3>
                <p className="text-xs text-[#64748B]">
                  {modalProduct.name} · Current: {modalProduct.currentStock} {modalProduct.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalProduct(null)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitAdjustment} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Action Type
                </label>
                <select
                  value={moveType}
                  onChange={(e) => setMoveType(e.target.value as MovementType)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="purchase">Purchase Entry (+ Add Stock)</option>
                  <option value="stock_in">Stock In / Restock (+ Add Stock)</option>
                  <option value="return">Customer Return (+ Add Stock)</option>
                  <option value="stock_out">Stock Out / Damage (- Deduct Stock)</option>
                  <option value="adjustment">Exact Count Adjustment (Set New Total)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  {moveType === 'adjustment'
                    ? `New Exact Stock Count (${modalProduct.unit})`
                    : `Quantity (${modalProduct.unit})`}
                </label>
                <input
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(e.target.value)}
                  placeholder="e.g. 25"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Supplier Invoice / Reference #
                </label>
                <input
                  type="text"
                  maxLength={128}
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value)}
                  placeholder="e.g. PO-2026-089"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={240}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Supplier name, damaged goods reason, etc."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalProduct(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Record Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
