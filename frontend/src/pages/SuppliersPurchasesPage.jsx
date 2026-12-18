import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { fetchSuppliers, invalidateCache } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';

export default function SuppliersPurchasesPage({ defaultTab = 'bills', pendingOnly = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState(defaultTab);
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [form, setForm] = useState({
    supplierId: '',
    item: 'KODUVA',
    weightKg: '45.00',
    rate: '480.00',
    iceCharges: '450',
    paymentMethod: 'Credit'
  });

  useEffect(() => {
    setTab(defaultTab);
  }, [defaultTab]);

  const loadData = async () => {
    setLoading(true);
    if (user?.isMockSession) {
      setPurchases(DEMO_DASHBOARD_FALLBACK.purchases);
      setSuppliers(DEMO_DASHBOARD_FALLBACK.suppliers);
      setForm((f) => ({ ...f, supplierId: f.supplierId || DEMO_DASHBOARD_FALLBACK.suppliers[0]?._id || '' }));
      setLoading(false);
      return;
    }

    try {
      const [purRes, supData] = await Promise.all([
        api.get('/purchases').catch(() => ({ data: [] })),
        fetchSuppliers().catch(() => [])
      ]);
      const pList = Array.isArray(purRes.data) ? purRes.data : [];
      const sList = Array.isArray(supData) ? supData : [];
      setPurchases(pList);
      setSuppliers(sList);
      setForm((f) => ({ ...f, supplierId: f.supplierId || sList[0]?._id || '' }));
    } catch {
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const visiblePurchases = useMemo(() => {
    if (!pendingOnly) return purchases;
    return purchases.filter((p) => p.paymentStatus !== 'paid');
  }, [purchases, pendingOnly]);

  const kpis = useMemo(() => {
    const totalSuppliers = suppliers.length;
    const totalPurchases = purchases.reduce((s, p) => s + Number(p.totals?.subtotal ?? p.totalAmount ?? 0), 0);
    const payables = suppliers.reduce((s, sup) => s + Math.max(0, Number(sup.balance ?? sup.previousBalance ?? 0)), 0);
    const pendingBills = purchases.filter((p) => p.paymentStatus !== 'paid').length;
    return { totalSuppliers, totalPurchases, payables, pendingBills };
  }, [suppliers, purchases]);

  const handleSavePurchase = async (e) => {
    e.preventDefault();
    const wt = Number(form.weightKg) || 0;
    const rt = Number(form.rate) || 0;
    const extra = Number(form.iceCharges) || 0;
    const subtotal = wt * rt + extra;
    const supObj = suppliers.find((s) => s._id === form.supplierId);

    const payload = {
      supplierId: form.supplierId && !String(form.supplierId).startsWith('demo-') ? form.supplierId : undefined,
      supplierName: supObj?.name || 'Supplier',
      paymentMethod: form.paymentMethod,
      paymentStatus: form.paymentMethod === 'Credit' ? 'pending' : 'paid',
      items: [{ description: form.item, qty: wt, price: rt }],
      totals: {
        subtotal,
        paid: form.paymentMethod === 'Credit' ? 0 : subtotal,
        balance: form.paymentMethod === 'Credit' ? subtotal : 0
      }
    };

    if (user?.isMockSession) {
      setPurchases((prev) => [
        {
          _id: `demo-pur-${Date.now()}`,
          purchaseNumber: `PUR-${new Date().getFullYear()}-${String(17 + prev.length).padStart(4, '0')}`,
          supplierId: supObj || { name: 'Supplier' },
          purchaseDate: new Date().toISOString(),
          ...payload
        },
        ...prev
      ]);
      setShowPurchaseForm(false);
      showToast('Seafood purchase bill saved (Demo)');
      return;
    }

    try {
      await api.post('/purchases', payload);
      invalidateCache('suppliers');
      await loadData();
      setShowPurchaseForm(false);
      showToast('Seafood purchase bill recorded');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save purchase bill', 'error');
    }
  };

  const handleExport = () => {
    const rows = tab === 'bills'
      ? visiblePurchases.map((p) => ({
          Supplier: p.supplierId?.name || 'Supplier',
          InvoiceNo: p.purchaseNumber || String(p._id).slice(-6),
          Date: formatDateShort(p.purchaseDate || p.createdAt),
          Method: p.paymentMethod || 'Credit',
          Subtotal: Number(p.totals?.subtotal ?? 0),
          Status: String(p.paymentStatus || 'pending').toUpperCase()
        }))
      : suppliers.map((s) => ({
          Name: s.name,
          PreviousBalance: Number(s.previousBalance || 0),
          TodaysPurchase: Number(s.todaysPurchase || 0),
          TotalPayable: Number(s.balance ?? s.previousBalance ?? 0)
        }));
    exportToExcel(rows, tab === 'bills' ? 'purchases_kam' : 'suppliers_kam');
    showToast(`Exported ${rows.length} records to Excel`);
  };

  const handlePrint = () => {
    const rows = visiblePurchases.map((p) => ({
      Supplier: p.supplierId?.name || '-',
      BillNo: p.purchaseNumber || '-',
      Subtotal: Number(p.totals?.subtotal ?? 0),
      Status: p.paymentStatus || 'pending'
    }));
    printPreview(rows, pendingOnly ? 'Pending Purchase Bills' : 'Suppliers & Purchases');
  };

  return (
    <ErpShell
      breadcrumbs={[
        { label: 'Purchases' },
        { label: pendingOnly ? 'Pending Purchases' : 'Suppliers & Purchases' }
      ]}
      showDefaultHeaderTools
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            {pendingOnly ? 'Pending Purchase Bills' : 'Suppliers & Purchases'}
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Track seafood boat/market suppliers, purchase bills, rates, and payable balances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            Print Preview
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            Save as Excel
          </button>
          <button
            type="button"
            onClick={() => setShowPurchaseForm((s) => !s)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span>New Purchase Entry</span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Suppliers</p>
          <p className="font-headline text-headline-lg text-primary tabular-nums mt-1">{kpis.totalSuppliers}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Purchases</p>
          <p className="font-headline text-headline-lg text-on-surface tabular-nums mt-1">{formatINR(kpis.totalPurchases)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Supplier Payables</p>
          <p className="font-headline text-headline-lg text-error tabular-nums mt-1">{formatINR(kpis.payables)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Pending Bills</p>
          <p className="font-headline text-headline-lg text-warning tabular-nums mt-1">{kpis.pendingBills}</p>
        </article>
      </section>

      {/* Collapsible New Purchase Entry */}
      {showPurchaseForm && (
        <section className="bg-surface-container-lowest border border-secondary/40 rounded-md p-gutter-lg shadow-sm">
          <div className="flex items-center justify-between mb-gutter-md">
            <h2 className="font-headline text-title-lg text-primary">New Seafood Purchase Entry</h2>
            <button type="button" onClick={() => setShowPurchaseForm(false)} className="text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <form onSubmit={handleSavePurchase} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-end">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Supplier *</span>
              <select
                value={form.supplierId}
                onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              >
                {suppliers.map((s) => (
                  <option key={s._id} value={s._id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Seafood Item *</span>
              <input
                type="text"
                required
                value={form.item}
                onChange={(e) => setForm((f) => ({ ...f, item: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Weight (kg) *</span>
              <input
                type="number"
                step="0.05"
                required
                value={form.weightKg}
                onChange={(e) => setForm((f) => ({ ...f, weightKg: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Purchase Rate (₹/kg) *</span>
              <input
                type="number"
                step="0.50"
                required
                value={form.rate}
                onChange={(e) => setForm((f) => ({ ...f, rate: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Ice &amp; Transport Charges (₹)</span>
              <input
                type="number"
                value={form.iceCharges}
                onChange={(e) => setForm((f) => ({ ...f, iceCharges: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Payment Method</span>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              >
                <option value="Credit">Credit</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
              </select>
            </label>
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPurchaseForm(false)}
                className="px-4 py-2 rounded border border-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
              >
                Save Purchase Bill
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Tabs: Purchase Bills vs Suppliers List */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="px-gutter-lg pt-3 border-b border-outline-variant flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg ${
              tab === 'bills' ? 'border-secondary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            Purchase Bills ({visiblePurchases.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg ${
              tab === 'suppliers' ? 'border-secondary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            Suppliers Directory ({suppliers.length})
          </button>
        </div>

        {tab === 'bills' ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Supplier</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Invoice #</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Date</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Method</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Subtotal</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {loading ? (
                  <tr>
                    <td colSpan="6" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                      Loading purchase bills...
                    </td>
                  </tr>
                ) : visiblePurchases.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                      No purchase bills found.
                    </td>
                  </tr>
                ) : (
                  visiblePurchases.map((p) => (
                    <tr key={p._id} className="hover:bg-surface-container-low/50">
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">
                        {p.supplierId?.name || p.supplierName || 'Supplier'}
                      </td>
                      <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">
                        {p.purchaseNumber || `PUR-${String(p._id).slice(-6).toUpperCase()}`}
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">
                        {formatDateShort(p.purchaseDate || p.createdAt)}
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md">{p.paymentMethod || 'Credit'}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-right tabular-nums">
                        {formatINR(p.totals?.subtotal ?? p.totalAmount ?? 0)}
                      </td>
                      <td className="px-gutter-md py-3.5">
                        <StatusBadge variant={p.paymentStatus === 'paid' ? 'success' : 'error'}>
                          {String(p.paymentStatus || 'pending').toUpperCase()}
                        </StatusBadge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Supplier Name</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Previous Balance</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Today&apos;s Purchase</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Total Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {suppliers.map((s) => (
                  <tr key={s._id} className="hover:bg-surface-container-low/50">
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-primary">{s.name}</td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">
                      {formatINR(s.previousBalance || 0)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">
                      {formatINR(s.todaysPurchase || 0)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-error text-right tabular-nums">
                      {formatINR(s.balance ?? s.previousBalance ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </ErpShell>
  );
}
