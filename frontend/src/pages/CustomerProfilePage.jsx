import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { buildFullStatementRows } from '../utils/customerStatement.js';
import { printPreview } from '../utils/print.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';

export default function CustomerProfilePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState('invoices');
  const [customer, setCustomer] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadProfile() {
      setLoading(true);
      if (user?.isMockSession) {
        if (!active) return;
        const c = DEMO_DASHBOARD_FALLBACK.customers.find((x) => x._id === id) || DEMO_DASHBOARD_FALLBACK.customers[0];
        setCustomer(c);
        setInvoices(DEMO_DASHBOARD_FALLBACK.recentInvoices.filter((i) => i.customerId?._id === c._id));
        setCollections(DEMO_DASHBOARD_FALLBACK.collections.filter((col) => col.customerId?._id === c._id));
        setLoading(false);
        return;
      }

      try {
        const [custRes, finRes, invRes, colRes] = await Promise.all([
          api.get(`/customers/${id}`).catch(() => ({ data: null })),
          api.get(`/customers/${id}/financials`).catch(() => ({ data: null })),
          api.get(`/invoices?customerId=${id}&limit=100`).catch(() => ({ data: [] })),
          api.get(`/collections?customerId=${id}`).catch(() => ({ data: [] }))
        ]);
        if (!active) return;
        const custObj = finRes?.data?.customer || custRes?.data;
        setCustomer(custObj);
        const invList = Array.isArray(invRes.data?.data) ? invRes.data.data : Array.isArray(invRes.data) ? invRes.data : [];
        const colList = Array.isArray(colRes.data) ? colRes.data : [];
        setInvoices(invList);
        setCollections(colList);
      } catch {
        if (!active) return;
        setCustomer(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadProfile();
    return () => {
      active = false;
    };
  }, [id, user]);

  const financials = useMemo(() => {
    const opening = Number(customer?.previousBalance || 0);
    const totalBilled = invoices.reduce((s, inv) => s + invoiceGrandTotal(inv), 0);
    const totalReceived = collections.reduce((s, c) => s + Number(c.netAmount ?? c.amount ?? 0), 0) ||
      invoices.reduce((s, inv) => s + Number(inv.totals?.paid || 0), 0);
    const netOutstanding = Math.max(0, opening + totalBilled - totalReceived);
    return { opening, totalBilled, totalReceived, netOutstanding };
  }, [customer, invoices, collections]);

  const statementRows = useMemo(() => {
    if (!customer) return [];
    try {
      return buildFullStatementRows(customer, invoices, collections);
    } catch {
      return [];
    }
  }, [customer, invoices, collections]);

  if (loading) {
    return (
      <ErpShell breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: 'Profile' }]}>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-xl text-center">
          Loading customer ledger...
        </div>
      </ErpShell>
    );
  }

  if (!customer) {
    return (
      <ErpShell breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: 'Not Found' }]}>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-xl text-center">
          <p className="font-headline text-title-lg text-primary">Customer not found</p>
          <Link to="/customers" className="inline-flex mt-4 px-4 py-2 rounded bg-secondary text-on-secondary font-label text-label-md">
            Back to Customers
          </Link>
        </div>
      </ErpShell>
    );
  }

  const initial = (customer.name || 'C').charAt(0).toUpperCase();

  const handlePrintStatement = () => {
    const rows = statementRows.length
      ? statementRows.map((r) => ({
          Date: r.date || '',
          Particulars: r.particulars || '',
          Debit: r.debit || 0,
          Credit: r.credit || 0,
          Balance: r.balance || 0
        }))
      : invoices.map((inv) => ({
          BillNo: `#${inv.billNumber || String(inv._id).slice(-4)}`,
          Issued: formatDateShort(inv.issuedAt),
          Total: invoiceGrandTotal(inv),
          Paid: inv.totals?.paid || 0,
          Balance: inv.totals?.balance || 0
        }));
    printPreview(rows, `Customer Statement — ${customer.name}`);
    showToast(`Statement preview prepared for ${customer.name}`);
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Customers', to: '/customers' }, { label: customer.name }]}
      showDefaultHeaderTools
    >
      {/* Customer Profile Header */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center font-headline text-title-lg shrink-0">
            {initial}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 data-design-text-token="headline-md" className="font-headline text-headline-md text-primary">
                {customer.name}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md shrink-0">
                Active Ledger
              </span>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              {[customer.contacts?.phone, customer.billingAddress, 'Credit Account'].filter(Boolean).join(' • ')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrintStatement}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
            <span>Print Statement</span>
          </button>
          <Link
            to={`/collections/new?customerId=${customer._id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
            <span>Record Collection</span>
          </Link>
        </div>
      </section>

      {/* Canonical Financial Summary */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Opening / Previous Balance</p>
          <p className="font-headline text-headline-md text-on-surface tabular-nums mt-1">{formatINR(financials.opening)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Total Billed (Purchases)</p>
          <p className="font-headline text-headline-md text-primary tabular-nums mt-1">{formatINR(financials.totalBilled)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Canonical Received</p>
          <p className="font-headline text-headline-md text-success tabular-nums mt-1">{formatINR(financials.totalReceived)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm">
          <p className="font-label text-label-md text-on-surface-variant uppercase">Net Outstanding Balance</p>
          <p className="font-headline text-headline-md text-warning tabular-nums mt-1">{formatINR(financials.netOutstanding)}</p>
        </article>
      </section>

      {/* Tabs: Invoice History / Collection History / Customer Statement */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="px-gutter-lg pt-3 border-b border-outline-variant flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg ${
              tab === 'invoices' ? 'border-secondary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            Invoice History ({invoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('collections')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg ${
              tab === 'collections' ? 'border-secondary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            Collection History ({collections.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('statement')}
            className={`px-4 py-2.5 border-b-2 font-label text-label-lg ${
              tab === 'statement' ? 'border-secondary text-primary' : 'border-transparent text-on-surface-variant hover:text-primary'
            }`}
          >
            Customer Statement
          </button>
        </div>

        {/* Tab 1: Invoices */}
        {tab === 'invoices' && (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">B.No</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Issued</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Seafood Items</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Grand Total</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Paid</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Balance</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="px-gutter-md py-6 text-center font-body text-body-sm text-on-surface-variant">
                      No invoices recorded for this customer.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => {
                    const tot = invoiceGrandTotal(inv);
                    const paid = Number(inv.totals?.paid || 0);
                    const bal = Math.max(0, Number(inv.totals?.balance ?? (tot - paid)));
                    const first = inv.items?.[0];
                    return (
                      <tr key={inv._id} className="hover:bg-surface-container-low/50">
                        <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">
                          #{inv.billNumber || String(inv._id).slice(-4)}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface-variant">
                          {formatDateShort(inv.issuedAt || inv.createdAt)}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface">
                          {first ? `${first.description} (${first.qty} × ${formatINR(first.price)})` : 'Seafood Order'}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">{formatINR(tot)}</td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-success text-right tabular-nums">{formatINR(paid)}</td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-warning text-right tabular-nums">{formatINR(bal)}</td>
                        <td className="px-gutter-md py-3.5 text-right">
                          <Link
                            to={`/invoices/${inv._id}`}
                            className="px-2.5 py-1 rounded border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
                          >
                            View Bill
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 2: Collections */}
        {tab === 'collections' && (
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Receipt Ref</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Payment Date</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Linked Invoice</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Mode</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Amount</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Discount</th>
                  <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Net Applied</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {collections.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="px-gutter-md py-6 text-center font-body text-body-sm text-on-surface-variant">
                      No collection entries recorded for this customer.
                    </td>
                  </tr>
                ) : (
                  collections.map((c) => {
                    const amt = Number(c.amount || 0);
                    const disc = Number(c.discount || 0);
                    const net = Number(c.netAmount ?? amt - disc);
                    return (
                      <tr key={c._id} className="hover:bg-surface-container-low/50">
                        <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">
                          COL-{String(c._id).slice(-6).toUpperCase()}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface-variant">
                          {formatDateShort(c.paymentDate || c.createdAt)}
                        </td>
                        <td className="px-gutter-md py-3.5 font-mono text-mono-md text-secondary">
                          {c.invoiceId?._id ? (
                            <Link to={`/invoices/${c.invoiceId._id}`} className="hover:underline">
                              #{c.invoiceId.billNumber || String(c.invoiceId._id).slice(-4)}
                            </Link>
                          ) : (
                            'Unlinked'
                          )}
                        </td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md">{c.paymentMethod || 'Cash'}</td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">{formatINR(amt)}</td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">{formatINR(disc)}</td>
                        <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-success text-right tabular-nums">{formatINR(net)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: Customer Statement */}
        {tab === 'statement' && (
          <div className="p-gutter-lg flex flex-col gap-3">
            <div className="rounded bg-surface-container-low border border-outline-variant/60 p-3 flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] text-secondary mt-0.5" aria-hidden="true">verified</span>
              <p className="font-body text-body-sm text-on-surface">
                Statement displays canonical received amounts (Payment records + linked/unlinked Collection net amounts counted once). No manual financial override applied to this account.
              </p>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-2.5 font-label text-label-md text-on-surface-variant uppercase">Date</th>
                    <th className="px-gutter-md py-2.5 font-label text-label-md text-on-surface-variant uppercase">Particulars</th>
                    <th className="px-gutter-md py-2.5 font-label text-label-md text-on-surface-variant uppercase text-right">Debit (Billed)</th>
                    <th className="px-gutter-md py-2.5 font-label text-label-md text-on-surface-variant uppercase text-right">Credit (Received)</th>
                    <th className="px-gutter-md py-2.5 font-label text-label-md text-on-surface-variant uppercase text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {statementRows.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="px-gutter-md py-6 text-center font-body text-body-sm text-on-surface-variant">
                        No ledger transactions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    statementRows.map((row, i) => (
                      <tr key={i}>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-on-surface-variant">{row.date || '-'}</td>
                        <td className="px-gutter-md py-3 font-body text-body-md">{row.particulars || row.description || '-'}</td>
                        <td className="px-gutter-md py-3 font-body text-body-md text-right tabular-nums">
                          {row.debit ? formatINR(row.debit) : '-'}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-md text-success text-right tabular-nums">
                          {row.credit ? formatINR(row.credit) : '-'}
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-md font-semibold text-warning text-right tabular-nums">
                          {formatINR(row.balance || 0)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>
    </ErpShell>
  );
}
