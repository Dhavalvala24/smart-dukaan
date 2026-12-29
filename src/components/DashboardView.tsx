import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Boxes,
  PackagePlus,
  Receipt,
  ScanBarcode,
  UserPlus,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useStore } from '../context/StoreContext';
import type { AppRoute, DateRangePreset, Invoice } from '../types/models';
import { t } from '../utils/i18n';
import {
  formatINR,
  formatNumberIN,
  formatReadableDate,
  getDateBounds,
  paiseToRupees,
  toDateKey,
} from '../utils/money';

interface Props {
  onNavigate: (route: AppRoute, action?: string) => void;
  onPreviewInvoice: (invoice: Invoice) => void;
}

const DATE_PRESETS: Array<{ id: DateRangePreset; key: 'today' | 'yesterday' | 'last7' | 'last30' | 'thisMonth' | 'lastMonth' | 'thisYear' | 'custom' }> = [
  { id: 'today', key: 'today' },
  { id: 'yesterday', key: 'yesterday' },
  { id: 'last7', key: 'last7' },
  { id: 'last30', key: 'last30' },
  { id: 'thisMonth', key: 'thisMonth' },
  { id: 'lastMonth', key: 'lastMonth' },
  { id: 'thisYear', key: 'thisYear' },
  { id: 'custom', key: 'custom' },
];

export function DashboardView({ onNavigate, onPreviewInvoice }: Props) {
  const {
    activeShop,
    language,
    products,
    customers,
    invoices,
    payments,
    movements,
    expenses,
  } = useStore();

  const [preset, setPreset] = useState<DateRangePreset>('today');
  const [customStart, setCustomStart] = useState(toDateKey());
  const [customEnd, setCustomEnd] = useState(toDateKey());
  const [activityTab, setActivityTab] = useState<'invoices' | 'payments' | 'movements' | 'lowStock'>(
    'invoices'
  );

  const bounds = useMemo(
    () => getDateBounds(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 12) return t(language, 'goodMorning');
    if (h < 17) return t(language, 'goodAfternoon');
    return t(language, 'goodEvening');
  }, [language]);

  const metrics = useMemo(() => {
    const validInvoices = invoices.filter(
      (i) => i.status !== 'cancelled' && i.status !== 'held'
    );

    const inRange = validInvoices.filter(
      (i) => i.dateKey >= bounds.startKey && i.dateKey <= bounds.endKey
    );
    const prevRange = validInvoices.filter(
      (i) => i.dateKey >= bounds.prevStartKey && i.dateKey <= bounds.prevEndKey
    );

    const rangePayments = payments.filter(
      (p) => p.dateKey >= bounds.startKey && p.dateKey <= bounds.endKey
    );
    const rangeExpenses = expenses.filter(
      (e) => e.dateKey >= bounds.startKey && e.dateKey <= bounds.endKey
    );

    const grossSalesPaise = inRange.reduce((acc, i) => acc + i.subtotalPaise, 0);
    const netSalesPaise = inRange.reduce((acc, i) => acc + i.grandTotalPaise, 0);
    const prevNetSalesPaise = prevRange.reduce((acc, i) => acc + i.grandTotalPaise, 0);
    const discountsPaise = inRange.reduce(
      (acc, i) => acc + i.itemDiscountPaise + i.overallDiscountPaise,
      0
    );
    const estimatedProfitPaise = inRange.reduce((acc, i) => acc + i.estimatedProfitPaise, 0);
    const totalBills = inRange.length;
    const totalItemsSold = inRange.reduce((acc, i) => acc + i.itemCount, 0);
    const avgBillPaise = totalBills > 0 ? Math.round(netSalesPaise / totalBills) : 0;

    // Real collections from separate payment ledger + credit sales from invoices
    const cashCollectedPaise = rangePayments
      .filter((p) => p.mode === 'cash')
      .reduce((acc, p) => acc + p.amountPaise, 0);
    const upiCollectedPaise = rangePayments
      .filter((p) => p.mode === 'upi')
      .reduce((acc, p) => acc + p.amountPaise, 0);
    const otherCollectedPaise = rangePayments
      .filter((p) => p.mode === 'other')
      .reduce((acc, p) => acc + p.amountPaise, 0);
    const creditSalesPaise = inRange.reduce((acc, i) => acc + i.creditPaise, 0);
    const pendingRangePaise = inRange.reduce((acc, i) => acc + i.balanceDuePaise, 0);
    const rangeExpensesPaise = rangeExpenses.reduce((acc, e) => acc + e.amountPaise, 0);

    const pctChange =
      prevNetSalesPaise > 0
        ? ((netSalesPaise - prevNetSalesPaise) / prevNetSalesPaise) * 100
        : netSalesPaise > 0
          ? 100
          : 0;

    // Store-wide current snapshot metrics
    const totalOutstandingUdhaarPaise = customers.reduce((acc, c) => acc + c.outstandingPaise, 0);
    const lowStockProducts = products.filter(
      (p) => p.currentStock > 0 && p.currentStock <= p.minStock
    );
    const outOfStockProducts = products.filter((p) => p.currentStock <= 0);

    // Trend chart (Hourly if single day, Daily otherwise)
    const isSingleDay = bounds.startKey === bounds.endKey;
    const trendData: Array<{ label: string; sales: number; profit: number }> = [];

    if (isSingleDay) {
      const hourBuckets = new Map<number, { sales: number; profit: number }>();
      for (let h = 8; h <= 22; h++) hourBuckets.set(h, { sales: 0, profit: 0 });
      for (const inv of inRange) {
        const prev = hourBuckets.get(inv.hour) || { sales: 0, profit: 0 };
        prev.sales += paiseToRupees(inv.grandTotalPaise);
        prev.profit += paiseToRupees(inv.estimatedProfitPaise);
        hourBuckets.set(inv.hour, prev);
      }
      Array.from(hourBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .forEach(([h, val]) => {
          const suffix = h >= 12 ? 'PM' : 'AM';
          const hr12 = h % 12 || 12;
          trendData.push({
            label: `${hr12}${suffix}`,
            sales: Math.round(val.sales),
            profit: Math.round(val.profit),
          });
        });
    } else {
      const dayBuckets = new Map<string, { sales: number; profit: number }>();
      for (const inv of inRange) {
        const prev = dayBuckets.get(inv.dateKey) || { sales: 0, profit: 0 };
        prev.sales += paiseToRupees(inv.grandTotalPaise);
        prev.profit += paiseToRupees(inv.estimatedProfitPaise);
        dayBuckets.set(inv.dateKey, prev);
      }
      Array.from(dayBuckets.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .forEach(([dk, val]) => {
          trendData.push({
            label: dk.slice(5),
            sales: Math.round(val.sales),
            profit: Math.round(val.profit),
          });
        });
    }

    // Top products & Category sales
    const prodMap = new Map<string, { name: string; qty: number; revenuePaise: number }>();
    const catMap = new Map<string, number>();
    for (const inv of inRange) {
      for (const item of inv.items) {
        const curr = prodMap.get(item.productId) || {
          name: item.name,
          qty: 0,
          revenuePaise: 0,
        };
        curr.qty += item.quantity;
        curr.revenuePaise += item.lineTotalPaise;
        prodMap.set(item.productId, curr);

        const cKey = item.categoryName || 'Other';
        catMap.set(cKey, (catMap.get(cKey) || 0) + item.lineTotalPaise);
      }
    }

    const topProducts = Array.from(prodMap.values())
      .sort((a, b) => b.revenuePaise - a.revenuePaise)
      .slice(0, 5);

    const categorySales = Array.from(catMap.entries())
      .map(([name, revenuePaise]) => ({
        name,
        revenue: Math.round(paiseToRupees(revenuePaise)),
        revenuePaise,
      }))
      .sort((a, b) => b.revenuePaise - a.revenuePaise)
      .slice(0, 6);

    const paymentSplit = [
      { name: 'Cash', amount: Math.round(paiseToRupees(cashCollectedPaise)), paise: cashCollectedPaise, color: '#15803D' },
      { name: 'UPI', amount: Math.round(paiseToRupees(upiCollectedPaise)), paise: upiCollectedPaise, color: '#22C55E' },
      { name: 'Credit', amount: Math.round(paiseToRupees(creditSalesPaise)), paise: creditSalesPaise, color: '#D97706' },
      { name: 'Other', amount: Math.round(paiseToRupees(otherCollectedPaise)), paise: otherCollectedPaise, color: '#64748B' },
    ];

    return {
      grossSalesPaise,
      netSalesPaise,
      discountsPaise,
      estimatedProfitPaise,
      totalBills,
      totalItemsSold,
      avgBillPaise,
      cashCollectedPaise,
      upiCollectedPaise,
      creditSalesPaise,
      otherCollectedPaise,
      pendingRangePaise,
      rangeExpensesPaise,
      pctChange,
      totalOutstandingUdhaarPaise,
      lowStockProducts,
      outOfStockProducts,
      trendData,
      isSingleDay,
      topProducts,
      categorySales,
      paymentSplit,
      recentInvoices: validInvoices.slice(0, 8),
    };
  }, [invoices, payments, expenses, customers, products, bounds]);

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header Greeting + Date Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#64748B]">
            {greeting} · {todayFormatted}
          </p>
          <h1 className="text-2xl font-bold text-[#172033] tracking-tight mt-0.5">
            {activeShop?.name || 'Smart Dukaan'}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
            {DATE_PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  preset === item.id
                    ? 'bg-white text-[#172033] shadow-sm'
                    : 'text-[#64748B] hover:text-[#172033]'
                }`}
              >
                {t(language, item.key)}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
              />
              <span className="text-xs text-[#64748B]">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
              />
            </div>
          )}
        </div>
      </div>

      {/* Primary Hero Sales Summary + Collection Breakdown */}
      <div className="grid lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 bg-[#15803D] text-white rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-emerald-100 text-xs font-medium">
              <span>{t(language, 'salesSummary')}</span>
              <span className="font-mono">
                {bounds.startKey === bounds.endKey
                  ? formatReadableDate(bounds.startKey)
                  : `${formatReadableDate(bounds.startKey)} – ${formatReadableDate(bounds.endKey)}`}
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-3 flex-wrap">
              <div className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight">
                {formatINR(metrics.netSalesPaise)}
              </div>
              <div className="inline-flex items-center gap-1 text-xs font-medium text-emerald-100">
                {metrics.pctChange >= 0 ? (
                  <ArrowUpRight className="w-4 h-4 text-[#86EFAC]" />
                ) : (
                  <ArrowDownRight className="w-4 h-4 text-amber-300" />
                )}
                <span className="font-mono tabular-nums">
                  {metrics.pctChange >= 0 ? '+' : ''}
                  {metrics.pctChange.toFixed(1)}% vs prev period
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-3 gap-4">
            <div>
              <div className="text-xs text-emerald-100">{t(language, 'bills')}</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {formatNumberIN(metrics.totalBills, 0)}
              </div>
            </div>
            <div>
              <div className="text-xs text-emerald-100">{t(language, 'itemsSold')}</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {formatNumberIN(metrics.totalItemsSold, 2)}
              </div>
            </div>
            <div>
              <div className="text-xs text-emerald-100">{t(language, 'avgBillValue')}</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                {formatINR(metrics.avgBillPaise, false)}
              </div>
            </div>
          </div>
        </div>

        {/* 4 Collection Cards */}
        <div className="lg:col-span-7 grid grid-cols-2 gap-4">
          {[
            {
              label: t(language, 'cashCollection'),
              value: formatINR(metrics.cashCollectedPaise),
              sub: 'Confirmed cash received',
              tone: 'text-[#15803D]',
            },
            {
              label: t(language, 'upiCollection'),
              value: formatINR(metrics.upiCollectedPaise),
              sub: 'Confirmed UPI QR receipts',
              tone: 'text-[#16A34A]',
            },
            {
              label: t(language, 'creditSales'),
              value: formatINR(metrics.creditSalesPaise),
              sub: 'Added to customer Udhaar',
              tone: 'text-amber-700',
            },
            {
              label: t(language, 'otherCollection'),
              value: formatINR(metrics.otherCollectedPaise),
              sub: 'Card / bank / other modes',
              tone: 'text-[#172033]',
            },
          ].map((card) => (
            <div
              key={card.label}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between"
            >
              <div className="text-xs font-medium text-[#64748B]">{card.label}</div>
              <div className={`text-2xl font-bold font-mono tabular-nums mt-2 ${card.tone}`}>
                {card.value}
              </div>
              <div className="text-xs text-[#64748B] mt-1">{card.sub}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Quick Actions Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            {
              label: t(language, 'newBill'),
              icon: Receipt,
              primary: true,
              onClick: () => onNavigate('billing'),
            },
            {
              label: t(language, 'addProduct'),
              icon: PackagePlus,
              onClick: () => onNavigate('products', 'add'),
            },
            {
              label: t(language, 'addCustomer'),
              icon: UserPlus,
              onClick: () => onNavigate('customers', 'add'),
            },
            {
              label: t(language, 'scanBarcode'),
              icon: ScanBarcode,
              onClick: () => onNavigate('billing', 'scan'),
            },
            {
              label: t(language, 'viewInventory'),
              icon: Boxes,
              onClick: () => onNavigate('inventory'),
            },
            {
              label: t(language, 'viewReports'),
              icon: BarChart3,
              onClick: () => onNavigate('reports'),
            },
          ].map((action) => {
            const Icon = action.icon;
            return (
              <button
                key={action.label}
                type="button"
                onClick={action.onClick}
                className={`flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  action.primary
                    ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                    : 'bg-slate-50 text-[#172033] hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{action.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Business Statistics Strip (10 real metrics in clean hairline grid) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#172033]">Business Statistics</h2>
          <span className="text-xs text-[#64748B]">
            Live calculations from recorded invoices, stock & ledger
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 divide-x divide-slate-100">
          {[
            { label: t(language, 'grossSales'), val: formatINR(metrics.grossSalesPaise) },
            { label: t(language, 'netSales'), val: formatINR(metrics.netSalesPaise) },
            {
              label: t(language, 'estProfit'),
              val: formatINR(metrics.estimatedProfitPaise),
              accent: metrics.estimatedProfitPaise >= 0 ? 'text-[#15803D]' : 'text-red-600',
            },
            { label: t(language, 'totalDiscounts'), val: formatINR(metrics.discountsPaise) },
            {
              label: t(language, 'outstandingUdhaar'),
              val: formatINR(metrics.totalOutstandingUdhaarPaise),
              accent: metrics.totalOutstandingUdhaarPaise > 0 ? 'text-amber-700' : 'text-[#172033]',
            },
            { label: 'Pending (Period)', val: formatINR(metrics.pendingRangePaise) },
            { label: 'Expenses (Period)', val: formatINR(metrics.rangeExpensesPaise) },
            { label: t(language, 'totalCustomers'), val: formatNumberIN(customers.length, 0) },
            { label: t(language, 'totalProducts'), val: formatNumberIN(products.length, 0) },
            {
              label: `${t(language, 'lowStock')} / ${t(language, 'outOfStock')}`,
              val: `${metrics.lowStockProducts.length} / ${metrics.outOfStockProducts.length}`,
              accent:
                metrics.outOfStockProducts.length > 0
                  ? 'text-red-600'
                  : metrics.lowStockProducts.length > 0
                    ? 'text-amber-700'
                    : 'text-[#15803D]',
            },
          ].map((stat) => (
            <div key={stat.label} className="p-4 border-t border-slate-100 first:border-t-0">
              <div className="text-xs text-[#64748B] truncate">{stat.label}</div>
              <div
                className={`text-base font-bold font-mono tabular-nums mt-1 ${
                  stat.accent || 'text-[#172033]'
                }`}
              >
                {stat.val}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Analytics Charts Row */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-[#172033]">
                {metrics.isSingleDay ? 'Hourly Sales Trend' : 'Daily Sales Trend'}
              </h2>
              <p className="text-xs text-[#64748B]">Net sales and estimated profit (INR)</p>
            </div>
          </div>
          {metrics.trendData.every((d) => d.sales === 0) ? (
            <div className="h-60 flex flex-col items-center justify-center text-center border border-dashed border-slate-200 rounded-lg p-6">
              <p className="text-sm font-medium text-[#172033]">No sales recorded in this period</p>
              <p className="text-xs text-[#64748B] mt-1 mb-4">
                Create your first POS bill to see live sales and profit trends.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('billing')}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Create New Bill
              </button>
            </div>
          ) : (
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.trendData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#15803D" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#15803D" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(val: unknown) => [`₹${Number(val).toLocaleString('en-IN')}`, '']}
                    contentStyle={{
                      borderRadius: 8,
                      borderColor: '#E2E8F0',
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="sales"
                    name="Sales"
                    stroke="#15803D"
                    strokeWidth={2}
                    fill="url(#salesFill)"
                  />
                  <Area
                    type="monotone"
                    dataKey="profit"
                    name="Est. Profit"
                    stroke="#22C55E"
                    strokeWidth={1.75}
                    fill="transparent"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#172033]">Cash vs UPI vs Credit</h2>
            <p className="text-xs text-[#64748B] mb-4">Collection & credit mix for selected dates</p>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.paymentSplit} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(val: unknown) => [`₹${Number(val).toLocaleString('en-IN')}`, 'Amount']}
                  contentStyle={{ borderRadius: 8, borderColor: '#E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                  {metrics.paymentSplit.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-[#64748B]">
            <span>Top Category</span>
            <span className="font-semibold text-[#172033]">
              {metrics.categorySales[0]
                ? `${metrics.categorySales[0].name} · ${formatINR(metrics.categorySales[0].revenuePaise)}`
                : 'No sales yet'}
            </span>
          </div>
        </div>
      </div>

      {/* Top Selling Products + Recent Activity */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-[#172033]">Top-Selling Products</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#15803D] hover:underline cursor-pointer"
            >
              Full Analytics
            </button>
          </div>
          {metrics.topProducts.length === 0 ? (
            <p className="text-xs text-[#64748B] py-8 text-center">
              Top-selling items will appear here once invoices are billed in this range.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {metrics.topProducts.map((p, idx) => (
                <div key={p.name} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#172033] truncate">
                      {idx + 1}. {p.name}
                    </div>
                    <div className="text-xs text-[#64748B] font-mono tabular-nums">
                      {formatNumberIN(p.qty, 2)} units sold
                    </div>
                  </div>
                  <div className="text-sm font-bold font-mono tabular-nums text-[#15803D] shrink-0">
                    {formatINR(p.revenuePaise)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-sm font-bold text-[#172033]">Recent Store Activity</h2>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'invoices', label: 'Invoices' },
                  { id: 'payments', label: 'Payments' },
                  { id: 'movements', label: 'Stock Log' },
                  {
                    id: 'lowStock',
                    label: `Low Stock (${metrics.lowStockProducts.length + metrics.outOfStockProducts.length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivityTab(tab.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    activityTab === tab.id
                      ? 'bg-white text-[#172033] shadow-sm'
                      : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {activityTab === 'invoices' && (
            <div className="divide-y divide-slate-100">
              {metrics.recentInvoices.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">No invoices created yet.</p>
              ) : (
                metrics.recentInvoices.map((inv) => (
                  <button
                    key={inv.id}
                    type="button"
                    onClick={() => onPreviewInvoice(inv)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#172033] truncate">
                        {inv.invoiceNumber} · {inv.customerName}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {formatReadableDate(inv.dateKey)} · {inv.paymentMode.toUpperCase()} ·{' '}
                        {inv.status}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-[#172033]">
                        {formatINR(inv.grandTotalPaise)}
                      </div>
                      {inv.balanceDuePaise > 0 && (
                        <div className="text-xs font-mono text-amber-700">
                          Due {formatINR(inv.balanceDuePaise)}
                        </div>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}

          {activityTab === 'payments' && (
            <div className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">No payments recorded yet.</p>
              ) : (
                payments.slice(0, 7).map((pay) => (
                  <div key={pay.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#172033] truncate">
                        {pay.customerName}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {formatReadableDate(pay.dateKey)} · {pay.mode.toUpperCase()}
                        {pay.reference ? ` · Ref ${pay.reference}` : ''}
                      </div>
                    </div>
                    <div className="text-sm font-bold font-mono tabular-nums text-[#15803D] shrink-0">
                      +{formatINR(pay.amountPaise)}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activityTab === 'movements' && (
            <div className="divide-y divide-slate-100">
              {movements.length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">No stock movements yet.</p>
              ) : (
                movements.slice(0, 7).map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#172033] truncate">
                        {m.productName}
                      </div>
                      <div className="text-xs text-[#64748B]">
                        {m.type.replace('_', ' ')} · {formatReadableDate(m.dateKey)}
                        {m.referenceId ? ` · ${m.referenceId}` : ''}
                      </div>
                    </div>
                    <div
                      className={`text-sm font-bold font-mono tabular-nums shrink-0 ${
                        m.quantityDelta >= 0 ? 'text-[#15803D]' : 'text-red-600'
                      }`}
                    >
                      {m.quantityDelta >= 0 ? '+' : ''}
                      {m.quantityDelta} {m.unit}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activityTab === 'lowStock' && (
            <div className="divide-y divide-slate-100">
              {[...metrics.outOfStockProducts, ...metrics.lowStockProducts].length === 0 ? (
                <p className="text-xs text-[#64748B] py-8 text-center">
                  All products are stocked above minimum thresholds.
                </p>
              ) : (
                [...metrics.outOfStockProducts, ...metrics.lowStockProducts]
                  .slice(0, 7)
                  .map((p) => (
                    <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#172033] truncate">{p.name}</div>
                        <div className="text-xs text-[#64748B]">
                          {p.categoryName} · Min stock: {p.minStock} {p.unit}
                        </div>
                      </div>
                      <div
                        className={`text-xs font-bold font-mono tabular-nums shrink-0 ${
                          p.currentStock <= 0 ? 'text-red-600' : 'text-amber-700'
                        }`}
                      >
                        {p.currentStock <= 0
                          ? 'OUT OF STOCK'
                          : `${p.currentStock} ${p.unit} left`}
                      </div>
                    </div>
                  ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
