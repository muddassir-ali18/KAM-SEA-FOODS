import { useEffect, useState, useMemo } from 'react';
import { api } from '../api/client.js';
import { fetchProducts, fetchSuppliers } from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { Link, useNavigate } from 'react-router-dom';
import { exportToExcel } from '../utils/excel.js';
import { computePurchaseTotals } from '../utils/purchaseFinancials.js';
import { purchaseGrandTotal } from '../utils/displayTotals.js';
import { printPreview } from '../utils/print.js';
import BillBrandHeader from '../components/BillBrandHeader.jsx';
import * as XLSX from 'xlsx';

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [supplier, setSupplier] = useState('');
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [purchaseDate, setPurchaseDate] = useState(() => {
    const date = new Date();
    return date.toISOString().split('T')[0];
  });
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [box, setBox] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [paymentStatus, setPaymentStatus] = useState('pending');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [expense, setExpense] = useState('');
  const [items, setItems] = useState([{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [editingPurchaseId, setEditingPurchaseId] = useState(null);
  const navigate = useNavigate();

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  // Purchase form functions
  const getLineTotal = (item) => {
    if (item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null) {
      return Number(item.lineTotal) || 0;
    }
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const purchaseTotals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => sum + getLineTotal(i), 0);
    const expenseAmount = Number(expense) || 0;
    const previousBalance = selectedSupplier
      ? (Number(selectedSupplier.balance) || Number(selectedSupplier.previousBalance) || 0)
      : 0;
    let paid = 0;
    const preview = computePurchaseTotals({
      subtotal,
      expense: expenseAmount,
      previousBalance,
      paid: 0
    });
    if (paymentStatus === 'paid') {
      paid = preview.grandTotal;
    } else if (paymentStatus === 'partial') {
      paid = Number(paidAmount) || 0;
    }
    const totals = computePurchaseTotals({
      subtotal,
      expense: expenseAmount,
      previousBalance,
      paid
    });
    return { ...totals, totalBalance: totals.totalBalance };
  }, [items, expense, selectedSupplier, paymentStatus, paidAmount]);

  const setItem = (idx, patch) => {
    setItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const addItem = () => setItems((prev) => [...prev, { productId: '', description: '', qty: '', price: '', lineTotal: '' }]);
  const removeItem = (idx) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((_, pidx) => pidx !== idx));
    }
  };

  const fillProduct = (idx, productId) => {
    const product = products.find((p) => p._id === productId);
    if (product) {
      const qty = Number(items[idx]?.qty) || 0;
      const price = product.price || 0;
      const lineTotal = qty * price;
      setItem(idx, {
        productId,
        description: product.name,
        price: product.price || '',
        lineTotal: String(lineTotal)
      });
    } else {
      setItem(idx, { productId, description: '', price: '', lineTotal: '' });
    }
  };

  const resetPurchaseForm = () => {
    setSupplier('');
    setSelectedSupplier(null);
    setPurchaseDate(new Date().toISOString().split('T')[0]);
    setInvoiceNumber('');
    setBox('');
    setPaymentMethod('cash');
    setPaymentStatus('pending');
    setPaidAmount('');
    setNotes('');
    setExpense('');
    setItems([{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]);
    setFormError('');
    setEditingPurchaseId(null);
  };

  const loadPurchaseForEdit = (purchase) => {
    setSupplier(purchase.supplier || '');
    setSelectedSupplier(suppliers.find((s) => s.name === purchase.supplier) || null);
    setPurchaseDate(
      purchase.purchaseDate
        ? new Date(purchase.purchaseDate).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0]
    );
    setInvoiceNumber(purchase.invoiceNumber || '');
    setBox(purchase.box || '');
    setPaymentMethod(purchase.paymentMethod || 'cash');
    setPaymentStatus(purchase.paymentStatus || 'pending');
    setPaidAmount(String(purchase.totals?.paid || ''));
    setNotes(purchase.notes || '');
    setExpense(String(purchase.totals?.expense ?? purchase.expense ?? ''));
    setItems(
      (purchase.items?.length ? purchase.items : [{ description: '', qty: '', price: '' }]).map((item) => ({
        productId: item.productId?._id || item.productId || '',
        description: item.description || '',
        qty: item.qty != null ? String(item.qty) : '',
        price: item.price != null ? String(item.price) : '',
        lineTotal: String((Number(item.qty) || 0) * (Number(item.price) || 0))
      }))
    );
    setEditingPurchaseId(purchase._id);
    setFormError('');
    setShowPurchaseModal(true);
  };

  const handlePurchaseSubmit = async (e, isDraft = false) => {
    e.preventDefault();
    if (!supplier) {
      setFormError('Please select a supplier');
      return;
    }
    // Check if any item has missing qty - if so, will be saved as draft
    const hasMissingQty = items.some((i) => !i.qty || i.qty === '' || Number(i.qty) === 0);
    
    // For drafts, allow saving with minimal data (just supplier)
    if (!isDraft) {
      if (items.some((i) => !i.description || !i.price)) {
        setFormError('Please fill description and price for all items');
        return;
      }
      if (paymentStatus === 'partial' && (!paidAmount || Number(paidAmount) <= 0)) {
        setFormError('Please enter paid amount for partial payment');
        return;
      }
      if (paymentStatus === 'partial' && Number(paidAmount) >= purchaseTotals.grandTotal) {
        setFormError('Paid amount cannot be greater than or equal to grand total. Please select "Fully Paid" instead.');
        return;
      }
    }
    setFormLoading(true);
    setFormError('');
    try {
      const purchasePayload = {
        supplier,
        items: items.map((i) => {
          const lineTotal = getLineTotal(i);
          const qty = Number(i.qty || 0);
          const calculatedPrice = qty > 0 ? lineTotal / qty : Number(i.price || 0);
          return {
            productId: i.productId || null,
            description: i.description,
            qty: qty || 0,
            price: calculatedPrice
          };
        }),
        expense: Number(expense) || 0,
        invoiceNumber: invoiceNumber || '',
        box: box || '',
        purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
        paymentMethod,
        paymentStatus: (isDraft || hasMissingQty) ? 'pending' : paymentStatus,
        notes: notes || '',
        totals: {
          subtotal: (isDraft || hasMissingQty) ? 0 : purchaseTotals.subtotal,
          expense: (isDraft || hasMissingQty) ? 0 : purchaseTotals.expense,
          total: (isDraft || hasMissingQty) ? 0 : purchaseTotals.balance,
          paid: (isDraft || hasMissingQty) ? 0 : purchaseTotals.paid,
          balance: (isDraft || hasMissingQty) ? 0 : purchaseTotals.totalBalance
        }
      };

      if (editingPurchaseId) {
        await api.put(`/purchases/${editingPurchaseId}`, purchasePayload);
      } else {
        await api.post('/purchases', purchasePayload);
      }

      resetPurchaseForm();
      setShowPurchaseModal(false);
      await loadPurchases();
    } catch (err) {
      setFormError(err.response?.data?.message || 'Failed to save purchase');
    } finally {
      setFormLoading(false);
    }
  };

  const loadPurchases = async () => {
    try {
      setLoading(true);
      const res = await api.get('/purchases');
      const allPurchases = res.data || [];
      // Sort by newest first (purchaseDate or createdAt descending)
      allPurchases.sort((a, b) => {
        const dateA = new Date(a.purchaseDate || a.createdAt || 0);
        const dateB = new Date(b.purchaseDate || b.createdAt || 0);
        return dateB.getTime() - dateA.getTime(); // Newest first
      });
      setPurchases(allPurchases);
    } catch (err) {
      if (err.response?.status === 401) return;
      console.error('Error loading purchases:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPurchases();
  }, []);

  // Load suppliers and products when modal opens
  useEffect(() => {
    if (showPurchaseModal) {
      const loadFormData = async () => {
        try {
          const [suppliersData, productsData] = await Promise.all([
            fetchSuppliers(),
            fetchProducts()
          ]);
          setSuppliers(sortByName(suppliersData || []));
          setProducts(productsData || []);
        } catch (err) {
          if (err.response?.status === 401) return;
          console.error('Error loading form data:', err);
        }
      };
      loadFormData();
    }
  }, [showPurchaseModal]);

  // Load supplier balances when supplier is selected (full outstanding, not opening-only)
  useEffect(() => {
    if (!supplier) {
      setSelectedSupplier(null);
      return;
    }
    const fromList = suppliers.find((s) => s.name === supplier);
    if (fromList) setSelectedSupplier(fromList);

    let cancelled = false;
    (async () => {
      try {
        const data = await fetchSuppliers({ force: true });
        if (cancelled) return;
        const fresh = (data || []).find((s) => s.name === supplier);
        setSelectedSupplier(fresh || null);
        if (data?.length) setSuppliers(sortByName(data));
      } catch (err) {
        if (err.response?.status !== 401) console.error('Error loading supplier balance:', err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supplier]);

  const handlePrintPreview = () => {
    const printData = purchases.map(p => ({
      'Supplier': p.supplier || 'Unknown',
      'Invoice Number': p.invoiceNumber || '',
      'Date': new Date(p.purchaseDate).toLocaleDateString(),
      'Subtotal': p.totals?.subtotal || 0,
      'Expense': p.totals?.expense || 0,
      'Total': p.totals?.total || 0,
      'Paid': p.totals?.paid || 0,
      'Balance': p.totals?.balance || 0
    }));
    printPreview(printData, 'Purchases');
  };

  const handleExport = () => {
    const excelData = purchases.map(p => ({
      'Supplier': p.supplier || 'Unknown',
      'Invoice Number': p.invoiceNumber || '',
      'Date': new Date(p.purchaseDate).toLocaleDateString(),
      'Subtotal': p.totals?.subtotal || 0,
      'Expense': p.totals?.expense || 0,
      'Total': p.totals?.total || 0,
      'Paid': p.totals?.paid || 0,
      'Balance': p.totals?.balance || 0
    }));
    exportToExcel(excelData, 'purchases', Object.keys(excelData[0] || {}));
  };

  // Separate today's purchases and old purchases
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayEnd = new Date(today);
  todayEnd.setHours(23, 59, 59, 999);

  const todaysPurchases = purchases.filter(p => {
    const purchaseDate = new Date(p.purchaseDate || p.createdAt);
    purchaseDate.setHours(0, 0, 0, 0);
    return purchaseDate.getTime() === today.getTime();
  });

  const oldPurchases = purchases.filter(p => {
    const purchaseDate = new Date(p.purchaseDate || p.createdAt);
    purchaseDate.setHours(0, 0, 0, 0);
    return purchaseDate.getTime() < today.getTime();
  });

  // Calculate summary statistics for all purchases
  const summary = purchases.reduce((acc, p) => {
    acc.total += p.totals?.total || 0;
    acc.paid += p.totals?.paid || 0;
    acc.balance += p.totals?.balance || 0;
    return acc;
  }, { total: 0, paid: 0, balance: 0 });

  // Calculate today's purchases statistics
  const todaysSummary = todaysPurchases.reduce((acc, p) => {
    acc.total += p.totals?.total || 0;
    acc.paid += p.totals?.paid || 0;
    acc.balance += p.totals?.balance || 0;
    return acc;
  }, { total: 0, paid: 0, balance: 0 });

  // Filter purchases
  const filteredPurchases = purchases.filter(p => {
    const matchesSearch = !searchTerm || 
      (p.supplier || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.invoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      p._id.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  // Filter today's and old purchases separately, sorted by newest first
  const filteredTodaysPurchases = todaysPurchases
    .filter(p => {
      const matchesSearch = !searchTerm || 
        (p.supplier || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.invoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        p._id.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    })
    .sort((a, b) => {
      const dateA = new Date(a.purchaseDate || a.createdAt || 0);
      const dateB = new Date(b.purchaseDate || b.createdAt || 0);
      return dateB.getTime() - dateA.getTime(); // Newest first
    });

  const filteredOldPurchases = oldPurchases
    .filter(p => {
      const matchesSearch = !searchTerm || 
        (p.supplier || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (p.invoiceNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        p._id.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSearch;
    })
    .sort((a, b) => {
      const dateA = new Date(a.purchaseDate || a.createdAt || 0);
      const dateB = new Date(b.purchaseDate || b.createdAt || 0);
      return dateB.getTime() - dateA.getTime(); // Newest first
    });

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ 
            width: '50px', 
            height: '50px', 
            border: '4px solid rgba(34, 211, 238, 0.2)', 
            borderTop: '4px solid #22d3ee', 
            borderRadius: '50%', 
            animation: 'spin 1s linear infinite',
            margin: '0 auto 1rem'
          }}></div>
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading purchases...</p>
        </div>
      </div>
    );
  }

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
              Purchases
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage and track all your purchase invoices
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button 
              className="btn" 
              onClick={() => {
                resetPurchaseForm();
                setShowPurchaseModal(true);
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
               New Purchase
            </button>
            <Link 
              className="btn secondary" 
              to="/purchases/analytics"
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
              onClick={handleExport}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Save as Excel
            </button>
          </div>
        </div>

        {/* Today's Purchases Summary Cards */}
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
            Today's Purchases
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Total</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {currency(todaysSummary.total)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Paid</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
                {currency(todaysSummary.paid)}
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
                {currency(todaysSummary.balance)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Purchases</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
                {todaysPurchases.length}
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
            All Time Purchases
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Purchases</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {currency(summary.total)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Paid</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
                {currency(summary.paid)}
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
                {currency(summary.balance)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Count</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {purchases.length}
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
              placeholder="🔍 Search by supplier or invoice number..."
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

      {/* Today's Purchases Table */}
      {filteredTodaysPurchases.length > 0 && (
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
              Today's Purchases ({filteredTodaysPurchases.length})
            </h2>
          </div>
          <div className="table-scroll-fit">
            <table className="table table-fit">
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Supplier</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Invoice #</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment Method</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment Status</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subtotal</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expense</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Grand Total</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTodaysPurchases.map((p, index) => (
                  <tr 
                    key={p._id}
                    style={{
                      borderBottom: index < filteredTodaysPurchases.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => setSelectedPurchase(p)}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1.25rem 1.5rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {p.supplier || 'Unknown Supplier'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      {p.invoiceNumber || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(p.purchaseDate || p.createdAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem', textTransform: 'capitalize' }}>
                      {p.paymentMethod || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{
                        padding: '0.3em 0.7em',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        ...(p.paymentStatus === 'paid' 
                          ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                          : p.paymentStatus === 'partial'
                          ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                          : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                        )
                      }}>
                        {p.paymentStatus || 'pending'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(p.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(p.totals?.expense || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(purchaseGrandTotal(p))}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(p.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: p.totals?.balance > 0 ? '#fde047' : '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(p.totals?.balance || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn secondary"
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                        onClick={() => loadPurchaseForEdit(p)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Old Purchases Table */}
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
            Old Purchases ({filteredOldPurchases.length})
          </h2>
        </div>
        {filteredOldPurchases.length === 0 ? (
          <div style={{ padding: '4rem 2rem', textAlign: 'center' }}>
            <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>📦</div>
            <p style={{ color: '#94a3b8', fontSize: '1.1rem', margin: 0 }}>
              {searchTerm 
                ? 'No old purchases match your search' 
                : 'No old purchases found.'}
            </p>
          </div>
        ) : (
          <div className="table-scroll-fit">
            <table className="table table-fit">
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Supplier</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Invoice #</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment Method</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Payment Status</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Subtotal</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Expense</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Grand Total</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOldPurchases.map((p, index) => (
                  <tr 
                    key={p._id}
                    style={{
                      borderBottom: index < filteredOldPurchases.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => setSelectedPurchase(p)}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1.25rem 1.5rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {p.supplier || 'Unknown Supplier'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      {p.invoiceNumber || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(p.purchaseDate || p.createdAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem', textTransform: 'capitalize' }}>
                      {p.paymentMethod || '-'}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{
                        padding: '0.3em 0.7em',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        textTransform: 'uppercase',
                        ...(p.paymentStatus === 'paid' 
                          ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                          : p.paymentStatus === 'partial'
                          ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                          : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                        )
                      }}>
                        {p.paymentStatus || 'pending'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(p.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(p.totals?.expense || 0)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(purchaseGrandTotal(p))}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(p.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: p.totals?.balance > 0 ? '#fde047' : '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(p.totals?.balance || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        className="btn secondary"
                        style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
                        onClick={() => loadPurchaseForEdit(p)}
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Purchase Details Modal */}
      {selectedPurchase && (
        <div 
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '2rem',
            backdropFilter: 'blur(4px)'
          }}
          onClick={() => setSelectedPurchase(null)}
        >
          <div 
            style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.95)), rgba(15, 23, 42, 0.98)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '800px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative',
              color: '#e2e8f0'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={() => setSelectedPurchase(null)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '1.2rem',
                transition: 'all 0.2s ease',
                zIndex: 10
              }}
            >
              ×
            </button>

            {/* Print and Share Buttons - Below Header */}
            <div style={{
              display: 'flex',
              gap: '0.5rem',
              marginBottom: '1.5rem',
              justifyContent: 'flex-end',
              flexWrap: 'wrap'
            }}>
              <button
                onClick={() => {
                  if (!selectedPurchase) return;
                  // Create a print-friendly version using iframe (no popup blocker issues)
                  const iframe = document.createElement('iframe');
                  iframe.style.position = 'fixed';
                  iframe.style.right = '0';
                  iframe.style.bottom = '0';
                  iframe.style.width = '0';
                  iframe.style.height = '0';
                  iframe.style.border = 'none';
                  document.body.appendChild(iframe);
                  
                  const printWindow = iframe.contentWindow;
                  if (!printWindow) {
                    alert('Unable to create print window. Please try again.');
                    document.body.removeChild(iframe);
                    return;
                  }

                  // Format currency helper for print
                  const formatCurrency = (amount = 0) => {
                    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
                  };

                  // Format items with currency
                  const itemsHtml = selectedPurchase.items?.map((item, idx) => {
                    const lineTotal = (item.qty || 0) * (item.price || 0);
                    return `
                      <tr>
                        <td>${idx + 1}</td>
                        <td>${(item.description || '-').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</td>
                        <td class="text-right">${item.qty || 0}</td>
                        <td class="text-right">${formatCurrency(item.price || 0)}</td>
                        <td class="text-right">${formatCurrency(lineTotal)}</td>
                      </tr>
                    `;
                  }).join('') || '<tr><td colspan="5" class="text-center">No items</td></tr>';

                  const printContent = `
                    <!DOCTYPE html>
                    <html>
                      <head>
                        <title>Purchase Bill ${selectedPurchase.invoiceNumber || 'N/A'}</title>
                        <style>
                          @media print {
                            body { margin: 0; padding: 20px; }
                            .no-print { display: none; }
                          }
                          body {
                            font-family: Arial, sans-serif;
                            color: #000;
                            background: white;
                            padding: 20px;
                          }
                          .header {
                            text-align: center;
                            margin-bottom: 30px;
                            padding-bottom: 20px;
                            border-bottom: 2px solid #000;
                          }
                          .header h1 { font-size: 3rem; color: #2563eb; margin: 0; }
                          .header h2 { font-size: 1.5rem; color: #000; margin: 5px 0; }
                          .header p { margin: 5px 0; color: #64748b; }
                          table {
                            width: 100%;
                            border-collapse: collapse;
                            margin: 20px 0;
                          }
                          th, td {
                            border: 1px solid #000;
                            padding: 10px;
                            text-align: left;
                          }
                          th {
                            background: #f0f0f0;
                            font-weight: bold;
                          }
                          .text-right { text-align: right; }
                          .text-center { text-align: center; }
                          .summary {
                            margin-top: 20px;
                            border-top: 2px solid #000;
                            padding-top: 10px;
                          }
                        </style>
                      </head>
                      <body>
                        <div class="header">
                          <h1>KAM</h1>
                          <h2>A.R.MARINE FOOD</h2>
                          <p>(SEA FOOD COMMISSION AGENT)</p>
                          <p>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</p>
                          <p>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</p>
                          <p>PH: 044-28450963, 9840435757, 9444071998 | GST: 33AAIPM4183G1ZQ</p>
                        </div>
                        
                        <h3>PURCHASE BILL DETAILS</h3>
                        <table>
                          <tr>
                            <th>Supplier</th>
                            <td>${selectedPurchase.supplier || 'N/A'}</td>
                            <th>Invoice Number</th>
                            <td>${selectedPurchase.invoiceNumber || 'N/A'}</td>
                          </tr>
                          <tr>
                            <th>Purchase Date</th>
                            <td>${new Date(selectedPurchase.purchaseDate || selectedPurchase.createdAt).toLocaleDateString('en-IN')}</td>
                            <th>Payment Method</th>
                            <td>${selectedPurchase.paymentMethod || 'N/A'}</td>
                          </tr>
                          <tr>
                            <th>Payment Status</th>
                            <td colspan="3">${selectedPurchase.paymentStatus || 'pending'}</td>
                          </tr>
                        </table>

                        <h3>ITEMS</h3>
                        <table>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Description</th>
                              <th class="text-right">Quantity</th>
                              <th class="text-right">Unit Price</th>
                              <th class="text-right">Line Total</th>
                            </tr>
                          </thead>
                          <tbody>
                            ${itemsHtml}
                          </tbody>
                        </table>

                        <div class="summary">
                          <table>
                            <tr>
                              <th>Subtotal:</th>
                              <td class="text-right">${formatCurrency(selectedPurchase.totals?.subtotal || 0)}</td>
                            </tr>
                            <tr>
                              <th>Expense:</th>
                              <td class="text-right">${formatCurrency(selectedPurchase.totals?.expense || 0)}</td>
                            </tr>
                            <tr style="background: #e3f2fd; font-weight: bold;">
                              <th>Total:</th>
                              <td class="text-right">${formatCurrency(selectedPurchase.totals?.total || 0)}</td>
                            </tr>
                            <tr>
                              <th>Paid:</th>
                              <td class="text-right">${formatCurrency(selectedPurchase.totals?.paid || 0)}</td>
                            </tr>
                            <tr style="background: ${(selectedPurchase.totals?.balance || 0) > 0 ? '#ffebee' : '#e8f5e9'}; font-weight: bold;">
                              <th>Balance:</th>
                              <td class="text-right">${formatCurrency(selectedPurchase.totals?.balance || 0)}</td>
                            </tr>
                          </table>
                        </div>
                        ${selectedPurchase.notes ? `
                          <div style="margin-top: 20px; padding: 10px; border: 1px solid #000;">
                            <strong>Notes:</strong>
                            <p style="white-space: pre-wrap;">${selectedPurchase.notes}</p>
                          </div>
                        ` : ''}
                      </body>
                    </html>
                  `;

                  printWindow.document.open();
                  printWindow.document.write(printContent);
                  printWindow.document.close();
                  
                  setTimeout(() => {
                    printWindow.focus();
                    printWindow.print();
                    // Remove iframe after printing
                    setTimeout(() => {
                      document.body.removeChild(iframe);
                    }, 100);
                  }, 250);
                }}
                style={{
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => e.target.style.opacity = '0.9'}
                onMouseLeave={(e) => e.target.style.opacity = '1'}
              >
                Print
              </button>
              <button
                onClick={async () => {
                  if (!selectedPurchase) return;

                  try {
                    // Generate Excel file
                    const excelData = [
                      {
                        'Invoice Number': selectedPurchase.invoiceNumber || 'N/A',
                        'Supplier': selectedPurchase.supplier || 'N/A',
                        'Date': new Date(selectedPurchase.purchaseDate || selectedPurchase.createdAt).toLocaleDateString('en-IN'),
                        'Payment Method': selectedPurchase.paymentMethod || 'N/A',
                        'Payment Status': selectedPurchase.paymentStatus || 'pending',
                        'Subtotal': selectedPurchase.totals?.subtotal || 0,
                        'Expense': selectedPurchase.totals?.expense || 0,
                        'Total': selectedPurchase.totals?.total || 0,
                        'Paid': selectedPurchase.totals?.paid || 0,
                        'Balance': selectedPurchase.totals?.balance || 0
                      },
                      ...(selectedPurchase.items?.map((item, idx) => {
                        const lineTotal = (item.qty || 0) * (item.price || 0);
                        return {
                          'Item #': idx + 1,
                          'Description': item.description || 'N/A',
                          'Quantity': item.qty || 0,
                          'Unit Price': item.price || 0,
                          'Line Total': lineTotal
                        };
                      }) || [])
                    ];
                    
                    const ws = XLSX.utils.json_to_sheet(excelData);
                    const wb = XLSX.utils.book_new();
                    XLSX.utils.book_append_sheet(wb, ws, 'Purchase Details');
                    const excelBuffer = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
                    const excelBlob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                    const excelFile = new File([excelBlob], `Purchase_${selectedPurchase.invoiceNumber || selectedPurchase._id}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
                    
                    // Generate PDF (HTML)
                    const pdfHtml = `
                      <!DOCTYPE html>
                      <html>
                        <head>
                          <meta charset="UTF-8">
                          <style>
                            body { font-family: Arial, sans-serif; padding: 20px; color: #000; }
                            .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #000; padding-bottom: 20px; }
                            .header h1 { font-size: 3rem; color: #2563eb; margin: 0; }
                            .header h2 { font-size: 1.5rem; color: #000; margin: 5px 0; }
                            table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                            th, td { border: 1px solid #000; padding: 10px; text-align: left; }
                            th { background: #f0f0f0; font-weight: bold; }
                            .text-right { text-align: right; }
                          </style>
                        </head>
                        <body>
                          <div class="header">
                            <h1>KAM</h1>
                            <h2>A.R.MARINE FOOD</h2>
                            <p>(SEA FOOD COMMISSION AGENT)</p>
                            <p>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</p>
                            <p>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</p>
                            <p>PH: 044-28450963, 9840435757, 9444071998 | GST: 33AAIPM4183G1ZQ</p>
                          </div>
                          <h3>PURCHASE BILL DETAILS</h3>
                          <table>
                            <tr><th>Supplier</th><td>${selectedPurchase.supplier || 'N/A'}</td><th>Invoice Number</th><td>${selectedPurchase.invoiceNumber || 'N/A'}</td></tr>
                            <tr><th>Date</th><td>${new Date(selectedPurchase.purchaseDate || selectedPurchase.createdAt).toLocaleDateString('en-IN')}</td><th>Payment Method</th><td>${selectedPurchase.paymentMethod || 'N/A'}</td></tr>
                            <tr><th>Payment Status</th><td colspan="3">${selectedPurchase.paymentStatus || 'pending'}</td></tr>
                          </table>
                          <h3>ITEMS</h3>
                          <table>
                            <thead>
                              <tr><th>#</th><th>Description</th><th class="text-right">Qty</th><th class="text-right">Price</th><th class="text-right">Line Total</th></tr>
                            </thead>
                            <tbody>
                              ${selectedPurchase.items?.map((item, idx) => {
                                const lineTotal = (item.qty || 0) * (item.price || 0);
                                return `<tr><td>${idx + 1}</td><td>${item.description || '-'}</td><td class="text-right">${item.qty || 0}</td><td class="text-right">${currency(item.price || 0)}</td><td class="text-right">${currency(lineTotal)}</td></tr>`;
                              }).join('') || '<tr><td colspan="5">No items</td></tr>'}
                            </tbody>
                          </table>
                          <table>
                            <tr><th>Subtotal:</th><td class="text-right">${currency(selectedPurchase.totals?.subtotal || 0)}</td></tr>
                            <tr><th>Expense:</th><td class="text-right">${currency(selectedPurchase.totals?.expense || 0)}</td></tr>
                            <tr><th>Total:</th><td class="text-right">${currency(selectedPurchase.totals?.total || 0)}</td></tr>
                            <tr><th>Paid:</th><td class="text-right">${currency(selectedPurchase.totals?.paid || 0)}</td></tr>
                            <tr><th>Balance:</th><td class="text-right">${currency(selectedPurchase.totals?.balance || 0)}</td></tr>
                          </table>
                        </body>
                      </html>
                    `;
                    const pdfBlob = new Blob([pdfHtml], { type: 'text/html' });
                    const pdfFile = new File([pdfBlob], `Purchase_${selectedPurchase.invoiceNumber || selectedPurchase._id}.html`, { type: 'text/html' });
                    
                    // Try Web Share API with files (works on mobile browsers - auto-attaches files)
                    if (navigator.share && navigator.canShare) {
                      const shareData = {
                        title: `Purchase Bill ${selectedPurchase.invoiceNumber || 'N/A'}`,
                        text: `Purchase Bill Details - ${selectedPurchase.invoiceNumber || 'N/A'}\n\nPlease find the attached files with complete bill details.`,
                        files: [excelFile, pdfFile]
                      };
                      
                      if (navigator.canShare(shareData)) {
                        try {
                          await navigator.share(shareData);
                          // On mobile, files are automatically attached via Web Share API
                          return;
                        } catch (err) {
                          if (err.name !== 'AbortError') {
                            console.error('Error sharing file:', err);
                            // Fall through to desktop fallback
                          } else {
                            return; // User cancelled
                          }
                        }
                      }
                    }
                    
                    // Desktop fallback: Download files and open WhatsApp Web
                    // Note: Desktop WhatsApp Web doesn't support auto-attach, so files are downloaded
                    // User needs to manually attach them in WhatsApp Web
                    const excelUrl = URL.createObjectURL(excelBlob);
                    const excelLink = document.createElement('a');
                    excelLink.href = excelUrl;
                    excelLink.download = `Purchase_${selectedPurchase.invoiceNumber || selectedPurchase._id}.xlsx`;
                    document.body.appendChild(excelLink);
                    excelLink.click();
                    document.body.removeChild(excelLink);
                    
                    const pdfUrl = URL.createObjectURL(pdfBlob);
                    const pdfLink = document.createElement('a');
                    pdfLink.href = pdfUrl;
                    pdfLink.download = `Purchase_${selectedPurchase.invoiceNumber || selectedPurchase._id}.html`;
                    document.body.appendChild(pdfLink);
                    pdfLink.click();
                    document.body.removeChild(pdfLink);
                    
                    URL.revokeObjectURL(excelUrl);
                    URL.revokeObjectURL(pdfUrl);
                    
                    // Open WhatsApp Web
                    const message = encodeURIComponent(`Purchase Bill Details - ${selectedPurchase.invoiceNumber || 'N/A'}\n\nPlease find the attached Excel and PDF files with complete bill details.\n\nFiles have been downloaded to your device. Please attach them manually in WhatsApp Web.`);
                    const whatsappUrl = `https://wa.me/?text=${message}`;
                    
                    setTimeout(() => {
                      window.open(whatsappUrl, '_blank');
                    }, 500);
                    
                    alert('Files downloaded! Opening WhatsApp Web...\n\nOn Desktop: Please manually attach the downloaded files.\nOn Mobile: Files should auto-attach via Web Share API.');
                  } catch (err) {
                    console.error('Error generating files:', err);
                    alert('Error generating files. Please try again.');
                  }
                }}
                style={{
                  background: 'linear-gradient(90deg, #25D366, #128C7E)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => e.target.style.opacity = '0.9'}
                onMouseLeave={(e) => e.target.style.opacity = '1'}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" style={{ marginRight: '0.25rem' }}>
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
                </svg>
                WhatsApp
              </button>
            </div>

            {/* Company Header - KAM A.R.MARINE FOOD */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              padding: '2rem',
              marginBottom: '2rem',
              borderRadius: '12px',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.3)',
              textAlign: 'center'
            }}>
              <BillBrandHeader style={{ marginBottom: '1rem' }} />
              <div style={{ fontSize: '2rem', fontWeight: '800', color: '#e2e8f0', marginBottom: '0.25rem' }}>A.R.MARINE FOOD</div>
              <div style={{ fontSize: '1rem', color: '#94a3b8', marginBottom: '1rem' }}>(SEA FOOD COMMISSION AGENT)</div>
              <div style={{ fontSize: '0.9rem', color: '#cbd5e1', lineHeight: '1.6' }}>
                <div>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</div>
                <div>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</div>
                <div>PH: 044-28450963, 9840435757, 9444071998</div>
                <div>GST: 33AAIPM4183G1ZQ</div>
              </div>
            </div>

            {/* Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                Purchase Bill
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Invoice #{selectedPurchase.invoiceNumber || 'N/A'} • {new Date(selectedPurchase.purchaseDate || selectedPurchase.createdAt).toLocaleDateString('en-IN')}
              </p>
            </div>

            {/* Supplier Information - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', border: '1px solid rgba(226, 232, 240, 0.3)', borderSpacing: 0 }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                      PURCHASE BILL DETAILS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Supplier:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedPurchase.supplier || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Invoice Number:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedPurchase.invoiceNumber || '-'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Box:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{selectedPurchase.box || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Purchase Date:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{new Date(selectedPurchase.purchaseDate || selectedPurchase.createdAt).toLocaleDateString('en-IN')}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Payment Method:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', textTransform: 'capitalize', color: '#e2e8f0' }}>{selectedPurchase.paymentMethod || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Payment Status:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', textTransform: 'uppercase', fontWeight: '600', color: '#e2e8f0' }}>
                      {selectedPurchase.paymentStatus || 'pending'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Items - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <div style={{ marginBottom: '0.75rem', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                ITEMS ({selectedPurchase.items?.length || 0})
              </div>
              <div className="table-scroll-fit">
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  border: '1px solid rgba(226, 232, 240, 0.3)',
                  borderSpacing: 0
                }}>
                  <thead>
                    <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'left', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>#</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'left', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Description</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Quantity</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Unit Price</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontWeight: '700', background: 'rgba(15, 23, 42, 0.9)', color: '#e2e8f0' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPurchase.items?.map((item, idx) => {
                      const lineTotal = (item.qty || 0) * (item.price || 0);
                      return (
                        <tr key={idx} style={{ background: idx % 2 === 0 ? 'rgba(30, 41, 59, 0.6)' : 'rgba(30, 41, 59, 0.8)' }}>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1' }}>
                            {idx + 1}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>
                            {item.description || '-'}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', color: '#e2e8f0' }}>
                            {item.qty || 0}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', color: '#e2e8f0' }}>
                            {currency(item.price || 0)}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', background: 'rgba(34, 211, 238, 0.2)', color: '#22d3ee' }}>
                            {currency(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Financial Summary - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <div style={{ marginBottom: '0.75rem', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                FINANCIAL SUMMARY
              </div>
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.95rem',
                border: '1px solid rgba(226, 232, 240, 0.3)',
                borderSpacing: 0
              }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '50%', color: '#cbd5e1' }}>Subtotal:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                      {currency(selectedPurchase.totals?.subtotal || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Expense:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fca5a5' }}>
                      {currency(selectedPurchase.totals?.expense || 0)}
                    </td>
                  </tr>
                  <tr style={{ background: 'rgba(34, 211, 238, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Total:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>
                      {currency(selectedPurchase.totals?.total || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Paid:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#86efac' }}>
                      {currency(selectedPurchase.totals?.paid || 0)}
                    </td>
                  </tr>
                  <tr style={{ background: (selectedPurchase.totals?.balance || 0) > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Balance:</td>
                    <td style={{ 
                      padding: '0.75rem', 
                      border: '1px solid rgba(226, 232, 240, 0.3)', 
                      textAlign: 'right', 
                      fontFamily: 'monospace', 
                      fontWeight: '700', 
                      fontSize: '1.1rem',
                      color: (selectedPurchase.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac'
                    }}>
                      {currency(selectedPurchase.totals?.balance || 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Notes - Excel Style */}
            {selectedPurchase.notes && (
              <div style={{
                background: 'rgba(30, 41, 59, 0.8)',
                border: '2px solid rgba(226, 232, 240, 0.3)',
                borderRadius: '4px',
                padding: '1rem',
                marginBottom: '1.5rem',
                fontFamily: 'Arial, sans-serif'
              }}>
                <div style={{ marginBottom: '0.75rem', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                  NOTES
                </div>
                <div style={{
                  padding: '0.75rem',
                  border: '1px solid rgba(226, 232, 240, 0.3)',
                  background: 'rgba(15, 23, 42, 0.6)',
                  whiteSpace: 'pre-wrap',
                  lineHeight: '1.6',
                  minHeight: '60px',
                  color: '#e2e8f0'
                }}>
                  {selectedPurchase.notes}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* New Purchase Modal */}
      {showPurchaseModal && (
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
            resetPurchaseForm();
            setShowPurchaseModal(false);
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
                resetPurchaseForm();
                setShowPurchaseModal(false);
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

            {/* Company Header - KAM A.R.MARINE FOOD */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              padding: '2rem',
              marginBottom: '2rem',
              borderRadius: '12px',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.3)',
              textAlign: 'center'
            }}>
              <BillBrandHeader style={{ marginBottom: '1rem' }} />
              <div style={{ fontSize: '2rem', fontWeight: '800', color: '#e2e8f0', marginBottom: '0.25rem' }}>A.R.MARINE FOOD</div>
              <div style={{ fontSize: '1rem', color: '#94a3b8', marginBottom: '1rem' }}>(SEA FOOD COMMISSION AGENT)</div>
              <div style={{ fontSize: '0.9rem', color: '#cbd5e1', lineHeight: '1.6' }}>
                <div>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</div>
                <div>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</div>
                <div>PH: 044-28450963, 9840435757, 9444071998</div>
                <div>GST: 33AAIPM4183G1ZQ</div>
              </div>
            </div>

            {/* Modal Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                {editingPurchaseId ? 'Edit Purchase' : 'Create New Purchase'}
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                {editingPurchaseId ? 'Update the purchase details below' : 'Fill in the details below to create a new purchase'}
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

            <form onSubmit={handlePurchaseSubmit}>
              {/* Purchase Header Fields */}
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
                  Purchase Details
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem', marginBottom: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      FROM (Supplier) *
                    </label>
                    <select 
                      value={supplier} 
                      onChange={(e) => setSupplier(e.target.value)} 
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
                      <option value="">Select supplier...</option>
                      {suppliers.map((s) => (
                        <option key={s._id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    {selectedSupplier && (
                      <ul style={{
                        margin: '0.75rem 0 0',
                        padding: '0.75rem 1rem',
                        listStyle: 'none',
                        borderRadius: '10px',
                        background: 'rgba(250, 204, 21, 0.1)',
                        border: '1px solid rgba(250, 204, 21, 0.2)',
                        fontSize: '0.85rem',
                        color: '#cbd5e1'
                      }}>
                        <li style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                          <span>Opening balance:</span>
                          <strong style={{ color: '#fde047', fontFamily: 'monospace' }}>
                            {currency(Number(selectedSupplier.previousBalance) || 0)}
                          </strong>
                        </li>
                        <li style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>Total owed (before this bill):</span>
                          <strong style={{ color: '#fca5a5', fontFamily: 'monospace' }}>
                            {currency(Number(selectedSupplier.balance) || Number(selectedSupplier.previousBalance) || 0)}
                          </strong>
                        </li>
                      </ul>
                    )}
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      DATE *
                    </label>
                    <input 
                      type="date" 
                      value={purchaseDate} 
                      onChange={(e) => setPurchaseDate(e.target.value)}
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
                      Invoice # <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: '400' }}>(Auto if empty)</span>
                    </label>
                    <input 
                      type="text" 
                      value={invoiceNumber} 
                      onChange={(e) => setInvoiceNumber(e.target.value.toUpperCase())}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        textTransform: 'uppercase'
                      }}
                      placeholder="Leave empty for auto"
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Box
                    </label>
                    <input 
                      type="text" 
                      value={box} 
                      onChange={(e) => setBox(e.target.value.toUpperCase())}
                      style={{
                        width: '100%',
                        padding: '0.75rem 1rem',
                        borderRadius: '10px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.95rem',
                        textTransform: 'uppercase'
                      }}
                      placeholder="Box"
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Payment Method *
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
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
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="bank">Bank Transfer</option>
                      <option value="online">Online</option>
                      <option value="credit">Credit</option>
                    </select>
                  </div>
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
                      <option value="pending">Pending</option>
                      <option value="partial">Partial</option>
                      <option value="paid">Paid</option>
                    </select>
                  </div>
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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 style={{ 
                    margin: 0, 
                    fontSize: '1.25rem', 
                    fontWeight: '700', 
                    color: '#f8fafc'
                  }}>
                    Purchase Items
                  </h3>
                  <button 
                    type="button" 
                    className="btn secondary" 
                    onClick={addItem}
                    style={{ 
                      padding: '0.5rem 1rem', 
                      fontSize: '0.9rem'
                    }}
                  >
                    + Add Item
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {items.map((item, idx) => (
                    <div 
                      key={idx} 
                      style={{ 
                        background: 'rgba(255, 255, 255, 0.04)',
                        border: '1px solid rgba(226, 232, 240, 0.15)',
                        borderRadius: '12px',
                        padding: '1rem'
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
                            {products.map((p) => (
                              <option key={p._id} value={p._id}>
                                {p.name} - {currency(p.price)}
                              </option>
                            ))}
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
                              textTransform: 'uppercase',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '0.75rem' }}>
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
                              placeholder="Optional"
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
                      <option value="pending">Pending</option>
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
                        <div>Grand Total: {currency(purchaseTotals.grandTotal)}</div>
                        <div style={{ color: '#fde047', fontWeight: '600' }}>
                          Remaining: {currency(Math.max(purchaseTotals.grandTotal - (Number(paidAmount) || 0), 0))}
                        </div>
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.9rem' }}>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Subtotal:</div>
                      <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(purchaseTotals.subtotal)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Expense:</div>
                      <div style={{ color: '#fca5a5', fontWeight: '600' }}>{currency(purchaseTotals.expense)}</div>
                    </div>
                    {Math.abs(purchaseTotals.roundOff || 0) >= 0.005 && (
                      <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                        <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Round off:</div>
                        <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(purchaseTotals.roundOff)}</div>
                      </div>
                    )}
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Bill total (today):</div>
                      <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(purchaseTotals.billAmount)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(251, 191, 36, 0.15)', borderRadius: '8px' }}>
                      <div style={{ color: '#fde047', marginBottom: '0.25rem' }}>Previous Balance:</div>
                      <div style={{ color: '#fde047', fontWeight: '600' }}>{currency(purchaseTotals.previousBalance)}</div>
                    </div>
                    <div style={{ padding: '1rem', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', borderRadius: '8px', gridColumn: '1 / -1' }}>
                      <div style={{ color: '#ffffff', marginBottom: '0.25rem', fontWeight: '600' }}>Grand Total:</div>
                      <div style={{ color: '#ffffff', fontWeight: '800', fontSize: '1.2rem' }}>{currency(purchaseTotals.grandTotal)}</div>
                    </div>
                    <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                      <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Paid:</div>
                      <div style={{ color: '#86efac', fontWeight: '600' }}>{currency(purchaseTotals.paid)}</div>
                    </div>
                    <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.15)', borderRadius: '8px' }}>
                      <div style={{ color: '#fca5a5', marginBottom: '0.25rem', fontWeight: '600' }}>Total Balance:</div>
                      <div style={{ color: '#fca5a5', fontWeight: '800', fontSize: '1.1rem' }}>{currency(purchaseTotals.totalBalance)}</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Notes */}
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
                  Notes
                </h3>
                <textarea
                  rows="3"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
                    color: '#e2e8f0',
                    fontSize: '0.95rem',
                    resize: 'vertical',
                    fontFamily: 'inherit'
                  }}
                  placeholder="Additional notes..."
                />
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                <button 
                  type="button" 
                  className="btn secondary" 
                  onClick={() => {
                    resetPurchaseForm();
                    setShowPurchaseModal(false);
                  }}
                  style={{ padding: '0.875rem 2rem', fontSize: '1rem' }}
                >
                  Cancel
                </button>
                <button 
                  type="button"
                  className="btn secondary" 
                  onClick={(e) => handlePurchaseSubmit(e, true)}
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
                  {formLoading ? 'Saving...' : ' Draft'}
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
                  {formLoading ? 'Creating...' : 'Create Purchase'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
