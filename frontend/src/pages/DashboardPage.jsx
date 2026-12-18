import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchCustomers, fetchInvoicesFiltered, fetchStocks, fetchSuppliers } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { DEMO_DASHBOARD_FALLBACK, INITIAL_PROPOSED_ORDERS } from '../services/mockErpService.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';

const RANGE_OPTIONS = [
  { key: 'today', label: 'Today' },
  { key: '7d', label: 'Last 7 Days' },
  { key: 'month', label: 'This Month' },
  { key: 'quarter', label: 'This Quarter' },
  { key: 'year', label: 'This Year' },
  { key: 'all', label: 'All Time' }
];

function rangeStartDate(rangeKey) {
  const now = new Date();
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  if (rangeKey === 'today') return d;
  if (rangeKey === '7d') {
    d.setDate(d.getDate() - 6);
    return d;
  }
  if (rangeKey === 'month') {
    d.setDate(1);
    return d;
  }
  if (rangeKey === 'quarter') {
    d.setMonth(Math.floor(d.getMonth() / 3) * 3, 1);
    return d;
  }
  if (rangeKey === 'year') {
    d.setMonth(0, 1);
    return d;
  }
  return null;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [rangeKey, setRangeKey] = useState('month');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [usingMockFallback, setUsingMockFallback] = useState(false);

  const [invoices, setInvoices] = useState([]);
  const [collections, setCollections] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      if (user?.isMockSession) {
        if (!active) return;
        setInvoices(DEMO_DASHBOARD_FALLBACK.recentInvoices);
        setCollections(DEMO_DASHBOARD_FALLBACK.collections);
        setPurchases(DEMO_DASHBOARD_FALLBACK.purchases);
        setExpenses(DEMO_DASHBOARD_FALLBACK.expenses);
        setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
        setSuppliers(DEMO_DASHBOARD_FALLBACK.suppliers);
        setUsingMockFallback(true);
        setLoading(false);
        return;
      }

      try {
        const [invRes, colRes, purRes, expRes, stkData, supData] = await Promise.all([
          fetchInvoicesFiltered({ limit: 50, page: 1 }).catch(() => ({ data: [] })),
          api.get('/collections').catch(() => ({ data: [] })),
          api.get('/purchases').catch(() => ({ data: [] })),
          api.get('/expenses').catch(() => ({ data: [] })),
          fetchStocks().catch(() => []),
          fetchSuppliers().catch(() => [])
        ]);
        fetchCustomers().catch(() => []);
        if (!active) return;

        const invList = Array.isArray(invRes?.data) ? invRes.data : [];
        const colList = Array.isArray(colRes?.data) ? colRes.data : [];
        const purList = Array.isArray(purRes?.data) ? purRes.data : [];
        const expList = Array.isArray(expRes?.data) ? expRes.data : [];
        const stkList = Array.isArray(stkData) ? stkData : [];
        const supList = Array.isArray(supData) ? supData : [];

        setInvoices(invList);
        setCollections(colList);
        setPurchases(purList);
        setExpenses(expList);
        setStocks(stkList);
        setSuppliers(supList);
        setUsingMockFallback(false);
      } catch {
        if (!active) return;
        setInvoices(DEMO_DASHBOARD_FALLBACK.recentInvoices);
        setCollections(DEMO_DASHBOARD_FALLBACK.collections);
        setPurchases(DEMO_DASHBOARD_FALLBACK.purchases);
        setExpenses(DEMO_DASHBOARD_FALLBACK.expenses);
        setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
        setSuppliers(DEMO_DASHBOARD_FALLBACK.suppliers);
        setUsingMockFallback(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, [user]);

  const metrics = useMemo(() => {
    const start = rangeStartDate(rangeKey);
    const inRange = (dateStr) => {
      if (!start || !dateStr) return true;
      const d = new Date(dateStr);
      return !Number.isNaN(d.getTime()) && d >= start;
    };

    const rangeInvoices = invoices.filter((inv) => inRange(inv.issuedAt || inv.createdAt));
    const rangeCollections = collections.filter((c) => inRange(c.paymentDate || c.createdAt));
    const rangePurchases = purchases.filter((p) => inRange(p.purchaseDate || p.createdAt));
    const rangeExpenses = expenses.filter((e) => inRange(e.occurredAt || e.createdAt));

    const salesRevenue = rangeInvoices.reduce((s, inv) => s + invoiceGrandTotal(inv), 0);
    const totalCollected = rangeCollections.reduce((s, c) => s + (Number(c.netAmount ?? c.amount) || 0), 0);
    const pendingInvoices = invoices.filter((inv) => inv.status !== 'paid');
    const outstandingReceivables = pendingInvoices.reduce((s, inv) => s + Math.max(0, Number(inv.totals?.balance ?? (invoiceGrandTotal(inv) - (Number(inv.totals?.paid) || 0)))), 0);
    const totalPurchases = rangePurchases.reduce((s, p) => s + (Number(p.totals?.subtotal ?? p.totalAmount) || 0), 0);
    const totalExpenses = rangeExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const supplierPayables = suppliers.reduce((s, sup) => s + Math.max(0, Number(sup.balance ?? sup.previousBalance) || 0), 0);

    const totalStockKg = stocks.reduce((s, st) => s + Math.max(0, Number(st.remainingQty ?? st.quantity) || 0), 0);
    const estStockValue = stocks.reduce((s, st) => {
      const qty = Math.max(0, Number(st.remainingQty ?? st.quantity) || 0);
      const rate = Number(st.price || st.productId?.price || 580);
      return s + qty * rate;
    }, 0);

    return {
      salesRevenue,
      salesCount: rangeInvoices.length,
      totalCollected,
      collectionCount: rangeCollections.length,
      outstandingReceivables,
      pendingCount: pendingInvoices.length,
      totalPurchases,
      totalExpenses,
      supplierPayables,
      supplierCount: suppliers.length,
      totalStockKg,
      estStockValue,
      skuCount: stocks.length
    };
  }, [rangeKey, invoices, collections, purchases, expenses, suppliers, stocks]);

  const weeklyChartBars = useMemo(() => {
    if (usingMockFallback || invoices.length === 0) {
      return [
        { label: '08 Dec', salesH: 80, colH: 60 },
        { label: '09 Dec', salesH: 100, colH: 73 },
        { label: '10 Dec', salesH: 67, colH: 53 },
        { label: '11 Dec', salesH: 113, colH: 87 },
        { label: '12 Dec', salesH: 121, colH: 103 },
        { label: '13 Dec', salesH: 95, colH: 107 },
        { label: '14 Dec', salesH: 24, colH: 18 }
      ];
    }

    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().split('T')[0];
      const label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      const daySales = invoices
        .filter((inv) => String(inv.issuedAt || '').startsWith(key))
        .reduce((s, inv) => s + invoiceGrandTotal(inv), 0);
      const dayCol = collections
        .filter((c) => String(c.paymentDate || c.createdAt || '').startsWith(key))
        .reduce((s, c) => s + (Number(c.netAmount ?? c.amount) || 0), 0);
      days.push({ label, sales: daySales, col: dayCol });
    }
    const maxVal = Math.max(1000, ...days.map((d) => Math.max(d.sales, d.col)));
    return days.map((d) => ({
      label: d.label,
      salesH: Math.max(d.sales > 0 ? 10 : 4, Math.round((d.sales / maxVal) * 125)),
      colH: Math.max(d.col > 0 ? 10 : 4, Math.round((d.col / maxVal) * 125))
    }));
  }, [usingMockFallback, invoices, collections]);

  const filteredRecentInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = !q
      ? invoices
      : invoices.filter((inv) => {
          const customer = (inv.customerId?.name || 'Unknown Customer').toLowerCase();
          const bno = String(inv.billNumber || inv._id || '').toLowerCase();
          const itemsStr = (inv.items || []).map((i) => i.description || '').join(' ').toLowerCase();
          return customer.includes(q) || bno.includes(q) || itemsStr.includes(q);
        });
    return list.slice(0, 6);
  }, [invoices, searchTerm]);

  const lowStockAlerts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const alerts = stocks
      .filter((s) => Number(s.remainingQty ?? s.quantity ?? 0) <= 25)
      .filter((s) => !q || String(s.productName || s.productId?.name || '').toLowerCase().includes(q));
    return alerts.slice(0, 4);
  }, [stocks, searchTerm]);

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Overview' }, { label: 'Dashboard' }]}
      showDefaultHeaderTools
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search customer, B.No, or seafood..."
    >
      {/* Page Title & Quick Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            Business Dashboard
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Live overview of KAM SEA FOODS sales, collections, supplier payables, and cold-storage stock.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* COMPONENT: button-secondary */}
          <Link
            to="/stocks"
            data-component-id="button-secondary"
            data-component-type="button"
            data-component-variant="secondary"
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">inventory_2</span>
            <span data-design-text-token="label-lg" className="font-label text-label-lg">Check Stock</span>
          </Link>
          {/* COMPONENT: button-with-icon */}
          <Link
            to="/invoices/new"
            data-component-id="button-with-icon"
            data-component-type="button"
            data-component-variant="with-icon"
            className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors duration-state-change shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span data-design-text-token="label-lg" className="font-label text-label-lg">New Invoice</span>
          </Link>
        </div>
      </div>

      {/* Date Range Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest border border-outline-variant rounded-md p-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Dashboard date range">
          {RANGE_OPTIONS.map((opt) => {
            const active = rangeKey === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setRangeKey(opt.key)}
                className={`px-3 py-1.5 rounded text-label-lg font-label transition-colors duration-state-change ${
                  active
                    ? 'bg-secondary text-on-secondary'
                    : 'bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant px-2">
          {usingMockFallback ? 'Preview dataset (local demo session)' : 'Bill totals and collected amounts follow the selected range'}
        </p>
      </div>

      {/* 6 Core Financial & Operational KPIs */}
      <section aria-label="Key Performance Metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-md items-stretch">
        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Sales Revenue</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-secondary-container text-on-secondary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">payments</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-on-surface tabular-nums">
              {loading ? '...' : formatINR(metrics.salesRevenue)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              {metrics.salesCount} total bills in selected period
            </p>
          </div>
        </article>

        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Total Collections</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-success-container text-on-success-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">check_circle</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-success tabular-nums">
              {loading ? '...' : formatINR(metrics.totalCollected)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              {metrics.collectionCount} canonical receipt entries
            </p>
          </div>
        </article>

        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Outstanding Receivables</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-warning-container text-on-warning-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">account_balance_wallet</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-warning tabular-nums">
              {loading ? '...' : formatINR(metrics.outstandingReceivables)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              {metrics.pendingCount} pending customer bills
            </p>
          </div>
        </article>

        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Purchases &amp; Expenses</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-surface-container text-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">shopping_cart</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-on-surface tabular-nums">
              {loading ? '...' : formatINR(metrics.totalPurchases)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              Expenses in range: {formatINR(metrics.totalExpenses)}
            </p>
          </div>
        </article>

        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Supplier Payables</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-error-container text-on-error-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">local_shipping</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-error tabular-nums">
              {loading ? '...' : formatINR(metrics.supplierPayables)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              Across {metrics.supplierCount} active seafood suppliers
            </p>
          </div>
        </article>

        <article data-component-id="card-elevated" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-sm h-full">
          <header className="flex items-center justify-between gap-2">
            <h2 data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant uppercase tracking-wider">Current Stock Value</h2>
            <span className="w-9 h-9 rounded-DEFAULT bg-tertiary-container text-on-tertiary-container flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">ac_unit</span>
            </span>
          </header>
          <div>
            <p data-design-text-token="headline-lg" className="font-headline text-headline-lg text-tertiary tabular-nums">
              {loading ? '...' : formatINR(metrics.estStockValue)}
            </p>
            <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant mt-1">
              {metrics.totalStockKg.toFixed(2)} kg across {metrics.skuCount} seafood SKUs
            </p>
          </div>
        </article>
      </section>

      {/* Main Operational Grid: Chart + Alerts */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column (8 cols): Sales Chart + Recent Invoices */}
        <div className="xl:col-span-8 flex flex-col gap-gutter-lg">
          {/* Sales & Collections Chart */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-gutter-md">
              <div>
                <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
                  Weekly Sales vs Collections
                </h2>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Daily invoiced sales compared with cash/bank receipts (INR ₹)
                </p>
              </div>
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-body-sm font-body text-on-surface">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary" /> Sales
                </span>
                <span className="inline-flex items-center gap-1.5 text-body-sm font-body text-on-surface">
                  <span className="w-2.5 h-2.5 rounded-full bg-secondary" /> Collections
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg viewBox="0 0 680 210" className="w-full h-52 min-w-[480px]" role="img" aria-label="Weekly Sales vs Collections bar chart">
                <line x1="55" y1="20" x2="660" y2="20" stroke="#C3C6D0" strokeDasharray="3 3" />
                <line x1="55" y1="65" x2="660" y2="65" stroke="#C3C6D0" strokeDasharray="3 3" />
                <line x1="55" y1="110" x2="660" y2="110" stroke="#C3C6D0" strokeDasharray="3 3" />
                <line x1="55" y1="155" x2="660" y2="155" stroke="#C3C6D0" />
                <text x="48" y="24" textAnchor="end" fill="#43474F" fontSize="11" fontFamily="Spline Sans Mono">₹1.0L</text>
                <text x="48" y="69" textAnchor="end" fill="#43474F" fontSize="11" fontFamily="Spline Sans Mono">₹75K</text>
                <text x="48" y="114" textAnchor="end" fill="#43474F" fontSize="11" fontFamily="Spline Sans Mono">₹50K</text>
                <text x="48" y="159" textAnchor="end" fill="#43474F" fontSize="11" fontFamily="Spline Sans Mono">₹0</text>
                {weeklyChartBars.map((bar, i) => {
                  const baseX = 85 + i * 87;
                  return (
                    <g key={bar.label}>
                      <rect x={baseX} y={155 - bar.salesH} width="22" height={bar.salesH} rx="4" fill="#002547" />
                      <rect x={baseX + 26} y={155 - bar.colH} width="22" height={bar.colH} rx="4" fill="#006399" />
                      <text x={baseX + 24} y="178" textAnchor="middle" fill="#43474F" fontSize="12" fontFamily="Instrument Sans">
                        {bar.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>

          {/* Recent Invoices Table */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
            <div className="p-gutter-lg border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
                  Recent Invoices
                </h2>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Latest customer and cash bills from KAM SEA FOODS
                </p>
              </div>
              <Link
                to="/sales"
                data-component-id="button-tertiary"
                data-component-type="button"
                data-component-variant="tertiary"
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-secondary hover:bg-secondary-container transition-colors duration-state-change"
              >
                <span data-design-text-token="label-lg" className="font-label text-label-lg">View All Invoices</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
              </Link>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">B.No</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Customer</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Products</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Issued</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider text-right">Amount</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {filteredRecentInvoices.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                        No recent invoices match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRecentInvoices.map((inv) => {
                      const customerName = inv.customerType === 'cash'
                        ? 'Walk-in Cash'
                        : inv.customerId?.name || 'Unknown Customer';
                      const firstItem = inv.items?.[0];
                      const itemsSummary = firstItem
                        ? `${firstItem.description || 'Seafood'} (${firstItem.qty || 0} × ${formatINR(firstItem.price || 0)})`
                        : 'Seafood Order';
                      const statusLabel = String(inv.status || 'sent').toUpperCase();
                      return (
                        <tr key={inv._id} className="hover:bg-surface-container-low/50 transition-colors duration-state-change">
                          <td className="px-gutter-md py-3.5 font-mono text-mono-md text-on-surface-variant">
                            <Link to={`/invoices/${inv._id}`} className="text-secondary hover:underline">
                              #{inv.billNumber || String(inv._id).slice(-4)}
                            </Link>
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">
                            {customerName}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">
                            {itemsSummary}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant whitespace-nowrap">
                            {formatDateShort(inv.issuedAt || inv.createdAt)}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-on-surface text-right tabular-nums">
                            {formatINR(invoiceGrandTotal(inv))}
                          </td>
                          <td className="px-gutter-md py-3.5">
                            <StatusBadge status={inv.status}>{statusLabel}</StatusBadge>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right Column (4 cols): Low-Stock Alerts & Pending Deliveries */}
        <div className="xl:col-span-4 flex flex-col gap-gutter-lg">
          <article data-component-id="card-action" className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-2">
              <div>
                <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">Low-Stock Alerts</h2>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Seafood batches below minimum threshold
                </p>
              </div>
              <StatusBadge variant="error">{lowStockAlerts.length} Alerts</StatusBadge>
            </header>

            <ul className="flex flex-col divide-y divide-outline-variant/60">
              {lowStockAlerts.length === 0 ? (
                <li className="py-4 font-body text-body-sm text-on-surface-variant text-center">
                  All seafood items are comfortably stocked.
                </li>
              ) : (
                lowStockAlerts.map((item) => {
                  const qty = Number(item.remainingQty ?? item.quantity ?? 0);
                  const unit = item.unit || 'kg';
                  return (
                    <li key={item._id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p data-design-text-token="body-md" className="font-body text-body-md font-medium text-on-surface">
                          {item.productName || item.productId?.name || 'Seafood Batch'}
                        </p>
                        <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                          {item.storageLocation || 'Cold Room'} • Min 25 {unit}
                        </p>
                      </div>
                      <span
                        data-design-text-token="mono-md"
                        className={`font-mono text-mono-md tabular-nums ${qty <= 10 ? 'text-error' : 'text-warning'}`}
                      >
                        {qty.toFixed(2)} {unit}
                      </span>
                    </li>
                  );
                })
              )}
            </ul>

            <footer className="pt-2 border-t border-outline-variant/60 flex justify-end">
              <Link
                to="/stocks"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors duration-state-change"
              >
                <span data-design-text-token="label-lg" className="font-label text-label-lg">Manage Seafood Stock</span>
              </Link>
            </footer>
          </article>

          <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-2">
              <div>
                <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">Pending Deliveries</h2>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Morning wholesale dispatch queue
                </p>
              </div>
              <Link to="/proposed/orders-deliveries" className="px-2 py-0.5 rounded-full bg-surface-variant text-on-surface-variant font-label text-label-md hover:bg-secondary-container hover:text-on-secondary-container">
                Proposed
              </Link>
            </header>

            <ul className="flex flex-col gap-2.5">
              {INITIAL_PROPOSED_ORDERS.slice(0, 3).map((ord) => (
                <li key={ord.id} className="p-3 rounded bg-surface-container-low/60 border border-outline-variant/60 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p data-design-text-token="body-md" className="font-body text-body-md font-medium text-on-surface truncate">
                      {ord.customer}
                    </p>
                    <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant truncate">
                      {ord.crates} Crates • {ord.vehicle}
                    </p>
                  </div>
                  <StatusBadge status={ord.status}>{ord.status}</StatusBadge>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </div>
    </ErpShell>
  );
}
