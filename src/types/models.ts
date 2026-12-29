import type { Timestamp } from 'firebase/firestore';

export type AppLanguage = 'en' | 'hi' | 'gu';

export type AppRoute =
  | 'dashboard'
  | 'billing'
  | 'products'
  | 'inventory'
  | 'customers'
  | 'reports'
  | 'expenses'
  | 'settings';

export type ProductUnit =
  | 'KG'
  | 'G'
  | 'Litre'
  | 'ML'
  | 'PCS'
  | 'Packet'
  | 'Box'
  | 'Bottle'
  | 'Dozen'
  | 'Bundle';

export const PRODUCT_UNITS: ProductUnit[] = [
  'KG',
  'G',
  'Litre',
  'ML',
  'PCS',
  'Packet',
  'Box',
  'Bottle',
  'Dozen',
  'Bundle',
];

export const EXPENSE_CATEGORIES = [
  'Shop Rent',
  'Electricity & Utilities',
  'Staff Salary',
  'Transport & Freight',
  'Packaging & Bags',
  'Maintenance & Repairs',
  'Marketing & Printing',
  'Other',
] as const;

export const GST_RATES = [0, 5, 12, 18, 28] as const;

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last7'
  | 'last30'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'custom';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  activeShopId?: string;
  language: AppLanguage;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Shop {
  id: string;
  ownerId: string;
  name: string;
  ownerName: string;
  storeType?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstEnabled: boolean;
  gstin?: string;
  defaultGstRate?: number;
  upiId?: string;
  upiMerchantName?: string;
  invoicePrefix: string;
  invoiceCounter: number;
  receiptFooter?: string;
  whatsappTemplate?: string;
  setupComplete: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Category {
  id: string;
  shopId: string;
  ownerId: string;
  name: string;
  description?: string;
  isDefault: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Product {
  id: string;
  shopId: string;
  ownerId: string;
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
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Customer {
  id: string;
  shopId: string;
  ownerId: string;
  name: string;
  phone?: string;
  address?: string;
  notes?: string;
  outstandingPaise: number;
  totalPurchasesPaise: number;
  totalBills: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InvoiceItem {
  productId: string;
  name: string;
  categoryName: string;
  unit: ProductUnit;
  hsn?: string;
  quantity: number;
  purchasePricePaise: number;
  unitPricePaise: number;
  mrpPaise: number;
  discountPaise: number;
  gstRate: number;
  taxablePaise: number;
  gstPaise: number;
  lineTotalPaise: number;
}

export type InvoiceStatus = 'paid' | 'partial' | 'unpaid' | 'cancelled' | 'held';
export type PaymentMode = 'cash' | 'upi' | 'credit' | 'split' | 'other';

export interface Invoice {
  id: string;
  shopId: string;
  ownerId: string;
  invoiceNumber: string;
  dateKey: string;
  hour: number;
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  status: InvoiceStatus;
  items: InvoiceItem[];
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
  paidPaise: number;
  balanceDuePaise: number;
  estimatedCostPaise: number;
  estimatedProfitPaise: number;
  paymentMode: PaymentMode;
  cashPaidPaise: number;
  upiPaidPaise: number;
  creditPaise: number;
  otherPaidPaise: number;
  upiRef?: string;
  isInterstate: boolean;
  notes?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PaymentRecord {
  id: string;
  shopId: string;
  ownerId: string;
  invoiceId?: string;
  invoiceNumber?: string;
  customerId?: string;
  customerName: string;
  amountPaise: number;
  mode: 'cash' | 'upi' | 'credit' | 'other';
  receivedPaise?: number;
  changePaise?: number;
  reference?: string;
  status: 'confirmed' | 'manual_upi_confirmed' | 'pending';
  dateKey: string;
  notes?: string;
  createdAt?: Timestamp;
}

export type MovementType =
  | 'sale'
  | 'purchase'
  | 'stock_in'
  | 'stock_out'
  | 'adjustment'
  | 'return'
  | 'cancel_restore';

export interface InventoryMovement {
  id: string;
  shopId: string;
  ownerId: string;
  productId: string;
  productName: string;
  type: MovementType;
  quantityDelta: number;
  previousStock: number;
  newStock: number;
  unit: string;
  referenceId?: string;
  notes?: string;
  dateKey: string;
  createdAt?: Timestamp;
}

export interface Expense {
  id: string;
  shopId: string;
  ownerId: string;
  name: string;
  category: string;
  amountPaise: number;
  dateKey: string;
  paymentMethod: 'cash' | 'upi' | 'bank' | 'other';
  notes?: string;
  receiptRef?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface DailySummary {
  id: string;
  shopId: string;
  ownerId: string;
  dateKey: string;
  grossSalesPaise: number;
  netSalesPaise: number;
  discountsPaise: number;
  gstPaise: number;
  estimatedProfitPaise: number;
  billCount: number;
  itemsSold: number;
  cashCollectedPaise: number;
  upiCollectedPaise: number;
  creditSalesPaise: number;
  otherCollectedPaise: number;
  expensesPaise: number;
  updatedAt?: Timestamp;
}
