import React, { useMemo, useState } from 'react';
import { Download, Plus, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { createExpense, deleteExpense } from '../firebase/repository';
import { EXPENSE_CATEGORIES, type Expense } from '../types/models';
import { downloadCSV, formatINR, formatReadableDate, rupeesToPaise, toDateKey } from '../utils/money';

export function ExpensesView() {
  const { activeShop, expenses, invoices, pushToast } = useStore();

  const [categoryFilter, setCategoryFilter] = useState('All');
  const [showAddModal, setShowAddModal] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amountRs, setAmountRs] = useState('');
  const [dateKey, setDateKey] = useState(toDateKey());
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'bank' | 'other'>('cash');
  const [receiptRef, setReceiptRef] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    return expenses.filter((e) => categoryFilter === 'All' || e.category === categoryFilter);
  }, [expenses, categoryFilter]);

  const summary = useMemo(() => {
    const thisMonthPrefix = toDateKey().slice(0, 7);
    const totalExpensesPaise = expenses.reduce((a, e) => a + e.amountPaise, 0);
    const monthExpensesPaise = expenses
      .filter((e) => e.dateKey.startsWith(thisMonthPrefix))
      .reduce((a, e) => a + e.amountPaise, 0);
    const monthGrossProfitPaise = invoices
      .filter(
        (i) =>
          i.status !== 'cancelled' &&
          i.status !== 'held' &&
          i.dateKey.startsWith(thisMonthPrefix)
      )
      .reduce((a, i) => a + i.estimatedProfitPaise, 0);

    const byCat = new Map<string, number>();
    expenses.forEach((e) => byCat.set(e.category, (byCat.get(e.category) || 0) + e.amountPaise));
    const topCategory = Array.from(byCat.entries()).sort((a, b) => b[1] - a[1])[0];

    return {
      totalExpensesPaise,
      monthExpensesPaise,
      monthNetOperatingPaise: monthGrossProfitPaise - monthExpensesPaise,
      topCategory,
    };
  }, [expenses, invoices]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !name.trim()) return;
    const paise = rupeesToPaise(amountRs);
    if (paise <= 0) {
      pushToast('Enter a valid expense amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      await createExpense(activeShop.id, {
        name: name.trim(),
        category,
        amountPaise: paise,
        dateKey,
        paymentMethod,
        receiptRef: receiptRef.trim(),
        notes: notes.trim(),
      });
      setName('');
      setAmountRs('');
      setReceiptRef('');
      setNotes('');
      setShowAddModal(false);
      pushToast('Expense recorded.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save expense.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (exp: Expense) => {
    if (!activeShop) return;
    try {
      await deleteExpense(activeShop.id, exp);
      pushToast(`Removed expense "${exp.name}"`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleExport = () => {
    downloadCSV(
      'smart_dukaan_expenses.csv',
      ['Date', 'Name', 'Category', 'Method', 'Amount', 'ReceiptRef', 'Notes'],
      expenses.map((e) => [
        e.dateKey,
        e.name,
        e.category,
        e.paymentMethod,
        (e.amountPaise / 100).toFixed(2),
        e.receiptRef || '',
        e.notes || '',
      ])
    );
    pushToast('Exported expenses CSV.', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172033] tracking-tight">Expense Management</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Track rent, electricity, staff salaries, freight, and net operating profit
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Add Expense
          </button>
        </div>
      </div>

      {/* Summary Row */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">This Month Expenses</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-1">
            {formatINR(summary.monthExpensesPaise)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            All-time logged: {formatINR(summary.totalExpensesPaise)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">This Month Net Operating Profit</div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              summary.monthNetOperatingPaise >= 0 ? 'text-[#15803D]' : 'text-red-600'
            }`}
          >
            {formatINR(summary.monthNetOperatingPaise)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Gross Profit minus Monthly Expenses</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-[#64748B]">Top Expense Category</div>
          <div className="text-lg font-bold text-[#172033] mt-1 truncate">
            {summary.topCategory ? summary.topCategory[0] : 'No expenses yet'}
          </div>
          <div className="text-xs font-mono text-[#64748B] mt-1">
            {summary.topCategory ? formatINR(summary.topCategory[1]) : '₹0.00'}
          </div>
        </div>
      </div>

      {/* Filter + Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <span className="text-xs font-bold text-[#172033]">
            Expense History ({filtered.length})
          </span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
          >
            <option value="All">All Categories</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                <th className="py-3 px-4 font-semibold">Date</th>
                <th className="py-3 px-3 font-semibold">Expense Name</th>
                <th className="py-3 px-3 font-semibold">Category</th>
                <th className="py-3 px-3 font-semibold">Method</th>
                <th className="py-3 px-3 font-semibold">Notes / Receipt</th>
                <th className="py-3 px-3 font-semibold text-right">Amount</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#64748B]">
                    No expenses recorded yet. Click "Add Expense" to log your shop operating costs.
                  </td>
                </tr>
              ) : (
                filtered.map((exp) => (
                  <tr key={exp.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-[#64748B]">
                      {formatReadableDate(exp.dateKey)}
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#172033]">{exp.name}</td>
                    <td className="py-3 px-3 text-[#64748B]">{exp.category}</td>
                    <td className="py-3 px-3 uppercase font-medium text-[#64748B]">
                      {exp.paymentMethod}
                    </td>
                    <td className="py-3 px-3 text-[#64748B]">
                      {[exp.receiptRef, exp.notes].filter(Boolean).join(' · ') || '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold tabular-nums text-red-600">
                      {formatINR(exp.amountPaise)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(exp)}
                        className="p-1.5 text-[#64748B] hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD EXPENSE MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">Add Expense</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Expense Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Monthly Electricity Bill"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={amountRs}
                    onChange={(e) => setAmountRs(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Date</label>
                  <input
                    type="date"
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as 'cash' | 'upi' | 'bank' | 'other')
                    }
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="bank">Bank Transfer</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Receipt / Bill Reference
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={receiptRef}
                  onChange={(e) => setReceiptRef(e.target.value)}
                  placeholder="Optional receipt number"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
