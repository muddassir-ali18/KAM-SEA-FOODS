import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';
import { printPreview } from '../utils/print.js';

export default function InvoiceDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [invoice, setInvoice] = useState(null);
  const [linkedCollections, setLinkedCollections] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadDetails() {
      setLoading(true);
      if (user?.isMockSession) {
        if (!active) return;
        const found = DEMO_DASHBOARD_FALLBACK.recentInvoices.find((i) => i._id === id) || DEMO_DASHBOARD_FALLBACK.recentInvoices[0];
        setInvoice({
          ...found,
          items: found.items || [{ description: 'King Fish (Vanjaram)', qty: 7.5, price: 550, unit: 'kg', lot: 'LOT-20261214-01' }]
        });
        setLinkedCollections(
          DEMO_DASHBOARD_FALLBACK.collections.filter((c) => c.customerId?._id === found.customerId?._id)
        );
        setLoading(false);
        return;
      }

      try {
        const res = await api.get(`/invoices/${id}`);
        const inv = res.data;
        if (!active) return;
        setInvoice(inv);
        if (inv?.customerId?._id) {
          const colRes = await api.get(`/collections?customerId=${inv.customerId._id}`).catch(() => ({ data: [] }));
          if (!active) return;
          const allCols = Array.isArray(colRes.data) ? colRes.data : [];
          setLinkedCollections(allCols.filter((c) => String(c.invoiceId?._id || c.invoiceId) === String(inv._id)));
        }
      } catch {
        if (!active) return;
        setInvoice(null);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDetails();
    return () => {
      active = false;
    };
  }, [id, user]);

  if (loading) {
    return (
      <ErpShell breadcrumbs={[{ label: 'Invoices', to: '/sales' }, { label: 'Invoice Details' }]}>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-xl text-center font-body text-body-md text-on-surface-variant">
          Loading invoice details...
        </div>
      </ErpShell>
    );
  }

  if (!invoice) {
    return (
      <ErpShell breadcrumbs={[{ label: 'Invoices', to: '/sales' }, { label: 'Not Found' }]}>
        <div className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-xl text-center">
          <p className="font-headline text-title-lg text-primary">Invoice not found</p>
          <Link to="/sales" className="inline-flex mt-4 px-4 py-2 rounded bg-secondary text-on-secondary font-label text-label-md">
            Back to Invoices
          </Link>
        </div>
      </ErpShell>
    );
  }

  const bno = invoice.billNumber || String(invoice._id).slice(-4);
  const items = Array.isArray(invoice.items) && invoice.items.length
    ? invoice.items
    : [{ description: 'Seafood Order', qty: 1, price: invoice.totals?.subtotal || 0 }];
  const grandTotal = invoiceGrandTotal(invoice);
  const paidAmt = Number(invoice.totals?.paid || 0);
  const balanceAmt = Math.max(0, Number(invoice.totals?.balance ?? (grandTotal - paidAmt)));
  const isPaid = invoice.status === 'paid' || balanceAmt <= 0;
  const statusLabel = isPaid ? 'PAID' : paidAmt > 0 ? 'PARTIALLY PAID' : 'SENT';
  const hasReceipts = linkedCollections.length > 0 || paidAmt > 0;

  const totalWeightKg = items.reduce((s, it) => s + (Number(it.qty) || 0), 0);

  const handlePrint = () => {
    const rows = items.map((it) => ({
      Product: it.description || 'Seafood',
      Qty: it.qty || 0,
      Rate: it.price || 0,
      LineTotal: (Number(it.qty) || 0) * (Number(it.price) || 0)
    }));
    printPreview(rows, `Invoice #${bno} — ${invoice.customerId?.name || 'Walk-in'}`);
  };

  const handleDelete = async () => {
    if (hasReceipts || user?.isMockSession) return;
    if (!window.confirm(`Delete Invoice #${bno}?`)) return;
    try {
      await api.delete(`/invoices/${invoice._id}`);
      showToast(`Deleted Invoice #${bno}`);
      navigate('/sales');
    } catch (err) {
      showToast(err.response?.data?.message || 'Delete blocked by receipt protection', 'error');
    }
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Invoices', to: '/sales' }, { label: `Invoice #${bno}` }]}
      headerRight={
        <div className="flex items-center gap-3">
          <StatusBadge variant={isPaid ? 'success' : 'warning'}>{statusLabel}</StatusBadge>
        </div>
      }
      showDefaultHeaderTools
    >
      {/* Title & Action Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <div className="flex items-center gap-3">
            <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
              Invoice #{bno}
            </h1>
            <span className="font-mono text-mono-md px-2.5 py-0.5 rounded bg-surface-variant text-on-surface-variant">
              {invoice.customerType === 'cash' ? 'Cash Bill' : 'Credit Bill'}
            </span>
          </div>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant mt-1">
            Issued {formatDateShort(invoice.issuedAt || invoice.createdAt)} (IST) • Customer:{' '}
            {invoice.customerId?._id ? (
              <Link to={`/customers/${invoice.customerId._id}`} className="text-secondary font-medium hover:underline">
                {invoice.customerId.name}
              </Link>
            ) : (
              <span className="font-medium text-on-surface">Walk-in Customer</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => showToast(`WhatsApp bill dispatch queued for #${bno}`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chat</span>
            <span>Send WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
            <span>Print Bill</span>
          </button>
          <Link
            to={`/collections/new?customerId=${invoice.customerId?._id || ''}&invoiceId=${invoice._id}`}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">payments</span>
            <span>Record Collection</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        {/* Left 8 Cols: Line Items + Payment & Collection History */}
        <div className="xl:col-span-8 flex flex-col gap-gutter-lg">
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
            <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
              <h2 className="font-headline text-title-lg text-primary">Seafood Items Billed</h2>
              <span className="font-body text-body-sm text-on-surface-variant">
                {items.length} line {items.length === 1 ? 'item' : 'items'} • {totalWeightKg.toFixed(2)} kg total
              </span>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Product</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Batch</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Weight / Qty</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Rate (₹)</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">GST</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-gutter-md py-4">
                        <p className="font-body text-body-md font-medium text-on-surface">{it.description || 'Seafood Item'}</p>
                        <p className="font-body text-body-sm text-on-surface-variant">Fresh Seafood Catch</p>
                      </td>
                      <td className="px-gutter-md py-4 font-mono text-mono-md text-on-surface-variant">
                        {it.lot || 'LOT-STD'}
                      </td>
                      <td className="px-gutter-md py-4 font-mono text-mono-md text-right tabular-nums">
                        {Number(it.qty || 0).toFixed(2)} {it.measurementUnit || 'kg'}
                      </td>
                      <td className="px-gutter-md py-4 font-body text-body-md text-right tabular-nums">
                        {formatINR(it.price || 0)}
                      </td>
                      <td className="px-gutter-md py-4 font-body text-body-md text-right tabular-nums">0%</td>
                      <td className="px-gutter-md py-4 font-body text-body-md font-semibold text-right tabular-nums">
                        {formatINR((Number(it.qty) || 0) * (Number(it.price) || 0))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
            <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex items-center justify-between">
              <div>
                <h2 className="font-headline text-title-lg text-primary">Payment &amp; Linked Collection History</h2>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Canonical paid = Payment records + linked Collections after discount
                </p>
              </div>
              <StatusBadge variant="secondary">
                {linkedCollections.length} {linkedCollections.length === 1 ? 'Receipt' : 'Receipts'}
              </StatusBadge>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Receipt Ref</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Date</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Mode</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Amount</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Discount</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Canonical Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {linkedCollections.length === 0 ? (
                    <tr>
                      <td colSpan="6" className="px-gutter-md py-6 text-center font-body text-body-sm text-on-surface-variant">
                        No separate collection receipts linked to this bill.
                      </td>
                    </tr>
                  ) : (
                    linkedCollections.map((c) => {
                      const amt = Number(c.amount || 0);
                      const disc = Number(c.discount || 0);
                      const net = Number(c.netAmount ?? amt - disc);
                      return (
                        <tr key={c._id}>
                          <td className="px-gutter-md py-3.5 font-mono text-mono-md text-primary">
                            COL-{String(c._id).slice(-6).toUpperCase()}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface-variant">
                            {formatDateShort(c.paymentDate || c.createdAt)}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface">
                            {c.paymentMethod || 'Cash'} ({c.enteredBy?.username || 'Staff'})
                          </td>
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
          </section>
        </div>

        {/* Right 4 Cols: Canonical Balance & Receipt Protection */}
        <aside className="xl:col-span-4 flex flex-col gap-gutter-md">
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-3">
            <h2 className="font-headline text-title-lg text-primary border-b border-outline-variant/60 pb-2.5">
              Financial Breakdown
            </h2>
            <div className="flex justify-between text-body-md">
              <span className="text-on-surface-variant">Bill Subtotal</span>
              <span className="tabular-nums">{formatINR(invoice.totals?.subtotal ?? grandTotal)}</span>
            </div>
            <div className="flex justify-between text-body-md">
              <span className="text-on-surface-variant">Previous Balance</span>
              <span className="tabular-nums">{formatINR(invoice.previousBalance || 0)}</span>
            </div>
            <div className="flex justify-between text-body-md font-semibold pt-2 border-t border-outline-variant/60">
              <span className="text-on-surface">Grand Total</span>
              <span className="tabular-nums">{formatINR(grandTotal)}</span>
            </div>
            <div className="flex justify-between text-body-md text-success">
              <span>Canonical Paid Amount</span>
              <span className="font-semibold tabular-nums">- {formatINR(paidAmt)}</span>
            </div>
            <div className="p-3.5 rounded-md bg-warning-container/60 border border-warning/20 flex items-center justify-between mt-1">
              <span className="font-headline text-title-md text-on-warning-container">Outstanding Balance</span>
              <span className="font-headline text-headline-md text-on-warning-container tabular-nums">
                {formatINR(balanceAmt)}
              </span>
            </div>
          </section>

          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-2">
            <div className="flex items-center gap-2 text-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">shield_lock</span>
              <h3 className="font-headline text-title-md">Receipt Protection Active</h3>
            </div>
            <p className="font-body text-body-sm text-on-surface-variant">
              {hasReceipts
                ? `Deletion of Invoice #${bno} is blocked because linked payment/collection receipts exist.`
                : `No collection receipts are linked to Invoice #${bno}. Admin users may delete if issued in error.`}
            </p>
            <button
              type="button"
              disabled={hasReceipts || user?.isMockSession}
              onClick={handleDelete}
              className={`mt-2 w-full py-2 rounded font-label text-label-md ${
                hasReceipts || user?.isMockSession
                  ? 'bg-error-container text-on-error-container opacity-50 cursor-not-allowed'
                  : 'bg-error text-on-error hover:opacity-90'
              }`}
            >
              {hasReceipts ? 'Delete Invoice (Blocked)' : 'Delete Invoice'}
            </button>
          </section>
        </aside>
      </div>
    </ErpShell>
  );
}
