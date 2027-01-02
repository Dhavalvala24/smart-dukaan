import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './config';
import type {
  AppLanguage,
  Customer,
  DailySummary,
  Expense,
  Invoice,
  MovementType,
  PaymentMode,
  Product,
  ProductUnit,
  Shop,
  UserProfile,
} from '../types/models';
import { toDateKey } from '../utils/money';

function cleanStr(val: string | undefined, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User is not authenticated.');
  return uid;
}

// ---------------------------------------------------------------------------
// User & Shop Operations
// ---------------------------------------------------------------------------

export async function ensureUserProfile(): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('Not signed in');
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile = {
      uid: user.uid,
      displayName: cleanStr(user.displayName || user.email?.split('@')[0] || 'Shop Owner', 120),
      email: cleanStr(user.email || 'owner@smartdukaan.in', 200),
      phone: cleanStr(user.phoneNumber || '', 20),
      activeShopId: '',
      language: 'en' as AppLanguage,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return {
      uid: profile.uid,
      displayName: profile.displayName,
      email: profile.email,
      phone: profile.phone,
      activeShopId: '',
      language: 'en',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserLanguage(language: AppLanguage): Promise<void> {
  const uid = requireUid();
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      language,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserShops(): Promise<Shop[]> {
  const uid = requireUid();
  const path = 'shops';
  try {
    const q = query(collection(db, 'shops'), where('ownerId', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Shop, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreateShopInput {
  name: string;
  ownerName: string;
  storeType: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  gstEnabled: boolean;
  gstin: string;
  defaultGstRate: number;
  upiId: string;
  upiMerchantName: string;
  invoicePrefix: string;
  receiptFooter: string;
}

export async function createShopWithOnboarding(input: CreateShopInput): Promise<Shop> {
  const uid = requireUid();
  const shopId = makeDocId('shop');
  const shopPath = `shops/${shopId}`;

  const shopPayload = {
    ownerId: uid,
    name: cleanStr(input.name, 120) || 'My Smart Dukaan',
    ownerName: cleanStr(input.ownerName, 120) || 'Store Owner',
    storeType: cleanStr(input.storeType, 60) || 'Kirana & General Store',
    phone: cleanStr(input.phone, 20),
    address: cleanStr(input.address, 300),
    city: cleanStr(input.city, 80),
    state: cleanStr(input.state, 80),
    pincode: cleanStr(input.pincode, 12),
    gstEnabled: Boolean(input.gstEnabled),
    gstin: cleanStr(input.gstin.toUpperCase(), 20),
    defaultGstRate: Math.min(28, Math.max(0, Number(input.defaultGstRate) || 5)),
    upiId: cleanStr(input.upiId, 100),
    upiMerchantName: cleanStr(input.upiMerchantName || input.name, 120),
    invoicePrefix: cleanStr(input.invoicePrefix.toUpperCase() || 'SD', 16),
    invoiceCounter: 0,
    receiptFooter: cleanStr(
      input.receiptFooter || 'Thank you for shopping with us! Visit again.',
      240
    ),
    whatsappTemplate: cleanStr(
      'Namaste {customerName}! Thank you for shopping at {shopName}. Invoice #{invoiceNumber} for {grandTotal} is ready.',
      500
    ),
    setupComplete: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'shops', shopId), shopPayload);
    await updateDoc(doc(db, 'users', uid), {
      activeShopId: shopId,
      phone: cleanStr(input.phone, 20),
      updatedAt: serverTimestamp(),
    });

    return {
      id: shopId,
      ownerId: uid,
      name: shopPayload.name,
      ownerName: shopPayload.ownerName,
      storeType: shopPayload.storeType,
      phone: shopPayload.phone,
      address: shopPayload.address,
      city: shopPayload.city,
      state: shopPayload.state,
      pincode: shopPayload.pincode,
      gstEnabled: shopPayload.gstEnabled,
      gstin: shopPayload.gstin,
      defaultGstRate: shopPayload.defaultGstRate,
      upiId: shopPayload.upiId,
      upiMerchantName: shopPayload.upiMerchantName,
      invoicePrefix: shopPayload.invoicePrefix,
      invoiceCounter: 0,
      receiptFooter: shopPayload.receiptFooter,
      whatsappTemplate: shopPayload.whatsappTemplate,
      setupComplete: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, shopPath);
  }
}

export async function updateShopSettings(
  shopId: string,
  updates: Partial<
    Pick<
      Shop,
      | 'name'
      | 'ownerName'
      | 'storeType'
      | 'phone'
      | 'address'
      | 'city'
      | 'state'
      | 'pincode'
      | 'gstEnabled'
      | 'gstin'
      | 'defaultGstRate'
      | 'upiId'
      | 'upiMerchantName'
      | 'invoicePrefix'
      | 'receiptFooter'
      | 'whatsappTemplate'
      | 'setupComplete'
    >
  >
): Promise<void> {
  const path = `shops/${shopId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.name !== undefined) payload.name = cleanStr(updates.name, 120);
  if (updates.ownerName !== undefined) payload.ownerName = cleanStr(updates.ownerName, 120);
  if (updates.storeType !== undefined) payload.storeType = cleanStr(updates.storeType, 60);
  if (updates.phone !== undefined) payload.phone = cleanStr(updates.phone, 20);
  if (updates.address !== undefined) payload.address = cleanStr(updates.address, 300);
  if (updates.city !== undefined) payload.city = cleanStr(updates.city, 80);
  if (updates.state !== undefined) payload.state = cleanStr(updates.state, 80);
  if (updates.pincode !== undefined) payload.pincode = cleanStr(updates.pincode, 12);
  if (updates.gstEnabled !== undefined) payload.gstEnabled = Boolean(updates.gstEnabled);
  if (updates.gstin !== undefined) payload.gstin = cleanStr(updates.gstin.toUpperCase(), 20);
  if (updates.defaultGstRate !== undefined) {
    payload.defaultGstRate = Math.min(28, Math.max(0, Number(updates.defaultGstRate) || 0));
  }
  if (updates.upiId !== undefined) payload.upiId = cleanStr(updates.upiId, 100);
  if (updates.upiMerchantName !== undefined) {
    payload.upiMerchantName = cleanStr(updates.upiMerchantName, 120);
  }
  if (updates.invoicePrefix !== undefined) {
    payload.invoicePrefix = cleanStr(updates.invoicePrefix.toUpperCase() || 'SD', 16);
  }
  if (updates.receiptFooter !== undefined) payload.receiptFooter = cleanStr(updates.receiptFooter, 240);
  if (updates.whatsappTemplate !== undefined) {
    payload.whatsappTemplate = cleanStr(updates.whatsappTemplate, 500);
  }
  if (updates.setupComplete !== undefined) payload.setupComplete = Boolean(updates.setupComplete);

  try {
    await updateDoc(doc(db, 'shops', shopId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Category CRUD
// ---------------------------------------------------------------------------

export async function createCategory(
  shopId: string,
  name: string,
  description = ''
): Promise<string> {
  const uid = requireUid();
  const id = makeDocId('cat');
  const path = `shops/${shopId}/categories/${id}`;
  try {
    await setDoc(doc(db, 'shops', shopId, 'categories', id), {
      shopId,
      ownerId: uid,
      name: cleanStr(name, 60),
      description: cleanStr(description, 200),
      isDefault: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  shopId: string,
  categoryId: string,
  name: string,
  description = ''
): Promise<void> {
  const path = `shops/${shopId}/categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'shops', shopId, 'categories', categoryId), {
      name: cleanStr(name, 60),
      description: cleanStr(description, 200),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(shopId: string, categoryId: string): Promise<void> {
  const path = `shops/${shopId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'shops', shopId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Product CRUD & Stock Adjustment
// ---------------------------------------------------------------------------

export interface ProductInput {
  name: string;
  barcode?: string;
  sku?: string;
  categoryId?: string;
  categoryName: string;
  brand?: string;
  purchasePricePaise: number;
  sellingPricePaise: number;
  mrpPaise: number;
  unit: ProductUnit;
  currentStock: number;
  minStock: number;
  gstRate: number;
  hsn?: string;
  expiryDate?: string;
  description?: string;
  imageUrl?: string;
}

export async function createProduct(shopId: string, input: ProductInput): Promise<string> {
  const uid = requireUid();
  const id = makeDocId('prod');
  const path = `shops/${shopId}/products/${id}`;
  try {
    await setDoc(doc(db, 'shops', shopId, 'products', id), {
      shopId,
      ownerId: uid,
      name: cleanStr(input.name, 140),
      barcode: cleanStr(input.barcode, 64),
      sku: cleanStr(input.sku, 64),
      categoryId: cleanStr(input.categoryId, 128),
      categoryName: cleanStr(input.categoryName || 'Grocery', 60),
      brand: cleanStr(input.brand, 80),
      purchasePricePaise: Math.max(0, Math.round(input.purchasePricePaise)),
      sellingPricePaise: Math.max(0, Math.round(input.sellingPricePaise)),
      mrpPaise: Math.max(0, Math.round(input.mrpPaise)),
      unit: input.unit,
      currentStock: Math.max(0, Number(input.currentStock) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      gstRate: Math.min(28, Math.max(0, Number(input.gstRate) || 0)),
      hsn: cleanStr(input.hsn, 20),
      expiryDate: cleanStr(input.expiryDate, 20),
      description: cleanStr(input.description, 400),
      imageUrl: cleanStr(input.imageUrl, 500),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProduct(
  shopId: string,
  productId: string,
  input: ProductInput
): Promise<void> {
  const path = `shops/${shopId}/products/${productId}`;
  try {
    await updateDoc(doc(db, 'shops', shopId, 'products', productId), {
      name: cleanStr(input.name, 140),
      barcode: cleanStr(input.barcode, 64),
      sku: cleanStr(input.sku, 64),
      categoryId: cleanStr(input.categoryId, 128),
      categoryName: cleanStr(input.categoryName || 'Grocery', 60),
      brand: cleanStr(input.brand, 80),
      purchasePricePaise: Math.max(0, Math.round(input.purchasePricePaise)),
      sellingPricePaise: Math.max(0, Math.round(input.sellingPricePaise)),
      mrpPaise: Math.max(0, Math.round(input.mrpPaise)),
      unit: input.unit,
      currentStock: Math.max(0, Number(input.currentStock) || 0),
      minStock: Math.max(0, Number(input.minStock) || 0),
      gstRate: Math.min(28, Math.max(0, Number(input.gstRate) || 0)),
      hsn: cleanStr(input.hsn, 20),
      expiryDate: cleanStr(input.expiryDate, 20),
      description: cleanStr(input.description, 400),
      imageUrl: cleanStr(input.imageUrl, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProduct(shopId: string, productId: string): Promise<void> {
  const path = `shops/${shopId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'shops', shopId, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function adjustProductStock(
  shopId: string,
  productId: string,
  type: MovementType,
  quantityDelta: number,
  notes: string,
  referenceId = ''
): Promise<void> {
  const uid = requireUid();
  const path = `shops/${shopId}/products/${productId}`;
  const dateKey = toDateKey();
  const movId = makeDocId('mov');

  try {
    await runTransaction(db, async (tx) => {
      const prodRef = doc(db, 'shops', shopId, 'products', productId);
      const prodSnap = await tx.get(prodRef);
      if (!prodSnap.exists()) throw new Error('Product not found');
      const prod = prodSnap.data() as Product;
      const previousStock = Number(prod.currentStock) || 0;
      const newStock = Math.max(0, Math.round((previousStock + quantityDelta) * 1000) / 1000);

      tx.update(prodRef, {
        currentStock: newStock,
        updatedAt: serverTimestamp(),
      });

      const movRef = doc(db, 'shops', shopId, 'inventory_movements', movId);
      tx.set(movRef, {
        shopId,
        ownerId: uid,
        productId,
        productName: cleanStr(prod.name, 140),
        type,
        quantityDelta: Math.round((newStock - previousStock) * 1000) / 1000,
        previousStock,
        newStock,
        unit: prod.unit,
        referenceId: cleanStr(referenceId, 128),
        notes: cleanStr(notes, 240),
        dateKey,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface BatchImportResult {
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  categoriesCreatedCount: number;
}

export async function batchImportProducts(params: {
  shopId: string;
  items: Array<ProductInput & { existingProductId?: string }>;
  existingCategories: Array<{ id: string; name: string }>;
  duplicateMode: 'skip' | 'update';
  onProgress?: (done: number, total: number) => void;
}): Promise<BatchImportResult> {
  const uid = requireUid();
  const path = `shops/${params.shopId}/products`;
  const result: BatchImportResult = {
    createdCount: 0,
    updatedCount: 0,
    skippedCount: 0,
    categoriesCreatedCount: 0,
  };

  // Deduplicate existing category lookup (case-insensitive)
  const categoryMap = new Map<string, string>();
  for (const cat of params.existingCategories) {
    categoryMap.set(cat.name.trim().toLowerCase(), cat.id);
  }

  // Collect any new categories needed (respecting maxLen 60)
  const pendingCategories: Array<{ id: string; name: string; key: string }> = [];
  for (const item of params.items) {
    const cleanCat = cleanStr(item.categoryName || 'General', 60) || 'General';
    const key = cleanCat.toLowerCase();
    if (!categoryMap.has(key)) {
      const catId = makeDocId('cat');
      categoryMap.set(key, catId);
      pendingCategories.push({ id: catId, name: cleanCat, key });
    }
  }

  type Op = { kind: 'cat'; id: string; name: string } | { kind: 'create'; data: Record<string, unknown>; id: string } | { kind: 'update'; id: string; data: Record<string, unknown> };
  const ops: Op[] = [];

  for (const cat of pendingCategories) {
    ops.push({ kind: 'cat', id: cat.id, name: cat.name });
  }

  for (const input of params.items) {
    const name = cleanStr(input.name, 140);
    if (!name) {
      result.skippedCount++;
      continue;
    }

    const catName = cleanStr(input.categoryName || 'General', 60) || 'General';
    const categoryId = cleanStr(input.categoryId || categoryMap.get(catName.toLowerCase()) || '', 128);
    const baseFields = {
      name,
      barcode: cleanStr(input.barcode, 64),
      sku: cleanStr(input.sku, 64),
      categoryId,
      categoryName: catName,
      brand: cleanStr(input.brand, 80),
      purchasePricePaise: Math.min(1000000000, Math.max(0, Math.round(Number(input.purchasePricePaise) || 0))),
      sellingPricePaise: Math.min(1000000000, Math.max(0, Math.round(Number(input.sellingPricePaise) || 0))),
      mrpPaise: Math.min(1000000000, Math.max(0, Math.round(Number(input.mrpPaise) || 0))),
      unit: input.unit,
      currentStock: Math.min(10000000, Math.max(0, Number(input.currentStock) || 0)),
      minStock: Math.min(10000000, Math.max(0, Number(input.minStock) || 0)),
      gstRate: Math.min(28, Math.max(0, Number(input.gstRate) || 0)),
      hsn: cleanStr(input.hsn, 20),
      expiryDate: cleanStr(input.expiryDate, 20),
      description: cleanStr(input.description, 400),
      imageUrl: cleanStr(input.imageUrl, 500),
    };

    if (input.existingProductId) {
      if (params.duplicateMode === 'update') {
        ops.push({
          kind: 'update',
          id: input.existingProductId,
          data: {
            ...baseFields,
            updatedAt: serverTimestamp(),
          },
        });
        result.updatedCount++;
      } else {
        result.skippedCount++;
      }
    } else {
      const prodId = makeDocId('prod');
      ops.push({
        kind: 'create',
        id: prodId,
        data: {
          shopId: params.shopId,
          ownerId: uid,
          ...baseFields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      result.createdCount++;
    }
  }

  result.categoriesCreatedCount = pendingCategories.length;

  // Commit in chunks of 400 (Firestore hard limit is 500 writes/batch)
  const CHUNK_SIZE = 400;
  try {
    let done = 0;
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.kind === 'cat') {
          batch.set(doc(db, 'shops', params.shopId, 'categories', op.id), {
            shopId: params.shopId,
            ownerId: uid,
            name: op.name,
            description: '',
            isDefault: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else if (op.kind === 'create') {
          batch.set(doc(db, 'shops', params.shopId, 'products', op.id), op.data);
        } else {
          batch.update(doc(db, 'shops', params.shopId, 'products', op.id), op.data);
        }
      }
      await batch.commit();
      done += chunk.length;
      params.onProgress?.(done, ops.length);
    }
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Customer CRUD & Udhaar Collection
// ---------------------------------------------------------------------------

export interface CustomerInput {
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
}

export async function createCustomer(shopId: string, input: CustomerInput): Promise<string> {
  const uid = requireUid();
  const id = makeDocId('cust');
  const path = `shops/${shopId}/customers/${id}`;
  try {
    await setDoc(doc(db, 'shops', shopId, 'customers', id), {
      shopId,
      ownerId: uid,
      name: cleanStr(input.name, 120),
      phone: cleanStr(input.phone, 20),
      address: cleanStr(input.address, 300),
      notes: cleanStr(input.notes, 300),
      outstandingPaise: 0,
      totalPurchasesPaise: 0,
      totalBills: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCustomer(
  shopId: string,
  customerId: string,
  input: CustomerInput
): Promise<void> {
  const path = `shops/${shopId}/customers/${customerId}`;
  try {
    await updateDoc(doc(db, 'shops', shopId, 'customers', customerId), {
      name: cleanStr(input.name, 120),
      phone: cleanStr(input.phone, 20),
      address: cleanStr(input.address, 300),
      notes: cleanStr(input.notes, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomer(shopId: string, customerId: string): Promise<void> {
  const path = `shops/${shopId}/customers/${customerId}`;
  try {
    await deleteDoc(doc(db, 'shops', shopId, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function collectUdhaarPayment(params: {
  shopId: string;
  customerId: string;
  amountPaise: number;
  mode: 'cash' | 'upi' | 'other';
  reference?: string;
  notes?: string;
  invoiceId?: string;
}): Promise<void> {
  const uid = requireUid();
  const dateKey = toDateKey();
  const paymentId = makeDocId('pay');
  const path = `shops/${params.shopId}/customers/${params.customerId}`;

  try {
    await runTransaction(db, async (tx) => {
      const custRef = doc(db, 'shops', params.shopId, 'customers', params.customerId);
      const summaryRef = doc(db, 'shops', params.shopId, 'daily_summaries', dateKey);
      const invRef = params.invoiceId
        ? doc(db, 'shops', params.shopId, 'invoices', params.invoiceId)
        : null;

      const custSnap = await tx.get(custRef);
      const summarySnap = await tx.get(summaryRef);
      const invSnap = invRef ? await tx.get(invRef) : null;

      if (!custSnap.exists()) throw new Error('Customer not found');
      const cust = custSnap.data() as Customer;
      const collect = Math.min(
        Math.max(1, Math.round(params.amountPaise)),
        Math.max(0, cust.outstandingPaise)
      );
      if (collect <= 0) throw new Error('No outstanding Udhaar balance to collect.');

      tx.update(custRef, {
        outstandingPaise: Math.max(0, cust.outstandingPaise - collect),
        updatedAt: serverTimestamp(),
      });

      let invNumber = '';
      if (invRef && invSnap && invSnap.exists()) {
        const inv = invSnap.data() as Invoice;
        invNumber = inv.invoiceNumber;
        if (inv.status === 'unpaid' || inv.status === 'partial') {
          const applied = Math.min(collect, inv.balanceDuePaise);
          const nextPaid = inv.paidPaise + applied;
          const nextBalance = Math.max(0, inv.balanceDuePaise - applied);
          tx.update(invRef, {
            status: nextBalance === 0 ? 'paid' : 'partial',
            paidPaise: nextPaid,
            balanceDuePaise: nextBalance,
            cashPaidPaise: inv.cashPaidPaise + (params.mode === 'cash' ? applied : 0),
            upiPaidPaise: inv.upiPaidPaise + (params.mode === 'upi' ? applied : 0),
            creditPaise: nextBalance,
            otherPaidPaise: inv.otherPaidPaise + (params.mode === 'other' ? applied : 0),
            upiRef: cleanStr(params.reference || inv.upiRef || '', 80),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(doc(db, 'shops', params.shopId, 'payments', paymentId), {
        shopId: params.shopId,
        ownerId: uid,
        invoiceId: cleanStr(params.invoiceId, 128),
        invoiceNumber: cleanStr(invNumber, 40),
        customerId: params.customerId,
        customerName: cleanStr(cust.name, 120),
        amountPaise: collect,
        mode: params.mode,
        receivedPaise: collect,
        changePaise: 0,
        reference: cleanStr(params.reference, 80),
        status: params.mode === 'upi' ? 'manual_upi_confirmed' : 'confirmed',
        dateKey,
        notes: cleanStr(params.notes || 'Udhaar payment collected', 240),
        createdAt: serverTimestamp(),
      });

      const addCash = params.mode === 'cash' ? collect : 0;
      const addUpi = params.mode === 'upi' ? collect : 0;
      const addOther = params.mode === 'other' ? collect : 0;

      if (summarySnap.exists()) {
        const s = summarySnap.data() as DailySummary;
        tx.update(summaryRef, {
          cashCollectedPaise: s.cashCollectedPaise + addCash,
          upiCollectedPaise: s.upiCollectedPaise + addUpi,
          otherCollectedPaise: s.otherCollectedPaise + addOther,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(summaryRef, {
          shopId: params.shopId,
          ownerId: uid,
          dateKey,
          grossSalesPaise: 0,
          netSalesPaise: 0,
          discountsPaise: 0,
          gstPaise: 0,
          estimatedProfitPaise: 0,
          billCount: 0,
          itemsSold: 0,
          cashCollectedPaise: addCash,
          upiCollectedPaise: addUpi,
          creditSalesPaise: 0,
          otherCollectedPaise: addOther,
          expensesPaise: 0,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Atomic POS Billing Checkout, Hold Bill & Invoice Cancellation
// ---------------------------------------------------------------------------

export interface FinalizeSaleInput {
  shopId: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: Invoice['items'];
  itemCount: number;
  subtotalPaise: number;
  itemDiscountPaise: number;
  overallDiscountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  grandTotalPaise: number;
  estimatedCostPaise: number;
  estimatedProfitPaise: number;
  paymentMode: PaymentMode;
  cashPaidPaise: number;
  upiPaidPaise: number;
  creditPaise: number;
  otherPaidPaise: number;
  cashReceivedPaise?: number;
  upiRef?: string;
  isInterstate: boolean;
  notes?: string;
  resumedHeldInvoiceId?: string;
}

export async function finalizeSaleTransaction(input: FinalizeSaleInput): Promise<Invoice> {
  const uid = requireUid();
  const now = new Date();
  const dateKey = toDateKey(now);
  const hour = now.getHours();
  const invoiceId = makeDocId('inv');
  const path = `shops/${input.shopId}/invoices/${invoiceId}`;

  const toInt = (val: unknown): number => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.round(n) : 0;
  };
  const toNonNegInt = (val: unknown): number => Math.max(0, toInt(val));
  const toNonNegQty = (val: unknown): number => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0;
  };

  const cashPaidPaise = toNonNegInt(input.cashPaidPaise);
  const upiPaidPaise = toNonNegInt(input.upiPaidPaise);
  const otherPaidPaise = toNonNegInt(input.otherPaidPaise);
  const grandTotalPaise = toNonNegInt(input.grandTotalPaise);
  const subtotalPaise = toNonNegInt(input.subtotalPaise);
  const itemDiscountPaise = toNonNegInt(input.itemDiscountPaise);
  const overallDiscountPaise = toNonNegInt(input.overallDiscountPaise);
  const taxablePaise = toNonNegInt(input.taxablePaise);
  const cgstPaise = toNonNegInt(input.cgstPaise);
  const sgstPaise = toNonNegInt(input.sgstPaise);
  const igstPaise = toNonNegInt(input.igstPaise);
  const totalGstPaise = toNonNegInt(input.totalGstPaise);
  const estimatedCostPaise = toNonNegInt(input.estimatedCostPaise);
  const estimatedProfitPaise = toInt(input.estimatedProfitPaise);
  const itemCount = Math.min(100000, toNonNegQty(input.itemCount));

  const sanitizedItems: Invoice['items'] = input.items.slice(0, 50).map((it) => ({
    productId: cleanStr(it.productId, 128),
    name: cleanStr(it.name, 140) || 'Product',
    categoryName: cleanStr(it.categoryName, 60) || 'General',
    unit: (cleanStr(it.unit, 20) || 'PCS') as ProductUnit,
    hsn: cleanStr(it.hsn, 20),
    quantity: Math.max(0.01, toNonNegQty(it.quantity)),
    purchasePricePaise: toNonNegInt(it.purchasePricePaise),
    unitPricePaise: toNonNegInt(it.unitPricePaise),
    mrpPaise: toNonNegInt(it.mrpPaise),
    discountPaise: toNonNegInt(it.discountPaise),
    gstRate: Math.min(28, Math.max(0, Number(it.gstRate) || 0)),
    taxablePaise: toNonNegInt(it.taxablePaise),
    gstPaise: toNonNegInt(it.gstPaise),
    lineTotalPaise: toNonNegInt(it.lineTotalPaise),
  }));

  if (sanitizedItems.length === 0) {
    throw new Error('Add at least one product before generating an invoice.');
  }

  const paidPaise = cashPaidPaise + upiPaidPaise + otherPaidPaise;
  const balanceDuePaise = Math.max(0, grandTotalPaise - paidPaise);
  const creditPaise = balanceDuePaise;

  const status: Invoice['status'] =
    balanceDuePaise === 0 ? 'paid' : paidPaise > 0 ? 'partial' : 'unpaid';

  try {
    let createdInvoice: Invoice | null = null;

    await runTransaction(db, async (tx) => {
      // 1. ALL READS FIRST
      const shopRef = doc(db, 'shops', input.shopId);
      const summaryRef = doc(db, 'shops', input.shopId, 'daily_summaries', dateKey);
      const custRef = input.customerId
        ? doc(db, 'shops', input.shopId, 'customers', input.customerId)
        : null;
      const heldRef = input.resumedHeldInvoiceId
        ? doc(db, 'shops', input.shopId, 'invoices', input.resumedHeldInvoiceId)
        : null;

      const shopSnap = await tx.get(shopRef);
      if (!shopSnap.exists()) throw new Error('Shop not found');
      const shop = shopSnap.data() as Shop;

      const summarySnap = await tx.get(summaryRef);
      const custSnap = custRef ? await tx.get(custRef) : null;
      const heldSnap = heldRef ? await tx.get(heldRef) : null;

      // Aggregate unique product IDs to prevent duplicate reads/deductions
      const qtyByProduct = new Map<string, number>();
      for (const item of sanitizedItems) {
        if (!item.productId) continue;
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
      }

      const prodSnaps = new Map<string, { ref: ReturnType<typeof doc>; data: Product }>();
      for (const productId of qtyByProduct.keys()) {
        const pRef = doc(db, 'shops', input.shopId, 'products', productId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists()) {
          prodSnaps.set(productId, { ref: pRef, data: pSnap.data() as Product });
        }
      }

      // 2. ALL WRITES AFTER READS
      const rawCounter = Number(shop.invoiceCounter);
      const currentCounter =
        Number.isInteger(rawCounter) && rawCounter >= 0 && rawCounter < 100000000
          ? rawCounter
          : 0;
      const nextCounter = currentCounter + 1;
      const prefix = cleanStr(shop.invoicePrefix, 16) || 'SD';
      const invoiceNumber = cleanStr(`${prefix}-${String(nextCounter).padStart(4, '0')}`, 40);

      tx.update(shopRef, {
        invoiceCounter: nextCounter,
        updatedAt: serverTimestamp(),
      });

      const customerName = cleanStr(input.customerName, 120) || 'Walk-in Customer';
      const invoicePayload = {
        shopId: input.shopId,
        ownerId: uid,
        invoiceNumber,
        dateKey,
        hour,
        customerId: cleanStr(input.customerId, 128),
        customerName,
        customerPhone: cleanStr(input.customerPhone, 20),
        status,
        items: sanitizedItems,
        itemCount,
        subtotalPaise,
        itemDiscountPaise,
        overallDiscountPaise,
        taxablePaise,
        cgstPaise,
        sgstPaise,
        igstPaise,
        totalGstPaise,
        grandTotalPaise,
        paidPaise,
        balanceDuePaise,
        estimatedCostPaise,
        estimatedProfitPaise,
        paymentMode: input.paymentMode,
        cashPaidPaise,
        upiPaidPaise,
        creditPaise,
        otherPaidPaise,
        upiRef: cleanStr(input.upiRef, 80),
        isInterstate: Boolean(input.isInterstate),
        notes: cleanStr(input.notes, 300),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(doc(db, 'shops', input.shopId, 'invoices', invoiceId), invoicePayload);

      // Stock deductions + audit trail
      for (const [productId, soldQty] of qtyByProduct.entries()) {
        const entry = prodSnaps.get(productId);
        if (!entry) continue;
        const previousStock = Math.max(0, Number(entry.data.currentStock) || 0);
        const newStock = Math.max(0, Math.round((previousStock - soldQty) * 1000) / 1000);
        tx.update(entry.ref, {
          currentStock: newStock,
          updatedAt: serverTimestamp(),
        });
        const movId = makeDocId('mov');
        tx.set(doc(db, 'shops', input.shopId, 'inventory_movements', movId), {
          shopId: input.shopId,
          ownerId: uid,
          productId,
          productName: cleanStr(entry.data.name, 140) || 'Product',
          type: 'sale',
          quantityDelta: -Math.round(soldQty * 1000) / 1000,
          previousStock,
          newStock,
          unit: cleanStr(entry.data.unit, 20) || 'PCS',
          referenceId: invoiceNumber,
          notes: cleanStr(`Sold via ${invoiceNumber}`, 240),
          dateKey,
          createdAt: serverTimestamp(),
        });
      }

      // Separate payment records per tender mode
      if (cashPaidPaise > 0) {
        const payId = makeDocId('pay');
        const received = Math.max(cashPaidPaise, toNonNegInt(input.cashReceivedPaise || cashPaidPaise));
        tx.set(doc(db, 'shops', input.shopId, 'payments', payId), {
          shopId: input.shopId,
          ownerId: uid,
          invoiceId,
          invoiceNumber,
          customerId: cleanStr(input.customerId, 128),
          customerName,
          amountPaise: cashPaidPaise,
          mode: 'cash',
          receivedPaise: received,
          changePaise: Math.max(0, received - cashPaidPaise),
          reference: '',
          status: 'confirmed',
          dateKey,
          notes: cleanStr(`Cash payment for ${invoiceNumber}`, 240),
          createdAt: serverTimestamp(),
        });
      }

      if (upiPaidPaise > 0) {
        const payId = makeDocId('pay');
        tx.set(doc(db, 'shops', input.shopId, 'payments', payId), {
          shopId: input.shopId,
          ownerId: uid,
          invoiceId,
          invoiceNumber,
          customerId: cleanStr(input.customerId, 128),
          customerName,
          amountPaise: upiPaidPaise,
          mode: 'upi',
          receivedPaise: upiPaidPaise,
          changePaise: 0,
          reference: cleanStr(input.upiRef, 80),
          status: 'manual_upi_confirmed',
          dateKey,
          notes: cleanStr(`UPI payment for ${invoiceNumber}`, 240),
          createdAt: serverTimestamp(),
        });
      }

      if (otherPaidPaise > 0) {
        const payId = makeDocId('pay');
        tx.set(doc(db, 'shops', input.shopId, 'payments', payId), {
          shopId: input.shopId,
          ownerId: uid,
          invoiceId,
          invoiceNumber,
          customerId: cleanStr(input.customerId, 128),
          customerName,
          amountPaise: otherPaidPaise,
          mode: 'other',
          receivedPaise: otherPaidPaise,
          changePaise: 0,
          reference: cleanStr(input.upiRef, 80),
          status: 'confirmed',
          dateKey,
          notes: cleanStr(`Other payment for ${invoiceNumber}`, 240),
          createdAt: serverTimestamp(),
        });
      }

      // Customer stats & Udhaar update
      if (custRef && custSnap && custSnap.exists()) {
        const c = custSnap.data() as Customer;
        tx.update(custRef, {
          outstandingPaise: toNonNegInt((Number(c.outstandingPaise) || 0) + creditPaise),
          totalPurchasesPaise: toNonNegInt((Number(c.totalPurchasesPaise) || 0) + grandTotalPaise),
          totalBills: toNonNegInt((Number(c.totalBills) || 0) + 1),
          updatedAt: serverTimestamp(),
        });
      }

      // Daily summary rollup
      const totalDisc = itemDiscountPaise + overallDiscountPaise;
      if (summarySnap.exists()) {
        const s = summarySnap.data() as DailySummary;
        tx.update(summaryRef, {
          grossSalesPaise: toNonNegInt((Number(s.grossSalesPaise) || 0) + subtotalPaise),
          netSalesPaise: toNonNegInt((Number(s.netSalesPaise) || 0) + grandTotalPaise),
          discountsPaise: toNonNegInt((Number(s.discountsPaise) || 0) + totalDisc),
          gstPaise: toNonNegInt((Number(s.gstPaise) || 0) + totalGstPaise),
          estimatedProfitPaise: toInt((Number(s.estimatedProfitPaise) || 0) + estimatedProfitPaise),
          billCount: toNonNegInt((Number(s.billCount) || 0) + 1),
          itemsSold: Math.round(((Number(s.itemsSold) || 0) + itemCount) * 1000) / 1000,
          cashCollectedPaise: toNonNegInt((Number(s.cashCollectedPaise) || 0) + cashPaidPaise),
          upiCollectedPaise: toNonNegInt((Number(s.upiCollectedPaise) || 0) + upiPaidPaise),
          creditSalesPaise: toNonNegInt((Number(s.creditSalesPaise) || 0) + creditPaise),
          otherCollectedPaise: toNonNegInt((Number(s.otherCollectedPaise) || 0) + otherPaidPaise),
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(summaryRef, {
          shopId: input.shopId,
          ownerId: uid,
          dateKey,
          grossSalesPaise: subtotalPaise,
          netSalesPaise: grandTotalPaise,
          discountsPaise: totalDisc,
          gstPaise: totalGstPaise,
          estimatedProfitPaise,
          billCount: 1,
          itemsSold: itemCount,
          cashCollectedPaise: cashPaidPaise,
          upiCollectedPaise: upiPaidPaise,
          creditSalesPaise: creditPaise,
          otherCollectedPaise: otherPaidPaise,
          expensesPaise: 0,
          updatedAt: serverTimestamp(),
        });
      }

      // Remove held bill only if it still exists with status 'held'
      if (heldRef && heldSnap && heldSnap.exists() && heldSnap.data().status === 'held') {
        tx.delete(heldRef);
      }

      createdInvoice = {
        id: invoiceId,
        ...invoicePayload,
        createdAt: undefined,
        updatedAt: undefined,
      };
    });

    if (!createdInvoice) throw new Error('Failed to create invoice.');
    return createdInvoice;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveHeldBill(input: {
  shopId: string;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  items: Invoice['items'];
  itemCount: number;
  subtotalPaise: number;
  itemDiscountPaise: number;
  overallDiscountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  grandTotalPaise: number;
  estimatedCostPaise: number;
  estimatedProfitPaise: number;
  isInterstate: boolean;
  notes?: string;
}): Promise<string> {
  const uid = requireUid();
  const now = new Date();
  const id = makeDocId('hold');
  const path = `shops/${input.shopId}/invoices/${id}`;
  try {
    await setDoc(doc(db, 'shops', input.shopId, 'invoices', id), {
      shopId: input.shopId,
      ownerId: uid,
      invoiceNumber: `HOLD-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`,
      dateKey: toDateKey(now),
      hour: now.getHours(),
      customerId: cleanStr(input.customerId, 128),
      customerName: cleanStr(input.customerName || 'Walk-in Customer', 120),
      customerPhone: cleanStr(input.customerPhone, 20),
      status: 'held',
      items: input.items.slice(0, 50),
      itemCount: input.itemCount,
      subtotalPaise: Math.round(input.subtotalPaise),
      itemDiscountPaise: Math.round(input.itemDiscountPaise),
      overallDiscountPaise: Math.round(input.overallDiscountPaise),
      taxablePaise: Math.round(input.taxablePaise),
      cgstPaise: Math.round(input.cgstPaise),
      sgstPaise: Math.round(input.sgstPaise),
      igstPaise: Math.round(input.igstPaise),
      totalGstPaise: Math.round(input.totalGstPaise),
      grandTotalPaise: Math.round(input.grandTotalPaise),
      paidPaise: 0,
      balanceDuePaise: Math.round(input.grandTotalPaise),
      estimatedCostPaise: Math.round(input.estimatedCostPaise),
      estimatedProfitPaise: Math.round(input.estimatedProfitPaise),
      paymentMode: 'cash',
      cashPaidPaise: 0,
      upiPaidPaise: 0,
      creditPaise: 0,
      otherPaidPaise: 0,
      upiRef: '',
      isInterstate: Boolean(input.isInterstate),
      notes: cleanStr(input.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteHeldBill(shopId: string, invoiceId: string): Promise<void> {
  const path = `shops/${shopId}/invoices/${invoiceId}`;
  try {
    await deleteDoc(doc(db, 'shops', shopId, 'invoices', invoiceId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function cancelInvoiceTransaction(
  shopId: string,
  invoiceId: string,
  reason = 'Cancelled by shop owner'
): Promise<void> {
  const uid = requireUid();
  const dateKey = toDateKey();
  const path = `shops/${shopId}/invoices/${invoiceId}`;

  try {
    await runTransaction(db, async (tx) => {
      const invRef = doc(db, 'shops', shopId, 'invoices', invoiceId);
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists()) throw new Error('Invoice not found');
      const inv = invSnap.data() as Invoice;
      if (inv.status === 'cancelled') throw new Error('Invoice is already cancelled.');

      const custRef = inv.customerId
        ? doc(db, 'shops', shopId, 'customers', inv.customerId)
        : null;
      const custSnap = custRef ? await tx.get(custRef) : null;

      const qtyByProduct = new Map<string, number>();
      for (const item of inv.items) {
        qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
      }

      const prodSnaps = new Map<string, { ref: ReturnType<typeof doc>; data: Product }>();
      for (const productId of qtyByProduct.keys()) {
        const pRef = doc(db, 'shops', shopId, 'products', productId);
        const pSnap = await tx.get(pRef);
        if (pSnap.exists()) {
          prodSnaps.set(productId, { ref: pRef, data: pSnap.data() as Product });
        }
      }

      // Mark invoice cancelled (terminal state)
      tx.update(invRef, {
        status: 'cancelled',
        notes: cleanStr(reason, 300),
        updatedAt: serverTimestamp(),
      });

      // Restore stock & log movements
      for (const [productId, qty] of qtyByProduct.entries()) {
        const entry = prodSnaps.get(productId);
        if (!entry) continue;
        const previousStock = Number(entry.data.currentStock) || 0;
        const newStock = Math.round((previousStock + qty) * 1000) / 1000;
        tx.update(entry.ref, {
          currentStock: newStock,
          updatedAt: serverTimestamp(),
        });
        const movId = makeDocId('mov');
        tx.set(doc(db, 'shops', shopId, 'inventory_movements', movId), {
          shopId,
          ownerId: uid,
          productId,
          productName: cleanStr(entry.data.name, 140),
          type: 'cancel_restore',
          quantityDelta: Math.round(qty * 1000) / 1000,
          previousStock,
          newStock,
          unit: entry.data.unit,
          referenceId: inv.invoiceNumber,
          notes: `Stock restored on cancel of ${inv.invoiceNumber}`,
          dateKey,
          createdAt: serverTimestamp(),
        });
      }

      // Reduce customer Udhaar if unpaid balance existed
      if (custRef && custSnap && custSnap.exists() && inv.balanceDuePaise > 0) {
        const c = custSnap.data() as Customer;
        tx.update(custRef, {
          outstandingPaise: Math.max(0, c.outstandingPaise - inv.balanceDuePaise),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Expense CRUD
// ---------------------------------------------------------------------------

export interface ExpenseInput {
  name: string;
  category: string;
  amountPaise: number;
  dateKey: string;
  paymentMethod: 'cash' | 'upi' | 'bank' | 'other';
  notes?: string;
  receiptRef?: string;
}

export async function createExpense(shopId: string, input: ExpenseInput): Promise<string> {
  const uid = requireUid();
  const id = makeDocId('exp');
  const path = `shops/${shopId}/expenses/${id}`;
  const amount = Math.max(1, Math.round(input.amountPaise));
  const dateKey = input.dateKey && input.dateKey.length === 10 ? input.dateKey : toDateKey();

  try {
    await runTransaction(db, async (tx) => {
      const summaryRef = doc(db, 'shops', shopId, 'daily_summaries', dateKey);
      const summarySnap = await tx.get(summaryRef);

      tx.set(doc(db, 'shops', shopId, 'expenses', id), {
        shopId,
        ownerId: uid,
        name: cleanStr(input.name, 140),
        category: cleanStr(input.category, 60),
        amountPaise: amount,
        dateKey,
        paymentMethod: input.paymentMethod,
        notes: cleanStr(input.notes, 300),
        receiptRef: cleanStr(input.receiptRef, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (summarySnap.exists()) {
        const s = summarySnap.data() as DailySummary;
        tx.update(summaryRef, {
          expensesPaise: s.expensesPaise + amount,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(summaryRef, {
          shopId,
          ownerId: uid,
          dateKey,
          grossSalesPaise: 0,
          netSalesPaise: 0,
          discountsPaise: 0,
          gstPaise: 0,
          estimatedProfitPaise: 0,
          billCount: 0,
          itemsSold: 0,
          cashCollectedPaise: 0,
          upiCollectedPaise: 0,
          creditSalesPaise: 0,
          otherCollectedPaise: 0,
          expensesPaise: amount,
          updatedAt: serverTimestamp(),
        });
      }
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteExpense(shopId: string, expense: Expense): Promise<void> {
  const path = `shops/${shopId}/expenses/${expense.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const summaryRef = doc(db, 'shops', shopId, 'daily_summaries', expense.dateKey);
      const summarySnap = await tx.get(summaryRef);

      tx.delete(doc(db, 'shops', shopId, 'expenses', expense.id));
      if (summarySnap.exists()) {
        const s = summarySnap.data() as DailySummary;
        tx.update(summaryRef, {
          expensesPaise: Math.max(0, s.expensesPaise - expense.amountPaise),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
