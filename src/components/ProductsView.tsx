import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit2,
  FolderPlus,
  Layers,
  PackagePlus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import {
  adjustProductStock,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  updateCategory,
  updateProduct,
} from '../firebase/repository';
import {
  GST_RATES,
  PRODUCT_UNITS,
  type Category,
  type Product,
  type ProductUnit,
} from '../types/models';
import { getCategoryImage, STORE_ASSETS } from '../utils/assets';
import { downloadCSV, formatINR, rupeesToPaise } from '../utils/money';

interface Props {
  initialAction?: string;
}

interface ProductFormState {
  name: string;
  barcode: string;
  sku: string;
  categoryName: string;
  brand: string;
  purchaseRs: string;
  sellingRs: string;
  mrpRs: string;
  unit: ProductUnit;
  currentStock: string;
  minStock: string;
  gstRate: number;
  hsn: string;
  expiryDate: string;
  description: string;
  imageUrl: string;
}

const EMPTY_FORM: ProductFormState = {
  name: '',
  barcode: '',
  sku: '',
  categoryName: 'Grocery',
  brand: '',
  purchaseRs: '',
  sellingRs: '',
  mrpRs: '',
  unit: 'PCS',
  currentStock: '0',
  minStock: '5',
  gstRate: 5,
  hsn: '',
  expiryDate: '',
  description: '',
  imageUrl: STORE_ASSETS.grocery,
};

export function ProductsView({ initialAction }: Props) {
  const { activeShop, products, categories, pushToast } = useStore();

  const [activeTab, setActiveTab] = useState<'products' | 'categories'>('products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'name' | 'priceAsc' | 'priceDesc' | 'stockLow'>('name');

  // Product Modal
  const [showProductModal, setShowProductModal] = useState(initialAction === 'add');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form, setForm] = useState<ProductFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Category Modal
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Bulk Stock Modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkEdits, setBulkEdits] = useState<Record<string, string>>({});
  const [savingBulk, setSavingBulk] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== 'All' && p.categoryName !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      if (sortBy === 'priceAsc') return a.sellingPricePaise - b.sellingPricePaise;
      if (sortBy === 'priceDesc') return b.sellingPricePaise - a.sellingPricePaise;
      if (sortBy === 'stockLow') return a.currentStock - b.currentStock;
      return a.name.localeCompare(b.name);
    });
  }, [products, search, categoryFilter, sortBy]);

  const openAddProduct = () => {
    setEditingProduct(null);
    setForm({
      ...EMPTY_FORM,
      categoryName: categories[0]?.name || 'Grocery',
      gstRate: activeShop?.defaultGstRate ?? 5,
    });
    setShowProductModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setForm({
      name: p.name,
      barcode: p.barcode || '',
      sku: p.sku || '',
      categoryName: p.categoryName,
      brand: p.brand || '',
      purchaseRs: (p.purchasePricePaise / 100).toString(),
      sellingRs: (p.sellingPricePaise / 100).toString(),
      mrpRs: (p.mrpPaise / 100).toString(),
      unit: p.unit,
      currentStock: String(p.currentStock),
      minStock: String(p.minStock),
      gstRate: p.gstRate,
      hsn: p.hsn || '',
      expiryDate: p.expiryDate || '',
      description: p.description || '',
      imageUrl: p.imageUrl || getCategoryImage(p.categoryName),
    });
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !form.name.trim()) return;
    setSaving(true);
    try {
      const cat = categories.find((c) => c.name === form.categoryName);
      const payload = {
        name: form.name.trim(),
        barcode: form.barcode.trim(),
        sku: form.sku.trim(),
        categoryId: cat?.id || '',
        categoryName: form.categoryName || 'Grocery',
        brand: form.brand.trim(),
        purchasePricePaise: rupeesToPaise(form.purchaseRs),
        sellingPricePaise: rupeesToPaise(form.sellingRs),
        mrpPaise: rupeesToPaise(form.mrpRs || form.sellingRs),
        unit: form.unit,
        currentStock: Math.max(0, parseFloat(form.currentStock) || 0),
        minStock: Math.max(0, parseFloat(form.minStock) || 0),
        gstRate: Number(form.gstRate) || 0,
        hsn: form.hsn.trim(),
        expiryDate: form.expiryDate,
        description: form.description.trim(),
        imageUrl: form.imageUrl || getCategoryImage(form.categoryName),
      };
      if (editingProduct) {
        await updateProduct(activeShop.id, editingProduct.id, payload);
        pushToast('Product updated.', 'success');
      } else {
        await createProduct(activeShop.id, payload);
        pushToast('Product added to catalog.', 'success');
      }
      setShowProductModal(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (!activeShop) return;
    try {
      await deleteProduct(activeShop.id, p.id);
      pushToast(`Deleted ${p.name}`, 'info');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const handleExportCSV = () => {
    const headers = [
      'Name',
      'Category',
      'Brand',
      'Barcode',
      'SKU',
      'PurchasePrice',
      'SellingPrice',
      'MRP',
      'Unit',
      'Stock',
      'MinStock',
      'GST%',
      'HSN',
      'ExpiryDate',
    ];
    const rows = products.map((p) => [
      p.name,
      p.categoryName,
      p.brand || '',
      p.barcode || '',
      p.sku || '',
      (p.purchasePricePaise / 100).toFixed(2),
      (p.sellingPricePaise / 100).toFixed(2),
      (p.mrpPaise / 100).toFixed(2),
      p.unit,
      p.currentStock,
      p.minStock,
      p.gstRate,
      p.hsn || '',
      p.expiryDate || '',
    ]);
    downloadCSV(`${activeShop?.name || 'smart_dukaan'}_products.csv`, headers, rows);
    pushToast('Exported product catalog CSV.', 'success');
  };

  const handleImportCSV = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeShop) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        pushToast('CSV must contain a header row and at least one product row.', 'error');
        return;
      }
      let imported = 0;
      for (let i = 1; i < Math.min(lines.length, 51); i++) {
        const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
        if (!cols[0]) continue;
        const unitRaw = (cols[8] || 'PCS') as ProductUnit;
        const unit = PRODUCT_UNITS.includes(unitRaw) ? unitRaw : 'PCS';
        const catNameVal = cols[1] || 'Grocery';
        await createProduct(activeShop.id, {
          name: cols[0],
          categoryName: catNameVal,
          brand: cols[2] || '',
          barcode: cols[3] || '',
          sku: cols[4] || '',
          purchasePricePaise: rupeesToPaise(cols[5] || '0'),
          sellingPricePaise: rupeesToPaise(cols[6] || '0'),
          mrpPaise: rupeesToPaise(cols[7] || cols[6] || '0'),
          unit,
          currentStock: Math.max(0, parseFloat(cols[9] || '0') || 0),
          minStock: Math.max(0, parseFloat(cols[10] || '5') || 5),
          gstRate: Math.min(28, Math.max(0, parseFloat(cols[11] || '0') || 0)),
          hsn: cols[12] || '',
          expiryDate: cols[13] || '',
          imageUrl: getCategoryImage(catNameVal),
        });
        imported++;
      }
      pushToast(`Imported ${imported} products from CSV.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'CSV import failed.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop || !catName.trim()) return;
    try {
      if (editingCat) {
        await updateCategory(activeShop.id, editingCat.id, catName.trim(), catDesc.trim());
        pushToast('Category updated.', 'success');
      } else {
        await createCategory(activeShop.id, catName.trim(), catDesc.trim());
        pushToast('Category created.', 'success');
      }
      setShowCatModal(false);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save category.', 'error');
    }
  };

  const handleBulkStockSave = async () => {
    if (!activeShop) return;
    setSavingBulk(true);
    try {
      let updated = 0;
      for (const [productId, newValStr] of Object.entries(bulkEdits)) {
        const prod = products.find((p) => p.id === productId);
        if (!prod) continue;
        const target = Math.max(0, parseFloat(newValStr));
        if (!Number.isFinite(target) || target === prod.currentStock) continue;
        await adjustProductStock(
          activeShop.id,
          productId,
          'adjustment',
          target - prod.currentStock,
          'Bulk stock update'
        );
        updated++;
      }
      pushToast(`Updated stock for ${updated} products.`, 'success');
      setShowBulkModal(false);
      setBulkEdits({});
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Bulk update failed.', 'error');
    } finally {
      setSavingBulk(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#172033] tracking-tight">
            Products & Categories
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            {products.length} products · {categories.length} categories
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('products')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-white text-[#172033] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Products ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('categories')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                activeTab === 'categories'
                  ? 'bg-white text-[#172033] shadow-sm'
                  : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              Categories ({categories.length})
            </button>
          </div>

          {activeTab === 'products' ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleImportCSV}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Import CSV
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => {
                  const init: Record<string, string> = {};
                  products.forEach((p) => {
                    init[p.id] = String(p.currentStock);
                  });
                  setBulkEdits(init);
                  setShowBulkModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#172033] bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                Bulk Stock
              </button>
              <button
                type="button"
                onClick={openAddProduct}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <PackagePlus className="w-4 h-4" />
                Add Product
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingCat(null);
                setCatName('');
                setCatDesc('');
                setShowCatModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4" />
              Add Category
            </button>
          )}
        </div>
      </div>

      {/* PRODUCTS TAB */}
      {activeTab === 'products' && (
        <>
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products by name, barcode, SKU, brand..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="priceAsc">Sort: Price Low → High</option>
              <option value="priceDesc">Sort: Price High → Low</option>
              <option value="stockLow">Sort: Lowest Stock First</option>
            </select>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[#64748B]">
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-3 font-semibold">Category · Brand</th>
                    <th className="py-3 px-3 font-semibold text-right">Purchase</th>
                    <th className="py-3 px-3 font-semibold text-right">Selling</th>
                    <th className="py-3 px-3 font-semibold text-right">MRP</th>
                    <th className="py-3 px-3 font-semibold text-right">GST</th>
                    <th className="py-3 px-3 font-semibold text-right">Stock</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-[#64748B]">
                        No products found. Click "Add Product" to create your first inventory item.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => {
                      const out = p.currentStock <= 0;
                      const low = !out && p.currentStock <= p.minStock;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <img
                                src={p.imageUrl || getCategoryImage(p.categoryName)}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-lg object-cover bg-slate-100 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-[#172033] truncate max-w-[240px]">
                                  {p.name}
                                </div>
                                <div className="text-[11px] font-mono text-[#64748B]">
                                  {[p.sku, p.barcode, p.hsn ? `HSN ${p.hsn}` : '']
                                    .filter(Boolean)
                                    .join(' · ') || p.unit}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-[#64748B]">
                            <span className="text-[#172033] font-medium">{p.categoryName}</span>
                            {p.brand && <span> · {p.brand}</span>}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                            {formatINR(p.purchasePricePaise)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-[#172033]">
                            {formatINR(p.sellingPricePaise)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                            {formatINR(p.mrpPaise)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-[#64748B]">
                            {p.gstRate}%
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums">
                            <div
                              className={`font-semibold ${
                                out
                                  ? 'text-red-600'
                                  : low
                                    ? 'text-amber-700'
                                    : 'text-[#15803D]'
                              }`}
                            >
                              {p.currentStock} {p.unit}
                            </div>
                            <div className="text-[10px] text-[#64748B]">
                              {out ? 'Out of stock' : low ? `Low (min ${p.minStock})` : 'In stock'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditProduct(p)}
                                aria-label={`Edit ${p.name}`}
                                className="p-1.5 text-[#64748B] hover:text-[#15803D] rounded-md hover:bg-slate-100 cursor-pointer"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p)}
                                aria-label={`Delete ${p.name}`}
                                className="p-1.5 text-[#64748B] hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* CATEGORIES TAB */}
      {activeTab === 'categories' && (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => {
            const count = products.filter((p) => p.categoryName === cat.name).length;
            return (
              <div
                key={cat.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-3"
              >
                <div>
                  <h3 className="text-sm font-bold text-[#172033]">{cat.name}</h3>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    {cat.description || 'Product category'}
                  </p>
                  <div className="text-xs font-mono text-[#15803D] font-semibold mt-3">
                    {count} {count === 1 ? 'product' : 'products'}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(cat);
                      setCatName(cat.name);
                      setCatDesc(cat.description || '');
                      setShowCatModal(true);
                    }}
                    className="p-1.5 text-[#64748B] hover:text-[#15803D] rounded-md hover:bg-slate-100 cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => activeShop && deleteCategory(activeShop.id, cat.id)}
                    className="p-1.5 text-[#64748B] hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ADD / EDIT PRODUCT MODAL */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">
                {editingProduct ? 'Edit Product' : 'Add New Product'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(false)}
                className="p-1.5 text-[#64748B] hover:text-[#172033] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="overflow-y-auto p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Fortune Sunlite Refined Oil 1L"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Category *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    list="shop-category-options"
                    value={form.categoryName}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        categoryName: e.target.value,
                        imageUrl: getCategoryImage(e.target.value),
                      })
                    }
                    placeholder="e.g. Grocery, Dairy, Spices"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#15803D]"
                  />
                  <datalist id="shop-category-options">
                    {categories.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Brand</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={form.brand}
                    onChange={(e) => setForm({ ...form, brand: e.target.value })}
                    placeholder="e.g. Fortune, Tata, Amul"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Barcode (EAN/UPC)
                  </label>
                  <input
                    type="text"
                    maxLength={64}
                    value={form.barcode}
                    onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                    placeholder="8901234567890"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">SKU Code</label>
                  <input
                    type="text"
                    maxLength={64}
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    placeholder="GR-OIL-1L"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Purchase Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={form.purchaseRs}
                    onChange={(e) => setForm({ ...form, purchaseRs: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Selling Price (₹) *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={form.sellingRs}
                    onChange={(e) => setForm({ ...form, sellingRs: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">MRP (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.mrpRs}
                    onChange={(e) => setForm({ ...form, mrpRs: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">Unit *</label>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value as ProductUnit })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  >
                    {PRODUCT_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Current Stock *
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={form.currentStock}
                    onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Min Stock Alert
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.minStock}
                    onChange={(e) => setForm({ ...form, minStock: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">GST Slab</label>
                  <select
                    value={form.gstRate}
                    onChange={(e) => setForm({ ...form, gstRate: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono"
                  >
                    {GST_RATES.map((r) => (
                      <option key={r} value={r}>
                        {r}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">HSN Code</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={form.hsn}
                    onChange={(e) => setForm({ ...form, hsn: e.target.value })}
                    placeholder="e.g. 1512"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#172033] mb-1">
                    Expiry Date
                  </label>
                  <input
                    type="date"
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1.5">
                  Product Visual
                </label>
                <div className="flex items-center gap-2">
                  {[
                    { label: 'Grocery', url: STORE_ASSETS.grocery },
                    { label: 'Spices', url: STORE_ASSETS.spices },
                    { label: 'Dairy/Tea', url: STORE_ASSETS.dairy },
                    { label: 'Snacks', url: STORE_ASSETS.snacks },
                  ].map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setForm({ ...form, imageUrl: opt.url })}
                      className={`flex items-center gap-2 p-1.5 pr-3 border rounded-lg text-xs cursor-pointer ${
                        form.imageUrl === opt.url
                          ? 'border-[#15803D] bg-[#15803D]/5 font-semibold text-[#15803D]'
                          : 'border-slate-200 text-[#64748B]'
                      }`}
                    >
                      <img
                        src={opt.url}
                        alt={opt.label}
                        className="w-7 h-7 rounded object-cover"
                      />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] disabled:opacity-60 rounded-lg cursor-pointer"
                >
                  {saving ? 'Saving...' : editingProduct ? 'Update Product' : 'Create Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ADD / EDIT CATEGORY MODAL */}
      {showCatModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">
                {editingCat ? 'Edit Category' : 'New Category'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCatModal(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">
                  Category Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Dry Fruits & Pooja"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#172033] mb-1">Description</label>
                <input
                  type="text"
                  maxLength={200}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                Save Category
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BULK STOCK UPDATE MODAL */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">Bulk Stock Update</h3>
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-6">
              {products.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#172033] truncate">{p.name}</div>
                    <div className="text-xs text-[#64748B]">
                      Current: {p.currentStock} {p.unit}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={bulkEdits[p.id] ?? String(p.currentStock)}
                      onChange={(e) =>
                        setBulkEdits((prev) => ({ ...prev, [p.id]: e.target.value }))
                      }
                      className="w-24 px-2.5 py-1.5 text-xs font-mono text-right border border-slate-200 rounded-lg"
                    />
                    <span className="text-xs text-[#64748B] w-12">{p.unit}</span>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="px-4 py-2 text-xs font-semibold text-[#64748B] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingBulk}
                onClick={handleBulkStockSave}
                className="px-5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg cursor-pointer"
              >
                {savingBulk ? 'Updating...' : 'Apply Stock Updates'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
