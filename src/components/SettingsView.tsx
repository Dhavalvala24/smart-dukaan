import React, { useEffect, useState } from 'react';
import { Check, Download, Globe, Shield, Store } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { updateShopSettings } from '../firebase/repository';
import { GST_RATES, type AppLanguage } from '../types/models';
import { downloadJSON, toDateKey } from '../utils/money';

export function SettingsView() {
  const {
    activeShop,
    language,
    setLanguage,
    products,
    categories,
    customers,
    invoices,
    payments,
    expenses,
    movements,
    pushToast,
  } = useStore();

  const [name, setName] = useState(activeShop?.name || '');
  const [ownerName, setOwnerName] = useState(activeShop?.ownerName || '');
  const [storeType, setStoreType] = useState(activeShop?.storeType || 'Kirana & General Store');
  const [phone, setPhone] = useState(activeShop?.phone || '');
  const [address, setAddress] = useState(activeShop?.address || '');
  const [city, setCity] = useState(activeShop?.city || '');
  const [stateName, setStateName] = useState(activeShop?.state || '');
  const [pincode, setPincode] = useState(activeShop?.pincode || '');
  const [gstEnabled, setGstEnabled] = useState(Boolean(activeShop?.gstEnabled));
  const [gstin, setGstin] = useState(activeShop?.gstin || '');
  const [defaultGstRate, setDefaultGstRate] = useState<number>(activeShop?.defaultGstRate ?? 5);
  const [upiId, setUpiId] = useState(activeShop?.upiId || '');
  const [upiMerchantName, setUpiMerchantName] = useState(activeShop?.upiMerchantName || '');
  const [invoicePrefix, setInvoicePrefix] = useState(activeShop?.invoicePrefix || 'SD');
  const [receiptFooter, setReceiptFooter] = useState(activeShop?.receiptFooter || '');
  const [whatsappTemplate, setWhatsappTemplate] = useState(activeShop?.whatsappTemplate || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!activeShop) return;
    setName(activeShop.name);
    setOwnerName(activeShop.ownerName);
    setStoreType(activeShop.storeType || 'Kirana & General Store');
    setPhone(activeShop.phone || '');
    setAddress(activeShop.address || '');
    setCity(activeShop.city || '');
    setStateName(activeShop.state || '');
    setPincode(activeShop.pincode || '');
    setGstEnabled(Boolean(activeShop.gstEnabled));
    setGstin(activeShop.gstin || '');
    setDefaultGstRate(activeShop.defaultGstRate ?? 5);
    setUpiId(activeShop.upiId || '');
    setUpiMerchantName(activeShop.upiMerchantName || '');
    setInvoicePrefix(activeShop.invoicePrefix || 'SD');
    setReceiptFooter(activeShop.receiptFooter || '');
    setWhatsappTemplate(activeShop.whatsappTemplate || '');
  }, [activeShop]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    setSaving(true);
    try {
      await updateShopSettings(activeShop.id, {
        name,
        ownerName,
        storeType,
        phone,
        address,
        city,
        state: stateName,
        pincode,
        gstEnabled,
        gstin,
        defaultGstRate,
        upiId,
        upiMerchantName,
        invoicePrefix,
        receiptFooter,
        whatsappTemplate,
      });
      pushToast('Shop settings saved to Firebase.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleFullBackup = () => {
    downloadJSON(`smart_dukaan_backup_${toDateKey()}.json`, {
      exportedAt: new Date().toISOString(),
      shop: activeShop,
      categories,
      products,
      customers,
      invoices,
      payments,
      expenses,
      inventoryMovements: movements,
    });
    pushToast('Downloaded complete store JSON backup.', 'success');
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#172033] tracking-tight">Store Settings</h1>
        <p className="text-xs text-[#64748B] mt-0.5">
          Manage shop profile, GST, UPI QR payments, invoice templates, language, and backups
        </p>
      </div>

      {/* Language Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#15803D]/10 text-[#15803D] flex items-center justify-center">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-[#172033]">Application Language</h2>
            <p className="text-xs text-[#64748B]">Switch interface between English, Hindi & Gujarati</p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              { code: 'en', label: 'English' },
              { code: 'hi', label: 'हिन्दी' },
              { code: 'gu', label: 'ગુજરાતી' },
            ] as Array<{ code: AppLanguage; label: string }>
          ).map((item) => (
            <button
              key={item.code}
              type="button"
              onClick={() => {
                void setLanguage(item.code);
                pushToast(`Language switched to ${item.label}`, 'info');
              }}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                language === item.code
                  ? 'bg-white text-[#15803D] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Shop, GST, UPI & Invoice Form */}
      <form onSubmit={handleSave} className="space-y-5">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Store className="w-4 h-4 text-[#15803D]" />
            <h2 className="text-sm font-bold text-[#172033]">Shop Profile & Address</h2>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">Shop Name *</label>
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
              <label className="block text-xs font-medium text-[#172033] mb-1">Owner Name *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">Store Type</label>
              <input
                type="text"
                maxLength={60}
                value={storeType}
                onChange={(e) => setStoreType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">Phone Number</label>
              <input
                type="tel"
                maxLength={20}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#172033] mb-1">Address</label>
              <input
                type="text"
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-3 gap-3 sm:col-span-2">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">City</label>
                <input
                  type="text"
                  maxLength={80}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">State</label>
                <input
                  type="text"
                  maxLength={80}
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Pincode</label>
                <input
                  type="text"
                  maxLength={12}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#172033] border-b border-slate-100 pb-3">
            GST, UPI & Invoice Preferences
          </h2>

          <label className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer">
            <div>
              <div className="text-xs font-semibold text-[#172033]">GST Billing Enabled</div>
              <div className="text-[11px] text-[#64748B]">
                Automatically split CGST/SGST or IGST on invoices
              </div>
            </div>
            <input
              type="checkbox"
              checked={gstEnabled}
              onChange={(e) => setGstEnabled(e.target.checked)}
              className="w-4 h-4 accent-[#15803D]"
            />
          </label>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">GSTIN</label>
              <input
                type="text"
                maxLength={20}
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="24AABCU9603R1ZM"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Default GST Slab
              </label>
              <select
                value={defaultGstRate}
                onChange={(e) => setDefaultGstRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>
                    {r}% GST
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Merchant UPI ID (for Dynamic QR)
              </label>
              <input
                type="text"
                maxLength={100}
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                placeholder="storename@okaxis"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                UPI Display Name
              </label>
              <input
                type="text"
                maxLength={120}
                value={upiMerchantName}
                onChange={(e) => setUpiMerchantName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Invoice Prefix
              </label>
              <input
                type="text"
                maxLength={16}
                value={invoicePrefix}
                onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#172033] mb-1">
                Receipt Footer Note
              </label>
              <input
                type="text"
                maxLength={240}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#172033] mb-1">
                WhatsApp Message Template
              </label>
              <input
                type="text"
                maxLength={500}
                value={whatsappTemplate}
                onChange={(e) => setWhatsappTemplate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </form>

      {/* Backup & Security Info */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#172033]">Backup & Data Export</h3>
            <p className="text-xs text-[#64748B] mt-1">
              Export a complete JSON snapshot of your shop catalog, customers, invoices, payments,
              expenses, and stock movements.
            </p>
          </div>
          <button
            type="button"
            onClick={handleFullBackup}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-[#172033] border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer w-fit"
          >
            <Download className="w-4 h-4 text-[#15803D]" />
            Download Full JSON Backup
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#15803D]" />
            <h3 className="text-sm font-bold text-[#172033]">About Smart Dukaan</h3>
          </div>
          <p className="text-xs text-[#64748B] leading-relaxed">
            Your Store. Your Business. Your Control. All store records are stored in Firebase
            Firestore with owner-isolated security rules and offline browser cache enabled for daily
            kirana counter continuity.
          </p>
        </div>
      </div>
    </div>
  );
}
