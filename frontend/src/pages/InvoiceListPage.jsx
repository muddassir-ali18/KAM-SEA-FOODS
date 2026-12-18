import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchInvoicesFiltered } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { PaginationBar } from '../components/stitch/PaginationBar.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';

export default function InvoiceListPage({ defaultFilter = 'all', pageTitle = 'Sales & Invoices', breadcrumbLabel = 'Invoices', cashOnly = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState(defaultFilter);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [invoices, setInvoices] = useState([]);
  const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
  const [serverTotals, setServerTotals] = useState(null);
  const [todayTotals, setTodayTotals] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setStatusFilter(defaultFilter);
    setPage(1);
  }, [defaultFilter, cashOnly]);

  useEffect(() => {
    setPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    let active = true;
    async function loadInvoices() {
      setLoading(true);
      if (user?.isMockSession) {
        if (!active) return;
        const demo = DEMO_DASHBOARD_FALLBACK.recentInvoices;
        setInvoices(demo);
        setMeta({ total: demo.length, totalPages: 1 });
        setLoading(false);
        return;
      }

      try {
        const query = {
          page,
          limit: pageSize,
          includeTodayTotals: '1',
          ...(cashOnly ? { customerType: 'cash' } : {}),
          ...(statusFilter === 'sent' ? { pending: '1' } : {}),
          ...(searchTerm.trim() ? { search: searchTerm.trim() } : {})
        };
        const res = await fetchInvoicesFiltered(query);
        if (!active) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        setInvoices(list);
        setMeta({
          total: res?.total ?? list.length,
          totalPages: res?.totalPages ?? 1
        });
        setServerTotals(res?.totals ?? null);
        setTodayTotals(res?.todayTotals ?? null);
      } catch {
        if (!active) return;
        setInvoices([]);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadInvoices();
    return () => {
      active = false;
    };
  }, [user, page, statusFilter, searchTerm, cashOnly]);

  const displayedInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (cashOnly && inv.customerType !== 'cash') return false;
      if (statusFilter === 'sent' && inv.status === 'paid') return false;
      if (statusFilter === 'paid' && inv.status !== 'paid') return false;
      if (!q) return true;
      const customer = (inv.customerId?.name || 'Walk-in Cash').toLowerCase();
      const bno = String(inv.billNumber || inv._id || '').toLowerCase();
      const itemsText = (inv.items || []).map((i) => i.description || '').join(' ').toLowerCase();
      return customer.includes(q) || bno.includes(q) || itemsText.includes(q);
    });
  }, [invoices, searchTerm, statusFilter, cashOnly]);

  const summaryStats = useMemo(() => {
    const allRev = serverTotals?.total ?? displayedInvoices.reduce((s, i) => s + invoiceGrandTotal(i), 0);
    const allCol = serverTotals?.paid ?? displayedInvoices.reduce((s, i) => s + (Number(i.totals?.paid) || 0), 0);
    const allOut = serverTotals?.balance ?? displayedInvoices.reduce((s, i) => s + Math.max(0, Number(i.totals?.balance ?? 0)), 0);
    const allCount = meta.total || displayedInvoices.length;

    const tdRev = todayTotals?.total ?? 0;
    const tdCol = todayTotals?.paid ?? 0;
    const tdOut = todayTotals?.balance ?? 0;
    const tdCount = todayTotals?.count ?? 0;

    return {
      allRev,
      allCol,
      allOut,
      allCount,
      tdRev,
      tdCol,
      tdOut,
      tdCount
    };
  }, [serverTotals, todayTotals, displayedInvoices, meta.total]);

  const pendingCount = useMemo(
    () => invoices.filter((i) => i.status !== 'paid').length,
    [invoices]
  );
  const paidCount = useMemo(
    () => invoices.filter((i) => i.status === 'paid').length,
    [invoices]
  );

  const handlePrintPreview = () => {
    const rows = displayedInvoices.map((inv) => ({
      'Bill No': inv.billNumber || String(inv._id).slice(-4),
      Customer: inv.customerType === 'cash' ? 'Walk-in (Cash)' : inv.customerId?.name || 'Unknown',
      Issued: formatDateShort(inv.issuedAt || inv.createdAt),
      'Grand Total': invoiceGrandTotal(inv),
      Paid: inv.totals?.paid || 0,
      Balance: inv.totals?.balance || 0,
      Status: String(inv.status || 'sent').toUpperCase()
    }));
    printPreview(rows, pageTitle);
  };

  const handleExcelExport = () => {
    const rows = displayedInvoices.map((inv) => ({
      BillNo: inv.billNumber || String(inv._id).slice(-4),
      Customer: inv.customerType === 'cash' ? 'Walk-in (Cash)' : inv.customerId?.name || 'Unknown',
      Issued: formatDateShort(inv.issuedAt || inv.createdAt),
      GrandTotal: invoiceGrandTotal(inv),
      Paid: inv.totals?.paid || 0,
      Balance: inv.totals?.balance || 0,
      Status: String(inv.status || 'sent').toUpperCase()
    }));
    exportToExcel(rows, cashOnly ? 'cash_sales_invoices' : 'sales_invoices');
    showToast(`Exported ${rows.length} invoices to Excel`);
  };

  const handleDeleteInvoice = async (inv) => {
    if (user?.isMockSession) {
      showToast('Demo session cannot delete database invoices', 'warning');
      return;
    }
    if (!window.confirm(`Delete Invoice #${inv.billNumber || String(inv._id).slice(-4)}?`)) return;
    try {
      await api.delete(`/invoices/${inv._id}`);
      setInvoices((prev) => prev.filter((x) => x._id !== inv._id));
      showToast('Invoice deleted cleanly');
    } catch (err) {
      showToast(err.response?.data?.message || 'Cannot delete invoice (linked collections may exist)', 'error');
    }
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Sales' }, { label: breadcrumbLabel }]}
      showDefaultHeaderTools
    >
      {/* Page Title & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            {pageTitle}
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Manage credit bills, cash sales, canonical paid balances, and SMS/WhatsApp dispatches.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintPreview}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
            <span data-design-text-token="label-lg" className="font-label text-label-lg">Print Preview</span>
          </button>
          <button
            type="button"
            onClick={handleExcelExport}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
            <span data-design-text-token="label-lg" className="font-label text-label-lg">Save as Excel</span>
          </button>
          <Link
            to={cashOnly ? '/pos' : '/invoices/new'}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors duration-state-change shadow-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span data-design-text-token="label-lg" className="font-label text-label-lg">
              {cashOnly ? 'POS Terminal' : 'New Invoice'}
            </span>
          </Link>
        </div>
      </div>

      {/* Today's Sales & All Time Sales Summary Strips */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <h2 data-design-text-token="label-md" className="font-label text-label-md text-primary uppercase tracking-wider mb-3">
            Today&apos;s Sales ({formatDateShort(new Date())})
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Today&apos;s Revenue</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-on-surface tabular-nums">{formatINR(summaryStats.tdRev)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Collected</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-success tabular-nums">{formatINR(summaryStats.tdCol)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Outstanding</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-warning tabular-nums">{formatINR(summaryStats.tdOut)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Invoices</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-secondary tabular-nums">{summaryStats.tdCount}</p>
            </div>
          </div>
        </section>

        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <h2 data-design-text-token="label-md" className="font-label text-label-md text-primary uppercase tracking-wider mb-3">
            All Time Sales
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Total Revenue</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-on-surface tabular-nums">{formatINR(summaryStats.allRev)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Total Collected</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-success tabular-nums">{formatINR(summaryStats.allCol)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Total Outstanding</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-warning tabular-nums">{formatINR(summaryStats.allOut)}</p>
            </div>
            <div>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">Total Invoices</p>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-secondary tabular-nums">{summaryStats.allCount}</p>
            </div>
          </div>
        </section>
      </div>

      {/* Search & Status Filter Bar */}
      <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-lg flex items-center">
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
            search
          </span>
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by customer name or bill number (e.g. #92, KODUVA)..."
            className="w-full rounded bg-surface border border-outline-variant pl-10 pr-3 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 rounded-full font-label text-label-md transition-colors ${
              statusFilter === 'all' ? 'bg-secondary text-on-secondary' : 'bg-surface-variant text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            All ({meta.total || invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('sent')}
            className={`px-3 py-1.5 rounded-full font-label text-label-md transition-colors ${
              statusFilter === 'sent' ? 'bg-secondary text-on-secondary' : 'bg-surface-variant text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Pending / Sent ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('paid')}
            className={`px-3 py-1.5 rounded-full font-label text-label-md transition-colors ${
              statusFilter === 'paid' ? 'bg-secondary text-on-secondary' : 'bg-surface-variant text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            Paid / Cash ({paidCount})
          </button>
        </div>
      </div>

      {/* Invoices Data Table */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
          <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
            Invoice Records ({displayedInvoices.length})
          </h2>
          <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
            Invoices with linked receipt records cannot be deleted
          </p>
        </div>

        <div className="w-full overflow-x-auto">
          <div data-component-id="table-interactive" data-component-type="table" data-component-variant="interactive">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">B.No</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Customer</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Seafood Items</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Issued</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider text-right">Grand Total</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider text-right">Balance</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">Status</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider">SMS / WA</th>
                  <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase tracking-wider text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {loading ? (
                  <tr>
                    <td colSpan="9" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                      Loading invoice ledger...
                    </td>
                  </tr>
                ) : displayedInvoices.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                      No matching invoices found.
                    </td>
                  </tr>
                ) : (
                  displayedInvoices.map((inv) => {
                    const grand = invoiceGrandTotal(inv);
                    const bal = Math.max(0, Number(inv.totals?.balance ?? (grand - (Number(inv.totals?.paid) || 0))));
                    const isPaid = inv.status === 'paid' || bal <= 0;
                    const firstItem = inv.items?.[0];
                    const itemsDesc = firstItem
                      ? `${firstItem.description || 'Seafood'} (${firstItem.qty || 0} × ${formatINR(firstItem.price || 0)})`
                      : 'Seafood Order';
                    const bno = inv.billNumber || String(inv._id).slice(-4);
                    return (
                      <tr key={inv._id} className="hover:bg-surface-container-low/50 transition-colors duration-state-change">
                        <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary font-medium">
                          <Link to={`/invoices/${inv._id}`} className="hover:underline">#{bno}</Link>
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">
                          {inv.customerType === 'cash' ? (
                            <>Unknown Customer <span className="text-body-sm text-on-surface-variant">(Cash)</span></>
                          ) : (
                            <Link to={inv.customerId?._id ? `/customers/${inv.customerId._id}` : `/invoices/${inv._id}`} className="hover:text-secondary">
                              {inv.customerId?.name || 'Unknown Customer'}
                            </Link>
                          )}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">
                          {itemsDesc}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant whitespace-nowrap">
                          {formatDateShort(inv.issuedAt || inv.createdAt)}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-on-surface text-right tabular-nums">
                          {formatINR(grand)}
                        </td>
                        <td className={`px-gutter-md py-3.5 font-body text-body-md font-semibold text-right tabular-nums ${isPaid ? 'text-success' : 'text-warning'}`}>
                          {formatINR(bal)}
                        </td>
                        <td className="px-gutter-md py-3.5">
                          <StatusBadge status={isPaid ? 'paid' : inv.status || 'sent'}>
                            {String(isPaid ? 'PAID' : inv.status || 'SENT').toUpperCase()}
                          </StatusBadge>
                        </td>
                        <td className="px-gutter-md py-3.5">
                          <StatusBadge variant={inv.whatsappSent || inv.smsSent ? 'success' : 'neutral'}>
                            {inv.whatsappSent || inv.smsSent ? 'SENT' : 'NOT SENT'}
                          </StatusBadge>
                        </td>
                        <td className="px-gutter-md py-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {isPaid ? (
                              <Link
                                to={`/invoices/${inv._id}`}
                                className="px-2.5 py-1 rounded border border-outline-variant text-label-md font-label text-on-surface hover:bg-surface-container-low"
                              >
                                View
                              </Link>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => navigate(`/collections/new?customerId=${inv.customerId?._id || ''}&invoiceId=${inv._id}`)}
                                  className="px-2.5 py-1 rounded bg-secondary-container text-on-secondary-container text-label-md font-label hover:bg-secondary hover:text-on-secondary transition-colors"
                                >
                                  Collect
                                </button>
                                <Link
                                  to={`/invoices/${inv._id}`}
                                  className="px-2.5 py-1 rounded border border-outline-variant text-label-md font-label text-on-surface hover:bg-surface-container-low"
                                >
                                  View
                                </Link>
                              </>
                            )}
                            {user?.role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => handleDeleteInvoice(inv)}
                                aria-label={`Delete invoice ${bno}`}
                                className="p-1 rounded text-on-surface-variant hover:text-error"
                              >
                                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <PaginationBar
          page={page}
          totalPages={meta.totalPages}
          totalItems={meta.total || displayedInvoices.length}
          pageSize={pageSize}
          onPageChange={setPage}
          itemLabel="invoices"
        />
      </section>
    </ErpShell>
  );
}
