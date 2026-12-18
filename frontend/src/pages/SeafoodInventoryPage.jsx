import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { fetchProducts, fetchStocks, fetchSuppliersLite, invalidateCache } from '../api/resourceCache.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { formatINR } from '../utils/formatters.js';

const CATEGORIES = [
  { key: 'all', label: 'All Seafood' },
  { key: 'fish', label: 'Fish' },
  { key: 'prawns', label: 'Prawns' },
  { key: 'crabs', label: 'Crabs' },
  { key: 'squid', label: 'Squid & Lobster' }
];

function inferCategory(name = '') {
  const n = name.toLowerCase();
  if (n.includes('prawn') || n.includes('shrimp') || n.includes('eral')) return 'prawns';
  if (n.includes('crab')) return 'crabs';
  if (n.includes('squid') || n.includes('lobster')) return 'squid';
  return 'fish';
}

export default function SeafoodInventoryPage({ initialTab = 'stocks' }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState(initialTab);
  const [stocks, setStocks] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [catFilter, setCatFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [stockForm, setStockForm] = useState({
    supplierName: '',
    productName: '',
    qty: '',
    unit: 'kg',
    storageLocation: 'Cold Room A'
  });

  const [prodForm, setProdForm] = useState({
    name: '',
    supplierName: '',
    price: '',
    measurementUnit: 'kg'
  });

  useEffect(() => {
    setViewMode(initialTab);
  }, [initialTab]);

  const loadAll = async () => {
    setLoading(true);
    if (user?.isMockSession) {
      setStocks(DEMO_DASHBOARD_FALLBACK.stocks);
      setProducts(DEMO_DASHBOARD_FALLBACK.products);
      setSuppliers(DEMO_DASHBOARD_FALLBACK.suppliers);
      setStockForm((f) => ({
        ...f,
        supplierName: f.supplierName || DEMO_DASHBOARD_FALLBACK.suppliers[0]?.name || '',
        productName: f.productName || DEMO_DASHBOARD_FALLBACK.products[0]?.name || ''
      }));
      setLoading(false);
      return;
    }

    try {
      const [sData, pData, supData] = await Promise.all([
        fetchStocks().catch(() => []),
        fetchProducts().catch(() => []),
        fetchSuppliersLite().catch(() => [])
      ]);
      const sArr = Array.isArray(sData) ? sData : [];
      const pArr = Array.isArray(pData) ? pData : [];
      const supArr = Array.isArray(supData) ? supData : [];
      setStocks(sArr);
      setProducts(pArr);
      setSuppliers(supArr);
      setStockForm((f) => ({
        ...f,
        supplierName: f.supplierName || supArr[0]?.name || '',
        productName: f.productName || pArr[0]?.name || ''
      }));
    } catch {
      setStocks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  const filteredStocks = useMemo(() => {
    return stocks.filter((s) => {
      if (catFilter === 'all') return true;
      const name = s.productName || s.productId?.name || '';
      return inferCategory(name) === catFilter;
    });
  }, [stocks, catFilter]);

  const handleAddStock = async (e) => {
    e.preventDefault();
    const qtyNum = Number(stockForm.qty);
    if (!qtyNum || qtyNum <= 0) {
      showToast('Enter a positive stock quantity', 'error');
      return;
    }
    const matchedProduct = products.find((p) => p.name === stockForm.productName);
    const payload = {
      productId: matchedProduct?._id && !String(matchedProduct._id).startsWith('demo-') ? matchedProduct._id : undefined,
      productName: stockForm.productName || 'Seafood Batch',
      supplierName: stockForm.supplierName || 'Direct Catch',
      openingQty: qtyNum,
      remainingQty: qtyNum,
      unit: stockForm.unit,
      storageLocation: stockForm.storageLocation
    };

    if (user?.isMockSession) {
      setStocks((prev) => [{ _id: `demo-s-${Date.now()}`, ...payload, price: matchedProduct?.price || 520 }, ...prev]);
      setStockForm((f) => ({ ...f, qty: '' }));
      showToast(`Added ${qtyNum} ${stockForm.unit} of ${payload.productName} (Demo)`);
      return;
    }

    try {
      await api.post('/stocks', payload);
      invalidateCache('stocks');
      await loadAll();
      setStockForm((f) => ({ ...f, qty: '' }));
      showToast(`Stock entry saved for ${payload.productName}`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to add stock entry', 'error');
    }
  };

  const handleAddProduct = async (e) => {
    e.preventDefault();
    if (!prodForm.name.trim()) return;
    const payload = {
      name: prodForm.name.trim(),
      supplierName: prodForm.supplierName,
      price: Number(prodForm.price || 0),
      measurementUnit: prodForm.measurementUnit
    };
    if (user?.isMockSession) {
      setProducts((prev) => [{ _id: `demo-p-${Date.now()}`, ...payload }, ...prev]);
      setProdForm({ name: '', supplierName: '', price: '', measurementUnit: 'kg' });
      showToast(`Added catalog product "${payload.name}" (Demo)`);
      return;
    }
    try {
      await api.post('/products', payload);
      invalidateCache('products');
      await loadAll();
      setProdForm({ name: '', supplierName: '', price: '', measurementUnit: 'kg' });
      showToast(`Product "${payload.name}" saved`);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save product', 'error');
    }
  };

  const handleExport = () => {
    const rows = viewMode === 'stocks'
      ? filteredStocks.map((s) => ({
          Product: s.productName || s.productId?.name || 'Seafood',
          Supplier: s.supplierName || '-',
          AvailableQty: Number(s.remainingQty ?? s.quantity ?? 0),
          Unit: s.unit || 'kg',
          Location: s.storageLocation || 'Cold Room A'
        }))
      : products.map((p) => ({
          Name: p.name,
          Supplier: p.supplierName || '-',
          Price: Number(p.price || 0),
          Unit: p.measurementUnit || 'kg'
        }));
    exportToExcel(rows, viewMode === 'stocks' ? 'seafood_stock_kam' : 'seafood_products_kam');
    showToast(`Exported ${rows.length} rows to Excel`);
  };

  return (
    <ErpShell
      breadcrumbs={[
        { label: 'Inventory' },
        { label: viewMode === 'products' ? 'Seafood Products' : 'Stock Overview' }
      ]}
      headerRight={
        <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/60">
          <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">ac_unit</span>
          <span className="font-mono text-mono-md text-on-surface">Cold Room A: -2°C</span>
        </div>
      }
      showDefaultHeaderTools
    >
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            {viewMode === 'products' ? 'Seafood Product Catalog' : 'Seafood Stock Management'}
          </h1>
          <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant">
            Weight-based and box-based inventory across Fish, Prawns, Crabs, Squid, and Lobster with batch tracking.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-outline-variant bg-surface-container-lowest p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('stocks')}
              className={`px-3 py-1.5 rounded font-label text-label-md ${
                viewMode === 'stocks' ? 'bg-secondary text-on-secondary' : 'text-on-surface-variant'
              }`}
            >
              Stock Overview
            </button>
            <button
              type="button"
              onClick={() => setViewMode('products')}
              className={`px-3 py-1.5 rounded font-label text-label-md ${
                viewMode === 'products' ? 'bg-secondary text-on-secondary' : 'text-on-surface-variant'
              }`}
            >
              Products Catalog
            </button>
          </div>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
            <span className="font-label text-label-lg">Save as Excel</span>
          </button>
        </div>
      </div>

      {viewMode === 'stocks' ? (
        <>
          {/* Add Stock Entry Card */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
            <h2 data-design-text-token="title-lg" className="font-headline text-title-lg text-primary mb-gutter-md">
              Add Stock Entry
            </h2>
            <form onSubmit={handleAddStock} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-gutter-md items-end">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Supplier Name *</span>
                <select
                  value={stockForm.supplierName}
                  onChange={(e) => setStockForm((f) => ({ ...f, supplierName: e.target.value }))}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Seafood Product *</span>
                <input
                  list="seafood-product-suggestions"
                  required
                  value={stockForm.productName}
                  onChange={(e) => setStockForm((f) => ({ ...f, productName: e.target.value }))}
                  placeholder="Type seafood name..."
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface"
                />
                <datalist id="seafood-product-suggestions">
                  {products.map((p) => (
                    <option key={p._id} value={p.name} />
                  ))}
                </datalist>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Quantity *</span>
                <input
                  type="number"
                  step="0.05"
                  required
                  value={stockForm.qty}
                  onChange={(e) => setStockForm((f) => ({ ...f, qty: e.target.value }))}
                  placeholder="e.g. 25.00"
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md font-mono tabular-nums"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Unit *</span>
                <select
                  value={stockForm.unit}
                  onChange={(e) => setStockForm((f) => ({ ...f, unit: e.target.value }))}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface"
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="boxes">boxes</option>
                  <option value="pcs">pcs</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Storage Location</span>
                <select
                  value={stockForm.storageLocation}
                  onChange={(e) => setStockForm((f) => ({ ...f, storageLocation: e.target.value }))}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 text-body-md text-on-surface"
                >
                  <option>Cold Room A</option>
                  <option>Chiller 2</option>
                  <option>Live Tank 1</option>
                  <option>Ice Box Bay</option>
                </select>
              </label>

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
                <span>Add Stock</span>
              </button>
            </form>
          </section>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setCatFilter(c.key)}
                  className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                    catFilter === c.key
                      ? 'bg-secondary text-on-secondary'
                      : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-variant text-on-surface-variant font-label text-label-md">
              Batch &amp; Wastage Columns: Proposed
            </span>
          </div>

          {/* Seafood Stock & Batch Table */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Product &amp; Grade</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Supplier</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Batch / Lot #</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Available Stock</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Cost / Unit</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Sell / Unit</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Location</th>
                    <th scope="col" className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {loading ? (
                    <tr>
                      <td colSpan="8" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                        Loading cold-storage stock...
                      </td>
                    </tr>
                  ) : filteredStocks.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="px-gutter-md py-8 text-center font-body text-body-sm text-on-surface-variant">
                        No seafood stock items found for this category.
                      </td>
                    </tr>
                  ) : (
                    filteredStocks.map((item, idx) => {
                      const name = item.productName || item.productId?.name || 'Seafood Catch';
                      const qty = Number(item.remainingQty ?? item.quantity ?? 0);
                      const isLow = qty <= 25;
                      const sellPrice = Number(item.price || item.productId?.price || 550);
                      const costPrice = Math.round(sellPrice * 0.84);
                      return (
                        <tr key={item._id} className="hover:bg-surface-container-low/50">
                          <td className="px-gutter-md py-3.5">
                            <p className="font-body text-body-md font-medium text-on-surface">{name}</p>
                            <p className="font-body text-body-sm text-on-surface-variant">
                              {inferCategory(name).toUpperCase()} • Standard Grade
                            </p>
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface">
                            {item.supplierName || '-'}
                          </td>
                          <td className="px-gutter-md py-3.5 font-mono text-mono-md text-on-surface-variant">
                            LOT-20261214-{String(idx + 1).padStart(2, '0')}
                          </td>
                          <td className={`px-gutter-md py-3.5 font-mono text-mono-md font-semibold tabular-nums ${isLow ? 'text-error' : 'text-on-surface'}`}>
                            {qty.toFixed(2)} {item.unit || 'kg'}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md text-right tabular-nums">
                            {formatINR(costPrice)}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-right tabular-nums">
                            {formatINR(sellPrice)}
                          </td>
                          <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface-variant">
                            {item.storageLocation || 'Cold Room A'}
                          </td>
                          <td className="px-gutter-md py-3.5">
                            <StatusBadge variant={isLow ? 'error' : 'success'}>
                              {isLow ? 'LOW STOCK' : 'IN STOCK'}
                            </StatusBadge>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <>
          {/* Add Product Form */}
          <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
            <h2 className="font-headline text-title-lg text-primary mb-gutter-md">Add Seafood Product</h2>
            <form onSubmit={handleAddProduct} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-end">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Name *</span>
                <input
                  type="text"
                  required
                  value={prodForm.name}
                  onChange={(e) => setProdForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g. Vanjaram Cut"
                  className="w-full rounded border border-outline-variant px-3 py-2 text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Supplier Name</span>
                <select
                  value={prodForm.supplierName}
                  onChange={(e) => setProdForm((f) => ({ ...f, supplierName: e.target.value }))}
                  className="w-full rounded border border-outline-variant px-3 py-2 text-body-md"
                >
                  <option value="">Select supplier...</option>
                  {suppliers.map((s) => (
                    <option key={s._id} value={s.name}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Selling Rate (₹) *</span>
                <input
                  type="number"
                  step="0.5"
                  required
                  value={prodForm.price}
                  onChange={(e) => setProdForm((f) => ({ ...f, price: e.target.value }))}
                  placeholder="550.00"
                  className="w-full rounded border border-outline-variant px-3 py-2 font-mono text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-on-surface">Measurement Unit *</span>
                <select
                  value={prodForm.measurementUnit}
                  onChange={(e) => setProdForm((f) => ({ ...f, measurementUnit: e.target.value }))}
                  className="w-full rounded border border-outline-variant px-3 py-2 text-body-md"
                >
                  <option value="kg">kg</option>
                  <option value="g">g</option>
                  <option value="boxes">boxes</option>
                  <option value="pcs">pcs</option>
                </select>
              </label>
              <button
                type="submit"
                className="px-4 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
              >
                Save Product
              </button>
            </form>
          </section>

          <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-variant border-b border-outline-variant">
                  <tr>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Product Name</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Supplier</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Rate</th>
                    <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {products.map((p) => (
                    <tr key={p._id} className="hover:bg-surface-container-low/50">
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">{p.name}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md text-on-surface-variant">{p.supplierName || '-'}</td>
                      <td className="px-gutter-md py-3.5 font-body text-body-md font-semibold text-right tabular-nums">{formatINR(p.price || 0)}</td>
                      <td className="px-gutter-md py-3.5 font-mono text-mono-md text-on-surface-variant">{p.measurementUnit || 'kg'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </ErpShell>
  );
}
