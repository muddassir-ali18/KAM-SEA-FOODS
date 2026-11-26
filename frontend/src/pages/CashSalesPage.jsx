import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { api } from '../api/client.js';
import {
  fetchInvoicesFiltered,
  fetchProducts,
  fetchStocks,
  invalidateCache,
  invalidateInvoiceCaches
} from '../api/resourceCache.js';
import InvoiceTablePagination from '../components/InvoiceTablePagination.jsx';
import { TableSkeleton } from '../components/LoadingSkeletons.jsx';
import { useServerInvoiceList } from '../hooks/useServerInvoiceList.js';
import { productSupplierLabel, stockProductId } from '../utils/productStockLabel.js';
import { isIssuedBeforeBusinessDay, isIssuedOnBusinessDay } from '../utils/businessTimezone.js';
import { compareByName } from '../utils/sortByName.js';
import { exportToExcel } from '../utils/excel.js';
import { invoiceGrandTotal } from '../utils/displayTotals.js';
import { printPreview } from '../utils/print.js';

export default function CashSalesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isAccountant = location.pathname.includes('/accountant');
  const invoiceDetailPath = (id) => (isAccountant ? `/accountant/invoices/${id}` : `/invoices/${id}`);

  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;
  const listBaseQuery = useMemo(
    () => ({ customerType: 'cash', includeTodayTotals: '1' }),
    []
  );
  const {
    invoices: pagedInvoices,
    meta: listMeta,
    totals,
    todayTotals,
    loading,
    reload
  } = useServerInvoiceList({
    baseQuery: listBaseQuery,
    page,
    limit: pageSize,
    searchTerm
  });
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [products, setProducts] = useState([]);
  const [stocks, setStocks] = useState([]);
  const [invoiceDate, setInvoiceDate] = useState(() => {
    const date = new Date();
    return date.toISOString().split('T')[0];
  });
  const [billNumber, setBillNumber] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('paid'); // Cash sales are always paid
  const [items, setItems] = useState([
    {
      productId: '',
      description: '',
      qty: '',
      price: '',
      lineTotal: '',
      stockId: '',
      purchaseId: '',
      supplierName: ''
    }
  ]);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [manualEntry, setManualEntry] = useState({ description: '', qty: '', price: '' });
  const [productSearch, setProductSearch] = useState('');
  const [editingId, setEditingId] = useState(null);

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  // Load products and stocks when modal opens
  useEffect(() => {
    if (showInvoiceModal) {
      const loadFormData = async () => {
        try {
          const [productsData, stocksData] = await Promise.all([
            fetchProducts(),
            fetchStocks()
          ]);
          setProducts(productsData || []);
          setStocks(stocksData || []);
        } catch (err) {
          if (err.response?.status === 401) return;
          console.error('Error loading form data:', err);
        }
      };
      loadFormData();
    }
  }, [showInvoiceModal]);

  const getLineTotal = (item) => {
    if (item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null) {
      return Number(item.lineTotal) || 0;
    }
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const invoiceTotals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => {
      const lineTotal = getLineTotal(i);
      return sum + lineTotal;
    }, 0);
    const total = subtotal;
    const grandTotal = total;
    const paid = grandTotal; // Cash sales are always fully paid
    const totalBalance = 0; // No balance for cash sales

    return { subtotal, total, grandTotal, paid, totalBalance };
  }, [items]);

  const resetInvoiceForm = () => {
    setEditingId(null);
    setInvoiceDate(() => {
      const date = new Date();
      return date.toISOString().split('T')[0];
    });
    setBillNumber('');
    setPaymentStatus('paid');
    setItems([
      {
        productId: '',
        description: '',
        qty: '',
        price: '',
        lineTotal: '',
        stockId: '',
        purchaseId: '',
        supplierName: ''
      }
    ]);
    setFormError('');
    setShowManualEntry(false);
    setManualEntry({ description: '', qty: '', price: '' });
    setProductSearch('');
  };

  const handleInvoiceSubmit = async (e) => {
    e.preventDefault();
    // Filter out items with no quantity
    const validItems = items.filter(i => i.description && i.qty && Number(i.qty) > 0 && i.price);
    if (validItems.length === 0) {
      setFormError('Please add at least one item to the cart');
      return;
    }
    setFormLoading(true);
    setFormError('');
    try {
      const payload = {
        items: validItems.map((i) => {
          const lineTotal = getLineTotal(i);
          const qty = Number(i.qty || 0);
          const calculatedPrice = qty > 0 ? lineTotal / qty : Number(i.price || 0);
          return {
            productId: i.productId || null,
            description: i.description,
            qty,
            price: calculatedPrice,
            purchaseId: i.purchaseId || null,
            stockId: i.stockId || null,
            supplierName: i.supplierName || undefined
          };
        }),
        status: 'paid',
        issuedAt: invoiceDate ? new Date(invoiceDate) : new Date(),
        billNumber: billNumber || '',
        expense: 0,
        paid: invoiceTotals.paid
      };

      if (editingId) {
        await api.put(`/invoices/${editingId}`, payload);
      } else {
        await api.post('/invoices', {
          ...payload,
          isFinalized: true
        });
      }

      invalidateCache('stocks');
      invalidateInvoiceCaches();
      resetInvoiceForm();
      setShowInvoiceModal(false);
      await reload();
    } catch (err) {
      setFormError(err.response?.data?.message || (editingId ? 'Failed to update cash sale' : 'Failed to create cash sale'));
    } finally {
      setFormLoading(false);
    }
  };

  const startEdit = async (invoiceId) => {
    try {
      setFormError('');
      const res = await api.get(`/invoices/${invoiceId}`);
      const invoice = res.data;
      setEditingId(invoiceId);
      setInvoiceDate(invoice.issuedAt ? new Date(invoice.issuedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
      setBillNumber(invoice.billNumber || '');
      setItems(
        invoice.items?.length
          ? invoice.items.map((item) => ({
              productId: item.productId?._id || item.productId || '',
              description: item.description || '',
              qty: String(item.qty || 0),
              price: String(item.price || 0),
              lineTotal: String((item.qty || 0) * (item.price || 0)),
              stockId: item.stockId || '',
              purchaseId: item.purchaseId || '',
              supplierName: item.supplierName || ''
            }))
          : [
              {
                productId: '',
                description: '',
                qty: '',
                price: '',
                lineTotal: '',
                stockId: '',
                purchaseId: '',
                supplierName: ''
              }
            ]
      );
      setShowInvoiceModal(true);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to load cash sale');
    }
  };

  const handleDelete = async (invoiceId) => {
    if (!window.confirm('Delete this cash sale? This cannot be undone.')) return;
    try {
      await api.delete(`/invoices/${invoiceId}`);
      if (editingId === invoiceId) {
        resetInvoiceForm();
        setShowInvoiceModal(false);
      }
      invalidateInvoiceCaches();
      await reload();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete cash sale');
    }
  };

  const openBill = (invId) => navigate(invoiceDetailPath(invId));

  const renderActions = (inv) => (
    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <button
        type="button"
        className="btn secondary"
        onClick={(e) => {
          e.stopPropagation();
          openBill(inv._id);
        }}
      >
        View
      </button>
      <button type="button" className="btn secondary" onClick={(e) => { e.stopPropagation(); startEdit(inv._id); }}>
        Edit
      </button>
      <button type="button" className="btn secondary" onClick={(e) => { e.stopPropagation(); handleDelete(inv._id); }} style={{ color: '#fca5a5' }}>
        Delete
      </button>
    </div>
  );

  const loadCashForExport = async () => {
    const result = await fetchInvoicesFiltered({
      ...listBaseQuery,
      page: 1,
      limit: 500,
      search: searchTerm.trim() || undefined,
      includeTodayTotals: undefined
    });
    return result.data;
  };

  const handlePrintPreview = async () => {
    const exportRows = await loadCashForExport();
    const printData = exportRows.map(inv => ({
      'Bill Number': inv.billNumber || '-',
      'Date': new Date(inv.issuedAt).toLocaleDateString(),
      'Total': inv.totals?.total || 0,
      'Paid': inv.totals?.paid || 0
    }));
    printPreview(printData, 'Cash Sales');
  };

  const handleExport = async () => {
    const exportRows = await loadCashForExport();
    const excelData = exportRows.map(inv => ({
      'Bill Number': inv.billNumber || '-',
      'Date': new Date(inv.issuedAt).toLocaleDateString(),
      'Total': inv.totals?.total || 0,
      'Paid': inv.totals?.paid || 0
    }));
    exportToExcel(excelData, 'cash_sales', Object.keys(excelData[0] || {}));
  };

  const setItem = (idx, patch) => {
    setItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const addItem = () => setItems((prev) => [...prev, { productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
  const removeItem = (idx) => {
    setItems((prev) => {
      const next = prev.filter((_, pidx) => pidx !== idx);
      return next.length > 0
        ? next
        : [{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }];
    });
  };

  const resolveStockProduct = (stock) => {
    if (typeof stock.productId === 'object' && stock.productId) return stock.productId;
    return products.find((p) => p._id === stockProductId(stock));
  };

  const sellableStocks = useMemo(() => {
    return stocks
      .filter((s) => (s.quantity || 0) > 0 && stockProductId(s))
      .sort((a, b) => {
        const pa = resolveStockProduct(a);
        const pb = resolveStockProduct(b);
        const la = productSupplierLabel(pa?.name, a.supplierName);
        const lb = productSupplierLabel(pb?.name, b.supplierName);
        return compareByName({ name: la }, { name: lb });
      });
  }, [stocks, products]);

  const addStockToCart = (stock) => {
    const product = resolveStockProduct(stock);
    const defaultPrice = product?.price || 0;
    const label = productSupplierLabel(product?.name || 'Item', stock.supplierName);
    const existingItemIndex = items.findIndex(
      (i) => i.stockId === stock._id && i.qty && Number(i.qty) > 0
    );
    if (existingItemIndex >= 0) {
      const row = items[existingItemIndex];
      const unitPrice = Number(row.price) || defaultPrice;
      const newQty = (Number(row.qty) || 0) + 1;
      setItem(existingItemIndex, {
        qty: String(newQty),
        lineTotal: String(newQty * unitPrice)
      });
      return;
    }
    const line = {
      productId: stockProductId(stock),
      stockId: stock._id,
      purchaseId: stock.purchaseId?._id || stock.purchaseId || '',
      supplierName: stock.supplierName || '',
      description: label,
      qty: '1',
      price: String(defaultPrice),
      lineTotal: String(defaultPrice)
    };
    const emptySlotIndex = items.findIndex((i) => !i.stockId && (!i.qty || Number(i.qty) === 0));
    if (emptySlotIndex >= 0) setItem(emptySlotIndex, line);
    else setItems((prev) => [...prev, line]);
  };

  const businessDayRef = new Date();

  const todaysSummary = {
    totalRevenue: todayTotals?.revenue ?? 0,
    totalCollected: todayTotals?.paid ?? 0
  };
  const summary = {
    totalRevenue: totals?.revenue ?? 0,
    totalCollected: totals?.paid ?? 0
  };
  const statsLoading = loading && !totals;

  const pageTodays = pagedInvoices.filter((inv) =>
    isIssuedOnBusinessDay(inv.issuedAt, businessDayRef)
  );
  const pageOld = pagedInvoices.filter((inv) =>
    isIssuedBeforeBusinessDay(inv.issuedAt, businessDayRef)
  );
  const filteredTodaysInvoices = pageTodays;
  const filteredOldInvoices = pageOld;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header Section */}
      <div>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'flex-end',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div style={{ flex: 1, minWidth: '200px' }}>
            <h1 style={{ 
              margin: 0, 
              fontSize: '2.5rem', 
              fontWeight: '800', 
              background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              marginBottom: '0.5rem'
            }}>
              Cash Sales
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Record cash transactions without customer tracking
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button 
              className="btn" 
              onClick={() => {
                resetInvoiceForm();
                setShowInvoiceModal(true);
              }}
              style={{
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                color: '#fff',
                border: 'none',
                padding: '0.75rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.2s ease',
                boxShadow: '0 4px 6px rgba(37, 99, 235, 0.25)',
                cursor: 'pointer'
              }}
              onMouseEnter={(e) => {
                e.target.style.transform = 'translateY(-2px)';
                e.target.style.boxShadow = '0 6px 12px rgba(37, 99, 235, 0.35)';
              }}
              onMouseLeave={(e) => {
                e.target.style.transform = 'translateY(0)';
                e.target.style.boxShadow = '0 4px 6px rgba(37, 99, 235, 0.25)';
              }}
            >
              <span>🖥️</span> POS Mode
            </button>
            <button 
              className="btn secondary" 
              onClick={handlePrintPreview}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
               Print Preview
            </button>
            <button 
              className="btn secondary" 
              onClick={handleExport}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
               Save as Excel
            </button>
          </div>
        </div>

        {/* Today's Cash Sales Summary Cards */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span style={{ 
              width: '4px', 
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            Today's Cash Sales
          </h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '1rem',
            marginBottom: '2rem'
          }}>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Revenue</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {statsLoading ? '—' : currency(todaysSummary.totalRevenue)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Collected</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
                {statsLoading ? '—' : currency(todaysSummary.totalCollected)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Bills</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
                {statsLoading ? '—' : (todayTotals?.count ?? 0)}
              </p>
            </div>
          </div>
        </div>

        {/* All Time Summary Cards */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span style={{ 
              width: '4px', 
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            All Time Cash Sales
          </h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '1rem',
            marginBottom: '2rem'
          }}>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Revenue</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {statsLoading ? '—' : currency(summary.totalRevenue)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Collected</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
                {statsLoading ? '—' : currency(summary.totalCollected)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Bills</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
                {statsLoading ? '—' : (listMeta?.total ?? 0)}
              </p>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div style={{ 
          display: 'flex', 
          gap: '1rem', 
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          alignItems: 'center'
        }}>
          <div style={{ position: 'relative', flex: '1', minWidth: '250px' }}>
            <input
              type="text"
              placeholder="🔍 Search by bill number or invoice ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem 1rem 0.75rem 2.5rem',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.12)',
                borderRadius: '10px',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.08)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.12)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
          </div>
        </div>
      </div>

      {/* Today's Cash Sales Table */}
      {filteredTodaysInvoices.length > 0 && (
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span style={{ 
              width: '4px', 
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            Today's Cash Sales ({filteredTodaysInvoices.length})
          </h2>
          <div className="card table-scroll-fit">
            <table className="table table-fit">
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Bill Number</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Grand Total</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTodaysInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredTodaysInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => openBill(inv._id)}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      {inv.billNumber || `#${inv._id.slice(-8)}`}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(invoiceGrandTotal(inv))}
                      </strong>
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right', color: '#86efac', fontSize: '0.95rem' }}>
                      {currency(inv.totals?.paid || 0)}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                      {renderActions(inv)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Old Cash Sales Table */}
      {filteredOldInvoices.length > 0 && (
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span style={{ 
              width: '4px', 
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            Old Cash Sales ({filteredOldInvoices.length})
          </h2>
          <div className="card table-scroll-fit">
            <table className="table table-fit">
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Bill Number</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Grand Total</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '1rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOldInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredOldInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => openBill(inv._id)}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      {inv.billNumber || `#${inv._id.slice(-8)}`}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(invoiceGrandTotal(inv))}
                      </strong>
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right', color: '#86efac', fontSize: '0.95rem' }}>
                      {currency(inv.totals?.paid || 0)}
                    </td>
                    <td style={{ padding: '1rem 1.5rem', textAlign: 'right' }}>
                      {renderActions(inv)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <InvoiceTablePagination meta={listMeta} onPageChange={setPage} disabled={loading} />

      {/* POS Interface - Full Screen */}
      {showInvoiceModal && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: '#0f172a',
            zIndex: 1000,
            display: 'flex',
            flexDirection: 'column'
          }}
        >
          {/* POS Header */}
          <div style={{
            background: 'rgba(15, 23, 42, 0.95)',
            borderBottom: '2px solid rgba(34, 211, 238, 0.2)',
            padding: '1rem 2rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}>
            <div>
              <h2 style={{ 
                margin: 0, 
                fontSize: '1.75rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ fontSize: '2rem' }}>🖥️</span> {editingId ? 'Edit Cash Sale' : 'POS - Cash Sales'}
              </h2>
              <p style={{ margin: '0.25rem 0 0 0', color: '#94a3b8', fontSize: '0.875rem' }}>
                {new Date().toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            </div>
            <button
              onClick={() => {
                if (!formLoading) {
                  resetInvoiceForm();
                  setShowInvoiceModal(false);
                }
              }}
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                padding: '0.75rem 1.5rem',
                cursor: 'pointer',
                fontSize: '1rem',
                fontWeight: '600',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.target.style.background = 'rgba(239, 68, 68, 0.25)';
                e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = 'rgba(239, 68, 68, 0.15)';
                e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
              }}
            >
              ✕ Close POS
            </button>
          </div>

          {/* Main POS Layout */}
          <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
            {/* Left Side - Product Grid */}
            <div style={{ 
              flex: 1, 
              padding: '1.5rem',
              overflowY: 'auto',
              borderRight: '2px solid rgba(226, 232, 240, 0.1)'
            }}>
              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ 
                    margin: 0, 
                    fontSize: '1.25rem', 
                    fontWeight: '700', 
                    color: '#e2e8f0'
                  }}>
                    Products
                  </h3>
                  <div style={{ 
                    fontSize: '0.85rem', 
                    color: '#94a3b8',
                    fontFamily: 'monospace'
                  }}>
                    {products.filter(p => 
                      !productSearch || p.name.toLowerCase().includes(productSearch.toLowerCase())
                    ).length} products
                  </div>
                </div>
                <div style={{ marginBottom: '1rem' }}>
                  <input
                    type="text"
                    placeholder="🔍 Search products..."
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.875rem 1rem',
                      background: 'rgba(255, 255, 255, 0.06)',
                      border: '1px solid rgba(226, 232, 240, 0.12)',
                      borderRadius: '10px',
                      color: '#e2e8f0',
                      fontSize: '0.95rem',
                      transition: 'all 0.2s ease'
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = '#22d3ee';
                      e.target.style.background = 'rgba(255, 255, 255, 0.08)';
                      e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = 'rgba(226, 232, 240, 0.12)';
                      e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
                <div style={{ 
                  display: 'grid', 
                  gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
                  gap: '1rem'
                }}>
                  {sellableStocks.filter((stock) => {
                    const product = resolveStockProduct(stock);
                    const label = productSupplierLabel(product?.name, stock.supplierName).toLowerCase();
                    return !productSearch || label.includes(productSearch.toLowerCase());
                  }).map((stock) => {
                    const product = resolveStockProduct(stock);
                    const label = productSupplierLabel(product?.name, stock.supplierName);
                    return (
                    <button
                      key={stock._id}
                      type="button"
                      onClick={() => addStockToCart(stock)}
                      style={{
                        background: 'rgba(34, 211, 238, 0.1)',
                        border: '2px solid rgba(34, 211, 238, 0.3)',
                        borderRadius: '12px',
                        padding: '1.5rem',
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        textAlign: 'center',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: '0.5rem'
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.background = 'rgba(34, 211, 238, 0.2)';
                        e.target.style.borderColor = 'rgba(34, 211, 238, 0.5)';
                        e.target.style.transform = 'translateY(-2px)';
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.background = 'rgba(34, 211, 238, 0.1)';
                        e.target.style.borderColor = 'rgba(34, 211, 238, 0.3)';
                        e.target.style.transform = 'translateY(0)';
                      }}
                    >
                      <div style={{ 
                        fontSize: '2rem', 
                        marginBottom: '0.5rem'
                      }}>📦</div>
                      <div style={{ 
                        fontWeight: '700', 
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        wordBreak: 'break-word'
                      }}>
                        {label}
                      </div>
                      <div style={{ 
                        color: '#94a3b8', 
                        fontSize: '0.75rem'
                      }}>
                        Stock: {stock.quantity} {stock.unit || 'kg'}
                      </div>
                      <div style={{ 
                        color: '#22d3ee', 
                        fontWeight: '600',
                        fontSize: '1rem',
                        fontFamily: 'monospace'
                      }}>
                        {currency(product?.price || 0)}
                      </div>
                    </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Side - Cart & Checkout */}
            <div style={{ 
              width: '450px',
              background: 'rgba(15, 23, 42, 0.5)',
              padding: '1.5rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column'
            }}>
              {formError && (
                <div style={{ 
                  background: 'rgba(239, 68, 68, 0.15)', 
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '8px',
                  padding: '1rem',
                  marginBottom: '1rem'
                }}>
                  <p style={{ color: '#fca5a5', margin: 0, fontSize: '0.9rem' }}>{formError}</p>
                </div>
              )}

              <form onSubmit={handleInvoiceSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                {/* Date and Bill Number */}
                <div style={{ marginBottom: '1.5rem' }}>
                  <div className="form-grid cols-2">
                    <div className="form-field">
                      <label style={{ 
                        display: 'block', 
                        marginBottom: '0.5rem',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        color: '#cbd5e1'
                      }}>
                        Date
                      </label>
                      <input
                        type="date"
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                        required
                      />
                    </div>
                    <div className="form-field">
                      <label style={{ 
                        display: 'block', 
                        marginBottom: '0.5rem',
                        fontSize: '0.85rem',
                        fontWeight: '600',
                        color: '#cbd5e1'
                      }}>
                        Bill #
                      </label>
                      <input
                        type="text"
                        value={billNumber}
                        onChange={(e) => setBillNumber(e.target.value)}
                        placeholder="Auto"
                      />
                    </div>
                  </div>
                </div>

                {/* Cart Items */}
                <div style={{ flex: 1, marginBottom: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 style={{ 
                      margin: 0, 
                      fontSize: '1.1rem', 
                      fontWeight: '700', 
                      color: '#e2e8f0'
                    }}>
                      Cart ({items.filter(i => i.qty && Number(i.qty) > 0).length} items)
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setShowManualEntry(true);
                        setManualEntry({ description: '', qty: '', price: '' });
                      }}
                      style={{
                        padding: '0.5rem 1rem',
                        background: 'rgba(34, 211, 238, 0.15)',
                        border: '1px solid rgba(34, 211, 238, 0.3)',
                        color: '#22d3ee',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        fontWeight: '600',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.target.style.background = 'rgba(34, 211, 238, 0.25)';
                        e.target.style.borderColor = 'rgba(34, 211, 238, 0.5)';
                      }}
                      onMouseLeave={(e) => {
                        e.target.style.background = 'rgba(34, 211, 238, 0.15)';
                        e.target.style.borderColor = 'rgba(34, 211, 238, 0.3)';
                      }}
                    >
                      + Manual
                    </button>
                  </div>
                  <div style={{ 
                    display: 'flex', 
                    flexDirection: 'column', 
                    gap: '0.75rem',
                    maxHeight: '400px',
                    overflowY: 'auto'
                  }}>
                    {items.map((item, idx) => {
                      if (!item.qty || Number(item.qty) <= 0) return null;
                      return (
                        <div key={idx} style={{
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          borderRadius: '10px',
                          padding: '1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.75rem'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ 
                                fontWeight: '700', 
                                color: '#e2e8f0',
                                fontSize: '0.95rem',
                                marginBottom: '0.25rem'
                              }}>
                                {item.description || 'Item'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(idx)}
                              style={{
                                padding: '0.25rem 0.5rem',
                                background: 'rgba(239, 68, 68, 0.15)',
                                border: '1px solid rgba(239, 68, 68, 0.3)',
                                color: '#fca5a5',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '0.875rem'
                              }}
                            >
                              ×
                            </button>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.7rem', color: '#94a3b8', marginBottom: '0.25rem' }}>
                                Qty
                              </label>
                              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                            <button
                              type="button"
                              onClick={() => {
                                const currentQty = Number(item.qty) || 0;
                                if (currentQty > 1) {
                                  const newQty = currentQty - 1;
                                  const lineTotal = newQty * (Number(item.price) || 0);
                                  setItem(idx, { qty: String(newQty), lineTotal: String(lineTotal) });
                                } else {
                                  // Remove item if qty becomes 0
                                  removeItem(idx);
                                }
                              }}
                              style={{
                                padding: '0.5rem',
                                background: 'rgba(148, 163, 184, 0.15)',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                color: '#cbd5e1',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '1rem',
                                width: '32px',
                                height: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              −
                            </button>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.qty}
                              onChange={(e) => {
                                const qty = e.target.value;
                                if (Number(qty) <= 0) {
                                  removeItem(idx);
                                } else {
                                  const price = Number(item.price) || 0;
                                  const lineTotal = Number(qty) * price;
                                  setItem(idx, { qty, lineTotal: String(lineTotal) });
                                }
                              }}
                              style={{ 
                                flex: 1,
                                padding: '0.5rem',
                                borderRadius: '6px',
                                background: 'rgba(255, 255, 255, 0.08)',
                                border: '1px solid rgba(226, 232, 240, 0.12)',
                                color: '#e2e8f0',
                                fontSize: '0.9rem',
                                textAlign: 'center',
                                fontFamily: 'monospace',
                                fontWeight: '600'
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const currentQty = Number(item.qty) || 0;
                                const newQty = currentQty + 1;
                                const lineTotal = newQty * (Number(item.price) || 0);
                                setItem(idx, { qty: String(newQty), lineTotal: String(lineTotal) });
                              }}
                              style={{
                                padding: '0.5rem',
                                background: 'rgba(34, 211, 238, 0.15)',
                                border: '1px solid rgba(34, 211, 238, 0.3)',
                                color: '#22d3ee',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontSize: '1rem',
                                width: '32px',
                                height: '32px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center'
                              }}
                            >
                              +
                            </button>
                            </div>
                            </div>
                            <div>
                              <label style={{ display: 'block', fontSize: '0.7rem', color: '#94a3b8', marginBottom: '0.25rem' }}>
                                Price (editable)
                              </label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={item.price}
                                onChange={(e) => {
                                  const price = e.target.value;
                                  const qty = Number(item.qty) || 0;
                                  const lineTotal = qty * (Number(price) || 0);
                                  setItem(idx, {
                                    price,
                                    lineTotal: String(lineTotal)
                                  });
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.5rem',
                                  borderRadius: '6px',
                                  background: 'rgba(255, 255, 255, 0.08)',
                                  border: '1px solid rgba(226, 232, 240, 0.12)',
                                  color: '#22d3ee',
                                  fontSize: '0.9rem',
                                  fontFamily: 'monospace',
                                  fontWeight: '600'
                                }}
                              />
                            </div>
                          </div>
                          <div style={{
                            textAlign: 'right',
                            color: '#86efac',
                            fontSize: '1rem',
                            fontFamily: 'monospace',
                            fontWeight: '700'
                          }}>
                            Line total: {currency(getLineTotal(item))}
                          </div>
                        </div>
                      );
                    })}
                    {items.filter(i => i.qty && Number(i.qty) > 0).length === 0 && !showManualEntry && (
                      <div style={{ 
                        textAlign: 'center', 
                        padding: '3rem 1rem',
                        color: '#94a3b8'
                      }}>
                        <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🛒</div>
                        <p style={{ margin: 0 }}>No items in cart</p>
                        <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.85rem' }}>Click products to add</p>
                      </div>
                    )}

                    {/* Manual Entry Form */}
                    {showManualEntry && (
                      <div style={{
                        background: 'rgba(34, 211, 238, 0.1)',
                        border: '2px solid rgba(34, 211, 238, 0.3)',
                        borderRadius: '10px',
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                          <h4 style={{ margin: 0, color: '#22d3ee', fontSize: '0.95rem', fontWeight: '700' }}>Manual Entry</h4>
                          <button
                            type="button"
                            onClick={() => {
                              setShowManualEntry(false);
                              setManualEntry({ description: '', qty: '', price: '' });
                            }}
                            style={{
                              padding: '0.25rem 0.5rem',
                              background: 'rgba(239, 68, 68, 0.15)',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              color: '#fca5a5',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '0.75rem'
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="Product Description *"
                          value={manualEntry.description}
                          onChange={(e) => setManualEntry({ ...manualEntry, description: e.target.value })}
                          style={{
                            padding: '0.75rem',
                            borderRadius: '8px',
                            background: 'rgba(255, 255, 255, 0.08)',
                            border: '1px solid rgba(226, 232, 240, 0.12)',
                            color: '#e2e8f0',
                            fontSize: '0.9rem'
                          }}
                        />
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Qty *"
                            value={manualEntry.qty}
                            onChange={(e) => {
                              const qty = e.target.value;
                              const price = Number(manualEntry.price) || 0;
                              setManualEntry({ ...manualEntry, qty });
                            }}
                            style={{
                              padding: '0.75rem',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.08)',
                              border: '1px solid rgba(226, 232, 240, 0.12)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="Price *"
                            value={manualEntry.price}
                            onChange={(e) => {
                              const price = e.target.value;
                              setManualEntry({ ...manualEntry, price });
                            }}
                            style={{
                              padding: '0.75rem',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.08)',
                              border: '1px solid rgba(226, 232, 240, 0.12)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (!manualEntry.description || !manualEntry.qty || !manualEntry.price) {
                              setFormError('Please fill all fields');
                              return;
                            }
                            // Find empty slot or add new item
                            const emptySlotIndex = items.findIndex(i => !i.productId && (!i.qty || Number(i.qty) === 0));
                            const newItem = {
                              productId: '',
                              description: manualEntry.description,
                              qty: manualEntry.qty,
                              price: manualEntry.price,
                              lineTotal: String(Number(manualEntry.qty) * Number(manualEntry.price)),
                              stockId: '',
                              purchaseId: ''
                            };
                            if (emptySlotIndex >= 0) {
                              setItem(emptySlotIndex, newItem);
                            } else {
                              setItems(prev => [...prev, newItem]);
                            }
                            setShowManualEntry(false);
                            setManualEntry({ description: '', qty: '', price: '' });
                            setFormError('');
                          }}
                          style={{
                            padding: '0.75rem',
                            background: 'rgba(34, 211, 238, 0.2)',
                            border: '1px solid rgba(34, 211, 238, 0.4)',
                            color: '#22d3ee',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            fontSize: '0.9rem',
                            fontWeight: '600',
                            transition: 'all 0.2s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.target.style.background = 'rgba(34, 211, 238, 0.3)';
                            e.target.style.borderColor = 'rgba(34, 211, 238, 0.6)';
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.background = 'rgba(34, 211, 238, 0.2)';
                            e.target.style.borderColor = 'rgba(34, 211, 238, 0.4)';
                          }}
                        >
                          ✓ Add to Cart
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Payment Summary */}
                <div style={{
                  background: 'rgba(34, 211, 238, 0.1)',
                  border: '2px solid rgba(34, 211, 238, 0.3)',
                  borderRadius: '12px',
                  padding: '1.5rem',
                  marginBottom: '1.5rem'
                }}>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between',
                    marginBottom: '1rem',
                    paddingBottom: '1rem',
                    borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                  }}>
                    <span style={{ color: '#cbd5e1', fontSize: '1rem' }}>Subtotal:</span>
                    <span style={{ color: '#e2e8f0', fontWeight: '600', fontFamily: 'monospace', fontSize: '1rem' }}>
                      {currency(invoiceTotals.subtotal)}
                    </span>
                  </div>
                  <div style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between',
                    marginBottom: '1rem'
                  }}>
                    <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.25rem' }}>Total:</span>
                    <span style={{ color: '#22d3ee', fontWeight: '800', fontSize: '1.5rem', fontFamily: 'monospace' }}>
                      {currency(invoiceTotals.grandTotal)}
                    </span>
                  </div>
                </div>

                {/* Submit Button */}
                <button 
                  className="btn" 
                  type="submit" 
                  disabled={formLoading || items.filter(i => i.qty && Number(i.qty) > 0).length === 0}
                  style={{ 
                    padding: '1.25rem', 
                    fontSize: '1.25rem', 
                    fontWeight: '800',
                    background: items.filter(i => i.qty && Number(i.qty) > 0).length === 0 
                      ? 'rgba(148, 163, 184, 0.3)' 
                      : 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    border: 'none',
                    borderRadius: '12px',
                    color: '#fff',
                    cursor: items.filter(i => i.qty && Number(i.qty) > 0).length === 0 ? 'not-allowed' : 'pointer',
                    transition: 'all 0.2s ease',
                    boxShadow: items.filter(i => i.qty && Number(i.qty) > 0).length === 0 
                      ? 'none' 
                      : '0 4px 12px rgba(102, 126, 234, 0.4)'
                  }}
                  onMouseEnter={(e) => {
                    if (items.filter(i => i.qty && Number(i.qty) > 0).length > 0) {
                      e.target.style.transform = 'translateY(-2px)';
                      e.target.style.boxShadow = '0 6px 16px rgba(102, 126, 234, 0.5)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (items.filter(i => i.qty && Number(i.qty) > 0).length > 0) {
                      e.target.style.transform = 'translateY(0)';
                      e.target.style.boxShadow = '0 4px 12px rgba(102, 126, 234, 0.4)';
                    }
                  }}
                >
                  {formLoading ? 'Processing...' : editingId ? `Update Sale - ${currency(invoiceTotals.grandTotal)}` : `Complete Sale - ${currency(invoiceTotals.grandTotal)}`}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

