import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  FileSpreadsheet,
  IndianRupee,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { createShopWithOnboarding } from '../firebase/repository';
import { GST_RATES } from '../types/models';
import { STORE_ASSETS } from '../utils/assets';

export function AuthOnboarding() {
  const { user, signInWithGoogle, refreshShops, pushToast, logout } = useStore();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);

  // Shop Setup Form State
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState(user?.displayName || '');
  const [storeType, setStoreType] = useState('Kirana & General Store');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [pincode, setPincode] = useState('');

  // GST State
  const [gstEnabled, setGstEnabled] = useState(true);
  const [gstin, setGstin] = useState('');
  const [defaultGstRate, setDefaultGstRate] = useState<number>(5);

  // UPI & Invoice State
  const [upiId, setUpiId] = useState('');
  const [upiMerchantName, setUpiMerchantName] = useState('');
  const [invoicePrefix, setInvoicePrefix] = useState('SD');
  const [receiptFooter, setReceiptFooter] = useState(
    'Thank you for shopping with us! Visit again.'
  );

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] grid lg:grid-cols-2">
        {/* Left: Storefront Editorial Photography */}
        <div className="relative hidden lg:flex flex-col justify-between bg-[#0F172A] overflow-hidden">
          <img
            src={STORE_ASSETS.storefront}
            alt="Modern Indian general store and kirana checkout counter"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0F172A]/90 via-[#0F172A]/45 to-[#0F172A]/25" />

          <div className="relative z-10 p-10">
            <div className="inline-flex items-center gap-2.5 text-white">
              <div className="w-9 h-9 rounded-lg bg-[#15803D] flex items-center justify-center">
                <Store className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold tracking-tight">Smart Dukaan</span>
            </div>
          </div>

          <div className="relative z-10 p-10 max-w-xl">
            <h1 className="text-4xl font-bold text-white leading-tight tracking-tight text-balance mb-4">
              Your Store. Your Business. Your Control.
            </h1>
            <p className="text-base text-slate-200 leading-relaxed mb-8">
              Built for Indian Kirana, Grocery, and Provision Stores. Bill faster with GST
              invoices, collect Cash and UPI QR payments, track Udhaar ledgers, and monitor
              real-time stock and profit from one screen.
            </p>
            <div className="grid grid-cols-3 gap-6 border-t border-white/15 pt-6 text-white">
              <div>
                <div className="text-lg font-bold font-mono tabular-nums">A4 & 80mm</div>
                <div className="text-xs text-slate-300 mt-0.5">PDF Invoices & WhatsApp</div>
              </div>
              <div>
                <div className="text-lg font-bold font-mono tabular-nums">GST Ready</div>
                <div className="text-xs text-slate-300 mt-0.5">CGST, SGST & IGST</div>
              </div>
              <div>
                <div className="text-lg font-bold font-mono tabular-nums">Offline Cache</div>
                <div className="text-xs text-slate-300 mt-0.5">Synced with Firebase</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Clean Sign-In Panel */}
        <div className="flex flex-col justify-center items-center p-6 sm:p-12">
          <div className="w-full max-w-md">
            <div className="flex items-center gap-2.5 mb-8 lg:hidden">
              <div className="w-9 h-9 rounded-lg bg-[#15803D] flex items-center justify-center">
                <Store className="w-5 h-5 text-white" />
              </div>
              <span className="text-xl font-bold tracking-tight text-[#172033]">Smart Dukaan</span>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-8">
              <h2 className="text-2xl font-bold text-[#172033] tracking-tight mb-2">
                Sign in to your store
              </h2>
              <p className="text-sm text-[#64748B] mb-8 leading-relaxed">
                Access your POS billing counter, product inventory, Udhaar customer ledger, and
                daily profit reports securely synced in Firebase.
              </p>

              <button
                type="button"
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-3 px-5 py-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Continue with Google</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="mt-8 pt-6 border-t border-slate-100 space-y-3 text-xs text-[#64748B]">
                <div className="flex items-center justify-between">
                  <span>Multi-language interface</span>
                  <span className="font-medium text-[#172033]">English · हिन्दी · ગુજરાતી</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Payment modes</span>
                  <span className="font-medium text-[#172033]">Cash · UPI QR · Udhaar · Split</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Security</span>
                  <span className="font-medium text-[#172033]">Shop-owner isolated Firestore</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Signed-in user without a shop yet -> 3-Step Store Onboarding Wizard
  const handleCompleteSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      pushToast('Please enter your shop name.', 'error');
      setStep(1);
      return;
    }
    setSubmitting(true);
    try {
      const created = await createShopWithOnboarding({
        name: name.trim(),
        ownerName: ownerName.trim() || user.displayName || 'Shop Owner',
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
        upiMerchantName: upiMerchantName || name.trim(),
        invoicePrefix: invoicePrefix || 'SD',
        receiptFooter,
      });
      await refreshShops(created.id);
      pushToast(`${created.name} is ready for billing!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not complete setup.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#15803D] flex items-center justify-center">
            <Store className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold text-[#172033] whitespace-nowrap">Smart Dukaan</span>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <span className="text-[#64748B] hidden sm:inline">{user.email}</span>
          <button
            type="button"
            onClick={logout}
            className="text-xs font-medium text-[#64748B] hover:text-[#172033] cursor-pointer whitespace-nowrap"
          >
            Sign Out
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {/* Progress Steps */}
          <div className="flex items-center justify-between mb-8 pb-6 border-b border-slate-100">
            {[
              { id: 1, label: 'Shop Details', icon: Building2 },
              { id: 2, label: 'GST Setup', icon: FileSpreadsheet },
              { id: 3, label: 'UPI & Billing', icon: IndianRupee },
            ].map((item) => {
              const Icon = item.icon;
              const active = step === item.id;
              const done = step > item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStep(item.id as 1 | 2 | 3)}
                  className="flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <div
                    className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-semibold transition-colors ${
                      done
                        ? 'bg-[#22C55E] text-white'
                        : active
                          ? 'bg-[#15803D] text-white'
                          : 'bg-slate-100 text-[#64748B]'
                    }`}
                  >
                    {done ? <Check className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                  </div>
                  <div className="hidden sm:block">
                    <div className="text-xs text-[#64748B]">Step {item.id}</div>
                    <div
                      className={`text-sm font-semibold ${active ? 'text-[#172033]' : 'text-[#64748B]'}`}
                    >
                      {item.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleCompleteSetup} className="space-y-5">
            {step === 1 && (
              <>
                <div>
                  <h2 className="text-xl font-bold text-[#172033]">Register your shop</h2>
                  <p className="text-sm text-[#64748B] mt-1">
                    These details appear on your A4 GST invoices, 80mm receipts, and WhatsApp bills.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Shop Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Shree Ganesh Kirana Store"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Owner Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="e.g. Rajesh Patel"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Store Category
                    </label>
                    <select
                      value={storeType}
                      onChange={(e) => setStoreType(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#15803D]"
                    >
                      <option>Kirana & General Store</option>
                      <option>Grocery & Supermarket</option>
                      <option>Provision Store</option>
                      <option>Dairy & Bakery</option>
                      <option>Wholesale & Retail Trading</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Store Mobile Number
                    </label>
                    <input
                      type="tel"
                      maxLength={20}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1.5">
                    Street Address
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Shop No. 12, Main Market Road"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">City</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Ahmedabad"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">State</label>
                    <input
                      type="text"
                      maxLength={80}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      placeholder="Gujarat"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Pincode
                    </label>
                    <input
                      type="text"
                      maxLength={12}
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="380015"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div>
                  <h2 className="text-xl font-bold text-[#172033]">GST & Tax Configuration</h2>
                  <p className="text-sm text-[#64748B] mt-1">
                    Enable GST billing to automatically calculate CGST, SGST, and IGST per item.
                  </p>
                </div>

                <label className="flex items-center justify-between p-4 border border-slate-200 rounded-lg cursor-pointer">
                  <div>
                    <div className="text-sm font-semibold text-[#172033]">
                      Enable GST on Invoices
                    </div>
                    <div className="text-xs text-[#64748B]">
                      Turn off if your shop operates under non-GST retail billing
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={gstEnabled}
                    onChange={(e) => setGstEnabled(e.target.checked)}
                    className="w-5 h-5 accent-[#15803D]"
                  />
                </label>

                {gstEnabled && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1.5">
                        GSTIN (15-character)
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                        placeholder="24AABCU9603R1ZM"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#15803D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1.5">
                        Default Product GST Slab
                      </label>
                      <select
                        value={defaultGstRate}
                        onChange={(e) => setDefaultGstRate(Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#15803D]"
                      >
                        {GST_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}% GST
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </>
            )}

            {step === 3 && (
              <>
                <div>
                  <h2 className="text-xl font-bold text-[#172033]">UPI QR & Invoice Preferences</h2>
                  <p className="text-sm text-[#64748B] mt-1">
                    Configure your store UPI ID to generate instant dynamic payment QR codes at
                    checkout.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Merchant UPI ID
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourstore@okaxis"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      UPI Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={upiMerchantName}
                      onChange={(e) => setUpiMerchantName(e.target.value)}
                      placeholder={name || 'Your Store Name'}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Invoice Number Prefix
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={invoicePrefix}
                      onChange={(e) => setInvoicePrefix(e.target.value.toUpperCase())}
                      placeholder="SD"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Receipt Footer Note
                    </label>
                    <input
                      type="text"
                      maxLength={240}
                      value={receiptFooter}
                      onChange={(e) => setReceiptFooter(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="flex items-center justify-between pt-6 border-t border-slate-100">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s - 1) as 1 | 2 | 3)}
                  className="px-4 py-2 text-sm font-medium text-[#64748B] hover:text-[#172033] border border-slate-200 rounded-lg cursor-pointer"
                >
                  Back
                </button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (step === 1 && !name.trim()) {
                      pushToast('Please enter your shop name first.', 'error');
                      return;
                    }
                    setStep((s) => (s + 1) as 1 | 2 | 3);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting ? 'Setting up store...' : 'Launch Smart Dukaan'}
                  <Check className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        </div>
      </main>
    </div>
  );
}
