import React, { useMemo, useState } from 'react';
import {
  Edit2,
  IndianRupee,
  MessageCircle,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  collectUdhaarPayment,
  createCustomer,
  deleteCustomer,
  updateCustomer,
} from '../firebase/repository';
import type { Customer, Invoice } from '../types/models';
import { formatINR, formatReadableDate, rupeesToPaise } from '../utils/money';
import { buildWhatsAppUdhaarReminderUrl } from '../utils/pdfInvoice';

interface Props {
  initialAction?: string;
  onPreviewInvoice: (invoice: Invoice) => void;
}

export function CustomersView({ initialAction, onPreviewInvoice }: Props) {
  const { activeShop, customers, invoices, payments, pushToast } = useStore();

  const [search, setSearch] = useState('');
  const [onlyUdhaar, setOnlyUdhaar] = useState(false);

  // Add/Edit Modal
  const [showFormModal, setShowFormModal] = useState(initialAction === 'add');
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Ledger Detail Drawer
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  // Collect Payment Modal
  const [collectTarget, setCollectTarget] = useState<Customer | null>(null);
  const [collectRs, setCollectRs] = useState('');
  const [collectMode, setCollectMode] = useState<'cash' | 'upi' | 'other'>('cash');
  const [collectRef, setCollectRef] = useState('');
  const [collectNotes, setCollectNotes] = useState('');
  const [collectInvoiceId, setCollectInvoiceId] = useState('');
  const [collecting, setCollecting] = useState(false);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const totalUdhaarPaise = useMemo(
    () => customers.reduce((acc, c) => acc + c.outstandingPaise, 0),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (onlyUdhaar && c.outstandingPaise <= 0) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [customers, search, onlyUdhaar]);

  const customerInvoices = useMemo(() => {
    if (!selectedCustomer) return [];
    return invoices.filter(
      (i) => i.customerId === selectedCustomer.id && i.status !== 'held'
    );
  }, [invoices, selectedCustomer]);

  const customerPayments = useMemo(() => {
    if (!selectedCustomer) return [];
    return payments.filter((p) => p.customerId === selectedCustomer.id);
  }, [payments, selectedCustomer]);

  const openAdd = () => {
    setEditingCustomer(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setShowFormModal(true);
  };

  const openEdit = (c: Customer) => {
    setEditingCustomer(c);
    setName(c.name);
    setPhone(c.phone || '');
    setAddress(c.address || '');
    setNotes(c.notes || '');
    setShowFormModal(true);
  };

  const handleSaveCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        notes: notes.trim(),
      };
      if (editingCustomer) {
        await updateCustomer(activeShop.id, editingCustomer.id, payload);
        pushToast('Customer updated.', 'success');
      } else {
        await createCustomer(activeShop.id, payload);
        pushToast('Customer added.', 'success');
      }
      setShowFormModal(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustomer = async (c: Customer) => {
    if (!activeShop) return;
    if (c.outstandingPaise > 0) {
      pushToast('Settle outstanding Udhaar balance before deleting this customer.', 'error');
      return;
    }
    try {
      await deleteCustomer(activeShop.id, c.id);
      if (selectedCustomerId === c.id) setSelectedCustomerId(null);
      pushToast(`Removed ${c.name}`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const openCollectModal = (c: Customer) => {
    setCollectTarget(c);
    setCollectRs((c.outstandingPaise / 100).toFixed(2));
    setCollectMode('cash');
    setCollectRef('');
    setCollectNotes('');
    setCollectInvoiceId('');
  };

  const handleCollectUdhaar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !collectTarget) return;
    const paise = rupeesToPaise(collectRs);
    if (paise <= 0) {
      pushToast('Enter a valid amount to collect.', 'error');
      return;
    }
    setCollecting(true);
    try {
      await collectUdhaarPayment({
        shopId: activeShop.id,
        customerId: collectTarget.id,
        amountPaise: paise,
        mode: collectMode,
        reference: collectRef.trim(),
        notes: collectNotes.trim(),
        invoiceId: collectInvoiceId || undefined,
      });
      pushToast(`Collected ${formatINR(paise)} from ${collectTarget.name}`, 'success');
      setCollectTarget(null);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Collection failed.', 'error');
    } finally {
      setCollecting(false);
    }
  };

  const unpaidTargetInvoices = useMemo(() => {
    if (!collectTarget) return [];
    return invoices.filter(
      (i) =>
        i.customerId === collectTarget.id &&
        (i.status === 'unpaid' || i.status === 'partial')
    );
  }, [collectTarget, invoices]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172033] tracking-tight">
            Customers & Udhaar Ledger
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {customers.length} customers · Total Outstanding Udhaar:{' '}
            <span className="font-mono font-semibold text-amber-700">
              {formatINR(totalUdhaarPaise)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer by name, mobile, or address..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setOnlyUdhaar(false)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              !onlyUdhaar ? 'bg-white text-[#172033] shadow-sm' : 'text-[#64748B]'
            }`}
          >
            All ({customers.length})
          </button>
          <button
            type="button"
            onClick={() => setOnlyUdhaar(true)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
              onlyUdhaar ? 'bg-white text-amber-700 shadow-sm' : 'text-[#64748B]'
            }`}
          >
            Udhaar Due ({customers.filter((c) => c.outstandingPaise > 0).length})
          </button>
        </div>
      </div>

      {/* Customer Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                <th className="py-3 px-4 font-semibold">Customer</th>
                <th className="py-3 px-3 font-semibold">Phone</th>
                <th className="py-3 px-3 font-semibold text-right">Bills</th>
                <th className="py-3 px-3 font-semibold text-right">Total Purchases</th>
                <th className="py-3 px-3 font-semibold text-right">Outstanding Udhaar</th>
                <th className="py-3 px-4 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#64748B]">
                    No customers found. Walk-in customers can be billed directly, or add regular
                    customers here to track Udhaar.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerId(c.id)}
                        className="text-left cursor-pointer"
                      >
                        <div className="text-sm font-semibold text-[#172033] hover:text-[#15803D]">
                          {c.name}
                        </div>
                        {c.address && (
                          <div className="text-[11px] text-[#64748B] truncate max-w-[220px]">
                            {c.address}
                          </div>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#64748B]">{c.phone || '—'}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                      {c.totalBills}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#172033]">
                      {formatINR(c.totalPurchasesPaise)}
                    </td>
                    <td
                      className={`py-3 px-3 text-right font-mono tabular-nums font-bold ${
                        c.outstandingPaise > 0 ? 'text-amber-700' : 'text-[#15803D]'
                      }`}
                    >
                      {formatINR(c.outstandingPaise)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCustomerId(c.id)}
                          className="px-2.5 py-1 text-[11px] font-medium text-[#172033] bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          Ledger
                        </button>
                        {c.outstandingPaise > 0 && (
                          <button
                            type="button"
                            onClick={() => openCollectModal(c)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md cursor-pointer"
                          >
                            Collect
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          className="p-1 text-[#64748B] hover:text-[#15803D] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomer(c)}
                          className="p-1 text-[#64748B] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* CUSTOMER LEDGER DRAWER */}
      {selectedCustomer && activeShop && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-xl h-full flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#172033]">{selectedCustomer.name}</h3>
                <p className="text-xs text-[#64748B]">
                  {[selectedCustomer.phone, selectedCustomer.address].filter(Boolean).join(' · ') ||
                    'Customer Ledger'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                className="p-1.5 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 border-b border-slate-100 grid grid-cols-3 gap-3 bg-slate-50">
              <div>
                <div className="text-[11px] text-[#64748B]">Outstanding Udhaar</div>
                <div
                  className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    selectedCustomer.outstandingPaise > 0 ? 'text-amber-700' : 'text-[#15803D]'
                  }`}
                >
                  {formatINR(selectedCustomer.outstandingPaise)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Total Purchases</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#172033] mt-0.5">
                  {formatINR(selectedCustomer.totalPurchasesPaise)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#64748B]">Total Bills</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#172033] mt-0.5">
                  {selectedCustomer.totalBills}
                </div>
              </div>
            </div>

            {selectedCustomer.outstandingPaise > 0 && (
              <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openCollectModal(selectedCustomer)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  <IndianRupee className="w-3.5 h-3.5" />
                  Collect Udhaar Payment
                </button>
                <a
                  href={buildWhatsAppUdhaarReminderUrl(
                    activeShop,
                    selectedCustomer.name,
                    selectedCustomer.phone,
                    selectedCustomer.outstandingPaise
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#15803D] bg-[#15803D]/10 hover:bg-[#15803D]/15 rounded-lg whitespace-nowrap"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Reminder
                </a>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              <div>
                <h4 className="text-xs font-bold text-[#172033] mb-3">
                  Invoices ({customerInvoices.length})
                </h4>
                {customerInvoices.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No invoices recorded for this customer.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {customerInvoices.map((inv) => (
                      <button
                        key={inv.id}
                        type="button"
                        onClick={() => onPreviewInvoice(inv)}
                        className="w-full p-3 flex items-center justify-between text-left hover:bg-slate-50 cursor-pointer"
                      >
                        <div>
                          <div className="text-xs font-bold text-[#172033]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {formatReadableDate(inv.dateKey)} · {inv.status.toUpperCase()}
                          </div>
                        </div>
                        <div className="text-right font-mono">
                          <div className="text-xs font-bold text-[#172033]">
                            {formatINR(inv.grandTotalPaise)}
                          </div>
                          {inv.balanceDuePaise > 0 && (
                            <div className="text-[11px] text-amber-700">
                              Due {formatINR(inv.balanceDuePaise)}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h4 className="text-xs font-bold text-[#172033] mb-3">
                  Payment Ledger ({customerPayments.length})
                </h4>
                {customerPayments.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No payments recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {customerPayments.map((pay) => (
                      <div key={pay.id} className="p-3 flex items-center justify-between">
                        <div>
                          <div className="text-xs font-semibold text-[#172033] uppercase">
                            {pay.mode} {pay.invoiceNumber ? `· ${pay.invoiceNumber}` : ''}
                          </div>
                          <div className="text-[11px] text-[#64748B]">
                            {formatReadableDate(pay.dateKey)}
                            {pay.reference ? ` · Ref ${pay.reference}` : ''}
                          </div>
                        </div>
                        <div className="text-xs font-bold font-mono text-[#15803D]">
                          +{formatINR(pay.amountPaise)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT CUSTOMER MODAL */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">
                {editingCustomer ? 'Edit Customer' : 'Add Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCustomer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  maxLength={20}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Address</label>
                <input
                  type="text"
                  maxLength={300}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Monthly account, credit limit note, etc."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COLLECT UDHAAR MODAL */}
      {collectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#172033]">Collect Udhaar Payment</h3>
                <p className="text-xs text-[#64748B]">
                  {collectTarget.name} · Due: {formatINR(collectTarget.outstandingPaise)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCollectTarget(null)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCollectUdhaar} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Amount Received (₹) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max={collectTarget.outstandingPaise / 100}
                  step="0.01"
                  value={collectRs}
                  onChange={(e) => setCollectRs(e.target.value)}
                  className="w-full px-3 py-2 text-base font-mono font-bold border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Payment Mode
                </label>
                <select
                  value={collectMode}
                  onChange={(e) => setCollectMode(e.target.value as 'cash' | 'upi' | 'other')}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI (Manually Verified)</option>
                  <option value="other">Bank Transfer / Other</option>
                </select>
              </div>

              {unpaidTargetInvoices.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Apply Against Invoice (optional)
                  </label>
                  <select
                    value={collectInvoiceId}
                    onChange={(e) => setCollectInvoiceId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="">General Account Settlement</option>
                    {unpaidTargetInvoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} — Due {formatINR(inv.balanceDuePaise)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Reference / UTR
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={collectRef}
                  onChange={(e) => setCollectRef(e.target.value)}
                  placeholder="Optional transaction reference"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Notes</label>
                <input
                  type="text"
                  maxLength={240}
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCollectTarget(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={collecting}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                >
                  {collecting ? 'Recording...' : 'Confirm Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
