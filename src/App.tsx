import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  Settings,
  Store,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AuthOnboarding } from './components/AuthOnboarding';
import { BillingPOSView } from './components/BillingPOSView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpensesView } from './components/ExpensesView';
import { InventoryView } from './components/InventoryView';
import { InvoicePreviewModal } from './components/InvoicePreviewModal';
import { ProductsView } from './components/ProductsView';
import { ReportsAnalyticsView } from './components/ReportsAnalyticsView';
import { SettingsView } from './components/SettingsView';
import { StoreProvider, useStore } from './context/StoreContext';
import type { AppLanguage, AppRoute, Invoice } from './types/models';
import { t, type TranslationKey } from './utils/i18n';
import { toDateKey } from './utils/money';

const NAV_ITEMS: Array<{
  id: AppRoute;
  labelKey: TranslationKey;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', labelKey: 'navDashboard', icon: LayoutDashboard },
  { id: 'billing', labelKey: 'navBilling', icon: Receipt },
  { id: 'products', labelKey: 'navProducts', icon: Package },
  { id: 'inventory', labelKey: 'navInventory', icon: Boxes },
  { id: 'customers', labelKey: 'navCustomers', icon: Users },
  { id: 'reports', labelKey: 'navReports', icon: BarChart3 },
  { id: 'expenses', labelKey: 'navExpenses', icon: Wallet },
  { id: 'settings', labelKey: 'navSettings', icon: Settings },
];

function SmartDukaanShell() {
  const {
    authReady,
    user,
    activeShop,
    loadingShopData,
    language,
    setLanguage,
    products,
    logout,
    toasts,
    dismissToast,
  } = useStore();

  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [routeAction, setRouteAction] = useState<string | undefined>(undefined);
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  const alerts = useMemo(() => {
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);
    const soonKey = toDateKey(soon);
    const items: Array<{ id: string; title: string; detail: string; severity: 'error' | 'warn' }> = [];

    products.forEach((p) => {
      if (p.currentStock <= 0) {
        items.push({
          id: `out_${p.id}`,
          title: `Out of Stock: ${p.name}`,
          detail: `${p.categoryName} · Restock required`,
          severity: 'error',
        });
      } else if (p.currentStock <= p.minStock) {
        items.push({
          id: `low_${p.id}`,
          title: `Low Stock: ${p.name}`,
          detail: `${p.currentStock} ${p.unit} remaining (min ${p.minStock})`,
          severity: 'warn',
        });
      }
      if (p.expiryDate && p.expiryDate <= soonKey) {
        items.push({
          id: `exp_${p.id}`,
          title: `Expiry Alert: ${p.name}`,
          detail: `Expires on ${p.expiryDate}`,
          severity: 'warn',
        });
      }
    });
    return items;
  }, [products]);

  const navigate = (next: AppRoute, action?: string) => {
    setRoute(next);
    setRouteAction(action);
    setShowMobileMenu(false);
  };

  if (!authReady || loadingShopData) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-11 h-11 rounded-xl bg-[#15803D] text-white flex items-center justify-center mx-auto">
            <Store className="w-6 h-6" />
          </div>
          <div className="text-sm font-semibold text-[#172033]">Loading Smart Dukaan...</div>
        </div>
      </div>
    );
  }

  if (!user || !activeShop) {
    return <AuthOnboarding />;
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === route) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex w-64 bg-white border-r border-slate-200 flex-col fixed inset-y-0 left-0 z-30">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#15803D] flex items-center justify-center shrink-0">
            <Store className="w-4 h-4 text-white" />
          </div>
          <span className="text-base font-bold tracking-tight text-[#172033] whitespace-nowrap">
            {t(language, 'appName')}
          </span>
        </div>

        <div className="px-4 py-3 border-b border-slate-100">
          <div className="text-xs font-semibold text-[#172033] truncate">{activeShop.name}</div>
          <div className="text-[11px] text-[#64748B] truncate">
            {activeShop.city || activeShop.storeType || 'Retail Store'}
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#15803D]/10 text-[#15803D] font-semibold'
                    : 'text-[#64748B] hover:text-[#172033] hover:bg-slate-50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{t(language, item.labelKey)}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(language, 'signOut')}</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setShowMobileMenu(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-1 text-[#172033] hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="lg:hidden w-8 h-8 rounded-lg bg-[#15803D] flex items-center justify-center shrink-0">
              <Store className="w-4 h-4 text-white" />
            </div>
            <div className="text-sm font-semibold text-[#172033] truncate">
              <span className="text-[#64748B] font-normal hidden sm:inline">
                {activeShop.name} /{' '}
              </span>
              <span>{t(language, currentNav.labelKey)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              aria-label="Language"
              value={language}
              onChange={(e) => void setLanguage(e.target.value as AppLanguage)}
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-[#172033] cursor-pointer"
            >
              <option value="en">EN</option>
              <option value="hi">हिन्दी</option>
              <option value="gu">ગુજરાતી</option>
            </select>

            <button
              type="button"
              onClick={() => setShowAlertsDrawer(true)}
              aria-label="Store alerts"
              className="relative p-2 text-[#64748B] hover:text-[#172033] hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {alerts.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 text-[10px] font-mono font-bold bg-red-600 text-white rounded-full flex items-center justify-center">
                  {alerts.length}
                </span>
              )}
            </button>

            {route !== 'billing' && (
              <button
                type="button"
                onClick={() => navigate('billing')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>{t(language, 'newBill')}</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {route === 'dashboard' && (
            <DashboardView onNavigate={navigate} onPreviewInvoice={setPreviewInvoice} />
          )}
          {route === 'billing' && (
            <BillingPOSView
              initialAction={routeAction}
              onSaleComplete={(inv) => setPreviewInvoice(inv)}
            />
          )}
          {route === 'products' && <ProductsView initialAction={routeAction} />}
          {route === 'inventory' && <InventoryView />}
          {route === 'customers' && (
            <CustomersView initialAction={routeAction} onPreviewInvoice={setPreviewInvoice} />
          )}
          {route === 'reports' && <ReportsAnalyticsView onPreviewInvoice={setPreviewInvoice} />}
          {route === 'expenses' && <ExpensesView />}
          {route === 'settings' && <SettingsView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 grid grid-cols-4 h-16">
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'billing', label: 'POS', icon: Receipt },
            { id: 'products', label: 'Products', icon: Package },
            { id: 'customers', label: 'Udhaar', icon: Users },
          ] as Array<{ id: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = route === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigate(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium cursor-pointer ${
                active ? 'text-[#15803D] font-semibold' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Full Navigation Drawer (Expenses, Settings, Inventory, Reports, Sign Out) */}
      {showMobileMenu && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/50 flex"
          onClick={() => setShowMobileMenu(false)}
        >
          <aside
            className="w-72 max-w-[82vw] bg-white h-full flex flex-col border-r border-slate-200 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#15803D] flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4 text-white" />
                </div>
                <span className="text-base font-bold tracking-tight text-[#172033] truncate">
                  {t(language, 'appName')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileMenu(false)}
                aria-label="Close menu"
                className="p-1.5 text-[#64748B] hover:text-[#172033] rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-3 border-b border-slate-100">
              <div className="text-xs font-semibold text-[#172033] truncate">{activeShop.name}</div>
              <div className="text-[11px] text-[#64748B] truncate">
                {activeShop.city || activeShop.storeType || 'Retail Store'}
              </div>
            </div>

            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#15803D]/10 text-[#15803D] font-semibold'
                        : 'text-[#64748B] hover:text-[#172033] hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{t(language, item.labelKey)}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setShowMobileMenu(false);
                  void logout();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium text-[#64748B] hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>{t(language, 'signOut')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Store Alerts Drawer */}
      {showAlertsDrawer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex justify-end">
          <div className="bg-white w-full max-w-md h-full flex flex-col border-l border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172033]">
                Store Alerts ({alerts.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowAlertsDrawer(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {alerts.length === 0 ? (
                <p className="text-xs text-[#64748B] text-center py-10">
                  No stock or expiry alerts right now. Everything looks healthy.
                </p>
              ) : (
                alerts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setShowAlertsDrawer(false);
                      navigate('inventory');
                    }}
                    className="w-full text-left p-3.5 border border-slate-200 hover:bg-slate-50 rounded-xl cursor-pointer"
                  >
                    <div
                      className={`text-xs font-bold ${
                        a.severity === 'error' ? 'text-red-600' : 'text-amber-700'
                      }`}
                    >
                      {a.title}
                    </div>
                    <div className="text-xs text-[#64748B] mt-0.5">{a.detail}</div>
                  </button>
                ))
              )}
            </div>
            <div className="p-4 border-t border-slate-200 flex items-center justify-between text-xs lg:hidden">
              <button
                type="button"
                onClick={() => {
                  setShowAlertsDrawer(false);
                  navigate('inventory');
                }}
                className="font-semibold text-[#15803D]"
              >
                Inventory
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAlertsDrawer(false);
                  navigate('expenses');
                }}
                className="font-semibold text-[#172033]"
              >
                Expenses
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAlertsDrawer(false);
                  navigate('settings');
                }}
                className="font-semibold text-[#172033]"
              >
                Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Global Invoice Preview / PDF / WhatsApp Modal */}
      {previewInvoice && (
        <InvoicePreviewModal
          shop={activeShop}
          invoice={previewInvoice}
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 sm:right-6 z-50 space-y-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-3 rounded-lg border text-xs font-medium flex items-center justify-between gap-3 shadow-sm ${
                toast.tone === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : toast.tone === 'info'
                    ? 'bg-slate-900 border-slate-800 text-white'
                    : 'bg-[#15803D] border-[#166534] text-white'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <SmartDukaanShell />
      </StoreProvider>
    </ErrorBoundary>
  );
}
