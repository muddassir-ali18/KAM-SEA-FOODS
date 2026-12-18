import { useEffect } from 'react';
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth.jsx';
import { ToastProvider } from './components/stitch/ToastContext.jsx';
import { getDefaultRouteForRole, normalizeRole } from './services/mockErpService.js';

import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import SalesPosPage from './pages/SalesPosPage.jsx';
import InvoiceListPage from './pages/InvoiceListPage.jsx';
import CreateInvoicePage from './pages/CreateInvoicePage.jsx';
import InvoiceDetailsPage from './pages/InvoiceDetailsPage.jsx';
import CustomerListPage from './pages/CustomerListPage.jsx';
import CustomerProfilePage from './pages/CustomerProfilePage.jsx';
import CollectionsListPage from './pages/CollectionsListPage.jsx';
import RecordCollectionPage from './pages/RecordCollectionPage.jsx';
import SeafoodInventoryPage from './pages/SeafoodInventoryPage.jsx';
import SuppliersPurchasesPage from './pages/SuppliersPurchasesPage.jsx';
import FinancialReportsPage from './pages/FinancialReportsPage.jsx';
import StaffManagementPage from './pages/StaffManagementPage.jsx';
import AttendanceRegisterPage from './pages/AttendanceRegisterPage.jsx';
import BusinessSettingsPage from './pages/BusinessSettingsPage.jsx';
import OrdersDeliveriesProposedPage from './pages/OrdersDeliveriesProposedPage.jsx';
import SeafoodBatchesProposedPage from './pages/SeafoodBatchesProposedPage.jsx';
import WastageSpoilageProposedPage from './pages/WastageSpoilageProposedPage.jsx';

function ProtectedRoute({ children, allowedRoles }) {
  const { user, initializing } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (initializing) return;
    if (!user) {
      navigate('/login', { replace: true });
    }
  }, [user, initializing, navigate]);

  if (initializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-on-surface font-body">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-primary text-on-primary flex items-center justify-center">
            <span className="material-symbols-outlined text-[22px] animate-pulse" aria-hidden="true">set_meal</span>
          </div>
          <p className="font-label text-label-lg text-primary">Loading KAM SEA FOODS ERP...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const role = normalizeRole(user.role);
  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getDefaultRouteForRole(role)} replace />;
  }

  return children;
}

function RoleRoutes() {
  const { user } = useAuth();
  const role = normalizeRole(user?.role);

  return (
    <Routes>
      {/* Executive Dashboard (sales & staff redirect to their primary workbench) */}
      <Route
        path="/"
        element={
          role === 'sales' ? (
            <Navigate to="/pos" replace />
          ) : role === 'staff' ? (
            <Navigate to="/attendance" replace />
          ) : (
            <DashboardPage />
          )
        }
      />

      {/* Sales POS */}
      <Route
        path="/pos"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sales']}>
            <SalesPosPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales-pos"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sales']}>
            <SalesPosPage />
          </ProtectedRoute>
        }
      />

      {/* Invoices & Sales Lists */}
      <Route
        path="/sales"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pending-sales"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceListPage
              defaultFilter="sent"
              pageTitle="Pending Sales Bills"
              breadcrumbLabel="Pending Sales"
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/cash-sales"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceListPage
              defaultFilter="paid"
              cashOnly
              pageTitle="Cash Sales"
              breadcrumbLabel="Cash Sales"
            />
          </ProtectedRoute>
        }
      />
      <Route
        path="/accountant"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <InvoiceListPage
              pageTitle="Accountant Panel — Invoices"
              breadcrumbLabel="Invoices"
            />
          </ProtectedRoute>
        }
      />

      {/* Create & Edit Invoice */}
      <Route
        path="/invoices/new"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <CreateInvoicePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/accountant/invoice"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <CreateInvoicePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/invoices/:id/edit"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <CreateInvoicePage />
          </ProtectedRoute>
        }
      />

      {/* Invoice Details */}
      <Route
        path="/invoices/:id"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/bills/:id"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <InvoiceDetailsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/accountant/invoices/:id"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <InvoiceDetailsPage />
          </ProtectedRoute>
        }
      />

      {/* Customers & Profile */}
      <Route
        path="/customers"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <CustomerListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/customers/:id"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <CustomerProfilePage />
          </ProtectedRoute>
        }
      />

      {/* Collections */}
      <Route
        path="/collections"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales', 'staff']}>
            <CollectionsListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/accountant/collections"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <CollectionsListPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/collections/new"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales', 'staff']}>
            <RecordCollectionPage />
          </ProtectedRoute>
        }
      />

      {/* Inventory & Products */}
      <Route
        path="/stocks"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <SeafoodInventoryPage initialTab="stocks" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/products"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <SeafoodInventoryPage initialTab="products" />
          </ProtectedRoute>
        }
      />

      {/* Suppliers & Purchases */}
      <Route
        path="/purchases"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <SuppliersPurchasesPage defaultTab="bills" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pending-purchases"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <SuppliersPurchasesPage defaultTab="bills" pendingOnly />
          </ProtectedRoute>
        }
      />
      <Route
        path="/suppliers"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <SuppliersPurchasesPage defaultTab="suppliers" />
          </ProtectedRoute>
        }
      />

      {/* Finance & Analytics */}
      <Route
        path="/reports"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <FinancialReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/profit-loss"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin']}>
            <FinancialReportsPage initialReportId="pnl" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/expenses"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <FinancialReportsPage initialReportId="expenses" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sales/analytics"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales']}>
            <FinancialReportsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/purchases/analytics"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin']}>
            <FinancialReportsPage />
          </ProtectedRoute>
        }
      />

      {/* Management & Settings */}
      <Route
        path="/staff"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin']}>
            <StaffManagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/attendance"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'staff']}>
            <AttendanceRegisterPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sub_admin', 'sales', 'staff']}>
            <BusinessSettingsPage />
          </ProtectedRoute>
        }
      />

      {/* Proposed Modules */}
      <Route
        path="/proposed/orders-deliveries"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sales']}>
            <OrdersDeliveriesProposedPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/proposed/seafood-batches"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sales']}>
            <SeafoodBatchesProposedPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/proposed/wastage-spoilage"
        element={
          <ProtectedRoute allowedRoles={['super_admin', 'admin', 'sales']}>
            <WastageSpoilageProposedPage />
          </ProtectedRoute>
        }
      />

      <Route path="*" element={<Navigate to={getDefaultRouteForRole(role)} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/*"
            element={
              <ProtectedRoute>
                <RoleRoutes />
              </ProtectedRoute>
            }
          />
        </Routes>
      </ToastProvider>
    </AuthProvider>
  );
}
