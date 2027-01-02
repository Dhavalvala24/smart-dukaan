import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Clock,
  CreditCard,
  ExternalLink,
  Globe,
  IndianRupee,
  Loader2,
  Minus,
  PauseCircle,
  Plus,
  QrCode,
  ScanBarcode,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  createCustomer,
  createProduct,
  deleteHeldBill,
  finalizeSaleTransaction,
  saveHeldBill,
} from '../firebase/repository';
import {
  PRODUCT_UNITS,
  type Invoice,
  type PaymentMode,
  type Product,
  type ProductUnit,
} from '../types/models';
import { getCategoryImage } from '../utils/assets';
import { t } from '../utils/i18n';
import {
  computeBillTotals,
  formatINR,
  rupeesToPaise,
  type CartDraftItem,
} from '../utils/money';
import { playScanBeep } from '../utils/bulkImport';
import {
  getBarcodeLookupUrl,
  getQuickBarcodeSearchUrl,
  lookupOpenFoodFactsByBarcode,
} from '../utils/openFoodFacts';
import { BarcodeScannerModal, type ScanFeedback } from './BarcodeScannerModal';

interface Props {
  initialAction?: string;
  onSaleComplete: (invoice: Invoice) => void;
}

export function BillingPOSView({ initialAction, onSaleComplete }: Props) {
  const { activeShop, language, products, categories, customers, invoices, pushToast } = useStore();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState<CartDraftItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [overallDiscountRs, setOverallDiscountRs] = useState('');
  const [isInterstate, setIsInterstate] = useState(false);
  const [billNotes, setBillNotes] = useState('');
  const [resumedHeldId, setResumedHeldId] = useState<string | undefined>(undefined);

  // Modals
  const [showBarcodeModal, setShowBarcodeModal] = useState(initialAction === 'scan');
  const [lastScanFeedback, setLastScanFeedback] = useState<ScanFeedback | null>(null);
  const [showQuickProductModal, setShowQuickProductModal] = useState(false);
  const [quickProdLoading, setQuickProdLoading] = useState(false);
  const [quickProdSaving, setQuickProdSaving] = useState(false);
  const [quickProdForm, setQuickProdForm] = useState({
    name: '',
    barcode: '',
    brand: '',
    categoryName: 'Grocery',
    unit: 'PCS' as ProductUnit,
    sellingRs: '',
    stock: '10',
    imageUrl: '',
    sourceNote: '',
  });
  const [showQuickCustomerModal, setShowQuickCustomerModal] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [showHeldDrawer, setShowHeldDrawer] = useState(false);

  // Payment Modal State
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [cashReceivedRs, setCashReceivedRs] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiConfirmedManually, setUpiConfirmedManually] = useState(false);
  const [upiQrDataUrl, setUpiQrDataUrl] = useState('');
  const [splitCashRs, setSplitCashRs] = useState('');
  const [splitUpiRs, setSplitUpiRs] = useState('');
  const [splitOtherRs, setSplitOtherRs] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const heldBills = useMemo(
    () => invoices.filter((i) => i.status === 'held'),
    [invoices]
  );

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const catOk = selectedCategory === 'All' || p.categoryName === selectedCategory;
      if (!catOk) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCategory]);

  const totals = useMemo(
    () =>
      computeBillTotals(
        cart,
        rupeesToPaise(overallDiscountRs),
        Boolean(activeShop?.gstEnabled),
        isInterstate
      ),
    [cart, overallDiscountRs, activeShop?.gstEnabled, isInterstate]
  );

  // Generate Dynamic UPI QR whenever payment modal opens in UPI or Split mode
  useEffect(() => {
    if (!showPaymentModal || !activeShop) return;
    const upiPaise =
      paymentMode === 'upi'
        ? totals.grandTotalPaise
        : paymentMode === 'split'
          ? rupeesToPaise(splitUpiRs)
          : 0;
    if (upiPaise <= 0 || !activeShop.upiId) {
      setUpiQrDataUrl('');
      return;
    }
    const upiAmount = (upiPaise / 100).toFixed(2);
    const upiUri = `upi://pay?pa=${encodeURIComponent(activeShop.upiId)}&pn=${encodeURIComponent(
      activeShop.upiMerchantName || activeShop.name
    )}&am=${upiAmount}&cu=INR&tn=${encodeURIComponent(`Bill at ${activeShop.name}`)}`;

    QRCode.toDataURL(upiUri, { width: 200, margin: 1 })
      .then((url) => setUpiQrDataUrl(url))
      .catch(() => setUpiQrDataUrl(''));
  }, [showPaymentModal, paymentMode, totals.grandTotalPaise, splitUpiRs, activeShop]);

  const addToCart = (product: Product, qtyStep = 1) => {
    if (product.currentStock <= 0) {
      pushToast(`${product.name} is out of stock.`, 'error');
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.product.id === product.id);
      if (idx >= 0) {
        const nextQty = Math.round((prev[idx].quantity + qtyStep) * 1000) / 1000;
        if (nextQty > product.currentStock) {
          pushToast(`Only ${product.currentStock} ${product.unit} available in stock.`, 'info');
          return prev;
        }
        const clone = [...prev];
        clone[idx] = { ...clone[idx], quantity: nextQty };
        return clone;
      }
      if (prev.length >= 50) {
        pushToast('Maximum 50 line items per invoice.', 'error');
        return prev;
      }
      return [...prev, { product, quantity: Math.min(qtyStep, product.currentStock), discountPaise: 0 }];
    });
  };

  const updateCartQty = (productId: string, newQty: number) => {
    if (!Number.isFinite(newQty) || newQty <= 0) {
      setCart((prev) => prev.filter((c) => c.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((c) => {
        if (c.product.id !== productId) return c;
        const clamped = Math.min(c.product.currentStock, Math.round(newQty * 1000) / 1000);
        return { ...c, quantity: clamped };
      })
    );
  };

  const updateCartDiscount = (productId: string, discountRs: string) => {
    const discPaise = rupeesToPaise(discountRs);
    setCart((prev) =>
      prev.map((c) => (c.product.id === productId ? { ...c, discountPaise: discPaise } : c))
    );
  };

  const handleBarcodeLookup = (code: string) => {
    const clean = code.trim().toLowerCase();
    if (!clean) return;
    const compact = clean.replace(/[\s-]+/g, '');
    const match =
      products.find(
        (p) =>
          (p.barcode || '').trim().toLowerCase() === clean ||
          (p.sku || '').trim().toLowerCase() === clean
      ) ||
      products.find(
        (p) =>
          (p.barcode || '').replace(/[\s-]+/g, '').toLowerCase() === compact ||
          (p.sku || '').replace(/[\s-]+/g, '').toLowerCase() === compact
      );

    if (!match) {
      playScanBeep('error');
      setLastScanFeedback({
        code,
        ok: false,
        label: `No product found for "${code}"`,
        sublabel: 'Tap Add to look it up on Open Food Facts',
        at: Date.now(),
        actionLabel: 'Look up & Add',
        onAction: () => {
          void openQuickAddFromBarcode(code);
        },
      });
      pushToast(`No product found for barcode "${code}".`, 'error');
      return;
    }

    if (match.currentStock <= 0) {
      playScanBeep('error');
      setLastScanFeedback({
        code,
        ok: false,
        label: `${match.name} is out of stock`,
        sublabel: `Barcode: ${code}`,
        at: Date.now(),
      });
      pushToast(`${match.name} is out of stock.`, 'error');
      return;
    }

    const existingInCart = cart.find((c) => c.product.id === match.id);
    if (existingInCart && existingInCart.quantity + 1 > match.currentStock) {
      playScanBeep('error');
      setLastScanFeedback({
        code,
        ok: false,
        label: `Stock limit reached (${match.currentStock} ${match.unit})`,
        sublabel: match.name,
        at: Date.now(),
      });
      pushToast(`Only ${match.currentStock} ${match.unit} available in stock.`, 'info');
      return;
    }

    addToCart(match, 1);
    playScanBeep('success');
    const nextQty = existingInCart ? Math.round((existingInCart.quantity + 1) * 1000) / 1000 : 1;
    pushToast(`Added ${match.name} (${nextQty} in bill)`, 'success');
    setLastScanFeedback(null);
    setShowBarcodeModal(false);
  };

  // Global USB / Bluetooth keyboard-wedge barcode scanner listener
  const handleBarcodeLookupRef = useRef(handleBarcodeLookup);
  useEffect(() => {
    handleBarcodeLookupRef.current = handleBarcodeLookup;
  });

  useEffect(() => {
    let buffer = '';
    let lastKeyTime = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      // Ignore while modals requiring typing are open or when focus is in a form field
      if (showPaymentModal || showQuickCustomerModal || showHeldDrawer) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      const now = Date.now();
      if (now - lastKeyTime > 80) {
        buffer = '';
      }
      lastKeyTime = now;

      if (e.key === 'Enter' && buffer.length >= 4) {
        e.preventDefault();
        const scanned = buffer;
        buffer = '';
        handleBarcodeLookupRef.current(scanned);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPaymentModal, showQuickCustomerModal, showHeldDrawer]);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      const exact = products.find(
        (p) =>
          (p.barcode || '').toLowerCase() === search.trim().toLowerCase() ||
          (p.sku || '').toLowerCase() === search.trim().toLowerCase()
      );
      if (exact) {
        addToCart(exact, 1);
        setSearch('');
      } else if (filteredProducts.length === 1) {
        addToCart(filteredProducts[0], 1);
        setSearch('');
      }
    }
  };

  const openQuickAddFromBarcode = async (barcode: string) => {
    setShowBarcodeModal(false);
    setLastScanFeedback(null);
    setQuickProdForm({
      name: '',
      barcode,
      brand: '',
      categoryName: categories[0]?.name || 'Grocery',
      unit: 'PCS',
      sellingRs: '',
      stock: '10',
      imageUrl: getCategoryImage(categories[0]?.name || 'Grocery'),
      sourceNote: '',
    });
    setShowQuickProductModal(true);
    setQuickProdLoading(true);
    try {
      const hit = await lookupOpenFoodFactsByBarcode(barcode);
      if (hit) {
        setQuickProdForm((prev) => ({
          ...prev,
          name: hit.name,
          brand: hit.brand,
          categoryName: hit.categoryName,
          unit: hit.unit,
          sellingRs: prev.sellingRs || hit.mrpRs || '',
          imageUrl: hit.imageUrl,
          sourceNote: `Auto-filled from ${hit.source} — enter price & save to add to bill.`,
        }));
      } else {
        setQuickProdForm((prev) => ({
          ...prev,
          sourceNote:
            'Not found automatically across all 3 sites — check QuickBarcodeSearch.com or BarcodeLookup.com, or enter manually.',
        }));
      }
    } catch {
      setQuickProdForm((prev) => ({
        ...prev,
        sourceNote: 'Could not reach product databases — enter details manually.',
      }));
    } finally {
      setQuickProdLoading(false);
    }
  };

  const handleSaveQuickProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !quickProdForm.name.trim()) return;
    const sellingPaise = rupeesToPaise(quickProdForm.sellingRs);
    if (sellingPaise <= 0) {
      pushToast('Enter a valid selling price.', 'error');
      return;
    }
    setQuickProdSaving(true);
    try {
      const catName = quickProdForm.categoryName.trim() || 'Grocery';
      const catMatch = categories.find((c) => c.name.toLowerCase() === catName.toLowerCase());
      const stockNum = Math.max(1, parseFloat(quickProdForm.stock) || 1);
      const imageUrl = quickProdForm.imageUrl || getCategoryImage(catName);
      const newId = await createProduct(activeShop.id, {
        name: quickProdForm.name.trim(),
        barcode: quickProdForm.barcode.trim(),
        brand: quickProdForm.brand.trim(),
        categoryId: catMatch?.id || '',
        categoryName: catName,
        purchasePricePaise: 0,
        sellingPricePaise: sellingPaise,
        mrpPaise: sellingPaise,
        unit: quickProdForm.unit,
        currentStock: stockNum,
        minStock: 5,
        gstRate: activeShop.defaultGstRate ?? 0,
        imageUrl,
      });
      const createdProd: Product = {
        id: newId,
        shopId: activeShop.id,
        ownerId: activeShop.ownerId,
        name: quickProdForm.name.trim(),
        barcode: quickProdForm.barcode.trim(),
        brand: quickProdForm.brand.trim(),
        categoryId: catMatch?.id || '',
        categoryName: catName,
        purchasePricePaise: 0,
        sellingPricePaise: sellingPaise,
        mrpPaise: sellingPaise,
        unit: quickProdForm.unit,
        currentStock: stockNum,
        minStock: 5,
        gstRate: activeShop.defaultGstRate ?? 0,
        imageUrl,
      };
      addToCart(createdProd, 1);
      setShowQuickProductModal(false);
      pushToast(`Saved & added ${createdProd.name} to bill!`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setQuickProdSaving(false);
    }
  };

  const handleQuickCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !quickCustName.trim()) return;
    try {
      const id = await createCustomer(activeShop.id, {
        name: quickCustName.trim(),
        phone: quickCustPhone.trim(),
      });
      setSelectedCustomerId(id);
      setQuickCustName('');
      setQuickCustPhone('');
      setShowQuickCustomerModal(false);
      pushToast('Customer added and selected.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to add customer.', 'error');
    }
  };

  const handleHoldBill = async () => {
    if (!activeShop || cart.length === 0) return;
    try {
      await saveHeldBill({
        shopId: activeShop.id,
        customerId: selectedCustomer?.id || '',
        customerName: selectedCustomer?.name || 'Walk-in Customer',
        customerPhone: selectedCustomer?.phone || '',
        ...totals,
        isInterstate,
        notes: billNotes,
      });
      setCart([]);
      setOverallDiscountRs('');
      setBillNotes('');
      setSelectedCustomerId('');
      setResumedHeldId(undefined);
      pushToast('Bill saved to Held Bills.', 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not hold bill.', 'error');
    }
  };

  const handleResumeHeldBill = (held: Invoice) => {
    const restored: CartDraftItem[] = [];
    for (const item of held.items) {
      const prod = products.find((p) => p.id === item.productId);
      if (prod && prod.currentStock > 0) {
        restored.push({
          product: prod,
          quantity: Math.min(item.quantity, prod.currentStock),
          discountPaise: item.discountPaise,
        });
      }
    }
    setCart(restored);
    setSelectedCustomerId(held.customerId || '');
    setOverallDiscountRs(
      held.overallDiscountPaise > 0 ? String(held.overallDiscountPaise / 100) : ''
    );
    setIsInterstate(held.isInterstate);
    setBillNotes(held.notes || '');
    setResumedHeldId(held.id);
    setShowHeldDrawer(false);
    pushToast(`Resumed ${held.invoiceNumber}`, 'info');
  };

  const openPaymentCheckout = () => {
    if (cart.length === 0) {
      pushToast('Add at least one item to the bill first.', 'error');
      return;
    }
    setPaymentMode('cash');
    setCashReceivedRs((totals.grandTotalPaise / 100).toFixed(2));
    setUpiRef('');
    setUpiConfirmedManually(false);
    setSplitCashRs('');
    setSplitUpiRs('');
    setSplitOtherRs('');
    setShowPaymentModal(true);
  };

  const handleConfirmPayment = async () => {
    if (!activeShop) return;

    let cashPaidPaise = 0;
    let upiPaidPaise = 0;
    let otherPaidPaise = 0;
    let creditPaise = 0;
    let cashReceivedPaise = 0;

    if (paymentMode === 'cash') {
      cashPaidPaise = totals.grandTotalPaise;
      cashReceivedPaise = rupeesToPaise(cashReceivedRs);
      if (cashReceivedPaise < totals.grandTotalPaise) {
        pushToast('Cash received is less than the grand total.', 'error');
        return;
      }
    } else if (paymentMode === 'upi') {
      if (!upiConfirmedManually) {
        pushToast('Please manually verify receipt of UPI payment before confirming.', 'error');
        return;
      }
      upiPaidPaise = totals.grandTotalPaise;
    } else if (paymentMode === 'credit') {
      if (!selectedCustomer) {
        pushToast('Please select or add a customer for Credit / Udhaar billing.', 'error');
        return;
      }
      creditPaise = totals.grandTotalPaise;
    } else if (paymentMode === 'split') {
      cashPaidPaise = rupeesToPaise(splitCashRs);
      upiPaidPaise = rupeesToPaise(splitUpiRs);
      otherPaidPaise = rupeesToPaise(splitOtherRs);
      const totalCollected = cashPaidPaise + upiPaidPaise + otherPaidPaise;
      if (totalCollected > totals.grandTotalPaise) {
        pushToast('Split payment exceeds the grand total.', 'error');
        return;
      }
      if (upiPaidPaise > 0 && !upiConfirmedManually) {
        pushToast('Confirm manual UPI verification for the UPI portion.', 'error');
        return;
      }
      creditPaise = totals.grandTotalPaise - totalCollected;
      if (creditPaise > 0 && !selectedCustomer) {
        pushToast('Select a customer to record the unpaid split balance as Udhaar.', 'error');
        return;
      }
      cashReceivedPaise = cashPaidPaise;
    }

    setSubmitting(true);
    try {
      const invoice = await finalizeSaleTransaction({
        shopId: activeShop.id,
        customerId: selectedCustomer?.id || '',
        customerName: selectedCustomer?.name || 'Walk-in Customer',
        customerPhone: selectedCustomer?.phone || '',
        ...totals,
        paymentMode,
        cashPaidPaise,
        upiPaidPaise,
        creditPaise,
        otherPaidPaise,
        cashReceivedPaise,
        upiRef: upiRef.trim(),
        isInterstate,
        notes: billNotes.trim(),
        resumedHeldInvoiceId: resumedHeldId,
      });

      setCart([]);
      setOverallDiscountRs('');
      setBillNotes('');
      setSelectedCustomerId('');
      setResumedHeldId(undefined);
      setShowPaymentModal(false);
      pushToast(`Invoice ${invoice.invoiceNumber} generated!`, 'success');
      onSaleComplete(invoice);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Checkout failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const cashChangePaise = Math.max(0, rupeesToPaise(cashReceivedRs) - totals.grandTotalPaise);
  const splitRemainingPaise = Math.max(
    0,
    totals.grandTotalPaise -
      (rupeesToPaise(splitCashRs) + rupeesToPaise(splitUpiRs) + rupeesToPaise(splitOtherRs))
  );

  return (
    <div className="grid lg:grid-cols-12 gap-5 items-start">
      {/* LEFT: Fast Product Catalog & Barcode Search */}
      <div className="lg:col-span-7 space-y-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder={t(language, 'searchProducts')}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowBarcodeModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#172033] bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <ScanBarcode className="w-4 h-4 text-[#15803D]" />
              {t(language, 'scanBarcode')}
            </button>
            <button
              type="button"
              onClick={() => setShowHeldDrawer(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-[#172033] bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-4 h-4 text-amber-600" />
              {t(language, 'heldBills')} ({heldBills.length})
            </button>
          </div>

          {/* Category Filter Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['All', ...categories.map((c) => c.name)].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-[#15803D] text-white'
                    : 'bg-slate-100 text-[#64748B] hover:text-[#172033]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Selection Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
            <p className="text-sm font-semibold text-[#172033]">No matching products</p>
            <p className="text-xs text-[#64748B] mt-1">
              Try another search term or add products in the Products section.
            </p>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredProducts.map((product) => {
              const inCart = cart.find((c) => c.product.id === product.id);
              const outOfStock = product.currentStock <= 0;
              const lowStock = !outOfStock && product.currentStock <= product.minStock;
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addToCart(product, 1)}
                  className={`text-left bg-white border rounded-xl p-3.5 transition-colors flex flex-col justify-between cursor-pointer ${
                    inCart
                      ? 'border-[#15803D] ring-1 ring-[#15803D]/20'
                      : 'border-slate-200 hover:border-slate-300'
                  } ${outOfStock ? 'opacity-55 cursor-not-allowed' : ''}`}
                >
                  <div className="flex items-start gap-3">
                    <img
                      src={product.imageUrl || getCategoryImage(product.categoryName)}
                      alt={product.name}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-cover bg-slate-100 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[#172033] leading-snug line-clamp-2">
                        {product.name}
                      </div>
                      <div className="text-xs text-[#64748B] mt-0.5 truncate">
                        {product.categoryName} · {product.unit}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-end justify-between gap-2">
                    <div>
                      <div className="text-base font-bold font-mono tabular-nums text-[#15803D]">
                        {formatINR(product.sellingPricePaise)}
                      </div>
                      {product.mrpPaise > product.sellingPricePaise && (
                        <div className="text-[11px] font-mono text-[#64748B] line-through">
                          MRP {formatINR(product.mrpPaise)}
                        </div>
                      )}
                    </div>
                    <div className="text-right">
                      <div
                        className={`text-[11px] font-mono font-semibold ${
                          outOfStock
                            ? 'text-red-600'
                            : lowStock
                              ? 'text-amber-700'
                              : 'text-[#64748B]'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : `${product.currentStock} ${product.unit}`}
                      </div>
                      {inCart && (
                        <div className="text-[11px] font-semibold text-[#15803D] font-mono">
                          In bill: {inCart.quantity}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* RIGHT: Live POS Cart & Totals */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col lg:sticky lg:top-20">
        {/* Cart Header + Customer Selector */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-[#15803D]" />
              <h2 className="text-sm font-bold text-[#172033]">
                {t(language, 'cart')} ({cart.length})
              </h2>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setOverallDiscountRs('');
                  setResumedHeldId(undefined);
                }}
                className="text-xs font-medium text-red-600 hover:underline cursor-pointer"
              >
                Clear Cart
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
            >
              <option value="">{t(language, 'walkInCustomer')} (No Registration)</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ''}{' '}
                  {c.outstandingPaise > 0 ? `— Due ${formatINR(c.outstandingPaise, false)}` : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowQuickCustomerModal(true)}
              title="Quick Add Customer"
              className="p-2 text-[#15803D] bg-[#15803D]/10 hover:bg-[#15803D]/15 rounded-lg cursor-pointer shrink-0"
            >
              <UserPlus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Cart Items */}
        <div className="divide-y divide-slate-100 max-h-[340px] overflow-y-auto px-4">
          {cart.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#172033]">Bill is empty</p>
              <p className="text-xs text-[#64748B] mt-1">
                Tap any product on the left or scan a barcode to start billing.
              </p>
            </div>
          ) : (
            cart.map((entry) => {
              const line = totals.items.find((i) => i.productId === entry.product.id);
              const isFractional = ['KG', 'G', 'Litre', 'ML'].includes(entry.product.unit);
              return (
                <div key={entry.product.id} className="py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#172033] truncate">
                        {entry.product.name}
                      </div>
                      <div className="text-xs text-[#64748B] font-mono tabular-nums">
                        {formatINR(entry.product.sellingPricePaise)} / {entry.product.unit}
                        {activeShop?.gstEnabled && entry.product.gstRate > 0
                          ? ` · GST ${entry.product.gstRate}%`
                          : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono tabular-nums text-[#172033]">
                        {formatINR(line?.lineTotalPaise || 0)}
                      </div>
                      <button
                        type="button"
                        onClick={() => updateCartQty(entry.product.id, 0)}
                        className="text-[11px] text-red-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQty(
                            entry.product.id,
                            entry.quantity - (isFractional ? 0.25 : 1)
                          )
                        }
                        className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        step={isFractional ? '0.05' : '1'}
                        min="0.01"
                        max={entry.product.currentStock}
                        value={entry.quantity}
                        onChange={(e) =>
                          updateCartQty(entry.product.id, parseFloat(e.target.value))
                        }
                        className="w-16 text-center py-1 text-xs font-mono font-semibold border border-slate-200 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          updateCartQty(
                            entry.product.id,
                            entry.quantity + (isFractional ? 0.25 : 1)
                          )
                        }
                        className="w-7 h-7 flex items-center justify-center border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-[11px] text-[#64748B] ml-1">{entry.product.unit}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-[#64748B]">Disc ₹</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={entry.discountPaise > 0 ? entry.discountPaise / 100 : ''}
                        onChange={(e) => updateCartDiscount(entry.product.id, e.target.value)}
                        className="w-16 px-2 py-1 text-xs font-mono text-right border border-slate-200 rounded-md"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bill Adjustments & Tax Breakdown */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3 rounded-b-xl">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                Overall Discount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={overallDiscountRs}
                onChange={(e) => setOverallDiscountRs(e.target.value)}
                placeholder="0.00"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono"
              />
            </div>
            {activeShop?.gstEnabled && (
              <div className="flex flex-col justify-end">
                <label className="flex items-center gap-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isInterstate}
                    onChange={(e) => setIsInterstate(e.target.checked)}
                    className="accent-[#15803D]"
                  />
                  <span className="text-[#172033] font-medium truncate">Interstate (IGST)</span>
                </label>
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-[#64748B]">
              <span>Subtotal ({totals.itemCount} items)</span>
              <span className="font-mono tabular-nums">{formatINR(totals.subtotalPaise)}</span>
            </div>
            {totals.itemDiscountPaise + totals.overallDiscountPaise > 0 && (
              <div className="flex justify-between text-[#15803D]">
                <span>Total Discount</span>
                <span className="font-mono tabular-nums">
                  -{formatINR(totals.itemDiscountPaise + totals.overallDiscountPaise)}
                </span>
              </div>
            )}
            {activeShop?.gstEnabled && (
              <div className="flex justify-between text-[#64748B]">
                <span>
                  {isInterstate
                    ? 'IGST'
                    : `GST (CGST ${formatINR(totals.cgstPaise)} + SGST ${formatINR(totals.sgstPaise)})`}
                </span>
                <span className="font-mono tabular-nums">{formatINR(totals.totalGstPaise)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
              <span className="text-sm font-bold text-[#172033]">Grand Total</span>
              <span className="text-xl font-bold font-mono tabular-nums text-[#15803D]">
                {formatINR(totals.grandTotalPaise)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleHoldBill}
              className="col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <PauseCircle className="w-4 h-4 text-amber-600" />
              {t(language, 'holdBill')}
            </button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={openPaymentCheckout}
              className="col-span-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <IndianRupee className="w-4 h-4" />
              {t(language, 'checkout')}
            </button>
          </div>
        </div>
      </div>

      {/* PAYMENT CHECKOUT MODAL */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#172033]">Complete Payment</h3>
                <p className="text-xs text-[#64748B]">
                  {selectedCustomer ? selectedCustomer.name : 'Walk-in Customer'} ·{' '}
                  {totals.items.length} items
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="p-2 text-[#64748B] hover:text-[#172033] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* Payable Banner */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
                <span className="text-xs font-medium text-[#64748B]">Net Payable Amount</span>
                <span className="text-2xl font-bold font-mono tabular-nums text-[#15803D]">
                  {formatINR(totals.grandTotalPaise)}
                </span>
              </div>

              {/* Payment Mode Tabs */}
              <div className="grid grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'cash', label: 'Cash', icon: Wallet },
                    { id: 'upi', label: 'UPI QR', icon: QrCode },
                    { id: 'credit', label: 'Udhaar', icon: CreditCard },
                    { id: 'split', label: 'Split', icon: IndianRupee },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setPaymentMode(mode.id)}
                      className={`flex items-center justify-center gap-1.5 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                        paymentMode === mode.id
                          ? 'bg-white text-[#15803D] shadow-sm'
                          : 'text-[#64748B] hover:text-[#172033]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {/* CASH PANEL */}
              {paymentMode === 'cash' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      Cash Received (₹)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={cashReceivedRs}
                      onChange={(e) => setCashReceivedRs(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-base font-mono font-bold border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { label: 'Exact', val: totals.grandTotalPaise / 100 },
                      { label: '₹100', val: 100 },
                      { label: '₹200', val: 200 },
                      { label: '₹500', val: 500 },
                      { label: '₹2000', val: 2000 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => setCashReceivedRs(btn.val.toFixed(2))}
                        className="px-3 py-1.5 text-xs font-mono font-medium bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-sm">
                    <span className="text-[#64748B]">Change to Return</span>
                    <span className="font-mono font-bold text-[#172033]">
                      {formatINR(cashChangePaise)}
                    </span>
                  </div>
                </div>
              )}

              {/* UPI QR PANEL */}
              {paymentMode === 'upi' && (
                <div className="space-y-4">
                  {activeShop?.upiId ? (
                    <div className="flex flex-col items-center p-4 bg-slate-50 border border-slate-200 rounded-lg">
                      {upiQrDataUrl && (
                        <img
                          src={upiQrDataUrl}
                          alt="Dynamic UPI Payment QR Code"
                          className="w-40 h-40 rounded-lg bg-white p-2 border border-slate-200"
                        />
                      )}
                      <div className="text-xs font-mono font-semibold text-[#172033] mt-2">
                        {activeShop.upiId}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        Scan with GPay, PhonePe, Paytm, or BHIM
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800">
                      Add your Merchant UPI ID in Settings to display a dynamic scannable QR code.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-[#172033] mb-1.5">
                      UPI Transaction Reference / UTR Number
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={upiRef}
                      onChange={(e) => setUpiRef(e.target.value)}
                      placeholder="e.g. 434512987654"
                      className="w-full px-3.5 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={upiConfirmedManually}
                      onChange={(e) => setUpiConfirmedManually(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#15803D]"
                    />
                    <span className="text-xs text-[#172033]">
                      I have verified the UPI payment credit notification on my merchant device.
                    </span>
                  </label>
                </div>
              )}

              {/* CREDIT / UDHAAR PANEL */}
              {paymentMode === 'credit' && (
                <div className="space-y-3">
                  {selectedCustomer ? (
                    <div className="p-4 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5 text-xs">
                      <div className="font-semibold text-[#172033]">
                        Customer: {selectedCustomer.name}
                      </div>
                      <div className="flex justify-between text-[#64748B]">
                        <span>Current Udhaar Balance</span>
                        <span className="font-mono">
                          {formatINR(selectedCustomer.outstandingPaise)}
                        </span>
                      </div>
                      <div className="flex justify-between font-bold text-amber-800 pt-1 border-t border-amber-200">
                        <span>New Total Udhaar After Bill</span>
                        <span className="font-mono">
                          {formatINR(selectedCustomer.outstandingPaise + totals.grandTotalPaise)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 space-y-2">
                      <p className="font-semibold">Customer required for Udhaar billing</p>
                      <select
                        value={selectedCustomerId}
                        onChange={(e) => setSelectedCustomerId(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-[#172033]"
                      >
                        <option value="">Select a customer...</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} {c.phone ? `(${c.phone})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* SPLIT PAYMENT PANEL */}
              {paymentMode === 'split' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1">
                        Cash (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={splitCashRs}
                        onChange={(e) => setSplitCashRs(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1">
                        UPI (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={splitUpiRs}
                        onChange={(e) => setSplitUpiRs(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#172033] mb-1">
                        Other (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={splitOtherRs}
                        onChange={(e) => setSplitOtherRs(e.target.value)}
                        placeholder="0"
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  {rupeesToPaise(splitUpiRs) > 0 && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        value={upiRef}
                        onChange={(e) => setUpiRef(e.target.value)}
                        placeholder="UPI Ref / UTR (optional)"
                        className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                      />
                      <label className="flex items-center gap-2 text-xs text-[#172033] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={upiConfirmedManually}
                          onChange={(e) => setUpiConfirmedManually(e.target.checked)}
                          className="accent-[#15803D]"
                        />
                        Confirmed UPI credit received on merchant phone
                      </label>
                    </div>
                  )}
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                    <span className="text-[#64748B]">Remaining (recorded as Udhaar)</span>
                    <span
                      className={`font-mono font-bold ${
                        splitRemainingPaise > 0 ? 'text-amber-700' : 'text-[#15803D]'
                      }`}
                    >
                      {formatINR(splitRemainingPaise)}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#64748B] mb-1">
                  Bill Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={billNotes}
                  onChange={(e) => setBillNotes(e.target.value)}
                  placeholder="Home delivery, counter #1, etc."
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmPayment}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {submitting ? 'Generating Invoice...' : 'Confirm & Generate Invoice'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LIVE CAMERA + USB BARCODE SCANNER MODAL */}
      <BarcodeScannerModal
        open={showBarcodeModal}
        title="Scan Barcode to Add to Bill"
        continuous
        lastFeedback={lastScanFeedback}
        cartItemCount={totals.itemCount}
        onClose={() => {
          setShowBarcodeModal(false);
          setLastScanFeedback(null);
        }}
        onScan={handleBarcodeLookup}
      />

      {/* QUICK ADD PRODUCT FROM OPEN FOOD FACTS DURING BILLING */}
      {showQuickProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#15803D]" />
                <h3 className="text-base font-bold text-[#172033]">Quick Add Product</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickProductModal(false)}
                className="p-1 text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {quickProdLoading && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#15803D]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Checking Open Food Facts, QuickBarcodeSearch &amp; BarcodeLookup...
              </div>
            )}

            {!quickProdLoading && quickProdForm.sourceNote && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#15803D] bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <span>{quickProdForm.sourceNote}</span>
                {quickProdForm.sourceNote.startsWith('Not found') && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={getQuickBarcodeSearchUrl(quickProdForm.barcode)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#172033] underline hover:text-[#15803D]"
                    >
                      QuickBarcode <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={getBarcodeLookupUrl(quickProdForm.barcode)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#172033] underline hover:text-[#15803D]"
                    >
                      BarcodeLookup <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                )}
              </div>
            )}

            <form onSubmit={handleSaveQuickProduct} className="space-y-3">
              <div className="flex items-center gap-3">
                {quickProdForm.imageUrl && (
                  <img
                    src={quickProdForm.imageUrl}
                    alt={quickProdForm.name || 'Product'}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={quickProdForm.name}
                    onChange={(e) => setQuickProdForm({ ...quickProdForm, name: e.target.value })}
                    placeholder="e.g. Maggi Noodles 70g"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Barcode</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={quickProdForm.barcode}
                    onChange={(e) =>
                      setQuickProdForm({ ...quickProdForm, barcode: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Category</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={quickProdForm.categoryName}
                    onChange={(e) =>
                      setQuickProdForm({ ...quickProdForm, categoryName: e.target.value })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Sell Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    autoFocus
                    min="0.01"
                    step="0.01"
                    value={quickProdForm.sellingRs}
                    onChange={(e) =>
                      setQuickProdForm({ ...quickProdForm, sellingRs: e.target.value })
                    }
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-sm font-mono font-bold border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Stock</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={quickProdForm.stock}
                    onChange={(e) => setQuickProdForm({ ...quickProdForm, stock: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Unit</label>
                  <select
                    value={quickProdForm.unit}
                    onChange={(e) =>
                      setQuickProdForm({ ...quickProdForm, unit: e.target.value as ProductUnit })
                    }
                    className="w-full px-2 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={quickProdSaving || quickProdLoading}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {quickProdSaving ? 'Saving...' : 'Save Product & Add to Bill'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* QUICK ADD CUSTOMER MODAL */}
      {showQuickCustomerModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">Quick Add Customer</h3>
              <button
                type="button"
                onClick={() => setShowQuickCustomerModal(false)}
                className="p-1 text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateCustomer} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={quickCustName}
                  onChange={(e) => setQuickCustName(e.target.value)}
                  placeholder="e.g. Suresh Mehta"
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
                  value={quickCustPhone}
                  onChange={(e) => setQuickCustPhone(e.target.value)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Save & Select Customer
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HELD BILLS DRAWER */}
      {showHeldDrawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">
                Held Bills ({heldBills.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowHeldDrawer(false)}
                className="p-1 text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {heldBills.length === 0 ? (
                <p className="text-xs text-[#64748B] text-center py-10">No bills on hold.</p>
              ) : (
                heldBills.map((held) => (
                  <div
                    key={held.id}
                    className="border border-slate-200 rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-sm font-bold text-[#172033]">
                          {held.invoiceNumber} · {held.customerName}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {held.items.length} line items · {held.dateKey}
                        </div>
                      </div>
                      <div className="text-sm font-bold font-mono text-[#15803D]">
                        {formatINR(held.grandTotalPaise)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldBill(held)}
                        className="flex-1 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
                      >
                        Resume Bill
                      </button>
                      <button
                        type="button"
                        onClick={() => activeShop && deleteHeldBill(activeShop.id, held.id)}
                        className="px-3 py-2 text-xs font-medium text-red-600 border border-slate-200 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
