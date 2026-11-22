import { useEffect, useState, useMemo, useRef } from 'react';
import { api } from '../api/client.js';
import {
  customerFinancialsCacheKey,
  DEFAULT_INVOICE_PAGE_SIZE,
  fetchCustomerFinancials,
  fetchCustomersLite,
  fetchInvoicesAggregated,
  fetchProducts,
  fetchStocks,
  invalidateCache,
  invalidateInvoiceCaches
} from '../api/resourceCache.js';
import InvoiceTablePagination from '../components/InvoiceTablePagination.jsx';
import { TableSkeleton } from '../components/LoadingSkeletons.jsx';
import { usePaginatedInvoices } from '../hooks/usePaginatedInvoices.js';
import { sortByName } from '../utils/sortByName.js';
import { productSupplierLabel, stockProductId } from '../utils/productStockLabel.js';
import { computeInvoiceTotals } from '../utils/invoiceFinancials.js';
import { Link, useNavigate } from 'react-router-dom';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function SalesPage() {
  const [statsInvoices, setStatsInvoices] = useState([]);
  const [statsLoading, setStatsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [customerId, setCustomerId] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [invoiceDate, setInvoiceDate] = useState(() => {
    const date = new Date();
    return date.toISOString().split('T')[0];
  });
  const [dueDate, setDueDate] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 30);
    return date.toISOString().split('T')[0];
  });
  const [billNumber, setBillNumber] = useState('');
  const [expense, setExpense] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('draft'); // Sales bills are created as drafts
  const [paidAmount, setPaidAmount] = useState('');
  const [items, setItems] = useState([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const navigate = useNavigate();

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };


  const {
    invoices: tableInvoices,
    meta: tableMeta,
    loading: tableLoading,
    reload: reloadTable
  } = usePaginatedInvoices({ page, limit: DEFAULT_INVOICE_PAGE_SIZE, searchTerm });

  const loadStatsInvoices = async () => {
    try {
      setStatsLoading(true);
      const { data } = await fetchInvoicesAggregated();
      setStatsInvoices(data || []);
    } catch (err) {
      if (err.response?.status === 401) return;
      console.error('Error loading invoice stats:', err);
    } finally {
      setStatsLoading(false);
    }
  };

  useEffect(() => {
    loadStatsInvoices();
  }, []);

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  const [stocks, setStocks] = useState([]); // Add stocks state
  const itemRowRefs = useRef([]);
  const scrollToNewItemRef = useRef(false);

  // Load customers, products, and stocks when modal opens
  useEffect(() => {
    if (showInvoiceModal) {
      const loadFormData = async () => {
        try {
          const [customersData, productsData, stocksData] = await Promise.all([
            fetchCustomersLite(),
            fetchProducts(),
            fetchStocks()
          ]);
          setCustomers(sortByName(customersData || []));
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

  // Load customer financials when customer is selected (previous balance for totals)
  useEffect(() => {
    if (!customerId) {
      setSelectedCustomer(null);
      return;
    }
    const fromList = customers.find((c) => String(c._id) === String(customerId));
    if (fromList) setSelectedCustomer(fromList);

    let cancelled = false;
    (async () => {
      try {
        const financials = await fetchCustomerFinancials(customerId);
        if (!cancelled) setSelectedCustomer(financials);
      } catch (err) {
        if (!cancelled && err.response?.status !== 401) {
          console.error('Error loading customer financials:', err);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [customerId, customers]);

  const handlePrintPreview = () => {
    const printData = statsInvoices.map(inv => ({
      'Customer': inv.customerId?.name || 'Unknown',
      'Bill Number': inv.billNumber || '-',
      'Issued Date': inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString() : '-',
      'Due Date': inv.dueAt ? new Date(inv.dueAt).toLocaleDateString() : '',
      'Subtotal': inv.totals?.subtotal || 0,
      'Tax': inv.totals?.tax || 0,
      'Total': inv.totals?.total || 0,
      'Paid': inv.totals?.paid || 0,
      'Balance': inv.totals?.balance || 0
    }));
    printPreview(printData, 'Sales Invoices');
  };

  const handleExport = async (format) => {
    if (format === 'xlsx') {
      const excelData = statsInvoices.map(inv => ({
        'Customer': inv.customerId?.name || 'Unknown',
        'Bill Number': inv.billNumber || '-',
        'Issued Date': inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString() : '-',
        'Due Date': inv.dueAt ? new Date(inv.dueAt).toLocaleDateString() : '',
        'Subtotal': inv.totals?.subtotal || 0,
        'Tax': inv.totals?.tax || 0,
        'Total': inv.totals?.total || 0,
        'Paid': inv.totals?.paid || 0,
        'Balance': inv.totals?.balance || 0
      }));
      exportToExcel(excelData, 'invoices', Object.keys(excelData[0] || {}), true);
      return;
    }
    try {
      const response = await api.get(`/exports/invoices?format=${format}`, {
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `invoices.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert('Export failed: ' + (err.response?.data?.message || err.message));
    }
  };

  // Separate today's sales and old sales
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayEnd = new Date(today);
  todayEnd.setHours(23, 59, 59, 999);

  const loading = tableLoading;
  const summaryLoading = statsLoading;

  const todaysInvoices = statsInvoices.filter(inv => {
    if (!inv.issuedAt) return false;
    const invDate = new Date(inv.issuedAt);
    if (isNaN(invDate.getTime())) return false;
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() === today.getTime();
  });

  const oldInvoices = statsInvoices.filter(inv => {
    if (!inv.issuedAt) return false;
    const invDate = new Date(inv.issuedAt);
    if (isNaN(invDate.getTime())) return false;
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() < today.getTime();
  });

  // Calculate summary statistics for all invoices
  const summary = statsInvoices.reduce((acc, inv) => {
    acc.totalRevenue += inv.totals?.total || 0;
    acc.totalCollected += inv.totals?.paid || 0;
    acc.totalBalance += inv.totals?.balance || 0;
    return acc;
  }, { totalRevenue: 0, totalCollected: 0, totalBalance: 0 });

  // Calculate today's sales statistics
  const todaysSummary = todaysInvoices.reduce((acc, inv) => {
    acc.totalRevenue += inv.totals?.total || 0;
    acc.totalCollected += inv.totals?.paid || 0;
    acc.totalBalance += inv.totals?.balance || 0;
    return acc;
  }, { totalRevenue: 0, totalCollected: 0, totalBalance: 0 });

  // Filter invoices
  const pageTodaysInvoices = tableInvoices.filter((inv) => {
    if (!inv.issuedAt) return false;
    const invDate = new Date(inv.issuedAt);
    if (isNaN(invDate.getTime())) return false;
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() === today.getTime();
  });

  const pageOldInvoices = tableInvoices.filter((inv) => {
    if (!inv.issuedAt) return false;
    const invDate = new Date(inv.issuedAt);
    if (isNaN(invDate.getTime())) return false;
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() < today.getTime();
  });

  const sortByIssuedDesc = (a, b) => {
    const dateA = a.issuedAt ? new Date(a.issuedAt).getTime() : 0;
    const dateB = b.issuedAt ? new Date(b.issuedAt).getTime() : 0;
    return dateB - dateA;
  };

  const filteredTodaysInvoices = [...pageTodaysInvoices].sort(sortByIssuedDesc);
  const filteredOldInvoices = [...pageOldInvoices].sort(sortByIssuedDesc);

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  // Invoice form functions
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
    const previousBalance = selectedCustomer?.previousBalance ?? 0;
    let paid = 0;
    const draft = computeInvoiceTotals({
      subtotal,
      expense,
      previousBalance,
      paid: 0
    });
    if (paymentStatus === 'paid') {
      paid = draft.grandTotal;
    } else if (paymentStatus === 'partial') {
      paid = Number(paidAmount) || 0;
    }
    return computeInvoiceTotals({ subtotal, expense, previousBalance, paid });
  }, [items, expense, selectedCustomer, paymentStatus, paidAmount]);

  const setItem = (idx, patch) => {
    setItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const blankLineItem = () => ({
    productId: '',
    description: '',
    qty: '',
    price: '',
    lineTotal: '',
    stockId: '',
    purchaseId: ''
  });

  const addItem = () => {
    scrollToNewItemRef.current = true;
    setItems((prev) => [...prev, blankLineItem()]);
  };

  useEffect(() => {
    if (!scrollToNewItemRef.current || !showInvoiceModal) return;
    scrollToNewItemRef.current = false;
    const idx = items.length - 1;
    requestAnimationFrame(() => {
      const el = itemRowRefs.current[idx];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const focusable = el.querySelector('select, input');
        focusable?.focus({ preventScroll: true });
      }
    });
  }, [items.length, showInvoiceModal]);
  const removeItem = (idx) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((_, pidx) => pidx !== idx));
    }
  };

  const fillProduct = (idx, value) => {
    // Check if it's a stock product (format: "stock_<stockId>")
    if (value.startsWith('stock_')) {
      const stockId = value.replace('stock_', '');
      const stock = stocks.find((s) => s._id === stockId);
      if (stock && stock.productId) {
        const product = typeof stock.productId === 'object' ? stock.productId : products.find(p => p._id === stock.productId);
        const qty = Number(items[idx]?.qty) || 0;
        const price = product?.price || 0;
        const lineTotal = qty * price;
        const productName = product?.name || stock.productId?.name || '';
        setItem(idx, {
          productId: typeof stock.productId === 'object' ? stock.productId._id : stock.productId,
          stockId: stock._id,
          purchaseId: stock.purchaseId?._id || stock.purchaseId || '',
          description: productSupplierLabel(productName, stock.supplierName),
          price: price || '',
          lineTotal: String(lineTotal)
        });
      } else {
        setItem(idx, { productId: '', stockId: '', description: '', price: '', lineTotal: '' });
      }
    } else {
      // Regular product
      const product = products.find((p) => p._id === value);
      if (product) {
        const qty = Number(items[idx]?.qty) || 0;
        const price = product.price || 0;
        const lineTotal = qty * price;
        const inStock = stocks.filter(
          (s) => stockProductId(s) === value && (s.quantity || 0) > 0
        );
        const pick = inStock.length === 1 ? inStock[0] : null;
        setItem(idx, {
          productId: value,
          stockId: pick?._id || '',
          purchaseId: pick?.purchaseId?._id || pick?.purchaseId || '',
          description: pick
            ? productSupplierLabel(product.name, pick.supplierName)
            : product.name,
          price: product.price || '',
          lineTotal: String(lineTotal)
        });
      } else {
        setItem(idx, { productId: '', stockId: '', description: '', price: '', lineTotal: '' });
      }
    }
  };

  const resetInvoiceForm = () => {
    setCustomerId('');
    setSelectedCustomer(null);
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    const newDueDate = new Date();
    newDueDate.setDate(newDueDate.getDate() + 30);
    setDueDate(newDueDate.toISOString().split('T')[0]);
    setBillNumber('');
    setExpense('');
    setPaymentStatus('sent');
    setPaidAmount('');
    setItems([blankLineItem()]);
    setFormError('');
  };

  const handleInvoiceSubmit = async (e, isDraft = false) => {
    e.preventDefault();
    if (!customerId) {
      setFormError('Please select a customer');
      return;
    }
    // For drafts, allow saving with minimal data (just customer)
    if (!isDraft) {
      if (items.some((i) => !i.description || !i.price)) {
        setFormError('Please fill description and price for all items');
        return;
      }
      if (paymentStatus === 'partial' && (!paidAmount || Number(paidAmount) <= 0)) {
        setFormError('Please enter paid amount for partial payment');
        return;
      }
      if (paymentStatus === 'partial' && Number(paidAmount) >= invoiceTotals.grandTotal) {
        setFormError('Paid amount cannot be greater than or equal to grand total. Please select "Fully Paid" instead.');
        return;
      }
    }
    setFormLoading(true);
    setFormError('');
    try {
      await api.post('/invoices', {
        customerId,
        items: isDraft 
          ? items.filter(i => i.description && i.qty && i.price && Number(i.qty) > 0 && Number(i.price) > 0).map((i) => {
              const lineTotal = getLineTotal(i);
              const qty = Number(i.qty || 0);
              const calculatedPrice = qty > 0 ? lineTotal / qty : Number(i.price || 0);
              return {
                productId: i.productId || null,
                description: i.description,
                qty: qty,
                price: calculatedPrice,
                purchaseId: i.purchaseId || null,
                stockId: i.stockId || null
              };
            })
          : items.map((i) => {
              const lineTotal = getLineTotal(i);
              const qty = Number(i.qty || 0);
              const calculatedPrice = qty > 0 ? lineTotal / qty : Number(i.price || 0);
              return {
                productId: i.productId || null,
                description: i.description,
                qty: qty,
                price: calculatedPrice,
                purchaseId: i.purchaseId || null,
                stockId: i.stockId || null // Link to stock if sold from stock (4.2)
              };
            }),
        status: isDraft ? 'draft' : paymentStatus,
        issuedAt: invoiceDate ? new Date(invoiceDate) : new Date(),
        dueAt: dueDate ? new Date(dueDate) : null,
        billNumber: billNumber || '',
        expense: Number(expense) || 0,
        paid: isDraft ? 0 : invoiceTotals.paid
      });
      invalidateCache('stocks', 'customers', 'customers-lite');
      invalidateInvoiceCaches();
      if (customerId) invalidateCache(customerFinancialsCacheKey(customerId));
      resetInvoiceForm();
      setShowInvoiceModal(false);
      await Promise.all([reloadTable(), loadStatsInvoices()]);
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to create invoice');
      setFormLoading(false);
    }
  };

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
              Sales
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage and track all your invoices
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
              New Invoice
            </button>
            <Link 
              className="btn secondary" 
              to="/sales/analytics"
              style={{ textDecoration: 'none' }}
            >
               Analytics
            </Link>
            <button 
              className="btn secondary" 
              onClick={handlePrintPreview}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Print Preview
            </button>
            <button 
              className="btn secondary" 
              onClick={() => handleExport('xlsx')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Save as Excel
            </button>
          </div>
        </div>

        {/* Today's Sales Summary Cards */}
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
            Today's Sales
          </h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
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
                {summaryLoading ? '—' : currency(todaysSummary.totalRevenue)}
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
                {summaryLoading ? '—' : currency(todaysSummary.totalCollected)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Outstanding</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fde047' }}>
                {summaryLoading ? '—' : currency(todaysSummary.totalBalance)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Invoices</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
                {summaryLoading ? '—' : todaysInvoices.length}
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
            All Time Sales
          </h2>
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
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
                {summaryLoading ? '—' : currency(summary.totalRevenue)}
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
                {summaryLoading ? '—' : currency(summary.totalCollected)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Outstanding</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fde047' }}>
                {summaryLoading ? '—' : currency(summary.totalBalance)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Invoices</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
                {summaryLoading ? '—' : (tableMeta?.total ?? statsInvoices.length)}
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
          <div style={{ position: 'relative', flex: '1', minWidth: '300px' }}>
            <input
              type="text"
              placeholder="🔍 Search by customer or bill number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.875rem 1rem 0.875rem 3rem',
                paddingRight: searchTerm ? '3rem' : '1rem',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.2)',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.1)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.2)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
            <span style={{
              position: 'absolute',
              left: '1rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94a3b8',
              fontSize: '1.1rem',
              pointerEvents: 'none'
            }}>🔍</span>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'rgba(239, 68, 68, 0.2)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '6px',
                  width: '24px',
                  height: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#fca5a5',
                  fontSize: '0.875rem',
                  padding: 0,
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => {
                  e.target.style.background = 'rgba(239, 68, 68, 0.3)';
                  e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                }}
                onMouseLeave={(e) => {
                  e.target.style.background = 'rgba(239, 68, 68, 0.2)';
                  e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                }}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Today's Sales Table */}
      {filteredTodaysInvoices.length > 0 && (
        <div className="card" style={{
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(34, 211, 238, 0.2)',
          borderRadius: '16px',
          padding: '0',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden',
          marginBottom: '2rem'
        }}>
          <div style={{ 
            padding: '1.5rem', 
            borderBottom: '2px solid rgba(34, 211, 238, 0.2)',
            background: 'rgba(34, 211, 238, 0.05)'
          }}>
            <h2 style={{ 
              margin: 0, 
              fontSize: '1.5rem', 
              fontWeight: '700', 
              color: '#22d3ee',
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
              Today's Sales ({filteredTodaysInvoices.length})
            </h2>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Products</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>B.NO</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Due Date</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Entered By</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Prev. Balance</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subtotal</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expense</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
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
                    onClick={(e) => {
                      // Don't navigate if clicking on status dropdown or its parent
                      if (e.target.closest('select') || e.target.closest('span[style*="cursor: pointer"]')) {
                        return;
                      }
                      navigate(`/invoices/${inv._id}`);
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.875rem', maxWidth: '300px', verticalAlign: 'top' }}>
                      {inv.items && inv.items.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {inv.items.slice(0, 3).map((item, idx) => (
                            <span key={idx} style={{ 
                              display: 'block',
                              padding: '0.25rem 0.5rem',
                              background: 'rgba(34, 211, 238, 0.1)',
                              borderRadius: '4px',
                              fontSize: '0.8rem',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A'} ({item.qty || 0} × {currency(item.price || 0)})
                            </span>
                          ))}
                          {inv.items.length > 3 && (
                            <span style={{ 
                              color: '#94a3b8', 
                              fontSize: '0.75rem',
                              fontStyle: 'italic'
                            }}>
                              +{inv.items.length - 3} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No items</span>
                      )}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                      {inv.billNumber || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: inv.status === 'draft' ? 'rgba(250, 204, 21, 0.2)' :
                                    inv.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' :
                                    inv.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' :
                                    inv.status === 'overdue' ? 'rgba(239, 68, 68, 0.2)' :
                                    'rgba(148, 163, 184, 0.2)',
                        color: inv.status === 'draft' ? '#fde047' :
                               inv.status === 'paid' ? '#86efac' :
                               inv.status === 'partial' ? '#fbbf24' :
                               inv.status === 'overdue' ? '#fca5a5' :
                               '#94a3b8',
                        border: `1px solid ${inv.status === 'draft' ? 'rgba(250, 204, 21, 0.3)' :
                                inv.status === 'paid' ? 'rgba(34, 197, 94, 0.3)' :
                                inv.status === 'partial' ? 'rgba(251, 191, 36, 0.3)' :
                                inv.status === 'overdue' ? 'rgba(239, 68, 68, 0.3)' :
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.isFinalized ? 'Finalized - Cannot be edited' : (inv.status === 'draft' ? 'Draft - Can be edited' : '')
                      }}>
                        {inv.status || 'draft'}{inv.isFinalized ? ' ✓' : ''}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: (inv.smsStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.2)' : 
                                    (inv.smsStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.2)' : 
                                    'rgba(148, 163, 184, 0.2)',
                        color: (inv.smsStatus || 'not_sent') === 'sent' ? '#86efac' : 
                               (inv.smsStatus || 'not_sent') === 'error' ? '#fca5a5' : '#94a3b8',
                        border: `1px solid ${(inv.smsStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.3)' : 
                                (inv.smsStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.3)' : 
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.smsError || ((inv.smsStatus || 'not_sent') === 'sent' ? 'SMS sent successfully' : (inv.smsStatus || 'not_sent') === 'not_sent' ? 'SMS not sent' : 'Error sending SMS')
                      }}>
                        {(inv.smsStatus || 'not_sent') === 'sent' ? 'Sent' : (inv.smsStatus || 'not_sent') === 'error' ? 'Error' : 'Not Sent'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: (inv.whatsappStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.2)' : 
                                    (inv.whatsappStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.2)' : 
                                    'rgba(148, 163, 184, 0.2)',
                        color: (inv.whatsappStatus || 'not_sent') === 'sent' ? '#86efac' : 
                               (inv.whatsappStatus || 'not_sent') === 'error' ? '#fca5a5' : '#94a3b8',
                        border: `1px solid ${(inv.whatsappStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.3)' : 
                                (inv.whatsappStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.3)' : 
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.whatsappError || ((inv.whatsappStatus || 'not_sent') === 'sent' ? 'WhatsApp sent successfully' : (inv.whatsappStatus || 'not_sent') === 'not_sent' ? 'WhatsApp not sent' : 'Error sending WhatsApp')
                      }}>
                        {(inv.whatsappStatus || 'not_sent') === 'sent' ? 'Sent' : (inv.whatsappStatus || 'not_sent') === 'error' ? 'Error' : 'Not Sent'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.dueAt ? new Date(inv.dueAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.25rem 0.75rem',
                        borderRadius: '6px',
                        background: inv.createdBy?.role === 'sub_admin' ? 'rgba(251, 191, 36, 0.15)' : 'rgba(34, 211, 238, 0.15)',
                        color: inv.createdBy?.role === 'sub_admin' ? '#fde047' : '#22d3ee',
                        fontWeight: '500',
                        fontSize: '0.8rem'
                      }}>
                        {inv.createdBy?.username || 'Admin'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fde047', fontSize: '0.9rem', fontWeight: '600' }}>
                      {currency(inv.customerId?.previousBalance || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.expense || inv.expense || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: inv.totals?.balance > 0 ? '#fde047' : '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.balance || 0)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Old Sales Table */}
      <div className="card" style={{
        background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(226, 232, 240, 0.1)',
        borderRadius: '16px',
        padding: '0',
        boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
        overflow: 'hidden',
        marginTop: '2rem'
      }}>
        <div style={{ 
          padding: '1.5rem', 
          borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
          background: 'rgba(255, 255, 255, 0.02)'
        }}>
          <h2 style={{ 
            margin: 0, 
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
            Old Sales ({filteredOldInvoices.length})
          </h2>
        </div>
        {filteredOldInvoices.length === 0 ? (
          <div style={{ padding: '4rem 2rem', textAlign: 'center' }}>
            <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>📄</div>
            <p style={{ color: '#94a3b8', fontSize: '1.1rem', margin: 0 }}>
              {searchTerm 
                ? 'No old invoices match your search' 
                : 'No old invoices found.'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Products</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>B.NO</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Due Date</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Entered By</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Prev. Balance</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subtotal</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expense</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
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
                    onClick={(e) => {
                      // Don't navigate if clicking on status dropdown or its parent
                      if (e.target.closest('select') || e.target.closest('span[style*="cursor: pointer"]')) {
                        return;
                      }
                      navigate(`/invoices/${inv._id}`);
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.875rem', maxWidth: '300px', verticalAlign: 'top' }}>
                      {inv.items && inv.items.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {inv.items.slice(0, 3).map((item, idx) => (
                            <span key={idx} style={{ 
                              display: 'block',
                              padding: '0.25rem 0.5rem',
                              background: 'rgba(34, 211, 238, 0.1)',
                              borderRadius: '4px',
                              fontSize: '0.8rem',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis'
                            }}>
                              {item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A'} ({item.qty || 0} × {currency(item.price || 0)})
                            </span>
                          ))}
                          {inv.items.length > 3 && (
                            <span style={{ 
                              color: '#94a3b8', 
                              fontSize: '0.75rem',
                              fontStyle: 'italic'
                            }}>
                              +{inv.items.length - 3} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: '#94a3b8', fontStyle: 'italic' }}>No items</span>
                      )}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                      {inv.billNumber || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: inv.status === 'draft' ? 'rgba(250, 204, 21, 0.2)' :
                                    inv.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' :
                                    inv.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' :
                                    inv.status === 'overdue' ? 'rgba(239, 68, 68, 0.2)' :
                                    'rgba(148, 163, 184, 0.2)',
                        color: inv.status === 'draft' ? '#fde047' :
                               inv.status === 'paid' ? '#86efac' :
                               inv.status === 'partial' ? '#fbbf24' :
                               inv.status === 'overdue' ? '#fca5a5' :
                               '#94a3b8',
                        border: `1px solid ${inv.status === 'draft' ? 'rgba(250, 204, 21, 0.3)' :
                                inv.status === 'paid' ? 'rgba(34, 197, 94, 0.3)' :
                                inv.status === 'partial' ? 'rgba(251, 191, 36, 0.3)' :
                                inv.status === 'overdue' ? 'rgba(239, 68, 68, 0.3)' :
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.isFinalized ? 'Finalized - Cannot be edited' : (inv.status === 'draft' ? 'Draft - Can be edited' : '')
                      }}>
                        {inv.status || 'draft'}{inv.isFinalized ? ' ✓' : ''}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: (inv.smsStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.2)' : 
                                    (inv.smsStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.2)' : 
                                    'rgba(148, 163, 184, 0.2)',
                        color: (inv.smsStatus || 'not_sent') === 'sent' ? '#86efac' : 
                               (inv.smsStatus || 'not_sent') === 'error' ? '#fca5a5' : '#94a3b8',
                        border: `1px solid ${(inv.smsStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.3)' : 
                                (inv.smsStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.3)' : 
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.smsError || ((inv.smsStatus || 'not_sent') === 'sent' ? 'SMS sent successfully' : (inv.smsStatus || 'not_sent') === 'not_sent' ? 'SMS not sent' : 'Error sending SMS')
                      }}>
                        {(inv.smsStatus || 'not_sent') === 'sent' ? 'Sent' : (inv.smsStatus || 'not_sent') === 'error' ? 'Error' : 'Not Sent'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.35rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        background: (inv.whatsappStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.2)' : 
                                    (inv.whatsappStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.2)' : 
                                    'rgba(148, 163, 184, 0.2)',
                        color: (inv.whatsappStatus || 'not_sent') === 'sent' ? '#86efac' : 
                               (inv.whatsappStatus || 'not_sent') === 'error' ? '#fca5a5' : '#94a3b8',
                        border: `1px solid ${(inv.whatsappStatus || 'not_sent') === 'sent' ? 'rgba(34, 197, 94, 0.3)' : 
                                (inv.whatsappStatus || 'not_sent') === 'error' ? 'rgba(239, 68, 68, 0.3)' : 
                                'rgba(148, 163, 184, 0.3)'}`,
                        title: inv.whatsappError || ((inv.whatsappStatus || 'not_sent') === 'sent' ? 'WhatsApp sent successfully' : (inv.whatsappStatus || 'not_sent') === 'not_sent' ? 'WhatsApp not sent' : 'Error sending WhatsApp')
                      }}>
                        {(inv.whatsappStatus || 'not_sent') === 'sent' ? 'Sent' : (inv.whatsappStatus || 'not_sent') === 'error' ? 'Error' : 'Not Sent'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.dueAt ? new Date(inv.dueAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.25rem 0.75rem',
                        borderRadius: '6px',
                        background: inv.createdBy?.role === 'sub_admin' ? 'rgba(251, 191, 36, 0.15)' : 'rgba(34, 211, 238, 0.15)',
                        color: inv.createdBy?.role === 'sub_admin' ? '#fde047' : '#22d3ee',
                        fontWeight: '500',
                        fontSize: '0.8rem'
                      }}>
                        {inv.createdBy?.username || 'Admin'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fde047', fontSize: '0.9rem', fontWeight: '600' }}>
                      {currency(inv.customerId?.previousBalance || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.expense || inv.expense || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: inv.totals?.balance > 0 ? '#fde047' : '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.balance || 0)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <InvoiceTablePagination meta={tableMeta} onPageChange={setPage} disabled={loading} />
      )}

      {/* New Invoice Modal */}
      {showInvoiceModal && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
            backdropFilter: 'blur(4px)',
            overflowY: 'auto'
          }}
          onClick={() => {
            resetInvoiceForm();
            setShowInvoiceModal(false);
          }}
        >
          <div 
            style={{
              background: '#0f172a',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '1200px',
              width: '100%',
              maxHeight: '95vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative',
              margin: 'auto'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={() => {
                resetInvoiceForm();
                setShowInvoiceModal(false);
              }}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                width: '36px',
                height: '36px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '1.5rem',
                transition: 'all 0.2s ease',
                zIndex: 10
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
              ×
            </button>

            {/* Modal Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                Create New Invoice
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Fill in the details below to create a new invoice
              </p>
            </div>

            {formError && (
              <div style={{ 
                background: 'rgba(239, 68, 68, 0.15)', 
                borderColor: 'rgba(239, 68, 68, 0.3)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '1rem',
                marginBottom: '1.5rem'
              }}>
                <p style={{ color: '#fca5a5', margin: 0, fontWeight: '500' }}>{formError}</p>
              </div>
            )}

            <form onSubmit={handleInvoiceSubmit}>
              {/* Invoice Header Fields */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.25rem', 
                  fontWeight: '700', 
                  color: '#f8fafc', 
                  borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                  paddingBottom: '0.75rem'
                }}>
                  Invoice Details
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      TO (Customer) *
                    </label>
                    <select 
                      value={customerId} 
                      onChange={(e) => setCustomerId(e.target.value)} 
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="">Select customer...</option>
                      {customers.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      DATE *
                    </label>
                    <input 
                      type="date" 
                      value={invoiceDate} 
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      B.NO
                    </label>
                    <input 
                      type="text" 
                      value={billNumber} 
                      onChange={(e) => setBillNumber(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem'
                      }}
                      placeholder="Bill Number"
                    />
                  </div>
                </div>
                <div style={{ marginTop: '1rem' }}>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                    Due Date
                  </label>
                  <input 
                    type="date" 
                    value={dueDate} 
                    onChange={(e) => setDueDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: '10px',
                      background: 'rgba(255, 255, 255, 0.06)',
                      border: '1px solid rgba(226, 232, 240, 0.12)',
                      color: '#e2e8f0',
                      fontSize: '0.95rem'
                    }}
                  />
                </div>
              </div>

              {/* Items Section */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.25rem', 
                  fontWeight: '700', 
                  color: '#f8fafc'
                }}>
                  Invoice Items
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {items.map((item, idx) => (
                    <div 
                      key={idx}
                      ref={(el) => { itemRowRefs.current[idx] = el; }}
                      style={{ 
                        background: 'rgba(255, 255, 255, 0.04)',
                        border: '1px solid rgba(226, 232, 240, 0.15)',
                        borderRadius: '12px',
                        padding: '1rem',
                        scrollMarginTop: '1rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                        <strong style={{ color: '#e2e8f0', fontSize: '0.9rem' }}>Item #{idx + 1}</strong>
                        {items.length > 1 && (
                          <button 
                            type="button" 
                            className="btn secondary" 
                            onClick={() => removeItem(idx)} 
                            style={{ 
                              padding: '0.4rem 0.8rem', 
                              fontSize: '0.8rem',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#fca5a5',
                              border: '1px solid rgba(239, 68, 68, 0.3)'
                            }}
                          >
                            Remove
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                            Product/Service
                          </label>
                          <select 
                            value={item.productId} 
                            onChange={(e) => fillProduct(idx, e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.75rem 1rem',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.06)',
                              border: '1px solid rgba(226, 232, 240, 0.12)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem',
                              cursor: 'pointer'
                            }}
                          >
                            <option value="">Select or enter manually...</option>
                            {/* Regular Products */}
                            {products.length > 0 && (
                              <optgroup label="Products">
                                {products.map((p) => (
                                  <option key={p._id} value={p._id}>
                                    {p.name} - {currency(p.price)}
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {/* Stock Products (4.1: stock products should appear in product list) */}
                            {stocks.filter(s => s.quantity > 0 && s.productId).length > 0 && (
                              <optgroup label="Stock (Available)">
                                {stocks
                                  .filter(s => s.quantity > 0 && s.productId)
                                  .map((stock) => {
                                    const product = typeof stock.productId === 'object' ? stock.productId : products.find(p => p._id === stock.productId);
                                    return (
                                      <option key={`stock_${stock._id}`} value={`stock_${stock._id}`}>
                                        {productSupplierLabel(product?.name || 'Unknown', stock.supplierName)} — {currency(product?.price || 0)} (Stock: {stock.quantity} {stock.unit})
                                      </option>
                                    );
                                  })}
                              </optgroup>
                            )}
                          </select>
                        </div>

                        <div>
                          <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                            Description *
                          </label>
                          <input
                            placeholder="Item description"
                            value={item.description}
                            onChange={(e) => setItem(idx, { ...item, description: e.target.value.toUpperCase() })}
                            required
                            style={{
                              width: '100%',
                              padding: '0.75rem 1rem',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.06)',
                              border: '1px solid rgba(226, 232, 240, 0.12)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem',
                              textTransform: 'uppercase'
                            }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                          <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                              Quantity
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.qty}
                              onChange={(e) => {
                                const value = e.target.value;
                                if (value === '' || /^\d*\.?\d*$/.test(value)) {
                                  const qty = Number(value) || 0;
                                  const price = Number(item.price) || 0;
                                  const newLineTotal = qty * price;
                                  setItem(idx, { qty: value, lineTotal: String(newLineTotal) });
                                }
                              }}
                              style={{
                                width: '100%',
                                padding: '0.75rem 1rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.06)',
                                border: '1px solid rgba(226, 232, 240, 0.12)',
                                color: '#e2e8f0',
                                fontSize: '0.9rem'
                              }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                              Unit Price (₹) *
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.price}
                              onChange={(e) => {
                                const value = e.target.value;
                                if (value === '' || /^\d*\.?\d*$/.test(value)) {
                                  const qty = Number(item.qty) || 0;
                                  const price = Number(value) || 0;
                                  const newLineTotal = qty * price;
                                  setItem(idx, { price: value, lineTotal: String(newLineTotal) });
                                }
                              }}
                              required
                              style={{
                                width: '100%',
                                padding: '0.75rem 1rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.06)',
                                border: '1px solid rgba(226, 232, 240, 0.12)',
                                color: '#e2e8f0',
                                fontSize: '0.9rem'
                              }}
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                              Line Total
                            </label>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null ? item.lineTotal : (getLineTotal(item) || '')}
                              onChange={(e) => {
                                const value = e.target.value;
                                if (value === '' || /^\d*\.?\d*$/.test(value)) {
                                  const lineTotal = Number(value) || 0;
                                  const qty = Number(item.qty) || 0;
                                  if (qty > 0 && value !== '') {
                                    const newPrice = lineTotal / qty;
                                    setItem(idx, { lineTotal: value, price: String(newPrice) });
                                  } else {
                                    setItem(idx, { lineTotal: value });
                                  }
                                }
                              }}
                              style={{
                                width: '100%',
                                padding: '0.75rem 1rem',
                                borderRadius: '8px',
                                background: 'linear-gradient(135deg, rgba(102, 126, 234, 0.2) 0%, rgba(118, 75, 162, 0.2) 100%)',
                                border: '1px solid rgba(102, 126, 234, 0.3)',
                                color: '#ffffff',
                                fontWeight: '700',
                                fontSize: '0.9rem',
                                textAlign: 'center'
                              }}
                              placeholder="Auto"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn secondary"
                  onClick={addItem}
                  style={{
                    width: '100%',
                    marginTop: '1rem',
                    padding: '0.75rem 1rem',
                    fontSize: '0.95rem',
                    fontWeight: '600',
                    border: '1px dashed rgba(34, 211, 238, 0.45)',
                    background: 'rgba(34, 211, 238, 0.08)',
                    color: '#22d3ee'
                  }}
                >
                  + Add Item
                </button>
              </div>

              {/* Expense Field */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.25rem', 
                  fontWeight: '700', 
                  color: '#f8fafc', 
                  borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                  paddingBottom: '0.75rem'
                }}>
                  Expenses
                </h3>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                    Expense Amount
                  </label>
                  <input 
                    type="number"
                    min="0"
                    step="0.01"
                    value={expense}
                    onChange={(e) => setExpense(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: '10px',
                      background: 'rgba(255, 255, 255, 0.06)',
                      border: '1px solid rgba(226, 232, 240, 0.12)',
                      color: '#e2e8f0',
                      fontSize: '0.95rem'
                    }}
                  />
                </div>
              </div>

              {/* Payment Details */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.25rem', 
                  fontWeight: '700', 
                  color: '#f8fafc', 
                  borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                  paddingBottom: '0.75rem'
                }}>
                  PAYMENT DETAILS
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Payment Status *
                    </label>
                    <select 
                      value={paymentStatus} 
                      onChange={(e) => {
                        const newStatus = e.target.value;
                        setPaymentStatus(newStatus);
                        if (newStatus !== 'partial') {
                          setPaidAmount('');
                        }
                      }}
                      required
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        cursor: 'pointer'
                      }}
                    >
                      <option value="sent">Sent (Unpaid)</option>
                      <option value="partial">Partially Paid</option>
                      <option value="paid">Fully Paid</option>
                    </select>
                  </div>

                  {paymentStatus === 'partial' && (
                    <div style={{
                      padding: '1rem',
                      background: 'rgba(251, 191, 36, 0.15)',
                      border: '2px solid rgba(251, 191, 36, 0.4)',
                      borderRadius: '12px'
                    }}>
                      <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '700', color: '#fde047' }}>
                        Paid Amount * (Required for Partial Payment)
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={paidAmount}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '' || /^\d*\.?\d*$/.test(value)) {
                            setPaidAmount(value);
                          }
                        }}
                        required={paymentStatus === 'partial'}
                        placeholder="Enter paid amount"
                        style={{
                          width: '100%',
                          padding: '0.75rem 1rem',
                          borderRadius: '8px',
                          background: 'rgba(251, 191, 36, 0.2)',
                          border: '2px solid rgba(251, 191, 36, 0.5)',
                          color: '#fde047',
                          fontWeight: '700',
                          fontSize: '1rem'
                        }}
                      />
                      <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#cbd5e1' }}>
                        <div>Grand Total: {currency(invoiceTotals.grandTotal)}</div>
                        <div style={{ color: '#fde047', fontWeight: '600' }}>
                          Remaining: {currency(Math.max(invoiceTotals.grandTotal - (Number(paidAmount) || 0), 0))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.9rem' }}>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Subtotal:</div>
                      <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(invoiceTotals.subtotal)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Expense:</div>
                      <div style={{ color: '#fca5a5', fontWeight: '600' }}>{currency(invoiceTotals.expense)}</div>
                    </div>
                    {Math.abs(invoiceTotals.roundOff) >= 0.005 && (
                      <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                        <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Round off:</div>
                        <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(invoiceTotals.roundOff)}</div>
                      </div>
                    )}
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Bill total (today):</div>
                      <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(invoiceTotals.billAmount)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(251, 191, 36, 0.15)', borderRadius: '8px' }}>
                      <div style={{ color: '#fde047', marginBottom: '0.25rem' }}>Previous Balance:</div>
                      <div style={{ color: '#fde047', fontWeight: '600' }}>{currency(invoiceTotals.previousBalance)}</div>
                    </div>
                    <div style={{ padding: '1rem', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', borderRadius: '8px', gridColumn: '1 / -1' }}>
                      <div style={{ color: '#ffffff', marginBottom: '0.25rem', fontWeight: '600' }}>Grand Total:</div>
                      <div style={{ color: '#ffffff', fontWeight: '800', fontSize: '1.2rem' }}>{currency(invoiceTotals.grandTotal)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Paid:</div>
                      <div style={{ color: '#86efac', fontWeight: '600' }}>{currency(invoiceTotals.paid)}</div>
                    </div>
                    <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.15)', borderRadius: '8px' }}>
                      <div style={{ color: '#fca5a5', marginBottom: '0.25rem', fontWeight: '600' }}>Total Balance:</div>
                      <div style={{ color: '#fca5a5', fontWeight: '800', fontSize: '1.1rem' }}>{currency(invoiceTotals.totalBalance)}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  className="btn secondary" 
                  onClick={() => {
                    resetInvoiceForm();
                    setShowInvoiceModal(false);
                  }}
                  style={{ padding: '0.875rem 2rem', fontSize: '1rem' }}
                >
                  Cancel
                </button>
                <button 
                  type="button"
                  className="btn secondary" 
                  onClick={(e) => handleInvoiceSubmit(e, true)}
                  disabled={formLoading}
                  style={{ 
                    padding: '1rem 2.5rem', 
                    fontSize: '1.1rem', 
                    fontWeight: '700',
                    background: 'rgba(251, 191, 36, 0.2)',
                    border: '2px solid rgba(251, 191, 36, 0.4)',
                    color: '#fde047',
                    borderRadius: '10px'
                  }}
                >
                  {formLoading ? 'Saving...' : 'Draft'}
                </button>
                <button 
                  className="btn" 
                  type="submit" 
                  disabled={formLoading}
                  style={{ 
                    padding: '1rem 2.5rem', 
                    fontSize: '1.1rem', 
                    fontWeight: '700',
                    background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                    border: 'none',
                    borderRadius: '10px'
                  }}
                >
                  {formLoading ? 'Creating...' : ' Create Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

