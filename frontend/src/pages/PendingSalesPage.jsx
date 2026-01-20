import { useEffect, useState, useMemo } from 'react';
import { api } from '../api/client.js';
import { useNavigate } from 'react-router-dom';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function PendingSalesPage() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  
  // Edit form state
  const [editCustomers, setEditCustomers] = useState([]);
  const [editProducts, setEditProducts] = useState([]);
  const [editStocks, setEditStocks] = useState([]);
  const [editCustomerId, setEditCustomerId] = useState('');
  const [editSelectedCustomer, setEditSelectedCustomer] = useState(null);
  const [editInvoiceDate, setEditInvoiceDate] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editBillNumber, setEditBillNumber] = useState('');
  const [editExpense, setEditExpense] = useState('');
  const [editPaymentStatus, setEditPaymentStatus] = useState('sent');
  const [editPaidAmount, setEditPaidAmount] = useState('');
  const [editItems, setEditItems] = useState([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
  const [editFormLoading, setEditFormLoading] = useState(false);
  const [editFormError, setEditFormError] = useState('');

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };


  const loadInvoices = async () => {
    try {
      setLoading(true);
      const res = await api.get('/invoices');
      // Filter for pending invoices (those with balance > 0 or non-finalized drafts)
      // Exclude finalized bills - they should appear in main sales page
      const allInvoices = res.data || [];
      const pendingInvoices = allInvoices.filter(inv => 
        !inv.isFinalized && ((inv.status === 'draft') || (inv.status !== 'draft' && (inv.totals?.balance || 0) > 0))
      );
      // Sort by recently updated (updatedAt or createdAt), then by bill number
      pendingInvoices.sort((a, b) => {
        const dateA = new Date(a.updatedAt || a.createdAt || 0);
        const dateB = new Date(b.updatedAt || b.createdAt || 0);
        if (dateB.getTime() !== dateA.getTime()) {
          return dateB.getTime() - dateA.getTime(); // Newest first
        }
        // If dates are same, sort by bill number (numeric)
        const billNumA = parseInt(a.billNumber || '0', 10);
        const billNumB = parseInt(b.billNumber || '0', 10);
        return billNumB - billNumA; // Higher bill number first
      });
      setInvoices(pendingInvoices);
    } catch (err) {
      if (err.response?.status === 401) return;
      console.error('Error loading invoices:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, []);

  // Load form data when edit modal opens
  useEffect(() => {
    if (showEditModal) {
      const loadFormData = async () => {
        try {
          const [customersRes, productsRes, stocksRes] = await Promise.all([
            api.get('/customers'),
            api.get('/products'),
            api.get('/stocks')
          ]);
          setEditCustomers(customersRes.data);
          setEditProducts(productsRes.data);
          setEditStocks(stocksRes.data || []);
        } catch (err) {
          if (err.response?.status === 401) return;
          console.error('Error loading form data:', err);
        }
      };
      loadFormData();
    }
  }, [showEditModal]);

  // Populate edit form when editingInvoice is set
  useEffect(() => {
    if (editingInvoice) {
      setEditCustomerId(editingInvoice.customerId?._id || editingInvoice.customerId || '');
      setEditInvoiceDate(editingInvoice.issuedAt ? new Date(editingInvoice.issuedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
      setEditDueDate(editingInvoice.dueAt ? new Date(editingInvoice.dueAt).toISOString().split('T')[0] : '');
      setEditBillNumber(editingInvoice.billNumber || '');
      setEditExpense(String(editingInvoice.expense || editingInvoice.totals?.expense || 0));
      setEditPaymentStatus(editingInvoice.status || 'sent');
      setEditPaidAmount(String(editingInvoice.totals?.paid || 0));
      
      // Set items
      if (editingInvoice.items && editingInvoice.items.length > 0) {
        setEditItems(editingInvoice.items.map(item => ({
          productId: item.productId?._id || item.productId || '',
          description: item.description || '',
          qty: String(item.qty || 0),
          price: String(item.price || 0),
          lineTotal: String((item.qty || 0) * (item.price || 0)),
          stockId: item.stockId || '',
          purchaseId: item.purchaseId || ''
        })));
      } else {
        setEditItems([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
      }
    }
  }, [editingInvoice]);

  // Load customer details when customer is selected in edit form
  useEffect(() => {
    if (editCustomerId) {
      const customer = editCustomers.find(c => c._id === editCustomerId);
      setEditSelectedCustomer(customer);
    } else {
      setEditSelectedCustomer(null);
    }
  }, [editCustomerId, editCustomers]);

  // Edit form functions
  const getEditLineTotal = (item) => {
    if (item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null) {
      return Number(item.lineTotal) || 0;
    }
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const editTotals = useMemo(() => {
    const subtotal = editItems.reduce((sum, i) => {
      const lineTotal = getEditLineTotal(i);
      return sum + lineTotal;
    }, 0);
    const total = subtotal;
    const expenseAmount = Number(editExpense) || 0;
    const balance = Math.max(total - expenseAmount, 0);
    const previousBalance = editSelectedCustomer?.previousBalance ?? 0;
    const grandTotal = balance + previousBalance;
    let paid = 0;
    if (editPaymentStatus === 'paid') {
      paid = grandTotal;
    } else if (editPaymentStatus === 'partial') {
      paid = Number(editPaidAmount) || 0;
    }
    const totalBalance = grandTotal - paid;
    return { subtotal, total, expense: expenseAmount, balance, previousBalance, grandTotal, paid, totalBalance };
  }, [editItems, editExpense, editSelectedCustomer, editPaymentStatus, editPaidAmount]);

  const setEditItem = (idx, patch) => {
    setEditItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const addEditItem = () => setEditItems((prev) => [...prev, { productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
  
  const removeEditItem = (idx) => {
    if (editItems.length > 1) {
      setEditItems((prev) => prev.filter((_, pidx) => pidx !== idx));
    }
  };

  const fillEditProduct = (idx, value) => {
    if (value.startsWith('stock_')) {
      const stockId = value.replace('stock_', '');
      const stock = editStocks.find((s) => s._id === stockId);
      if (stock && stock.productId) {
        const product = typeof stock.productId === 'object' ? stock.productId : editProducts.find(p => p._id === stock.productId);
        const qty = Number(editItems[idx]?.qty) || 0;
        const price = product?.price || 0;
        const lineTotal = qty * price;
        setEditItem(idx, {
          productId: typeof stock.productId === 'object' ? stock.productId._id : stock.productId,
          stockId: stock._id,
          description: product?.name || stock.productId?.name || '',
          price: price || '',
          lineTotal: String(lineTotal)
        });
      } else {
        setEditItem(idx, { productId: '', stockId: '', description: '', price: '', lineTotal: '' });
      }
    } else {
      const product = editProducts.find((p) => p._id === value);
      if (product) {
        const qty = Number(editItems[idx]?.qty) || 0;
        const price = product.price || 0;
        const lineTotal = qty * price;
        setEditItem(idx, {
          productId: value,
          stockId: '',
          description: product.name,
          price: product.price || '',
          lineTotal: String(lineTotal)
        });
      } else {
        setEditItem(idx, { productId: '', stockId: '', description: '', price: '', lineTotal: '' });
      }
    }
  };

  const resetEditForm = () => {
    setEditCustomerId('');
    setEditSelectedCustomer(null);
    setEditInvoiceDate('');
    setEditDueDate('');
    setEditBillNumber('');
    setEditExpense('');
    setEditPaymentStatus('sent');
    setEditPaidAmount('');
    setEditItems([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
    setEditFormError('');
    setEditFormLoading(false);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editCustomerId) {
      setEditFormError('Please select a customer');
      return;
    }
    if (editItems.some((i) => !i.description || !i.qty || !i.price)) {
      setEditFormError('Please fill all item fields');
      return;
    }
    if (editPaymentStatus === 'partial' && (!editPaidAmount || Number(editPaidAmount) <= 0)) {
      setEditFormError('Please enter paid amount for partial payment');
      return;
    }
    if (editPaymentStatus === 'partial' && Number(editPaidAmount) >= editTotals.grandTotal) {
      setEditFormError('Paid amount cannot be greater than or equal to grand total. Please select "Fully Paid" instead.');
      return;
    }
    setEditFormLoading(true);
    setEditFormError('');
    try {
      await api.put(`/invoices/${editingInvoice._id}`, {
        customerId: editCustomerId,
        items: editItems.map((i) => {
          const lineTotal = getEditLineTotal(i);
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
        }),
        status: editPaymentStatus,
        issuedAt: editInvoiceDate ? new Date(editInvoiceDate) : new Date(),
        dueAt: editDueDate ? new Date(editDueDate) : null,
        billNumber: editBillNumber || '',
        expense: Number(editExpense) || 0,
        paid: editTotals.paid
      });
      
      // Reset all edit form state
      setEditFormLoading(false);
      setEditFormError('');
      setShowEditModal(false);
      setEditingInvoice(null);
      resetEditForm();
      await loadInvoices();
      alert('Invoice updated successfully!');
    } catch (err) {
      setEditFormError(err.response?.data?.message || 'Failed to update invoice');
      setEditFormLoading(false);
    }
  };

  const handleFinalize = async (invoiceId) => {
    if (!confirm('Are you sure you want to finalize this draft invoice? It will be moved to the sales page.')) {
      return;
    }
    try {
      await api.put(`/invoices/${invoiceId}/finalize`);
      await loadInvoices();
      alert('Invoice finalized successfully!');
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const formatDateNumeric = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  };

  const handlePrintPreview = () => {
    const printData = invoices.map(inv => ({
      'Customer': inv.customerId?.name || 'Unknown',
      'Bill Number': inv.billNumber || inv._id.slice(-8),
      'Issued Date': formatDateNumeric(inv.issuedAt),
      'Due Date': inv.dueAt ? formatDateNumeric(inv.dueAt) : '',
      'Total': inv.totals?.total || 0,
      'Paid': inv.totals?.paid || 0,
      'Balance': inv.totals?.balance || 0
    }));
    printPreview(printData, 'Pending Sales Bills');
  };

  const handleExport = () => {
    const excelData = invoices.map(inv => ({
      'Customer': inv.customerId?.name || 'Unknown',
      'Bill Number': inv.billNumber || inv._id.slice(-8),
      'Issued Date': formatDateNumeric(inv.issuedAt),
      'Due Date': inv.dueAt ? formatDateNumeric(inv.dueAt) : '',
      'Total': inv.totals?.total || 0,
      'Paid': inv.totals?.paid || 0,
      'Balance': inv.totals?.balance || 0
    }));
    exportToExcel(excelData, 'pending_sales', Object.keys(excelData[0] || {}));
  };

  const summary = invoices.reduce((acc, inv) => {
    acc.totalAmount += inv.totals?.total || 0;
    acc.totalPaid += inv.totals?.paid || 0;
    acc.totalBalance += inv.totals?.balance || 0;
    return acc;
  }, { totalAmount: 0, totalPaid: 0, totalBalance: 0 });

  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (inv.billNumber || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv._id.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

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
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading pending sales...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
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
              Pending Sales Bills
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Track unpaid and partially paid invoices
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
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

        {/* Summary Cards */}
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
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Pending Amount</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {currency(summary.totalAmount)}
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
              {currency(summary.totalPaid)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Outstanding Balance</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fde047' }}>
              {currency(summary.totalBalance)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Pending Bills</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {invoices.length}
            </p>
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
              placeholder="🔍 Search by customer or bill number..."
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

      {/* Pending Bills Table */}
      <div className="card" style={{
        background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(226, 232, 240, 0.1)',
        borderRadius: '16px',
        padding: '0',
        boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
        overflow: 'hidden'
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
            Pending Bills ({filteredInvoices.length})
          </h2>
        </div>
        {filteredInvoices.length === 0 ? (
          <div style={{ padding: '4rem 2rem', textAlign: 'center' }}>
            <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>✅</div>
            <p style={{ color: '#94a3b8', fontSize: '1.1rem', margin: 0 }}>
              {searchTerm 
                ? 'No pending bills match your search' 
                : 'No pending bills found. All invoices are paid!'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Bill Number</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Issued</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv, index) => {
                  return (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer'
                    }}
                    onClick={() => {
                      // Load full invoice details when clicking row
                      api.get(`/invoices/${inv._id}`)
                        .then(res => setSelectedInvoice(res.data))
                        .catch(err => {
                          console.error('Error loading invoice details:', err);
                          alert('Failed to load invoice details');
                        });
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1.25rem 1.5rem' }}>
                      <strong 
                        style={{ 
                          color: '#e2e8f0', 
                          fontSize: '0.95rem'
                        }}
                      >
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      #{inv.billNumber || inv._id.slice(-8)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {formatDateNumeric(inv.issuedAt)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right', color: '#86efac', fontSize: '0.95rem' }}>
                      {currency(inv.totals?.paid || 0)}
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
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <span style={{
                        padding: '0.3em 0.7em',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        display: 'inline-block',
                        ...(inv.status === 'draft' 
                          ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                          : inv.status === 'paid'
                          ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                          : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                        )
                      }}>
                        {inv.status || 'draft'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                        {!inv.isFinalized && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation(); // Prevent row click
                              // Navigate to edit page
                              const currentPath = window.location.pathname;
                              if (currentPath.includes('/accountant/')) {
                                navigate(`/accountant/pending-sales/${inv._id}/edit`);
                              } else {
                                navigate(`/pending-sales/${inv._id}/edit`);
                              }
                            }}
                            style={{
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(34, 211, 238, 0.15)',
                              color: '#22d3ee',
                              border: '1px solid rgba(34, 211, 238, 0.3)',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontWeight: '600'
                            }}
                          >
                            Edit
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation(); // Prevent row click
                            api.get(`/invoices/${inv._id}`)
                              .then(res => setSelectedInvoice(res.data))
                              .catch(err => {
                                console.error('Error loading invoice details:', err);
                                alert('Failed to load invoice details');
                              });
                          }}
                          style={{
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            background: 'rgba(102, 126, 234, 0.15)',
                            color: '#818cf8',
                            border: '1px solid rgba(102, 126, 234, 0.3)',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontWeight: '600'
                          }}
                        >
                          Details
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Invoice Details Modal */}
      {selectedInvoice && (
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
          onClick={() => setSelectedInvoice(null)}
        >
          <div 
            style={{
              background: '#1e293b',
              backgroundColor: '#1e293b',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              borderRadius: '16px',
              padding: '2.5rem',
              maxWidth: '1000px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative',
              color: '#e2e8f0'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => setSelectedInvoice(null)}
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
                fontSize: '1.2rem'
              }}
            >
              ×
            </button>

            {/* Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                color: '#e2e8f0',
                marginBottom: '0.5rem'
              }}>
                Sales Bill
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Bill #{selectedInvoice.billNumber || selectedInvoice._id.slice(-8)} • {formatDateNumeric(selectedInvoice.issuedAt)}
              </p>
            </div>

            {/* Company Header - KAM */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              padding: '2rem',
              marginBottom: '2rem',
              borderRadius: '12px',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.3)',
              textAlign: 'center'
            }}>
              <div style={{ fontSize: '4rem', fontWeight: '900', color: '#2563eb', marginBottom: '0.5rem' }}>KAM</div>
            </div>

            {/* Bill Information - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                      BILL DETAILS
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Bill Number:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedInvoice.billNumber || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Customer:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedInvoice.customerId?.name || '-'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Date:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{formatDateNumeric(selectedInvoice.issuedAt)}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Status:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: selectedInvoice.status === 'paid' ? '#86efac' : selectedInvoice.status === 'draft' ? '#fde047' : '#fca5a5', textTransform: 'uppercase', fontWeight: '600' }}>
                      {selectedInvoice.status || 'DRAFT'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Customer Information - Excel Style Table */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.8)',
              border: '2px solid rgba(226, 232, 240, 0.3)',
              borderRadius: '4px',
              padding: '1rem',
              marginBottom: '1.5rem',
              fontFamily: 'Arial, sans-serif'
            }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.8)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <th colSpan="4" style={{ padding: '0.75rem', textAlign: 'center', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1rem', color: '#e2e8f0' }}>
                      CUSTOMER INFORMATION
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Name:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedInvoice.customerId?.name || 'Unknown Customer'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '25%', color: '#cbd5e1' }}>Email:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', width: '25%', color: '#e2e8f0' }}>{selectedInvoice.customerId?.contacts?.email || '-'}</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Phone:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#e2e8f0' }}>{selectedInvoice.customerId?.contacts?.phone || '-'}</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                    <td style={{ padding: '0.5rem', border: '1px solid rgba(226, 232, 240, 0.3)', color: '#fde047', fontWeight: '600' }}>
                      {currency(selectedInvoice.customerId?.previousBalance || 0)}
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
                ITEMS ({selectedInvoice.items?.length || 0})
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  border: '1px solid rgba(226, 232, 240, 0.3)'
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
                    {selectedInvoice.items && selectedInvoice.items.length > 0 ? (
                      selectedInvoice.items.map((item, idx) => (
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
                            {currency((item.qty || 0) * (item.price || 0))}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                          No items found
                        </td>
                      </tr>
                    )}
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
                border: '1px solid rgba(226, 232, 240, 0.3)'
              }}>
                <tbody>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', width: '50%', color: '#cbd5e1' }}>Subtotal:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                      {currency(selectedInvoice.totals?.subtotal || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Expense:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fca5a5' }}>
                      {currency(selectedInvoice.totals?.expense || selectedInvoice.expense || 0)}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Previous Balance:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#fde047' }}>
                      {currency(selectedInvoice.customerId?.previousBalance || 0)}
                    </td>
                  </tr>
                  <tr style={{ background: 'rgba(34, 211, 238, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)', borderBottom: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Total:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>
                      {currency((selectedInvoice.totals?.total || 0) + (selectedInvoice.customerId?.previousBalance || 0))}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '600', background: 'rgba(15, 23, 42, 0.6)', color: '#cbd5e1' }}>Paid:</td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#86efac' }}>
                      {currency(selectedInvoice.totals?.paid || 0)}
                    </td>
                  </tr>
                  <tr style={{ background: (selectedInvoice.totals?.balance || 0) > 0 ? 'rgba(239, 68, 68, 0.2)' : 'rgba(34, 197, 94, 0.2)', borderTop: '2px solid rgba(226, 232, 240, 0.3)' }}>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.3)', fontWeight: '700', fontSize: '1.1rem', color: '#e2e8f0' }}>Balance:</td>
                    <td style={{ 
                      padding: '0.75rem', 
                      border: '1px solid rgba(226, 232, 240, 0.3)', 
                      textAlign: 'right', 
                      fontFamily: 'monospace', 
                      fontWeight: '700', 
                      fontSize: '1.1rem',
                      color: (selectedInvoice.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac'
                    }}>
                      {currency(selectedInvoice.totals?.balance || 0)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Action Buttons */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              justifyContent: 'flex-end',
              marginTop: '1.5rem',
              paddingTop: '1.5rem',
              borderTop: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              {!selectedInvoice.isFinalized && (
                <>
                  <button
                    onClick={async () => {
                      try {
                        await api.put(`/invoices/${selectedInvoice._id}`, {
                          ...selectedInvoice,
                          status: 'draft',
                          isFinalized: false,
                          finalizedAt: null
                        });
                        alert('Invoice converted to draft successfully!');
                        setSelectedInvoice(null);
                        await loadInvoices();
                      } catch (err) {
                        alert('Error: ' + (err.response?.data?.message || err.message));
                      }
                    }}
                    style={{
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.9rem',
                      background: 'rgba(251, 191, 36, 0.15)',
                      color: '#fde047',
                      border: '1px solid rgba(251, 191, 36, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    📝 Convert to Draft
                  </button>
                  <button
                    onClick={async () => {
                      if (!confirm('Are you sure you want to finalize this invoice? It will be moved to the sales page.')) {
                        return;
                      }
                      try {
                        await handleFinalize(selectedInvoice._id);
                        setSelectedInvoice(null);
                      } catch (err) {
                        alert('Error: ' + (err.response?.data?.message || err.message));
                      }
                    }}
                    style={{
                      padding: '0.75rem 1.5rem',
                      fontSize: '0.9rem',
                      background: 'rgba(34, 197, 94, 0.15)',
                      color: '#86efac',
                      border: '1px solid rgba(34, 197, 94, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: '600'
                    }}
                  >
                    ✅ Finalize Bill
                  </button>
                </>
              )}
              {selectedInvoice.isFinalized && (
                <div style={{
                  padding: '0.75rem 1.5rem',
                  fontSize: '0.9rem',
                  background: 'rgba(34, 197, 94, 0.15)',
                  color: '#86efac',
                  border: '1px solid rgba(34, 197, 94, 0.3)',
                  borderRadius: '8px',
                  fontWeight: '600'
                }}>
                  ✓ Bill Finalized
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Invoice Modal */}
      {showEditModal && editingInvoice && (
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
            zIndex: 1001,
            padding: '1rem',
            backdropFilter: 'blur(4px)',
            overflowY: 'auto'
          }}
          onClick={() => {
            setShowEditModal(false);
            setEditingInvoice(null);
            resetEditForm();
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
                setShowEditModal(false);
                setEditingInvoice(null);
                resetEditForm();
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
                Edit Invoice
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Bill #{editingInvoice.billNumber || editingInvoice._id.slice(-8)}
              </p>
            </div>

            {editFormError && (
              <div style={{ 
                background: 'rgba(239, 68, 68, 0.15)', 
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '1rem',
                marginBottom: '1.5rem'
              }}>
                <p style={{ color: '#fca5a5', margin: 0, fontWeight: '500' }}>{editFormError}</p>
              </div>
            )}

            <form onSubmit={handleEditSubmit}>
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
                      value={editCustomerId} 
                      onChange={(e) => setEditCustomerId(e.target.value)} 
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
                      {editCustomers.map((c) => (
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
                      value={editInvoiceDate} 
                      onChange={(e) => setEditInvoiceDate(e.target.value)}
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
                      Invoice #
                    </label>
                    <input 
                      type="text" 
                      value={editBillNumber} 
                      onChange={(e) => setEditBillNumber(e.target.value.toUpperCase())}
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
                      placeholder="Bill Number"
                    />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Payment Status *
                    </label>
                    <select 
                      value={editPaymentStatus} 
                      onChange={(e) => {
                        const newStatus = e.target.value;
                        setEditPaymentStatus(newStatus);
                        if (newStatus !== 'partial') {
                          setEditPaidAmount('');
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
                      <option value="partial">Partial</option>
                      <option value="paid">Paid</option>
                    </select>
                  </div>
                  {editPaymentStatus === 'partial' && (
                    <div>
                      <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                        Paid Amount *
                      </label>
                      <input 
                        type="text"
                        inputMode="decimal"
                        value={editPaidAmount} 
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '' || /^\d*\.?\d*$/.test(value)) {
                            setEditPaidAmount(value);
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
                          fontSize: '0.95rem'
                        }}
                      />
                    </div>
                  )}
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
                    Items
                  </h3>
                  <button
                    type="button"
                    onClick={addEditItem}
                    style={{
                      padding: '0.5rem 1rem',
                      background: 'rgba(34, 211, 238, 0.15)',
                      color: '#22d3ee',
                      border: '1px solid rgba(34, 211, 238, 0.3)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontSize: '0.9rem',
                      fontWeight: '600'
                    }}
                  >
                    + Add Item
                  </button>
                </div>
                {editItems.map((item, idx) => (
                  <div key={idx} style={{
                    background: 'rgba(255, 255, 255, 0.04)',
                    border: '1px solid rgba(226, 232, 240, 0.15)',
                    borderRadius: '12px',
                    padding: '1rem',
                    marginBottom: '1rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                      <strong style={{ color: '#e2e8f0' }}>Item #{idx + 1}</strong>
                      {editItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeEditItem(idx)}
                          style={{
                            padding: '0.25rem 0.75rem',
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#fca5a5',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.85rem'
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem' }}>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Product
                        </label>
                        <select
                          value={item.productId}
                          onChange={(e) => fillEditProduct(idx, e.target.value)}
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
                          <option value="">Select or enter manually...</option>
                          {editProducts.map((p) => (
                            <option key={p._id} value={p._id}>
                              {p.name} - {formatCurrency(p.price)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Description *
                        </label>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) => setEditItem(idx, { description: e.target.value.toUpperCase() })}
                          style={{ textTransform: 'uppercase', width: '100%', padding: '0.75rem 1rem', borderRadius: '10px', background: 'rgba(255, 255, 255, 0.06)', border: '1px solid rgba(226, 232, 240, 0.12)', color: '#e2e8f0', fontSize: '0.95rem' }}
                          required
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Qty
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
                              setEditItem(idx, {
                                qty: value,
                                lineTotal: String(qty * price)
                              });
                            }
                          }}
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
                        <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.85rem', fontWeight: '600', color: '#cbd5e1' }}>
                          Price *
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
                              setEditItem(idx, {
                                price: value,
                                lineTotal: String(qty * price)
                              });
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
                            fontSize: '0.95rem'
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Expense and Notes */}
              <div style={{
                background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '16px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div>
                    <label style={{ display: 'block', marginBottom: '0.5rem', fontSize: '0.9rem', fontWeight: '600', color: '#cbd5e1' }}>
                      Expense
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={editExpense}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === '' || /^\d*\.?\d*$/.test(value)) {
                          setEditExpense(value);
                        }
                      }}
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
                      Notes
                    </label>
                    <input
                      type="text"
                      value=""
                      readOnly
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
              </div>

              {/* Submit Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowEditModal(false);
                    setEditingInvoice(null);
                    resetEditForm();
                  }}
                  style={{
                    padding: '0.75rem 1.5rem',
                    background: 'rgba(148, 163, 184, 0.15)',
                    color: '#cbd5e1',
                    border: '1px solid rgba(148, 163, 184, 0.3)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '0.9rem',
                    fontWeight: '600'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editFormLoading}
                  style={{
                    padding: '0.75rem 1.5rem',
                    background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    cursor: editFormLoading ? 'not-allowed' : 'pointer',
                    fontSize: '0.9rem',
                    fontWeight: '600',
                    opacity: editFormLoading ? 0.6 : 1
                  }}
                >
                  {editFormLoading ? 'Updating...' : 'Update Invoice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}




