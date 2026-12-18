import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchCustomers, invalidateInvoiceCaches } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK, getRoleLabel } from '../services/mockErpService.js';
import { formatINR, toInputDate } from '../utils/formatters.js';

export default function RecordCollectionPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialCustomerId = searchParams.get('customerId') || '';
  const initialInvoiceId = searchParams.get('invoiceId') || 'unlinked';

  const [customers, setCustomers] = useState([]);
  const [customerInvoices, setCustomerInvoices] = useState([]);

  const [customerId, setCustomerId] = useState(initialCustomerId);
  const [amount, setAmount] = useState('2625.00');
  const [paymentDate, setPaymentDate] = useState(() => toInputDate(new Date()));
  const [discount, setDiscount] = useState('0.00');
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [linkedInvoiceId, setLinkedInvoiceId] = useState(initialInvoiceId);
  const [notes, setNotes] = useState('');
  const [receiptRef] = useState(`COL-${new Date().getFullYear()}-${String(Math.floor(28 + Math.random() * 70)).padStart(3, '0')}`);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadCustomers() {
      if (user?.isMockSession) {
        if (!active) return;
        setCustomers(DEMO_DASHBOARD_FALLBACK.customers);
        if (!customerId && DEMO_DASHBOARD_FALLBACK.customers[0]) {
          setCustomerId(DEMO_DASHBOARD_FALLBACK.customers[0]._id);
        }
        return;
      }
      try {
        const list = await fetchCustomers();
        if (!active) return;
        const arr = Array.isArray(list) ? list : [];
        setCustomers(arr);
        if (!customerId && arr[0]) {
          setCustomerId(arr[0]._id);
        }
      } catch {
        // ignore
      }
    }
    loadCustomers();
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    let active = true;
    async function loadCustomerInvoices() {
      if (!customerId) {
        setCustomerInvoices([]);
        return;
      }
      if (user?.isMockSession) {
        if (!active) return;
        setCustomerInvoices(
          DEMO_DASHBOARD_FALLBACK.recentInvoices.filter(
            (i) => i.customerId?._id === customerId && i.status !== 'paid'
          )
        );
        return;
      }
      try {
        const res = await api.get(`/invoices?customerId=${customerId}&pending=1&limit=50`);
        if (!active) return;
        const arr = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
        setCustomerInvoices(arr);
      } catch {
        setCustomerInvoices([]);
      }
    }
    loadCustomerInvoices();
    return () => {
      active = false;
    };
  }, [customerId, user]);

  const netApplied = useMemo(() => {
    const a = Number(amount) || 0;
    const d = Number(discount) || 0;
    return Math.max(0, a - d);
  }, [amount, discount]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!customerId) {
      showToast('Select a customer account first', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        customerId,
        amount: Number(amount) || 0,
        discount: Number(discount) || 0,
        paymentDate,
        paymentMethod,
        invoiceId: linkedInvoiceId !== 'unlinked' ? linkedInvoiceId : undefined,
        notes: notes.trim()
      };
      if (!user?.isMockSession) {
        await api.post('/collections', payload);
        invalidateInvoiceCaches();
        showToast(`Collection ${receiptRef} recorded.`);
        navigate('/collections');
      } else {
        showToast(`Collection ${receiptRef} prepared (${formatINR(netApplied)}) — Demo Session`);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to record collection', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Collections', to: '/collections' }, { label: 'Record Collection' }]}
      mainClassName="max-w-4xl"
      headerRight={
        <div className="flex items-center gap-2">
          <span className="font-mono text-mono-md px-2.5 py-1 rounded bg-surface-container-low text-primary">
            {receiptRef}
          </span>
        </div>
      }
    >
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
        <header className="border-b border-outline-variant/60 pb-gutter-md mb-gutter-lg">
          <h1 data-design-text-token="headline-md" className="font-headline text-headline-md text-primary">
            Add New Collection
          </h1>
          <p className="font-body text-body-sm text-on-surface-variant mt-1">
            Record a customer receipt. Invoice-linked receipts must belong to the same customer; unlinked receipts apply to the customer&apos;s overall account balance.
          </p>
        </header>

        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="md:col-span-2 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Customer *</span>
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                  setLinkedInvoiceId('unlinked');
                }}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md text-on-surface"
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} (Prev Bal: {formatINR(c.previousBalance || 0)})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Amount (₹) *</span>
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md font-mono tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Payment Date *</span>
              <input
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md font-mono"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Discount (₹)</span>
              <input
                type="number"
                step="0.01"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md font-mono tabular-nums"
              />
              <span className="font-body text-body-sm font-medium text-success">
                Net applied: {formatINR(netApplied)}
              </span>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Payment Method</span>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md text-on-surface"
              >
                <option value="Cash">Cash</option>
                <option value="UPI">UPI / GPay</option>
                <option value="Bank Transfer">Bank Transfer (NEFT/IMPS)</option>
                <option value="Cheque">Cheque</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Linked Invoice (Same Customer Only)</span>
              <select
                value={linkedInvoiceId}
                onChange={(e) => setLinkedInvoiceId(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2.5 text-body-md text-on-surface"
              >
                <option value="unlinked">Unlinked customer-account receipt</option>
                {customerInvoices.map((inv) => (
                  <option key={inv._id} value={inv._id}>
                    Invoice #{inv.billNumber || String(inv._id).slice(-4)} (Bal: {formatINR(inv.totals?.balance ?? inv.totals?.total ?? 0)})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Receipt Reference</span>
              <input
                type="text"
                value={receiptRef}
                readOnly
                className="w-full rounded border border-outline-variant bg-surface-variant px-3 py-2.5 text-body-md font-mono text-on-surface-variant"
              />
            </label>

            <label className="md:col-span-2 flex flex-col gap-1.5">
              <span className="font-label text-label-md text-on-surface">Notes</span>
              <textarea
                rows="3"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional collection notes or bank UTR reference..."
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md"
              />
            </label>
          </div>

          <div className="rounded bg-surface-container-low border border-outline-variant/60 p-3 flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] text-secondary mt-0.5" aria-hidden="true">verified_user</span>
            <p className="font-body text-body-sm text-on-surface">
              Entered by <span className="font-semibold">{user?.username || 'MGM'} ({getRoleLabel(user?.role)})</span>. Receipt identity protection prevents duplicate counting across linked and unlinked customer ledger aggregations.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline-variant/60">
            <Link
              to="/collections"
              className="px-4 py-2.5 rounded border border-outline-variant text-on-surface font-label text-label-lg hover:bg-surface-container-low"
            >
              Cancel
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
              <span>{submitting ? 'Submitting...' : 'Submit Collection'}</span>
            </button>
          </div>
        </form>
      </section>
    </ErpShell>
  );
}
