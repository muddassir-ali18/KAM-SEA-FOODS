import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import DashboardPage from './pages/DashboardPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import AccountantDashboardPage from './pages/AccountantDashboardPage.jsx';
import ExpensesPage from './pages/ExpensesPage.jsx';
import PurchasesPage from './pages/PurchasesPage.jsx';
import SalesPage from './pages/SalesPage.jsx';
import SalesAnalyticsPage from './pages/SalesAnalyticsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import ProfitLossPage from './pages/ProfitLossPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import ProductsPage from './pages/ProductsPage.jsx';
import InvoiceFormPage from './pages/InvoiceFormPage.jsx';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import { useEffect, useState } from 'react';

function ProtectedLayout({ children, requireRole }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  
  useEffect(() => {
    if (!user) {
      navigate('/login');
    } else if (requireRole && user.role !== requireRole) {
      // Redirect to appropriate dashboard based on role
      if (user.role === 'admin') {
        navigate('/');
      } else if (user.role === 'accountant') {
        navigate('/accountant');
      }
    }
  }, [user, navigate, requireRole]);
  
  // Show loading while checking auth
  if (!user) {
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
          }}></div>
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading...</p>
        </div>
      </div>
    );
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
  return (
    <div className="layout">
      <aside className="sidebar">
        <h2>KAM SEA FOODS</h2>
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
          <NavLink to="/invoices/new" className={({ isActive }) => (isActive ? 'active' : '')}>
            New Invoice
          </NavLink>
          <NavLink to="/expenses" className={({ isActive }) => (isActive ? 'active' : '')}>
            Expenses
          </NavLink>
          <NavLink to="/purchases" className={({ isActive }) => (isActive ? 'active' : '')}>
            Purchases
          </NavLink>
          <NavLink to="/customers" className={({ isActive }) => (isActive ? 'active' : '')}>
            Customers
          </NavLink>
          <NavLink to="/products" className={({ isActive }) => (isActive ? 'active' : '')}>
            Products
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
          <button className="btn secondary" onClick={logout} style={{ width: '100%' }}>
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/sales" element={<SalesPage />} />
          <Route path="/sales/analytics" element={<SalesAnalyticsPage />} />
          <Route path="/invoices/new" element={<InvoiceFormPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/purchases" element={<PurchasesPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/profit-loss" element={<ProfitLossPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

function AccountantLayout() {
  const { logout, user } = useAuth();
  return (
    <div className="layout">
      <aside className="sidebar">
        <h2>KAM SEA FOODS</h2>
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
            Today's Sales Entry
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
          <button className="btn secondary" onClick={logout} style={{ width: '100%' }}>
            Logout
          </button>
        </div>
      </aside>
      <main className="content">
        <Routes>
          <Route path="/accountant" element={<AccountantDashboardPage />} />
          <Route path="/accountant/settings" element={<SettingsPage />} />
        </Routes>
      </main>
    </div>
  );
}

function Layout() {
  const { user } = useAuth();
  if (user?.role === 'accountant') {
    return <AccountantLayout />;
  }
  return <AdminLayout />;
}

