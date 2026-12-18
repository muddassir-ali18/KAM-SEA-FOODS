import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchCustomers, fetchProducts, fetchStocks, invalidateInvoiceCaches } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { computeInvoiceTotals } from '../utils/invoiceFinancials.js';
import { formatDateDMY, formatINR, toInputDate } from '../utils/formatters.js';

export default function CreateInvoicePage() {
  const { id: editingId } = useParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [stocks, setStocks] = useState([]);

  const [billMode, setBillMode] = useState('credit');
  const [customerId, setCustomerId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => toInputDate(new Date()));
  const [billNumber, setBillNumber] = useState('Bill #94');
  const [discount, setDiscount] = useState('0');
  const [paidNow, setPaidNow] = useState('0');
  const [sendWhatsapp, setSendWhatsapp] = useState(true);
  const [sendSms, setSendSms] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState([
    { productId: '', description: 'KODUVA (Grade A) • LOT-14A', qty: '9.75', unit: 'kg', price: '550.00', gstRate: '0', stockId: '' }
  ]);

  useEffect(() => {
    let active = true;
    async function loadFormData() {
      if (user?.isMockSession) {
        if (!active) return;
        setCustomers(DEMO_DASHBOARD_FALLBACK.customers);
        setProducts(DEMO_DASHBOARD_FALLBACK.products);
        setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
        setCustomerId(DEMO_DASHBOARD_FALLBACK.customers[0]?._id || '');
        return;
      }
      try {
        const [cData, pData, sData] = await Promise.all([
          fetchCustomers().catch(() => []),
          fetchProducts().catch(() => []),
          fetchStocks().catch(() => [])
        ]);
        if (!active) return;
        const cList = Array.isArray(cData) ? cData : [];
        const pList = Array.isArray(pData) ? pData : [];
        const sList = Array.isArray(sData) ? sData : [];
        setCustomers(cList);
        setProducts(pList);
        setStocks(sList);
        if (cList.length > 0 && !editingId) {
          setCustomerId(cList[0]._id);
        }

        if (editingId) {
          const invRes = await api.get(`/invoices/${editingId}`).catch(() => null);
          const inv = invRes?.data;
          if (inv && active) {
            setBillMode(inv.customerType === 'cash' ? 'cash' : 'credit');
            setCustomerId(inv.customerId?._id || inv.customerId || '');
            setInvoiceDate(toInputDate(inv.issuedAt));
            setBillNumber(inv.billNumber ? `Bill #${inv.billNumber}` : `Bill #${String(inv._id).slice(-4)}`);
            setPaidNow(String(inv.totals?.paid || 0));
            if (Array.isArray(inv.items) && inv.items.length > 0) {
              setItems(
                inv.items.map((it) => ({
                  productId: it.productId?._id || it.productId || '',
                  description: it.description || '',
                  qty: String(it.qty || 1),
                  unit: it.measurementUnit || 'kg',
                  price: String(it.price || 0),
                  gstRate: '0',
                  stockId: it.stockId || ''
                }))
              );
            }
          }
        }
      } catch {
        // Ignore gracefully
      }
    }
    loadFormData();
    return () => {
      active = false;
    };
  }, [user, editingId]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c._id === customerId) || null,
    [customers, customerId]
  );

  const prevBalance = billMode === 'cash' ? 0 : Number(selectedCustomer?.previousBalance || 0);

  const calculated = useMemo(() => {
    const subtotal = items.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.price) || 0), 0);
    const gstTax = items.reduce((sum, r) => {
      const line = (Number(r.qty) || 0) * (Number(r.price) || 0);
      return sum + (line * (Number(r.gstRate) || 0)) / 100;
    }, 0);
    const disc = Math.max(0, Number(discount) || 0);
    const baseTotals = computeInvoiceTotals({
      items: items.map((i) => ({ qty: Number(i.qty) || 0, price: Number(i.price) || 0 })),
      tax: gstTax,
      discount: disc,
      previousBalance: prevBalance
    });
    const currentBillTotal = Math.max(0, subtotal - disc + gstTax);
    const grandTotal = billMode === 'cash' ? currentBillTotal : baseTotals.grandTotal || currentBillTotal + prevBalance;
    const paid = billMode === 'cash' ? currentBillTotal : Math.max(0, Number(paidNow) || 0);
    const closingBalance = Math.max(0, grandTotal - paid);

    return { subtotal, gstTax, currentBillTotal, grandTotal, paid, closingBalance };
  }, [items, discount, prevBalance, billMode, paidNow]);

  const handleProductPick = (idx, productIdVal) => {
    const prod = products.find((p) => p._id === productIdVal);
    if (!prod) return;
    const stockMatch = stocks.find(
      (s) => String(s.productId?._id || s.productId) === String(prod._id)
    );
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              productId: prod._id,
              description: prod.name,
              price: String(prod.price || 0),
              unit: prod.measurementUnit || 'kg',
              stockId: stockMatch?._id || ''
            }
          : row
      )
    );
  };

  const updateRow = (idx, field, val) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };

  const addLineItem = () => {
    const defaultProd = products[0];
    setItems((prev) => [
      ...prev,
      {
        productId: defaultProd?._id || '',
        description: defaultProd?.name || 'TIGER PRAWNS 16/20 • LOT-13C',
        qty: '1',
        unit: defaultProd?.measurementUnit || 'kg',
        price: String(defaultProd?.price || 540),
        gstRate: '0',
        stockId: ''
      }
    ]);
  };

  const removeRow = (idx) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (billMode === 'credit' && !customerId) {
      showToast('Select a customer account for Credit Invoice', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customerId: billMode === 'cash' ? undefined : customerId,
        customerType: billMode,
        issuedAt: invoiceDate,
        previousBalance: prevBalance,
        paidAmount: calculated.paid,
        status: billMode === 'cash' || calculated.closingBalance <= 0 ? 'paid' : calculated.paid > 0 ? 'partial' : 'sent',
        items: items.map((i) => ({
          productId: i.productId && !String(i.productId).startsWith('demo-') ? i.productId : undefined,
          description: i.description || 'Seafood Item',
          qty: Number(i.qty) || 0,
          price: Number(i.price) || 0,
          stockId: i.stockId || undefined
        }))
      };

      if (!user?.isMockSession) {
        if (editingId) {
          await api.put(`/invoices/${editingId}`, payload);
        } else {
          await api.post('/invoices', payload);
        }
        invalidateInvoiceCaches();
        showToast(`Invoice saved (${formatINR(calculated.grandTotal)})`);
        navigate('/sales');
      } else {
        showToast(`Preview invoice prepared (${formatINR(calculated.grandTotal)}) — Demo Session`);
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save invoice', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ErpShell
      breadcrumbs={[
        { label: 'Invoices', to: '/sales' },
        { label: editingId ? 'Edit Invoice' : 'Create Invoice' }
      ]}
      headerRight={
        <div className="flex items-center gap-3">
          <Link
            to="/sales"
            aria-label="Back to Invoices"
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded hover:bg-surface-container-low text-on-surface-variant hover:text-primary font-label text-label-md"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
            <span>All Invoices</span>
          </Link>
          <span data-design-text-token="mono-md" className="font-mono text-mono-md px-2.5 py-1 rounded bg-surface-container-low text-primary">
            {billNumber}
          </span>
        </div>
      }
      showDefaultHeaderTools={false}
    >
      <form onSubmit={handleSave} className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        {/* Left Column (8 cols): Customer + Seafood Line Items */}
        <div className="xl:col-span-8 flex flex-col gap-gutter-lg">
          {/* Bill Type & Customer Selection */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-outline-variant/60 pb-gutter-md">
              <div>
                <h1 data-design-text-token="headline-md" className="font-headline text-headline-md text-primary">
                  {editingId ? 'Edit Seafood Invoice' : 'New Seafood Invoice'}
                </h1>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Issued Date: {formatDateDMY(invoiceDate)} (Asia/Kolkata)
                </p>
              </div>

              <div className="inline-flex p-1 rounded bg-surface-variant border border-outline-variant">
                <button
                  type="button"
                  onClick={() => setBillMode('credit')}
                  className={`px-3 py-1.5 rounded font-label text-label-md transition-colors ${
                    billMode === 'credit' ? 'bg-secondary text-on-secondary' : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Credit Invoice
                </button>
                <button
                  type="button"
                  onClick={() => setBillMode('cash')}
                  className={`px-3 py-1.5 rounded font-label text-label-md transition-colors ${
                    billMode === 'cash' ? 'bg-secondary text-on-secondary' : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Cash Sale (Walk-in)
                </button>
              </div>
            </div>

            {billMode === 'cash' && (
              <div className="rounded bg-secondary-container text-on-secondary-container p-3 flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] mt-0.5" aria-hidden="true">info</span>
                <p className="font-body text-body-sm">
                  Cash invoices without a customer cannot have linked Collections. Full payment is recorded directly at checkout.
                </p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
              {billMode !== 'cash' && (
                <label className="md:col-span-2 flex flex-col gap-1.5">
                  <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                    Customer Account *
                  </span>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3 py-2.5 text-body-md text-on-surface focus:border-secondary focus:ring-2 focus:ring-secondary/20"
                  >
                    <option value="">Select customer account...</option>
                    {customers.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name} (Prev Bal: {formatINR(c.previousBalance || 0)})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              <label className={`flex flex-col gap-1.5 ${billMode === 'cash' ? 'md:col-span-3 max-w-xs' : ''}`}>
                <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                  Invoice Date
                </span>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full rounded bg-surface-container-lowest border border-outline-variant px-3 py-2.5 text-body-md font-mono text-on-surface focus:border-secondary focus:ring-2 focus:ring-secondary/20"
                />
              </label>
            </div>
          </section>

          {/* Seafood Line Items */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
                  Seafood Line Items
                </h2>
                <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                  Select seafood product, batch, weight/quantity, and rate per unit
                </p>
              </div>
              <button
                type="button"
                onClick={addLineItem}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-secondary-container text-on-secondary-container hover:bg-secondary hover:text-on-secondary font-label text-label-md transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                <span>Add Seafood Item</span>
              </button>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase">Seafood &amp; Batch</th>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase w-28">Weight / Qty</th>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase w-24">Unit</th>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase w-32">Rate (₹)</th>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase w-24">GST %</th>
                    <th className="px-3 py-2.5 font-label text-label-md text-on-surface-variant uppercase text-right w-32">Line Total</th>
                    <th className="px-2 py-2.5 w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {items.map((row, idx) => {
                    const lineVal = (Number(row.qty) || 0) * (Number(row.price) || 0);
                    return (
                      <tr key={idx}>
                        <td className="px-3 py-3 min-w-[210px]">
                          <div className="flex flex-col gap-1">
                            {products.length > 0 && (
                              <select
                                value={row.productId}
                                onChange={(e) => handleProductPick(idx, e.target.value)}
                                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-2 text-body-md text-on-surface"
                              >
                                <option value="">Select catalog seafood...</option>
                                {products.map((p) => (
                                  <option key={p._id} value={p._id}>
                                    {p.name} ({formatINR(p.price)}/{p.measurementUnit || 'kg'})
                                  </option>
                                ))}
                              </select>
                            )}
                            <input
                              type="text"
                              value={row.description}
                              onChange={(e) => updateRow(idx, 'description', e.target.value)}
                              placeholder="Seafood & batch description..."
                              className="w-full rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-body-sm text-on-surface"
                            />
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={row.qty}
                            onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                            className="w-full rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-2 text-body-md font-mono tabular-nums text-on-surface"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={row.unit}
                            onChange={(e) => updateRow(idx, 'unit', e.target.value)}
                            className="w-full rounded border border-outline-variant bg-surface-container-lowest px-2 py-2 text-body-md text-on-surface"
                          >
                            <option value="kg">kg</option>
                            <option value="g">g</option>
                            <option value="boxes">boxes</option>
                            <option value="pcs">pcs</option>
                          </select>
                        </td>
                        <td className="px-3 py-3">
                          <input
                            type="number"
                            step="0.50"
                            min="0"
                            value={row.price}
                            onChange={(e) => updateRow(idx, 'price', e.target.value)}
                            className="w-full rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-2 text-body-md font-mono tabular-nums text-on-surface"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <select
                            value={row.gstRate}
                            onChange={(e) => updateRow(idx, 'gstRate', e.target.value)}
                            className="w-full rounded border border-outline-variant bg-surface-container-lowest px-2 py-2 text-body-md text-on-surface"
                          >
                            <option value="0">0%</option>
                            <option value="5">5%</option>
                          </select>
                        </td>
                        <td className="px-3 py-3 text-right font-body text-body-md font-semibold text-on-surface tabular-nums">
                          {formatINR(lineVal)}
                        </td>
                        <td className="px-2 py-3 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            aria-label="Remove item"
                            className="p-1 text-on-surface-variant hover:text-error"
                          >
                            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right Column (4 cols): Financial Summary & Grand Total */}
        <aside className="xl:col-span-4 bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md sticky top-24">
          <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary border-b border-outline-variant/60 pb-3">
            Invoice Summary
          </h2>

          <div className="flex flex-col gap-2.5 text-body-md">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Items Subtotal</span>
              <span className="font-medium tabular-nums">{formatINR(calculated.subtotal)}</span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-on-surface-variant">Bill Discount (₹)</span>
              <input
                type="number"
                min="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                className="w-28 text-right rounded border border-outline-variant px-2 py-1 text-body-md font-mono tabular-nums"
              />
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">GST Tax</span>
              <span className="tabular-nums">{formatINR(calculated.gstTax)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-outline-variant/60 font-semibold">
              <span className="text-on-surface">Current Bill Total</span>
              <span className="tabular-nums text-primary">{formatINR(calculated.currentBillTotal)}</span>
            </div>
            {billMode !== 'cash' && (
              <div className="flex justify-between text-warning">
                <span>Previous Balance</span>
                <span className="font-medium tabular-nums">{formatINR(prevBalance)}</span>
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-md bg-surface-container-low border border-outline-variant flex items-center justify-between">
            <span data-design-text-token="title-md" className="font-headline text-title-md text-primary">Grand Total</span>
            <span data-design-text-token="headline-md" className="font-headline text-headline-md text-primary tabular-nums">
              {formatINR(calculated.grandTotal)}
            </span>
          </div>

          {billMode !== 'cash' && (
            <>
              <label className="flex flex-col gap-1.5">
                <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                  Payment Received Now (₹)
                </span>
                <input
                  type="number"
                  min="0"
                  value={paidNow}
                  onChange={(e) => setPaidNow(e.target.value)}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md font-mono tabular-nums"
                />
              </label>

              <div className="flex justify-between text-body-md">
                <span className="text-on-surface-variant">Closing Balance</span>
                <span className="font-semibold text-warning tabular-nums">{formatINR(calculated.closingBalance)}</span>
              </div>
            </>
          )}

          <div className="flex flex-col gap-2 pt-2 border-t border-outline-variant/60">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sendWhatsapp}
                onChange={(e) => setSendWhatsapp(e.target.checked)}
                className="rounded-sm border-outline text-secondary focus:ring-secondary"
              />
              <span className="font-body text-body-sm text-on-surface">Send Invoice via WhatsApp</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sendSms}
                onChange={(e) => setSendSms(e.target.checked)}
                className="rounded-sm border-outline text-secondary focus:ring-secondary"
              />
              <span className="font-body text-body-sm text-on-surface">Send SMS Alert</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-gutter-md py-3 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg cursor-pointer disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
            <span>{submitting ? 'Saving...' : 'Save & Issue Invoice'}</span>
          </button>
        </aside>
      </form>
    </ErpShell>
  );
}
