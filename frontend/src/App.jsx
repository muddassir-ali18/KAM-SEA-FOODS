import { lazy, Suspense, useEffect } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage.jsx';
import { RouteLoadingFallback } from './components/LoadingSkeletons.jsx';
import SidebarBrand from './components/SidebarBrand.jsx';
import SidebarToggle from './components/SidebarToggle.jsx';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import { useSidebarCollapsed } from './hooks/useSidebarCollapsed.js';
import VoiceAssistantMount, { VoiceSidebarButton } from './voice/VoiceAssistantMount.jsx';

const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const AccountantDashboardPage = lazy(() => import('./pages/AccountantDashboardPage.jsx'));
const AccountantInvoicePage = lazy(() => import('./pages/AccountantInvoicePage.jsx'));
const ExpensesPage = lazy(() => import('./pages/ExpensesPage.jsx'));
const PurchasesPage = lazy(() => import('./pages/PurchasesPage.jsx'));
const SalesPage = lazy(() => import('./pages/SalesPage.jsx'));
const SalesAnalyticsPage = lazy(() => import('./pages/SalesAnalyticsPage.jsx'));
const PurchaseAnalyticsPage = lazy(() => import('./pages/PurchaseAnalyticsPage.jsx'));
const ReportsPage = lazy(() => import('./pages/ReportsPage.jsx'));
const ProfitLossPage = lazy(() => import('./pages/ProfitLossPage.jsx'));
const SettingsPage = lazy(() => import('./pages/SettingsPage.jsx'));
const CustomersPage = lazy(() => import('./pages/CustomersPage.jsx'));
const ProductsPage = lazy(() => import('./pages/ProductsPage.jsx'));
const SuppliersPage = lazy(() => import('./pages/SuppliersPage.jsx'));
const StocksPage = lazy(() => import('./pages/StocksPage.jsx'));
const PendingSalesPage = lazy(() => import('./pages/PendingSalesPage.jsx'));
const PendingPurchasesPage = lazy(() => import('./pages/PendingPurchasesPage.jsx'));
const CashSalesPage = lazy(() => import('./pages/CashSalesPage.jsx'));
const BillDetailPage = lazy(() => import('./pages/BillDetailPage.jsx'));
const EditPendingSalesPage = lazy(() => import('./pages/EditPendingSalesPage.jsx'));
const EditPendingPurchasesPage = lazy(() => import('./pages/EditPendingPurchasesPage.jsx'));
const CollectionsPage = lazy(() => import('./pages/CollectionsPage.jsx'));

function AuthLoadingShell({ message = 'Loading...' }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: '#0f172a' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{
          width: '50px',
          height: '50px',
          border: '4px solid rgba(34, 211, 238, 0.2)',
          borderTop: '4px solid #22d3ee',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
          margin: '0 auto 1rem'
        }} />
        <p style={{ color: '#94a3b8', margin: 0 }}>{message}</p>
      </div>
    </div>
  );
}

function ProtectedLayout({ children, requireRole }) {
  const { user, initializing } = useAuth();
  const navigate = useNavigate();
  
  useEffect(() => {
    if (initializing) return;
    if (!user) {
      navigate('/login');
    } else if (requireRole && user.role !== requireRole) {
      // Redirect to appropriate dashboard based on role
      if (user.role === 'admin') {
        navigate('/');
      } else if (user.role === 'sub_admin') {
        navigate('/accountant');
      } else if (user.role === 'staff') {
        navigate('/collections');
      }
    }
  }, [user, initializing, navigate, requireRole]);

  if (initializing) {
    return <AuthLoadingShell message="Restoring session…" />;
  }

  if (!user) {
    return <AuthLoadingShell message="Redirecting to login…" />;
  }
  
  if (requireRole && user.role !== requireRole) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', background: '#0f172a' }}>
        <div style={{ textAlign: 'center', color: '#fca5a5' }}>
          <p>Access denied. Redirecting...</p>
        </div>
      </div>
    );
  }
  
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/*"
          element={
            <ProtectedLayout>
              <Layout />
            </ProtectedLayout>
          }
        />
      </Routes>
    </AuthProvider>
  );
}

function AdminLayout() {
  const { logout, user } = useAuth();
  const { collapsed, toggle } = useSidebarCollapsed();
  return (
    <VoiceAssistantMount>
    <div className={collapsed ? 'layout layout--sidebar-collapsed' : 'layout'}>
      <aside className="sidebar">
        <SidebarBrand />
        <div style={{ 
          padding: '0.75rem', 
          marginBottom: '1rem',
          background: 'rgba(34, 211, 238, 0.1)',
          borderRadius: '8px',
          fontSize: '0.85rem',
          color: '#22d3ee',
          textAlign: 'center',
          fontWeight: '600'
        }}>
          Admin Panel
        </div>
        <nav>
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
            Dashboard
          </NavLink>
          <NavLink to="/sales" className={({ isActive }) => (isActive ? 'active' : '')}>
            Sales
          </NavLink>
          <NavLink to="/pending-sales" className={({ isActive }) => (isActive ? 'active' : '')}>
            Pending Sales
          </NavLink>
          <NavLink to="/cash-sales" className={({ isActive }) => (isActive ? 'active' : '')}>
            Cash Sales
          </NavLink>
          <NavLink to="/expenses" className={({ isActive }) => (isActive ? 'active' : '')}>
            Expenses
          </NavLink>
          <NavLink to="/purchases" className={({ isActive }) => (isActive ? 'active' : '')}>
            Purchases
          </NavLink>
          <NavLink to="/pending-purchases" className={({ isActive }) => (isActive ? 'active' : '')}>
            Pending Purchases
          </NavLink>
          <NavLink to="/customers" className={({ isActive }) => (isActive ? 'active' : '')}>
            Customers
          </NavLink>
          <NavLink to="/collections" className={({ isActive }) => (isActive ? 'active' : '')}>
            Collections
          </NavLink>
          <NavLink to="/suppliers" className={({ isActive }) => (isActive ? 'active' : '')}>
            Suppliers
          </NavLink>
          <NavLink to="/products" className={({ isActive }) => (isActive ? 'active' : '')}>
            Products
          </NavLink>
          <NavLink to="/stocks" className={({ isActive }) => (isActive ? 'active' : '')}>
            Stocks
          </NavLink>
          <NavLink to="/reports" className={({ isActive }) => (isActive ? 'active' : '')}>
            Reports
          </NavLink>
          <NavLink to="/profit-loss" className={({ isActive }) => (isActive ? 'active' : '')}>
            Profit & Loss
          </NavLink>
          <NavLink to="/settings" className={({ isActive }) => (isActive ? 'active' : '')}>
            Settings
          </NavLink>
        </nav>
        <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
          <div style={{ 
            padding: '0.5rem', 
            marginBottom: '0.5rem',
            fontSize: '0.8rem',
            color: '#94a3b8',
            textAlign: 'center'
          }}>
            {user?.username || user?.email}
          </div>
          <VoiceSidebarButton />
          <button className="btn secondary" onClick={logout} style={{ width: '100%' }}>
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <SidebarToggle collapsed={collapsed} onToggle={toggle} />
        <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/sales" element={<SalesPage />} />
          <Route path="/sales/analytics" element={<SalesAnalyticsPage />} />
          <Route path="/purchases/analytics" element={<PurchaseAnalyticsPage />} />
          <Route path="/pending-sales" element={<PendingSalesPage />} />
          <Route path="/pending-sales/:id/edit" element={<EditPendingSalesPage />} />
          <Route path="/cash-sales" element={<CashSalesPage />} />
          <Route path="/invoices/:id" element={<BillDetailPage />} />
          <Route path="/bills/:id" element={<BillDetailPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/purchases" element={<PurchasesPage />} />
          <Route path="/pending-purchases" element={<PendingPurchasesPage />} />
          <Route path="/pending-purchases/:id/edit" element={<EditPendingPurchasesPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/collections" element={<CollectionsPage />} />
          <Route path="/suppliers" element={<SuppliersPage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/stocks" element={<StocksPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/profit-loss" element={<ProfitLossPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
        </Suspense>
      </main>
    </div>
    </VoiceAssistantMount>
  );
}

function AccountantLayout() {
  const { logout, user } = useAuth();
  const { collapsed, toggle } = useSidebarCollapsed();
  return (
    <VoiceAssistantMount>
    <div className={collapsed ? 'layout layout--sidebar-collapsed' : 'layout'}>
      <aside className="sidebar">
        <SidebarBrand />
        <div style={{ 
          padding: '0.75rem', 
          marginBottom: '1rem',
          background: 'rgba(251, 191, 36, 0.1)',
          borderRadius: '8px',
          fontSize: '0.85rem',
          color: '#fde047',
          textAlign: 'center',
          fontWeight: '600'
        }}>
          Accountant Panel
        </div>
        <nav>
          <NavLink to="/accountant" end className={({ isActive }) => (isActive ? 'active' : '')}>
            Dashboard
          </NavLink>
          <NavLink to="/accountant/invoice" className={({ isActive }) => (isActive ? 'active' : '')}>
            Sales Entry
          </NavLink>
          <NavLink to="/accountant/pending-sales" className={({ isActive }) => (isActive ? 'active' : '')}>
            Pending Sales
          </NavLink>
          <NavLink to="/accountant/cash-sales" className={({ isActive }) => (isActive ? 'active' : '')}>
            Cash Sales
          </NavLink>
          <NavLink to="/accountant/expenses" className={({ isActive }) => (isActive ? 'active' : '')}>
            Expenses
          </NavLink>
          <NavLink to="/accountant/purchases" className={({ isActive }) => (isActive ? 'active' : '')}>
            Purchases
          </NavLink>
          <NavLink to="/accountant/pending-purchases" className={({ isActive }) => (isActive ? 'active' : '')}>
            Pending Purchases
          </NavLink>
          <NavLink to="/accountant/customers" className={({ isActive }) => (isActive ? 'active' : '')}>
            Customers
          </NavLink>
          <NavLink to="/accountant/collections" className={({ isActive }) => (isActive ? 'active' : '')}>
            Collections
          </NavLink>
          <NavLink to="/accountant/suppliers" className={({ isActive }) => (isActive ? 'active' : '')}>
            Suppliers
          </NavLink>
          <NavLink to="/accountant/products" className={({ isActive }) => (isActive ? 'active' : '')}>
            Products
          </NavLink>
          <NavLink to="/accountant/stocks" className={({ isActive }) => (isActive ? 'active' : '')}>
            Stocks
          </NavLink>
          <NavLink to="/accountant/settings" className={({ isActive }) => (isActive ? 'active' : '')}>
            Settings
          </NavLink>
        </nav>
        <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
          <div style={{ 
            padding: '0.5rem', 
            marginBottom: '0.5rem',
            fontSize: '0.8rem',
            color: '#94a3b8',
            textAlign: 'center'
          }}>
            {user?.username || user?.email}
          </div>
          <VoiceSidebarButton />
          <button className="btn secondary" onClick={logout} style={{ width: '100%' }}>
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <SidebarToggle collapsed={collapsed} onToggle={toggle} />
        <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/accountant" element={<AccountantDashboardPage />} />
          <Route path="/accountant/invoice" element={<AccountantInvoicePage />} />
          <Route path="/accountant/pending-sales" element={<PendingSalesPage />} />
          <Route path="/accountant/pending-sales/:id/edit" element={<EditPendingSalesPage />} />
          <Route path="/accountant/cash-sales" element={<CashSalesPage />} />
          <Route path="/accountant/invoices/:id" element={<BillDetailPage />} />
          <Route path="/accountant/bills/:id" element={<BillDetailPage />} />
          <Route path="/accountant/expenses" element={<ExpensesPage />} />
          <Route path="/accountant/purchases" element={<PurchasesPage />} />
          <Route path="/accountant/pending-purchases" element={<PendingPurchasesPage />} />
          <Route path="/accountant/pending-purchases/:id/edit" element={<EditPendingPurchasesPage />} />
          <Route path="/accountant/customers" element={<CustomersPage />} />
          <Route path="/accountant/collections" element={<CollectionsPage />} />
          <Route path="/accountant/suppliers" element={<SuppliersPage />} />
          <Route path="/accountant/products" element={<ProductsPage />} />
          <Route path="/accountant/stocks" element={<StocksPage />} />
          <Route path="/accountant/settings" element={<SettingsPage />} />
        </Routes>
        </Suspense>
      </main>
    </div>
    </VoiceAssistantMount>
  );
}

function StaffLayout() {
  const { logout, user } = useAuth();
  const { collapsed, toggle } = useSidebarCollapsed();
  return (
    <VoiceAssistantMount>
    <div className={collapsed ? 'layout layout--sidebar-collapsed' : 'layout'}>
      <aside className="sidebar">
        <SidebarBrand />
        <div style={{ 
          padding: '0.75rem', 
          marginBottom: '1rem',
          background: 'rgba(34, 197, 94, 0.1)',
          borderRadius: '8px',
          fontSize: '0.85rem',
          color: '#86efac',
          textAlign: 'center',
          fontWeight: '600'
        }}>
          Staff Panel
        </div>
        <nav>
          <NavLink to="/collections" end className={({ isActive }) => (isActive ? 'active' : '')}>
            Collections
          </NavLink>
        </nav>
        <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
          <div style={{ 
            padding: '0.5rem', 
            marginBottom: '0.5rem',
            fontSize: '0.8rem',
            color: '#94a3b8',
            textAlign: 'center'
          }}>
            {user?.username || user?.email}
          </div>
          <VoiceSidebarButton />
          <button className="btn secondary" onClick={logout} style={{ width: '100%' }}>
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <SidebarToggle collapsed={collapsed} onToggle={toggle} />
        <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/collections" element={<CollectionsPage />} />
        </Routes>
        </Suspense>
      </main>
    </div>
    </VoiceAssistantMount>
  );
}

function Layout() {
  const { user } = useAuth();
  if (user?.role === 'sub_admin') {
    return <AccountantLayout />;
  }
  if (user?.role === 'staff') {
    return <StaffLayout />;
  }
  return <AdminLayout />;
}

