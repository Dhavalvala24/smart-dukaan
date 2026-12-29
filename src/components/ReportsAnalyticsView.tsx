import React, { useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  Ban,
  Download,
  FileText,
  Receipt,
  Search,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useStore } from '../context/StoreContext';
import { cancelInvoiceTransaction } from '../firebase/repository';
import type { DateRangePreset, Invoice } from '../types/models';
import {
  downloadCSV,
  formatINR,
  formatNumberIN,
  formatReadableDate,
  getDateBounds,
  paiseToRupees,
  toDateKey,
} from '../utils/money';

interface Props {
  onPreviewInvoice: (invoice: Invoice) => void;
}

export function ReportsAnalyticsView({ onPreviewInvoice }: Props) {
  const { activeShop, invoices, payments, expenses, customers, pushToast } = useStore();

  const [subTab, setSubTab] = useState<'history' | 'profit' | 'payments' | 'products'>('history');
  const [preset, setPreset] = useState<DateRangePreset>('last30');
  const [customStart, setCustomStart] = useState(toDateKey());
  const [customEnd, setCustomEnd] = useState(toDateKey());
  const [search, setSearch] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const bounds = useMemo(
    () => getDateBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const analytics = useMemo(() => {
    const allNonHeld = invoices.filter((i) => i.status !== 'held');
    const rangeAll = allNonHeld.filter(
      (i) => i.dateKey >= bounds.startKey && i.dateKey <= bounds.endKey
    );
    const valid = rangeAll.filter((i) => i.status !== 'cancelled');
    const rangePayments = payments.filter(
      (p) => p.dateKey >= bounds.startKey && p.dateKey <= bounds.endKey
    );
    const rangeExpenses = expenses.filter(
      (e) => e.dateKey >= bounds.startKey && e.dateKey <= bounds.endKey
    );

    const netSalesPaise = valid.reduce((a, i) => a + i.grandTotalPaise, 0);
    const taxablePaise = valid.reduce((a, i) => a + i.taxablePaise, 0);
    const cgstPaise = valid.reduce((a, i) => a + i.cgstPaise, 0);
    const sgstPaise = valid.reduce((a, i) => a + i.sgstPaise, 0);
    const igstPaise = valid.reduce((a, i) => a + i.igstPaise, 0);
    const totalGstPaise = valid.reduce((a, i) => a + i.totalGstPaise, 0);
    const estimatedCostPaise = valid.reduce((a, i) => a + i.estimatedCostPaise, 0);
    const grossProfitPaise = valid.reduce((a, i) => a + i.estimatedProfitPaise, 0);
    const totalExpensesPaise = rangeExpenses.reduce((a, e) => a + e.amountPaise, 0);
    const netOperatingProfitPaise = grossProfitPaise - totalExpensesPaise;

    const cashPaise = rangePayments
      .filter((p) => p.mode === 'cash')
      .reduce((a, p) => a + p.amountPaise, 0);
    const upiPaise = rangePayments
      .filter((p) => p.mode === 'upi')
      .reduce((a, p) => a + p.amountPaise, 0);
    const otherPaise = rangePayments
      .filter((p) => p.mode === 'other')
      .reduce((a, p) => a + p.amountPaise, 0);
    const creditPaise = valid.reduce((a, i) => a + i.creditPaise, 0);

    // Daily Profit vs Sales vs Expenses series
    const byDate = new Map<string, { sales: number; profit: number; expenses: number }>();
    for (const inv of valid) {
      const curr = byDate.get(inv.dateKey) || { sales: 0, profit: 0, expenses: 0 };
      curr.sales += paiseToRupees(inv.grandTotalPaise);
      curr.profit += paiseToRupees(inv.estimatedProfitPaise);
      byDate.set(inv.dateKey, curr);
    }
    for (const exp of rangeExpenses) {
      const curr = byDate.get(exp.dateKey) || { sales: 0, profit: 0, expenses: 0 };
      curr.expenses += paiseToRupees(exp.amountPaise);
      byDate.set(exp.dateKey, curr);
    }
    const profitChart = Array.from(byDate.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dateKey, d]) => ({
        date: dateKey.slice(5),
        Sales: Math.round(d.sales),
        Profit: Math.round(d.profit),
        Expenses: Math.round(d.expenses),
      }));

    // Product performance
    const prodMap = new Map<
      string,
      { name: string; category: string; qty: number; revenuePaise: number; profitPaise: number }
    >();
    for (const inv of valid) {
      for (const item of inv.items) {
        const curr = prodMap.get(item.productId) || {
          name: item.name,
          category: item.categoryName,
          qty: 0,
          revenuePaise: 0,
          profitPaise: 0,
        };
        curr.qty += item.quantity;
        curr.revenuePaise += item.lineTotalPaise;
        curr.profitPaise +=
          item.taxablePaise - Math.round(item.purchasePricePaise * item.quantity);
        prodMap.set(item.productId, curr);
      }
    }
    const productStats = Array.from(prodMap.values()).sort(
      (a, b) => b.revenuePaise - a.revenuePaise
    );

    const topCustomers = [...customers]
      .sort((a, b) => b.totalPurchasesPaise - a.totalPurchasesPaise)
      .slice(0, 10);

    return {
      rangeAll,
      valid,
      netSalesPaise,
      taxablePaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      totalGstPaise,
      estimatedCostPaise,
      grossProfitPaise,
      totalExpensesPaise,
      netOperatingProfitPaise,
      cashPaise,
      upiPaise,
      otherPaise,
      creditPaise,
      profitChart,
      productStats,
      topCustomers,
    };
  }, [invoices, payments, expenses, customers, bounds]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analytics.rangeAll.filter((inv) => {
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        inv.paymentMode.toLowerCase().includes(q)
      );
    });
  }, [analytics.rangeAll, search]);

  const handleCancelInvoice = async (inv: Invoice) => {
    if (!activeShop || inv.status === 'cancelled') return;
    setCancellingId(inv.id);
    try {
      await cancelInvoiceTransaction(activeShop.id, inv.id);
      pushToast(`Invoice ${inv.invoiceNumber} cancelled and stock restored.`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Cancellation failed.', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  const handleExportSalesCSV = () => {
    const headers = [
      'InvoiceNo',
      'Date',
      'Customer',
      'Status',
      'Mode',
      'Taxable',
      'CGST',
      'SGST',
      'IGST',
      'GrandTotal',
      'Paid',
      'BalanceDue',
      'EstProfit',
    ];
    const rows = analytics.rangeAll.map((i) => [
      i.invoiceNumber,
      i.dateKey,
      i.customerName,
      i.status,
      i.paymentMode,
      (i.taxablePaise / 100).toFixed(2),
      (i.cgstPaise / 100).toFixed(2),
      (i.sgstPaise / 100).toFixed(2),
      (i.igstPaise / 100).toFixed(2),
      (i.grandTotalPaise / 100).toFixed(2),
      (i.paidPaise / 100).toFixed(2),
      (i.balanceDuePaise / 100).toFixed(2),
      (i.estimatedProfitPaise / 100).toFixed(2),
    ]);
    downloadCSV(`sales_report_${bounds.startKey}_to_${bounds.endKey}.csv`, headers, rows);
    pushToast('Exported sales report CSV.', 'success');
  };

  const handleExportSummaryPDF = () => {
    const doc = new jsPDF();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text(`${activeShop?.name || 'Smart Dukaan'} — Business Report`, 14, 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Period: ${formatReadableDate(bounds.startKey)} to ${formatReadableDate(bounds.endKey)}`, 14, 25);

    const rows: Array<[string, string]> = [
      ['Total Valid Bills', String(analytics.valid.length)],
      ['Net Sales', `Rs. ${(analytics.netSalesPaise / 100).toFixed(2)}`],
      ['Taxable Value', `Rs. ${(analytics.taxablePaise / 100).toFixed(2)}`],
      ['Total GST (CGST + SGST + IGST)', `Rs. ${(analytics.totalGstPaise / 100).toFixed(2)}`],
      ['Estimated Gross Profit', `Rs. ${(analytics.grossProfitPaise / 100).toFixed(2)}`],
      ['Total Operating Expenses', `Rs. ${(analytics.totalExpensesPaise / 100).toFixed(2)}`],
      ['Net Operating Profit', `Rs. ${(analytics.netOperatingProfitPaise / 100).toFixed(2)}`],
      ['Cash Collected', `Rs. ${(analytics.cashPaise / 100).toFixed(2)}`],
      ['UPI Collected', `Rs. ${(analytics.upiPaise / 100).toFixed(2)}`],
      ['Credit Sales (Udhaar)', `Rs. ${(analytics.creditPaise / 100).toFixed(2)}`],
    ];

    let y = 38;
    rows.forEach(([k, v]) => {
      doc.setFont('helvetica', 'normal');
      doc.text(k, 14, y);
      doc.setFont('helvetica', 'bold');
      doc.text(v, 196, y, { align: 'right' });
      doc.setDrawColor(235, 238, 242);
      doc.line(14, y + 2.5, 196, y + 2.5);
      y += 9;
    });

    doc.save(`business_report_${bounds.startKey}_${bounds.endKey}.pdf`);
    pushToast('Downloaded business report PDF.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172033] tracking-tight">
            Sales History & Business Analytics
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {formatReadableDate(bounds.startKey)} – {formatReadableDate(bounds.endKey)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportSalesCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleExportSummaryPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            Export PDF Report
          </button>
        </div>
      </div>

      {/* Date Range + Sub-Tab Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {(
            [
              { id: 'history', label: 'Sales History' },
              { id: 'profit', label: 'Profit & P&L' },
              { id: 'payments', label: 'Payments & GST' },
              { id: 'products', label: 'Product & Customer' },
            ] as const
          ).map((tItem) => (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setSubTab(tItem.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                subTab === tItem.id
                  ? 'bg-white text-[#172033] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {tItem.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateRangePreset)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-medium"
          >
            <option value="today">Daily Report (Today)</option>
            <option value="yesterday">Yesterday</option>
            <option value="last7">Weekly Report (Last 7 Days)</option>
            <option value="last30">Last 30 Days</option>
            <option value="thisMonth">Monthly Report (This Month)</option>
            <option value="lastMonth">Last Month</option>
            <option value="thisYear">Yearly Report (This Year)</option>
            <option value="custom">Custom Date Range</option>
          </select>
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2 py-1 text-xs border border-slate-200 rounded-md font-mono"
              />
              <span className="text-xs text-[#64748B]">–</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2 py-1 text-xs border border-slate-200 rounded-md font-mono"
              />
            </div>
          )}
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Net Sales ({analytics.valid.length} bills)</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#172033] mt-1">
            {formatINR(analytics.netSalesPaise)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Estimated Gross Profit</div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#15803D] mt-1">
            {formatINR(analytics.grossProfitPaise)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Operating Expenses</div>
          <div className="text-xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {formatINR(analytics.totalExpensesPaise)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Net Operating Performance</div>
          <div
            className={`text-xl font-bold font-mono tabular-nums mt-1 ${
              analytics.netOperatingProfitPaise >= 0 ? 'text-[#15803D]' : 'text-red-600'
            }`}
          >
            {formatINR(analytics.netOperatingProfitPaise)}
          </div>
        </div>
      </div>

      {/* TAB 1: SALES HISTORY */}
      {subTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-100">
            <div className="relative max-w-sm">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice # or customer..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                  <th className="py-3 px-4 font-semibold">Invoice #</th>
                  <th className="py-3 px-3 font-semibold">Date</th>
                  <th className="py-3 px-3 font-semibold">Customer</th>
                  <th className="py-3 px-3 font-semibold">Mode · Status</th>
                  <th className="py-3 px-3 font-semibold text-right">Total</th>
                  <th className="py-3 px-3 font-semibold text-right">Balance Due</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#64748B]">
                      No invoices found for the selected period.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono font-bold text-[#172033]">
                        {inv.invoiceNumber}
                      </td>
                      <td className="py-3 px-3 font-mono text-[#64748B]">
                        {formatReadableDate(inv.dateKey)}
                      </td>
                      <td className="py-3 px-3 text-[#172033] font-medium">{inv.customerName}</td>
                      <td className="py-3 px-3">
                        <span className="uppercase font-medium text-[#64748B]">
                          {inv.paymentMode}
                        </span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span
                          className={`font-semibold uppercase ${
                            inv.status === 'paid'
                              ? 'text-[#15803D]'
                              : inv.status === 'cancelled'
                                ? 'text-red-600'
                                : 'text-amber-700'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-[#172033]">
                        {formatINR(inv.grandTotalPaise)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-amber-700">
                        {inv.balanceDuePaise > 0 ? formatINR(inv.balanceDuePaise) : '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onPreviewInvoice(inv)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#15803D] bg-[#15803D]/10 hover:bg-[#15803D]/15 rounded-md cursor-pointer"
                          >
                            <Receipt className="w-3 h-3" /> View / PDF
                          </button>
                          {inv.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={cancellingId === inv.id}
                              onClick={() => handleCancelInvoice(inv)}
                              title="Cancel invoice and restore stock"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                            >
                              <Ban className="w-3 h-3" /> Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PROFIT ANALYTICS */}
      {subTab === 'profit' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-[#172033]">Sales vs Profit vs Expenses</h2>
            <p className="text-xs text-[#64748B]">Daily operating comparison (INR)</p>
          </div>
          {analytics.profitChart.length === 0 ? (
            <p className="text-xs text-[#64748B] py-12 text-center">
              No sales or expense records found in this date range.
            </p>
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.profitChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip
                    formatter={(val: unknown) => `₹${Number(val).toLocaleString('en-IN')}`}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="Sales" fill="#15803D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Profit" fill="#22C55E" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#DC2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PAYMENTS & GST */}
      {subTab === 'payments' && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-[#172033]">Payment Mode Analytics</h2>
            <div className="divide-y divide-slate-100 text-sm">
              {[
                { label: 'Cash Collected', val: analytics.cashPaise },
                { label: 'UPI Collected', val: analytics.upiPaise },
                { label: 'Credit Sales (Udhaar)', val: analytics.creditPaise },
                { label: 'Other Collections', val: analytics.otherPaise },
              ].map((row) => (
                <div key={row.label} className="py-3 flex justify-between">
                  <span className="text-[#64748B]">{row.label}</span>
                  <span className="font-mono font-bold text-[#172033]">{formatINR(row.val)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-sm font-bold text-[#172033]">GST Tax Summary</h2>
            <div className="divide-y divide-slate-100 text-sm">
              {[
                { label: 'Taxable Sales Value', val: analytics.taxablePaise },
                { label: 'CGST Collected', val: analytics.cgstPaise },
                { label: 'SGST Collected', val: analytics.sgstPaise },
                { label: 'IGST Collected', val: analytics.igstPaise },
                { label: 'Total GST Output Tax', val: analytics.totalGstPaise, bold: true },
              ].map((row) => (
                <div key={row.label} className="py-3 flex justify-between">
                  <span className={row.bold ? 'font-bold text-[#172033]' : 'text-[#64748B]'}>
                    {row.label}
                  </span>
                  <span
                    className={`font-mono font-bold ${row.bold ? 'text-[#15803D]' : 'text-[#172033]'}`}
                  >
                    {formatINR(row.val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PRODUCT & CUSTOMER ANALYTICS */}
      {subTab === 'products' && (
        <div className="grid lg:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-[#172033] mb-4">Product Performance</h2>
            {analytics.productStats.length === 0 ? (
              <p className="text-xs text-[#64748B] py-8 text-center">No product sales in range.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {analytics.productStats.slice(0, 12).map((p) => (
                  <div key={p.name} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#172033] truncate">{p.name}</div>
                      <div className="text-[#64748B]">
                        {p.category} · {formatNumberIN(p.qty, 2)} sold
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="font-bold text-[#172033]">{formatINR(p.revenuePaise)}</div>
                      <div className="text-[#15803D]">Profit {formatINR(p.profitPaise)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-sm font-bold text-[#172033] mb-4">Top Customers</h2>
            {analytics.topCustomers.length === 0 ? (
              <p className="text-xs text-[#64748B] py-8 text-center">No customers registered yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {analytics.topCustomers.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#172033]">{c.name}</div>
                      <div className="text-[#64748B]">
                        {c.totalBills} bills {c.phone ? `· ${c.phone}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono shrink-0">
                      <div className="font-bold text-[#172033]">
                        {formatINR(c.totalPurchasesPaise)}
                      </div>
                      {c.outstandingPaise > 0 && (
                        <div className="text-amber-700">Due {formatINR(c.outstandingPaise)}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
