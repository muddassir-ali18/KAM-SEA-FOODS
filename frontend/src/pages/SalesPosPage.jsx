import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { fetchCustomers, fetchProducts, fetchStocks, invalidateInvoiceCaches } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import {
  DEMO_DASHBOARD_FALLBACK,
  getPosHeldBills,
  savePosHeldBills
} from '../services/mockErpService.js';
import { formatINR } from '../utils/formatters.js';

const POS_CATEGORIES = [
  { key: 'all', label: 'All Seafood' },
  { key: 'fish', label: 'Fish' },
  { key: 'prawns', label: 'Prawns' },
  { key: 'crab', label: 'Crab' },
  { key: 'cephalopods', label: 'Squid & Lobster' }
];

function inferCategory(name = '') {
  const n = name.toLowerCase();
  if (n.includes('prawn') || n.includes('shrimp') || n.includes('eral')) return 'prawns';
  if (n.includes('crab')) return 'crab';
  if (n.includes('squid') || n.includes('lobster') || n.includes('cuttle')) return 'cephalopods';
  return 'fish';
}

export default function SalesPosPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [products, setProducts] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [activeCategory, setActiveCategory] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('walkin');
  const [payMode, setPayMode] = useState('Cash');
  const [packagingFee] = useState(50);
  const [billNum, setBillNum] = useState(() => `POS-${String(Math.floor(94 + Math.random() * 5))}`);
  const [submitting, setSubmitting] = useState(false);

  const [cart, setCart] = useState([]);
  const [shiftStats, setShiftStats] = useState({
    bills: 18,
    cash: 24850,
    upiCard: 31420,
    credit: 14200
  });
  const [heldBills, setHeldBills] = useState(() => getPosHeldBills());

  useEffect(() => {
    let active = true;
    async function load() {
      if (user?.isMockSession) {
        if (!active) return;
        setProducts(DEMO_DASHBOARD_FALLBACK.products);
        setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
        setCustomers(DEMO_DASHBOARD_FALLBACK.customers);
        return;
      }
      try {
        const [pData, sData, cData] = await Promise.all([
          fetchProducts().catch(() => []),
          fetchStocks().catch(() => []),
          fetchCustomers().catch(() => [])
        ]);
        if (!active) return;
        setProducts(Array.isArray(pData) && pData.length ? pData : DEMO_DASHBOARD_FALLBACK.products);
        setStocks(Array.isArray(sData) ? sData : []);
        setCustomers(Array.isArray(cData) ? cData : []);
      } catch {
        if (!active) return;
        setProducts(DEMO_DASHBOARD_FALLBACK.products);
        setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
        setCustomers(DEMO_DASHBOARD_FALLBACK.customers);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [user]);

  const catalogItems = useMemo(() => {
    return products.map((p, idx) => {
      const stockMatch = stocks.find(
        (s) => String(s.productId?._id || s.productId) === String(p._id) ||
          (s.productName || '').toLowerCase() === (p.name || '').toLowerCase()
      );
      const avail = stockMatch ? Number(stockMatch.remainingQty ?? stockMatch.quantity ?? 0) : null;
      return {
        id: p._id,
        sku: p.sku || `SKU-${String(idx + 1).padStart(2, '0')}`,
        name: p.name,
        category: inferCategory(p.name),
        price: Number(p.price || 0),
        unit: p.measurementUnit || 'kg',
        availableQty: avail,
        stockId: stockMatch?._id || ''
      };
    });
  }, [products, stocks]);

  const filteredCatalog = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return catalogItems.filter((item) => {
      const matchCat = activeCategory === 'all' || item.category === activeCategory;
      const matchQuery = !q || item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
      return matchCat && matchQuery;
    });
  }, [catalogItems, activeCategory, searchTerm]);

  const addToCart = (item) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, qty: Number((c.qty + 1).toFixed(2)) } : c));
      }
      return [...prev, { id: item.id, name: item.name, price: item.price, unit: item.unit, stockId: item.stockId, qty: 1 }];
    });
  };

  const adjustQty = (idx, delta) => {
    setCart((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, qty: Math.max(0.5, Number((item.qty + delta).toFixed(2))) } : item))
    );
  };

  const removeItem = (idx) => {
    setCart((prev) => prev.filter((_, i) => i !== idx));
  };

  const itemsSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart]
  );
  const grandTotal = cart.length > 0 ? itemsSubtotal + packagingFee : 0;

  const handleHoldBill = () => {
    if (cart.length === 0) {
      showToast('Add at least one seafood item before holding the bill', 'warning');
      return;
    }
    const next = [
      { id: billNum, customerId: selectedCustomerId, payMode, cart, savedAt: new Date().toLocaleTimeString() },
      ...heldBills.slice(0, 4)
    ];
    setHeldBills(savePosHeldBills(next));
    setCart([]);
    setBillNum(`POS-${Math.floor(100 + Math.random() * 899)}`);
    showToast(`Bill placed on hold (${next.length} held in counter queue)`);
  };

  const resumeHeldBill = (held) => {
    setCart(held.cart || []);
    setSelectedCustomerId(held.customerId || 'walkin');
    setPayMode(held.payMode || 'Cash');
    const remaining = heldBills.filter((h) => h.id !== held.id);
    setHeldBills(savePosHeldBills(remaining));
    showToast(`Resumed held bill ${held.id}`);
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0) {
      showToast('Add at least one seafood item first', 'warning');
      return;
    }

    const isWalkIn = selectedCustomerId === 'walkin';
    if (payMode === 'Credit' && isWalkIn) {
      showToast('Select a registered customer account for Credit sales', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        customerId: isWalkIn ? undefined : selectedCustomerId,
        customerType: isWalkIn ? 'cash' : 'credit',
        billNumber: billNum,
        status: payMode === 'Credit' ? 'sent' : 'paid',
        paidAmount: payMode === 'Credit' ? 0 : grandTotal,
        paymentMethod: payMode,
        items: [
          ...cart.map((item) => ({
            productId: item.id?.startsWith('demo-') ? undefined : item.id,
            description: item.name,
            qty: item.qty,
            price: item.price,
            stockId: item.stockId || undefined
          })),
          { description: 'Packaging & Crushed Ice', qty: 1, price: packagingFee }
        ]
      };

      if (!user?.isMockSession) {
        await api.post('/invoices', payload);
        invalidateInvoiceCaches();
        showToast(`${billNum} issued & saved (${formatINR(grandTotal)} via ${payMode})`);
      } else {
        showToast(`${billNum} recorded locally (${formatINR(grandTotal)} via ${payMode}) — Demo Session`);
      }

      setShiftStats((s) => ({
        bills: s.bills + 1,
        cash: s.cash + (payMode === 'Cash' ? grandTotal : 0),
        upiCard: s.upiCard + (payMode === 'UPI' || payMode === 'Card' ? grandTotal : 0),
        credit: s.credit + (payMode === 'Credit' ? grandTotal : 0)
      }));
      setCart([]);
      setBillNum(`POS-${Math.floor(100 + Math.random() * 899)}`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save POS bill', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Sales', to: '/sales' }, { label: 'POS Terminal' }]}
      mainGapClass="gap-gutter-md"
      headerRight={
        <div className="flex items-center gap-3">
          <span className="px-2.5 py-1 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
            Role: Sales (POS)
          </span>
          <Link
            to="/reports"
            className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-md shrink-0"
          >
            Sales Reports
          </Link>
        </div>
      }
    >
      {/* Shift Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Counter Shift Bills</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-primary tabular-nums mt-1">{shiftStats.bills}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Cash in Drawer</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-success tabular-nums mt-1">{formatINR(shiftStats.cash)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">UPI &amp; Card Collected</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-secondary tabular-nums mt-1">{formatINR(shiftStats.upiCard)}</p>
        </article>
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full">
          <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface-variant">Credit Billed Today</p>
          <p data-design-text-token="headline-md" className="font-headline text-headline-md text-warning tabular-nums mt-1">{formatINR(shiftStats.credit)}</p>
        </article>
      </section>

      {/* POS Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Left 7 cols: Seafood Product Catalog */}
        <section className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">
                search
              </span>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search fish, prawns, crab, or SKU..."
                className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-10 pr-3 py-2 text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none"
              />
            </div>
            <span className="font-mono text-mono-md text-on-surface-variant shrink-0">
              Counter #01 • Chennai Central
            </span>
          </div>

          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {POS_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.key;
              return (
                <button
                  key={cat.key}
                  type="button"
                  onClick={() => setActiveCategory(cat.key)}
                  className={`px-3 py-1.5 rounded-full font-label text-label-md shrink-0 transition-colors duration-state-change ${
                    active
                      ? 'bg-secondary text-on-secondary'
                      : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {/* Product Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
            {filteredCatalog.map((p) => (
              <article
                key={p.id}
                className="border border-outline-variant rounded-md p-3 bg-surface-container-lowest hover:border-secondary transition-colors flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-mono-md text-on-surface-variant">{p.sku}</span>
                    <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm shrink-0">
                      {p.availableQty != null ? `${p.availableQty.toFixed(1)} ${p.unit}` : 'In Stock'}
                    </span>
                  </div>
                  <h2 className="font-headline text-title-md text-primary mt-1">{p.name}</h2>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-outline-variant/50">
                  <span className="font-mono text-mono-md text-on-surface font-semibold tabular-nums">
                    {formatINR(p.price)}/{p.unit}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToCart(p)}
                    className="px-2.5 py-1 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-md shrink-0"
                  >
                    + Add
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Right 5 cols: Active Bill & Checkout */}
        <section className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between pb-3 border-b border-outline-variant">
            <div>
              <h1 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
                Current Counter Bill
              </h1>
              <p className="font-mono text-mono-md text-on-surface-variant">
                {billNum} • {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setCart([])}
              className="px-2.5 py-1 rounded border border-outline-variant font-label text-label-md text-on-surface-variant hover:text-error hover:border-error shrink-0"
            >
              Clear Bill
            </button>
          </div>

          {heldBills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 bg-warning-container/60 border border-warning/20 rounded px-2.5 py-2">
              <span className="font-label text-label-sm text-on-warning-container mr-1">Held:</span>
              {heldBills.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => resumeHeldBill(h)}
                  className="px-2 py-0.5 rounded bg-surface-container-lowest border border-warning/40 text-warning font-mono text-label-sm hover:bg-warning-container"
                >
                  {h.id} ({h.cart?.length || 0})
                </button>
              ))}
            </div>
          )}

          {/* Customer Selector */}
          <label className="flex flex-col gap-1">
            <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
              Customer / Walk-in
            </span>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="rounded bg-surface-container-lowest border border-outline-variant px-3 py-2 text-body-md text-on-surface focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none"
            >
              <option value="walkin">Walk-in Retail Customer (Cash/UPI)</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} • Prev Bal: {formatINR(c.previousBalance || 0)}
                </option>
              ))}
            </select>
          </label>

          {/* Cart Items */}
          <div className="flex flex-col gap-2 max-h-[280px] overflow-y-auto pr-1">
            {cart.length === 0 ? (
              <p className="text-body-sm text-on-surface-variant py-6 text-center">
                No items in current bill. Tap a seafood item to add.
              </p>
            ) : (
              cart.map((item, idx) => (
                <div
                  key={`${item.id}-${idx}`}
                  className="flex items-center justify-between gap-2 p-2.5 rounded border border-outline-variant bg-surface-container-lowest"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-body text-body-md font-medium text-on-surface truncate">{item.name}</p>
                    <p className="font-mono text-mono-md text-on-surface-variant tabular-nums">
                      {formatINR(item.price)} / {item.unit}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => adjustQty(idx, -0.5)}
                      className="w-7 h-7 rounded border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
                    >
                      -
                    </button>
                    <span className="font-mono text-mono-md w-16 text-center tabular-nums">
                      {item.qty.toFixed(2)} {item.unit}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustQty(idx, 0.5)}
                      className="w-7 h-7 rounded border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      aria-label="Remove item"
                      className="p-1 text-on-surface-variant hover:text-error"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals */}
          <div className="bg-surface-container-low rounded-md p-gutter-md flex flex-col gap-2">
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">Items Subtotal</span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">{formatINR(itemsSubtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">Packaging / Ice Charge</span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">
                {formatINR(cart.length > 0 ? packagingFee : 0)}
              </span>
            </div>
            <div className="flex items-center justify-between text-body-sm">
              <span className="text-on-surface-variant">GST (0% Fresh Seafood)</span>
              <span className="font-mono text-mono-md text-on-surface tabular-nums">₹0.00</span>
            </div>
            <div className="pt-2 border-t border-outline-variant flex items-center justify-between">
              <span data-design-text-token="title-md" className="font-headline text-title-md text-primary">Grand Total</span>
              <span data-design-text-token="headline-md" className="font-headline text-headline-md text-primary tabular-nums">
                {formatINR(grandTotal)}
              </span>
            </div>
          </div>

          {/* Payment Mode */}
          <div className="flex flex-col gap-2">
            <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
              Payment Mode
            </span>
            <div className="grid grid-cols-4 gap-2">
              {['Cash', 'UPI', 'Card', 'Credit'].map((mode) => {
                const active = payMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setPayMode(mode)}
                    className={`px-2 py-2 rounded border font-label text-label-md text-center transition-colors duration-state-change ${
                      active
                        ? 'border-secondary bg-secondary-container text-on-secondary-container'
                        : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                    }`}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleHoldBill}
              className="px-4 py-2.5 rounded border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low font-label text-label-lg text-on-surface"
            >
              Hold Bill
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCompleteSale}
              className="px-4 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg inline-flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
              <span>{submitting ? 'Saving...' : 'Complete & Print'}</span>
            </button>
          </div>
        </section>
      </div>
    </ErpShell>
  );
}
