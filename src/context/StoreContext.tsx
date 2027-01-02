import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase/config';
import {
  ensureUserProfile,
  fetchUserShops,
  updateUserLanguage,
} from '../firebase/repository';
import type {
  AppLanguage,
  Category,
  Customer,
  DailySummary,
  Expense,
  InventoryMovement,
  Invoice,
  PaymentRecord,
  Product,
  Shop,
  UserProfile,
} from '../types/models';

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  shops: Shop[];
  activeShop: Shop | null;
  loadingShopData: boolean;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => Promise<void>;
  categories: Category[];
  products: Product[];
  customers: Customer[];
  invoices: Invoice[];
  payments: PaymentRecord[];
  movements: InventoryMovement[];
  expenses: Expense[];
  dailySummaries: DailySummary[];
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  refreshShops: (selectShopId?: string) => Promise<void>;
  selectShop: (shopId: string) => void;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [shops, setShops] = useState<Shop[]>([]);
  const [activeShopId, setActiveShopId] = useState<string>('');
  const [activeShop, setActiveShop] = useState<Shop | null>(null);
  const [loadingShopData, setLoadingShopData] = useState(false);
  const [language, setLanguageState] = useState<AppLanguage>('en');

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [dailySummaries, setDailySummaries] = useState<DailySummary[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshShops = useCallback(async (selectId?: string) => {
    const list = await fetchUserShops();
    setShops(list);
    if (selectId) {
      setActiveShopId(selectId);
      const found = list.find((s) => s.id === selectId) || null;
      setActiveShop(found);
    } else if (list.length > 0) {
      setActiveShopId((prev) => {
        const chosen = list.find((s) => s.id === prev)?.id || list[0].id;
        setActiveShop(list.find((s) => s.id === chosen) || list[0]);
        return chosen;
      });
    } else {
      setActiveShopId('');
      setActiveShop(null);
    }
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setShops([]);
        setActiveShopId('');
        setActiveShop(null);
        setCategories([]);
        setProducts([]);
        setCustomers([]);
        setInvoices([]);
        setPayments([]);
        setMovements([]);
        setExpenses([]);
        setDailySummaries([]);
        setAuthReady(true);
        return;
      }

      setLoadingShopData(true);
      try {
        const userProf = await ensureUserProfile();
        setProfile(userProf);
        setLanguageState(userProf.language || 'en');
        const userShops = await fetchUserShops();
        setShops(userShops);
        if (userShops.length > 0) {
          const preferred =
            userShops.find((s) => s.id === userProf.activeShopId) || userShops[0];
          setActiveShopId(preferred.id);
          setActiveShop(preferred);
        } else {
          setActiveShopId('');
          setActiveShop(null);
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoadingShopData(false);
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Live Firestore subscriptions scoped to activeShopId & authenticated uid
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid || !activeShopId) return;

    const unsubs: Array<() => void> = [];

    // Active Shop live doc
    const shopPath = `shops/${activeShopId}`;
    unsubs.push(
      onSnapshot(
        doc(db, 'shops', activeShopId),
        (snap) => {
          if (snap.exists()) {
            const updated = { id: snap.id, ...(snap.data() as Omit<Shop, 'id'>) };
            setActiveShop(updated);
            setShops((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, shopPath)
      )
    );

    const subscribeSub = <T extends { id: string }>(
      subName: string,
      maxDocs: number,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      sortFn?: (a: T, b: T) => number
    ) => {
      const path = `shops/${activeShopId}/${subName}`;
      const q = query(
        collection(db, 'shops', activeShopId, subName),
        where('ownerId', '==', uid),
        limit(maxDocs)
      );
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const rows = snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<T, 'id'>),
            })) as T[];
            if (sortFn) rows.sort(sortFn);
            setter(rows);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, path)
        )
      );
    };

    subscribeSub<Category>('categories', 60, setCategories, (a, b) =>
      a.name.localeCompare(b.name)
    );
    subscribeSub<Product>('products', 1000, setProducts, (a, b) =>
      a.name.localeCompare(b.name)
    );
    subscribeSub<Customer>('customers', 250, setCustomers, (a, b) =>
      a.name.localeCompare(b.name)
    );
    subscribeSub<Invoice>('invoices', 250, setInvoices, (a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    subscribeSub<PaymentRecord>('payments', 200, setPayments, (a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    subscribeSub<InventoryMovement>('inventory_movements', 200, setMovements, (a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    subscribeSub<Expense>('expenses', 200, setExpenses, (a, b) => {
      if (a.dateKey !== b.dateKey) return b.dateKey.localeCompare(a.dateKey);
      const ta = a.createdAt?.toMillis?.() ?? 0;
      const tb = b.createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    subscribeSub<DailySummary>('daily_summaries', 120, setDailySummaries, (a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid, activeShopId]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      pushToast(msg, 'error');
    }
  }, [pushToast]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const setLanguage = useCallback(
    async (lang: AppLanguage) => {
      setLanguageState(lang);
      if (auth.currentUser) {
        await updateUserLanguage(lang);
      }
    },
    []
  );

  const selectShop = useCallback(
    (shopId: string) => {
      setActiveShopId(shopId);
      const found = shops.find((s) => s.id === shopId) || null;
      setActiveShop(found);
    },
    [shops]
  );

  return (
    <StoreContext.Provider
      value={{
        authReady,
        user,
        profile,
        shops,
        activeShop,
        loadingShopData,
        language,
        setLanguage,
        categories,
        products,
        customers,
        invoices,
        payments,
        movements,
        expenses,
        dailySummaries,
        signInWithGoogle,
        logout,
        refreshShops,
        selectShop,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
