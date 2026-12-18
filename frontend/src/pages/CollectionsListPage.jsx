import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK, getRoleLabel } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';

export default function CollectionsListPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [collections, setCollections] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingRow, setEditingRow] = useState(null);

  const loadCollections = async () => {
    setLoading(true);
    if (user?.isMockSession) {
      setCollections(DEMO_DASHBOARD_FALLBACK.collections);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/collections');
      setCollections(Array.isArray(res.data) ? res.data : []);
    } catch {
      setCollections([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCollections();
  }, [user]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return collections;
    return collections.filter((c) => {
      const cust = (c.customerId?.name || '').toLowerCase();
      const method = (c.paymentMethod || '').toLowerCase();
      const ref = String(c._id || '').toLowerCase();
      const notes = (c.notes || '').toLowerCase();
      return cust.includes(q) || method.includes(q) || ref.includes(q) || notes.includes(q);
    });
  }, [collections, searchTerm]);

  const kpis = useMemo(() => {
    const netCollected = filtered.reduce((s, c) => s + Number(c.netAmount ?? (Number(c.amount || 0) - Number(c.discount || 0))), 0);
    const totalDiscount = filtered.reduce((s, c) => s + Number(c.discount || 0), 0);
    return { netCollected, totalDiscount, count: filtered.length };
  }, [filtered]);

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    if (user?.isMockSession) {
      setCollections((prev) => prev.map((c) => (c._id === editingRow._id ? editingRow : c)));
      setEditingRow(null);
      showToast('Collection updated locally (Demo Session)');
      return;
    }
    try {
      await api.put(`/collections/${editingRow._id}`, {
        amount: Number(editingRow.amount),
        discount: Number(editingRow.discount || 0),
        paymentMethod: editingRow.paymentMethod,
        notes: editingRow.notes
      });
      await loadCollections();
      setEditingRow(null);
      showToast('Collection receipt updated');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update collection', 'error');
    }
  };

  const handleExport = () => {
    const rows = filtered.map((c) => ({
      Customer: c.customerId?.name || 'Unknown',
      Receipt: `COL-${String(c._id).slice(-6).toUpperCase()}`,
      Amount: Number(c.amount || 0),
      Date: formatDateShort(c.paymentDate || c.createdAt),
      Discount: Number(c.discount || 0),
      Net: Number(c.netAmount ?? (Number(c.amount || 0) - Number(c.discount || 0))),
      Method: c.paymentMethod || 'Cash',
      EnteredBy: c.enteredBy?.username || 'Staff'
    }));
    exportToExcel(rows, 'collections_kam');
    showToast(`Exported ${rows.length} collections to Excel`);
  };

  const handlePrint = () => {
    const rows = filtered.map((c) => ({
      Customer: c.customerId?.name || 'Unknown',
      Amount: c.amount || 0,
      Discount: c.discount || 0,
      Net: c.netAmount ?? c.amount ?? 0,
      Date: formatDateShort(c.paymentDate || c.createdAt),
      Method: c.paymentMethod || 'Cash'
    }));
    printPreview(rows, 'Collections Register');
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Sales', to: '/sales' }, { label: 'Collections' }]}
      showDefaultHeaderTools
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            Collections
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Separate receipt records for linked invoices and unlinked customer-account payments.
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
          <Link
            to="/collections/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span>Add Collection</span>
          </Link>
        </div>
      </div>

      {/* 3 Collections KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Net Collected</p>
          <p className="font-headline text-headline-lg text-success tabular-nums mt-1">{formatINR(kpis.netCollected)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Discount</p>
          <p className="font-headline text-headline-lg text-warning tabular-nums mt-1">{formatINR(kpis.totalDiscount)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Entries</p>
          <p className="font-headline text-headline-lg text-primary tabular-nums mt-1">{kpis.count}</p>
        </article>
      </section>

      {editingRow && (
        <section className="bg-surface-container-lowest border border-secondary/40 rounded-md p-gutter-lg shadow-sm">
          <div className="flex items-center justify-between mb-gutter-md">
            <h2 className="font-headline text-title-lg text-primary">
              Edit Collection ({editingRow.customerId?.name || 'Customer'})
            </h2>
            <button type="button" onClick={() => setEditingRow(null)} className="text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <form onSubmit={handleSaveEdit} className="grid grid-cols-1 sm:grid-cols-4 gap-gutter-md items-end">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Amount (₹)</span>
              <input
                type="number"
                step="0.01"
                required
                value={editingRow.amount}
                onChange={(e) => setEditingRow((r) => ({ ...r, amount: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 font-mono text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Discount (₹)</span>
              <input
                type="number"
                step="0.01"
                value={editingRow.discount || 0}
                onChange={(e) => setEditingRow((r) => ({ ...r, discount: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 font-mono text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Method</span>
              <select
                value={editingRow.paymentMethod || 'Cash'}
                onChange={(e) => setEditingRow((r) => ({ ...r, paymentMethod: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              >
                <option>Cash</option>
                <option>UPI</option>
                <option>Bank Transfer</option>
                <option>Cheque</option>
              </select>
            </label>
            <div className="flex gap-2">
              <button type="submit" className="px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-md">
                Save
              </button>
              <button type="button" onClick={() => setEditingRow(null)} className="px-3 py-2 rounded border border-outline-variant font-label text-label-md">
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Search & Collection Records Table */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="p-gutter-md border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-title-lg text-primary">Collection Records ({filtered.length})</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Only Admin / authorized Sub Admin roles may edit or delete receipt records
            </p>
          </div>
          <div className="relative w-full sm:w-80 flex items-center">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
              search
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, receipt, or method..."
              className="w-full rounded bg-surface border border-outline-variant pl-10 pr-3 py-2 text-body-sm"
            />
          </div>
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Customer</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Receipt / Link</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Amount</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Payment Date</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Discount</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Net</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Method</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Entered By</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {loading ? (
                <tr>
                  <td colSpan="9" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                    Loading collection receipts...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan="9" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                    No collections match your filter.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const amt = Number(c.amount || 0);
                  const disc = Number(c.discount || 0);
                  const net = Number(c.netAmount ?? amt - disc);
                  const receiptCode = `COL-${String(c._id).slice(-6).toUpperCase()}`;
                  const actorName = c.enteredBy?.username || 'MGM';
                  const actorRole = getRoleLabel(c.enteredBy?.role || 'admin');
                  return (
                    <tr key={c._id} className="hover:bg-surface-container-low/50">
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-primary">
                        {c.customerId?._id ? (
                          <Link to={`/customers/${c.customerId._id}`} className="hover:underline">
                            {c.customerId.name || 'Customer'}
                          </Link>
                        ) : (
                          'Customer'
                        )}
                      </td>
                      <td className="px-gutter-md py-3.5">
                        <span className="font-mono text-mono-md text-on-surface">{receiptCode}</span>
                        <span className={`block font-body text-body-sm ${c.invoiceId ? 'text-secondary' : 'text-on-surface-variant'}`}>
                          {c.invoiceId ? `Linked to Invoice #${c.invoiceId.billNumber || String(c.invoiceId).slice(-4)}` : 'Unlinked Account Receipt'}
                        </span>
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md text-success text-right tabular-nums">{formatINR(amt)}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant whitespace-nowrap">
                        {formatDateShort(c.paymentDate || c.createdAt)}
                      </td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md text-warning text-right tabular-nums">{formatINR(disc)}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-success text-right tabular-nums">{formatINR(net)}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md">{c.paymentMethod || 'Cash'}</td>
                      <td className="px-gutter-md py-3.5">
                        <p className="font-body text-body-sm font-medium text-on-surface">{actorName}</p>
                        <p className="font-body text-body-sm text-on-surface-variant">{actorRole}</p>
                      </td>
                      <td className="px-gutter-md py-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setEditingRow({ ...c })}
                          className="px-2.5 py-1 rounded border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </ErpShell>
  );
}
