import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchCustomers, fetchInvoicesAggregated, invalidateCache } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel, getImportField, readExcelFile } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { formatINR } from '../utils/formatters.js';

export default function CustomerListPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef(null);

  const [customers, setCustomers] = useState([]);
  const [customerMetrics, setCustomerMetrics] = useState({});
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddCard, setShowAddCard] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    previousBalance: '0.00',
    phone: '',
    email: '',
    billingAddress: ''
  });

  const loadData = async ({ force = false } = {}) => {
    setLoading(true);
    if (user?.isMockSession) {
      setCustomers(sortByName(DEMO_DASHBOARD_FALLBACK.customers));
      setLoading(false);
      return;
    }

    try {
      const [custData, invAgg] = await Promise.all([
        fetchCustomers({ force }),
        fetchInvoicesAggregated().catch(() => ({ data: [] }))
      ]);
      const list = Array.isArray(custData) ? custData : custData?.data || [];
      setCustomers(sortByName(list));

      const map = {};
      const todayKey = new Date().toISOString().split('T')[0];
      (invAgg?.data || []).forEach((inv) => {
        const cid = inv.customerId?._id || inv.customerId;
        if (!cid) return;
        if (!map[cid]) map[cid] = { todayPurchase: 0, totalBilled: 0, received: 0 };
        const tot = Number(inv.totals?.total || 0);
        const paid = Number(inv.totals?.paid || 0);
        map[cid].totalBilled += tot;
        map[cid].received += paid;
        if (String(inv.issuedAt || '').startsWith(todayKey)) {
          map[cid].todayPurchase += tot;
        }
      });
      setCustomerMetrics(map);
    } catch {
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const enrichedCustomers = useMemo(() => {
    return customers.map((c) => {
      const m = customerMetrics[c._id] || { todayPurchase: 0, totalBilled: 0, received: 0 };
      const prevBal = Number(c.previousBalance || 0);
      const grandTotal = prevBal + m.totalBilled;
      const received = c.canonicalReceived ?? c.receivedAmount ?? m.received;
      const outstanding = Math.max(0, c.canonicalBalance ?? grandTotal - received);
      return {
        ...c,
        prevBal,
        todayPurchase: c.todayPurchase ?? m.todayPurchase,
        grandTotal,
        received,
        outstanding
      };
    });
  }, [customers, customerMetrics]);

  const filteredCustomers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return enrichedCustomers;
    return enrichedCustomers.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.contacts?.phone || '').toLowerCase().includes(q) ||
        (c.billingAddress || '').toLowerCase().includes(q)
    );
  }, [enrichedCustomers, searchTerm]);

  const kpis = useMemo(() => {
    const totalCustomers = enrichedCustomers.length;
    const totalOutstanding = enrichedCustomers.reduce((s, c) => s + c.outstanding, 0);
    const totalReceived = enrichedCustomers.reduce((s, c) => s + c.received, 0);
    const totalAmount = enrichedCustomers.reduce((s, c) => s + c.grandTotal, 0);
    return { totalCustomers, totalOutstanding, totalReceived, totalAmount };
  }, [enrichedCustomers]);

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        previousBalance: parseFloat(form.previousBalance) || 0,
        contacts: {
          phone: form.phone.trim(),
          email: form.email.trim()
        },
        billingAddress: form.billingAddress.trim()
      };
      if (!user?.isMockSession) {
        await api.post('/customers', payload);
        invalidateCache('customers');
        await loadData({ force: true });
      } else {
        setCustomers((prev) => sortByName([{ _id: `demo-c-${Date.now()}`, ...payload }, ...prev]));
      }
      showToast(`Customer "${payload.name}" added to ledger`);
      setForm({ name: '', previousBalance: '0.00', phone: '', email: '', billingAddress: '' });
      setShowAddCard(false);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to add customer', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const rows = await readExcelFile(file);
      const valid = rows
        .map((row) => {
          const name = String(getImportField(row, 'Name', 'Customer Name', 'Customer') || '').trim();
          if (name.length < 2) return null;
          return {
            name,
            contacts: {
              phone: String(getImportField(row, 'Phone', 'Mobile') || '').trim(),
              email: String(getImportField(row, 'Email', 'E-mail') || '').trim()
            },
            billingAddress: String(getImportField(row, 'Billing Address', 'Address') || '').trim(),
            manualPreviousBalance: parseFloat(getImportField(row, 'Previous Balance', 'Opening Balance') || 0) || 0
          };
        })
        .filter(Boolean);

      if (valid.length === 0) {
        showToast('No valid customer rows found in Excel file', 'warning');
        return;
      }
      if (!user?.isMockSession) {
        await api.post('/customers/import', { customers: valid });
        invalidateCache('customers');
        await loadData({ force: true });
      }
      showToast(`Imported ${valid.length} customer records`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Customer import failed', 'error');
    }
  };

  const handleExport = () => {
    const rows = filteredCustomers.map((c) => ({
      Name: c.name,
      Phone: c.contacts?.phone || '-',
      PreviousBalance: c.prevBal,
      TodaysPurchase: c.todayPurchase,
      GrandTotal: c.grandTotal,
      ReceivedAmount: c.received,
      Outstanding: c.outstanding
    }));
    exportToExcel(rows, 'customers_kam');
    showToast(`Exported ${rows.length} customer accounts to Excel`);
  };

  const handlePrint = () => {
    const rows = filteredCustomers.map((c) => ({
      Name: c.name,
      Phone: c.contacts?.phone || '-',
      PreviousBalance: c.prevBal,
      GrandTotal: c.grandTotal,
      Received: c.received,
      Outstanding: c.outstanding
    }));
    printPreview(rows, 'Customers Ledger Summary');
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Sales', to: '/sales' }, { label: 'Customers' }]}
      showDefaultHeaderTools
    >
      {/* Header & Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            Customers
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Manage customer information, opening balances, and canonical receivables.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFile} className="hidden" />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            Import
          </button>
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
            onClick={() => setShowAddCard((s) => !s)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
            <span>Add New Customer</span>
          </button>
        </div>
      </div>

      {/* 4 Summary KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Customers</p>
          <p className="font-headline text-headline-lg text-primary tabular-nums mt-1">{kpis.totalCustomers}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Outstanding</p>
          <p className="font-headline text-headline-lg text-warning tabular-nums mt-1">{formatINR(kpis.totalOutstanding)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Received</p>
          <p className="font-headline text-headline-lg text-success tabular-nums mt-1">{formatINR(kpis.totalReceived)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Amount</p>
          <p className="font-headline text-headline-lg text-on-surface tabular-nums mt-1">{formatINR(kpis.totalAmount)}</p>
        </article>
      </section>

      {/* Collapsible Add New Customer Form */}
      {showAddCard && (
        <section className="bg-surface-container-lowest border border-secondary/40 rounded-md p-gutter-lg shadow-sm">
          <div className="flex items-center justify-between mb-gutter-md">
            <h2 className="font-headline text-title-lg text-primary">Add New Customer</h2>
            <button type="button" onClick={() => setShowAddCard(false)} className="text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <form onSubmit={handleSaveCustomer} className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Name *</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. SENTHAMARAI"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Previous Balance (opening balance)</span>
              <input
                type="number"
                step="0.01"
                value={form.previousBalance}
                onChange={(e) => setForm((f) => ({ ...f, previousBalance: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono tabular-nums"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Phone</span>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+91 98400 00000"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Email</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="customer@example.com"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Billing Address</span>
              <input
                type="text"
                value={form.billingAddress}
                onChange={(e) => setForm((f) => ({ ...f, billingAddress: e.target.value }))}
                placeholder="Market / Shop address"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="md:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddCard(false)}
                className="px-4 py-2 rounded border border-outline-variant text-on-surface font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg disabled:opacity-50"
              >
                {saving ? 'Adding...' : 'Add Customer'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Table */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="p-gutter-md border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-headline text-title-lg text-primary">
            Customer Records ({filteredCustomers.length})
          </h2>
          <div className="relative w-full sm:w-80 flex items-center">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search name, phone, or address..."
              className="w-full rounded bg-surface border border-outline-variant pl-10 pr-3 py-2 text-body-sm"
            />
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Name</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Phone</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Previous Balance</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Today&apos;s Purchase</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Grand Total</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Received Amount</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Outstanding</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                    Loading customer ledger...
                  </td>
                </tr>
              ) : filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                    No customer accounts match your search.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => (
                  <tr key={c._id} className="hover:bg-surface-container-low/50 transition-colors">
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-primary">
                      <Link to={`/customers/${c._id}`} className="hover:underline">{c.name}</Link>
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">
                      {c.contacts?.phone || '-'}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-warning text-right tabular-nums">
                      {formatINR(c.prevBal)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">
                      {formatINR(c.todayPurchase)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">
                      {formatINR(c.grandTotal)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md text-success text-right tabular-nums">
                      {formatINR(c.received)}
                    </td>
                    <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-warning text-right tabular-nums">
                      {formatINR(c.outstanding)}
                    </td>
                    <td className="px-gutter-md py-3.5 text-right">
                      <Link
                        to={`/customers/${c._id}`}
                        className="px-2.5 py-1 rounded bg-secondary-container text-on-secondary-container font-label text-label-md hover:bg-secondary hover:text-on-secondary"
                      >
                        Profile
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </ErpShell>
  );
}
