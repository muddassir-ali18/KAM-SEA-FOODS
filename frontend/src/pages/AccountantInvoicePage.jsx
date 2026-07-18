import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';

export default function AccountantInvoicePage() {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [stocks, setStocks] = useState([]);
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
  const [box, setBox] = useState('');
  const [expense, setExpense] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('sent');
  const [paidAmount, setPaidAmount] = useState('');
  const [items, setItems] = useState([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [invoices, setInvoices] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const resetForm = () => {
    setEditingId(null);
    setCustomerId('');
    setBillNumber('');
    setBox('');
    setExpense('');
    setPaymentStatus('sent');
    setPaidAmount('');
    setItems([{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    const newDueDate = new Date();
    newDueDate.setDate(newDueDate.getDate() + 30);
    setDueDate(newDueDate.toISOString().split('T')[0]);
    setError('');
    setSuccess('');
  };

  const loadInvoices = async () => {
    try {
      setListLoading(true);
      const res = await api.get('/invoices');
      const salesEntries = (res.data || []).filter((inv) => inv.customerId);
      setInvoices(salesEntries);
    } catch (err) {
      if (err.response?.status === 401) return;
      console.error('Error loading sales entries:', err);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    loadInvoices();
  }, []);

  useEffect(() => {
    const loadData = async () => {
      try {
        setPageLoading(true);
        setError('');
        const [customersRes, productsRes, stocksRes] = await Promise.all([
          api.get('/customers'),
          api.get('/products'),
          api.get('/stocks')
        ]);
        setCustomers(customersRes.data);
        setProducts(productsRes.data);
        setStocks(stocksRes.data || []);
      } catch (err) {
        if (err.response?.status === 401) {
          return;
        }
        setError(err.response?.data?.message || 'Failed to load data');
        console.error('Error loading invoice form data:', err);
      } finally {
        setPageLoading(false);
      }
    };
    loadData();
  }, []);

  // Load customer details when customer is selected
  useEffect(() => {
    if (customerId) {
      const customer = customers.find(c => c._id === customerId);
      setSelectedCustomer(customer);
    } else {
      setSelectedCustomer(null);
    }
  }, [customerId, customers]);

  const getLineTotal = (item) => {
    // If lineTotal is manually set, use it; otherwise calculate from qty * price
    if (item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null) {
      return Number(item.lineTotal) || 0;
    }
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => {
      // Use line total if set, otherwise calculate from qty * price
      const lineTotal = getLineTotal(i);
      return sum + lineTotal;
    }, 0);
    const total = subtotal; // Total before expenses
    const expenseAmount = Number(expense) || 0;
    const balance = Math.max(total - expenseAmount, 0); // Balance after expenses
    const previousBalance = selectedCustomer?.previousBalance ?? 0;
    const grandTotal = balance + previousBalance; // Total including previous balance
    // Calculate paid amount based on payment status
    let paid = 0;
    if (paymentStatus === 'paid') {
      paid = grandTotal;
    } else if (paymentStatus === 'partial') {
      paid = Number(paidAmount) || 0;
    }
    const totalBalance = grandTotal - paid; // Final balance
    
    return { subtotal, total, expense: expenseAmount, balance, previousBalance, grandTotal, paid, totalBalance };
  }, [items, expense, selectedCustomer, paymentStatus, paidAmount]);

  const setItem = (idx, patch) => {
    setItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const addItem = () => setItems((prev) => [...prev, { productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]);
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
        setItem(idx, {
          productId: typeof stock.productId === 'object' ? stock.productId._id : stock.productId,
          stockId: stock._id,
          description: product?.name || stock.productId?.name || '',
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
        setItem(idx, {
          productId: value,
          stockId: '', // Clear stockId for regular products
          description: product.name,
          price: product.price || '',
          lineTotal: String(lineTotal)
        });
      } else {
        setItem(idx, { productId: '', stockId: '', description: '', price: '', lineTotal: '' });
      }
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!customerId) {
      setError('Please select a customer');
      return;
    }
    if (items.some((i) => !i.description || !i.price)) {
      setError('Please fill description and price for all items');
      return;
    }
    if (paymentStatus === 'partial' && (!paidAmount || Number(paidAmount) <= 0)) {
      setError('Please enter paid amount for partial payment');
      return;
    }
    if (paymentStatus === 'partial' && Number(paidAmount) >= totals.grandTotal) {
      setError('Paid amount cannot be greater than or equal to grand total. Please select "Fully Paid" instead.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const hasMissingQty = items.some((i) => !i.qty || i.qty === '' || Number(i.qty) === 0);
      const payload = {
        customerId,
        items: items.map((i) => {
          const lineTotal = getLineTotal(i);
          const qty = Number(i.qty || 0);
          const calculatedPrice = qty > 0 ? lineTotal / qty : Number(i.price || 0);
          return {
            productId: i.productId || null,
            description: i.description,
            qty: qty || 0,
            price: calculatedPrice,
            purchaseId: i.purchaseId || null,
            stockId: i.stockId || null
          };
        }),
        status: hasMissingQty ? 'draft' : paymentStatus,
        issuedAt: invoiceDate ? new Date(invoiceDate) : new Date(),
        dueAt: dueDate ? new Date(dueDate) : null,
        billNumber: billNumber || '',
        box: box || '',
        expense: Number(expense) || 0,
        paid: hasMissingQty ? 0 : totals.paid
      };

      if (editingId) {
        await api.put(`/invoices/${editingId}`, payload);
        setSuccess('Invoice updated successfully!');
      } else {
        await api.post('/invoices', payload);
        setSuccess(hasMissingQty
          ? 'Invoice saved as draft (missing quantity). It will appear in Pending Sales.'
          : 'Invoice created successfully!');
      }

      resetForm();
      await loadInvoices();
    } catch (err) {
      setError(err.response?.data?.message || (editingId ? 'Failed to update invoice' : 'Failed to create invoice'));
      setLoading(false);
    } finally {
      setLoading(false);
    }
  };

  const startEdit = async (invoiceId) => {
    try {
      setError('');
      setSuccess('');
      const res = await api.get(`/invoices/${invoiceId}`);
      const invoice = res.data;
      if (invoice.isFinalized) {
        setError('This invoice is finalized and cannot be edited.');
        return;
      }
      setEditingId(invoiceId);
      setCustomerId(invoice.customerId?._id || invoice.customerId || '');
      setInvoiceDate(invoice.issuedAt ? new Date(invoice.issuedAt).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
      setDueDate(invoice.dueAt ? new Date(invoice.dueAt).toISOString().split('T')[0] : '');
      setBillNumber(invoice.billNumber || '');
      setBox(invoice.box || '');
      setExpense(String(invoice.expense || invoice.totals?.expense || 0));
      setPaymentStatus(invoice.status || 'sent');
      setPaidAmount(String(invoice.totals?.paid || 0));
      setItems(
        invoice.items?.length
          ? invoice.items.map((item) => ({
              productId: item.productId?._id || item.productId || '',
              description: item.description || '',
              qty: String(item.qty || 0),
              price: String(item.price || 0),
              lineTotal: String((item.qty || 0) * (item.price || 0)),
              stockId: item.stockId || '',
              purchaseId: item.purchaseId || ''
            }))
          : [{ productId: '', description: '', qty: '', price: '', lineTotal: '', stockId: '', purchaseId: '' }]
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load invoice for editing');
    }
  };

  const handleDelete = async (invoiceId) => {
    if (!window.confirm('Delete this sales entry? This cannot be undone.')) return;
    try {
      await api.delete(`/invoices/${invoiceId}`);
      if (editingId === invoiceId) resetForm();
      await loadInvoices();
      setSuccess('Invoice deleted successfully.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete invoice');
    }
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      (inv.billNumber || '').toLowerCase().includes(term) ||
      (inv.customerId?.name || '').toLowerCase().includes(term) ||
      inv._id.toLowerCase().includes(term)
    );
  });

  if (pageLoading) {
    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '2rem' }}>
        <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
          <p>Loading invoice form...</p>
        </div>
      </div>
    );
  }

  const inputStyle = {
    width: '100%',
    padding: '0.875rem 1rem',
    border: '2px solid #e2e8f0',
    borderRadius: '10px',
    background: 'rgba(255, 255, 255, 0.06)',
    color: '#e2e8f0',
    fontSize: '0.95rem',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxSizing: 'border-box',
    fontFamily: 'inherit'
  };

  const labelStyle = {
    display: 'block',
    marginBottom: '0.5rem',
    fontSize: '0.9rem',
    fontWeight: '600',
    color: '#cbd5e1',
  };

  const cardStyle = {
    background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
    border: '1px solid rgba(226, 232, 240, 0.1)',
    borderRadius: '16px',
    padding: '2rem',
    boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
    marginBottom: '2rem'
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem', maxWidth: '1400px', margin: '0 auto' }}>
      {/* Header */}
      <div>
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
          Sales Entry
        </h1>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
          {editingId ? 'Edit existing sales entry' : 'Create new invoice for sales'}
        </p>
      </div>

      {/* Messages */}
      {error && (
        <div className="card" style={{ background: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}
      {success && (
        <div className="card" style={{ background: 'rgba(34, 197, 94, 0.15)', borderColor: 'rgba(34, 197, 94, 0.3)' }}>
          <p style={{ color: '#86efac', margin: 0 }}>{success}</p>
        </div>
      )}

      <form onSubmit={submit}>
        {/* Customer & Header Info */}
        <div style={cardStyle}>
          <h2 style={{ 
            margin: '0 0 1.5rem 0',
            fontSize: '1.5rem',
            fontWeight: '700',
            color: '#f8fafc',
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            paddingBottom: '0.75rem',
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
            Customer & Invoice Details
          </h2>
          <div className="form-grid cols-4">
            <div className="form-field">
              <label style={labelStyle}>Customer *</label>
              <select 
                value={customerId} 
                onChange={(e) => setCustomerId(e.target.value)}
                required
                style={{ ...inputStyle, cursor: 'pointer' }}
              >
                <option value="">Select customer...</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label style={labelStyle}>DATE *</label>
              <input 
                type="date" 
                value={invoiceDate} 
                onChange={(e) => setInvoiceDate(e.target.value)}
                required
                style={inputStyle}
              />
            </div>
            <div className="form-field">
              <label style={labelStyle}>B.NO</label>
              <input 
                type="text" 
                value={billNumber} 
                onChange={(e) => setBillNumber(e.target.value)}
                style={inputStyle}
                placeholder="Bill Number"
              />
            </div>
            <div className="form-field">
              <label style={labelStyle}>BOX</label>
              <input 
                type="text" 
                value={box} 
                onChange={(e) => setBox(e.target.value.toUpperCase())}
                style={{ ...inputStyle, textTransform: 'uppercase' }}
                placeholder="Box"
              />
            </div>
          </div>
        </div>

        {/* Items Section */}
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', paddingBottom: '0.75rem' }}>
            <h2 style={{ 
              margin: 0, 
              fontSize: '1.5rem', 
              fontWeight: '700', 
              color: '#f8fafc',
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
              Invoice Items
            </h2>
            <button 
              type="button" 
              className="btn secondary" 
              onClick={addItem}
              style={{ 
                padding: '0.75rem 1.5rem', 
                fontSize: '0.95rem',
                transition: 'all 0.2s'
              }}
            >
              + Add Item
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
            {items.map((item, idx) => (
              <div 
                key={idx} 
                style={{ 
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(226, 232, 240, 0.15)',
                  borderRadius: '12px',
                  padding: '1.5rem',
                  position: 'relative',
                  transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                  width: '100%',
                  boxSizing: 'border-box',
                  boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <strong style={{ color: '#e2e8f0', fontSize: '1rem' }}>Item #{idx + 1}</strong>
                  {items.length > 1 && (
                    <button 
                      type="button" 
                      className="btn secondary" 
                      onClick={() => removeItem(idx)} 
                      style={{ 
                        padding: '0.5rem 1rem', 
                        fontSize: '0.875rem',
                        background: '#fee2e2',
                        color: '#dc2626',
                        border: '1px solid #fca5a5',
                        transition: 'all 0.2s'
                      }}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div>
                    <label style={labelStyle}>Product/Service</label>
                    <select 
                      value={item.stockId ? `stock_${item.stockId}` : item.productId} 
                      onChange={(e) => fillProduct(idx, e.target.value)}
                      style={{
                        ...inputStyle,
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
                      {/* Stock Products */}
                      {stocks.filter(s => s.quantity > 0 && s.productId).length > 0 && (
                        <optgroup label="Stock (Available)">
                          {stocks
                            .filter(s => s.quantity > 0 && s.productId)
                            .map((stock) => {
                              const product = typeof stock.productId === 'object' ? stock.productId : products.find(p => p._id === stock.productId);
                              return (
                                <option key={`stock_${stock._id}`} value={`stock_${stock._id}`}>
                                  {product?.name || 'Unknown'} - {currency(product?.price || 0)} (Stock: {stock.quantity} {stock.unit})
                                </option>
                              );
                            })}
                        </optgroup>
                      )}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Description *</label>
                    <input
                      placeholder="Item description"
                      value={item.description}
                      onChange={(e) => setItem(idx, { ...item, description: e.target.value.toUpperCase() })}
                      required
                      style={{ ...inputStyle, textTransform: 'uppercase' }}
                    />
                  </div>

                  <div className="form-grid cols-3">
                    <div className="form-field">
                      <label style={labelStyle}>Quantity</label>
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
                        style={inputStyle}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="form-field">
                      <label style={labelStyle}>Unit Price (₹) *</label>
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
                        style={inputStyle}
                      />
                    </div>
                    <div className="form-field">
                      <label style={labelStyle}>Line Total</label>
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
                          ...inputStyle,
                          background: 'linear-gradient(135deg, rgba(102, 126, 234, 0.2) 0%, rgba(118, 75, 162, 0.2) 100%)',
                          borderColor: 'rgba(102, 126, 234, 0.3)',
                          color: '#ffffff',
                          fontWeight: '700'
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
        <div style={cardStyle}>
          <h2 style={{ 
            margin: '0 0 1.5rem 0',
            fontSize: '1.5rem',
            fontWeight: '700',
            color: '#f8fafc',
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            paddingBottom: '0.75rem',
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
            Expense & Summary
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={labelStyle}>Expense</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={expense}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (value === '' || /^\d*\.?\d*$/.test(value)) {
                      setExpense(value);
                    }
                  }}
                  style={inputStyle}
                  placeholder="0.00"
                />
              </div>
              
              {/* Payment Status */}
              <div>
                <label style={labelStyle}>Payment Status *</label>
                <select 
                  value={paymentStatus} 
                  onChange={(e) => {
                    setPaymentStatus(e.target.value);
                    if (e.target.value !== 'partial') {
                      setPaidAmount('');
                    }
                  }}
                  required
                  style={{
                    ...inputStyle,
                    cursor: 'pointer',
                    width: '100%'
                  }}
                >
                  <option value="sent">Sent (Unpaid)</option>
                  <option value="partial">Partially Paid</option>
                  <option value="paid">Fully Paid</option>
                </select>
              </div>
              
              {/* Paid Amount - Only show when status is partial */}
              {paymentStatus === 'partial' && (
                <div style={{
                  padding: '1.5rem',
                  background: 'rgba(251, 191, 36, 0.15)',
                  border: '2px solid rgba(251, 191, 36, 0.4)',
                  borderRadius: '12px',
                  animation: 'fadeIn 0.3s ease-in'
                }}>
                  <label style={{ ...labelStyle, color: '#fde047', fontSize: '1rem', fontWeight: '700' }}>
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
                      ...inputStyle,
                      width: '100%',
                      background: 'rgba(251, 191, 36, 0.2)',
                      borderColor: 'rgba(251, 191, 36, 0.5)',
                      borderWidth: '2px',
                      color: '#fde047',
                      fontWeight: '700',
                      fontSize: '1.1rem',
                      padding: '1rem',
                      marginTop: '0.5rem'
                    }}
                    autoFocus
                  />
                  <div style={{ 
                    marginTop: '0.75rem',
                    padding: '0.75rem',
                    background: 'rgba(0, 0, 0, 0.2)',
                    borderRadius: '8px'
                  }}>
                    <p style={{ 
                      margin: '0 0 0.25rem 0', 
                      fontSize: '0.9rem', 
                      color: '#cbd5e1',
                      fontWeight: '600'
                    }}>
                      Grand Total: {currency(totals.grandTotal)}
                    </p>
                    <p style={{ 
                      margin: '0', 
                      fontSize: '0.9rem', 
                      color: '#fde047',
                      fontWeight: '600'
                    }}>
                      Remaining Balance: {currency(Math.max(totals.grandTotal - (Number(paidAmount) || 0), 0))}
                    </p>
                  </div>
                </div>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.9rem' }}>
              <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Subtotal:</div>
                <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(totals.subtotal)}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Expense:</div>
                <div style={{ color: '#fca5a5', fontWeight: '600' }}>{currency(totals.expense)}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Balance:</div>
                <div style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(totals.balance)}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(251, 191, 36, 0.15)', borderRadius: '8px' }}>
                <div style={{ color: '#fde047', marginBottom: '0.25rem' }}>Previous Balance:</div>
                <div style={{ color: '#fde047', fontWeight: '600' }}>{currency(totals.previousBalance)}</div>
              </div>
              <div style={{ padding: '1rem', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)', borderRadius: '8px', gridColumn: '1 / -1' }}>
                <div style={{ color: '#ffffff', marginBottom: '0.25rem', fontWeight: '600' }}>Grand Total:</div>
                <div style={{ color: '#ffffff', fontWeight: '800', fontSize: '1.2rem' }}>{currency(totals.grandTotal)}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(255, 255, 255, 0.04)', borderRadius: '8px' }}>
                <div style={{ color: '#cbd5e1', marginBottom: '0.25rem' }}>Paid:</div>
                <div style={{ color: '#86efac', fontWeight: '600' }}>{currency(totals.paid)}</div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.15)', borderRadius: '8px' }}>
                <div style={{ color: '#fca5a5', marginBottom: '0.25rem', fontWeight: '600' }}>Total Balance:</div>
                <div style={{ color: '#fca5a5', fontWeight: '800', fontSize: '1.1rem' }}>{currency(totals.totalBalance)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem' }}>
          {editingId && (
            <button type="button" className="btn secondary" onClick={resetForm} disabled={loading}>
              Cancel Edit
            </button>
          )}
          <button type="button" className="btn secondary" onClick={resetForm} disabled={loading}>
            Reset
          </button>
          <button
            type="submit"
            className="btn"
            disabled={loading}
            style={{
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              border: 'none',
              padding: '0.875rem 2rem',
              fontSize: '1rem',
              fontWeight: '600'
            }}
          >
            {loading ? (editingId ? 'Updating...' : 'Creating...') : (editingId ? 'Update Invoice' : 'Create Invoice')}
          </button>
        </div>
      </form>

      <div style={cardStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#f8fafc' }}>Sales Entries</h2>
          <input
            type="text"
            placeholder="Search by customer, bill no..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ ...inputStyle, maxWidth: '320px' }}
          />
        </div>
        {listLoading ? (
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading sales entries...</p>
        ) : filteredInvoices.length === 0 ? (
          <p style={{ color: '#94a3b8', margin: 0 }}>No sales entries found.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0, width: '100%' }}>
              <thead>
                <tr>
                  <th>Bill No</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((inv) => (
                  <tr key={inv._id}>
                    <td>{inv.billNumber || `#${inv._id.slice(-6)}`}</td>
                    <td>{inv.customerId?.name || '—'}</td>
                    <td>{inv.issuedAt ? new Date(inv.issuedAt).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{currency(inv.totals?.total || 0)}</td>
                    <td>{inv.status || 'draft'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button type="button" className="btn secondary" onClick={() => navigate(`/accountant/invoices/${inv._id}`)}>
                          View
                        </button>
                        {!inv.isFinalized && (
                          <button type="button" className="btn secondary" onClick={() => startEdit(inv._id)}>
                            Edit
                          </button>
                        )}
                        <button type="button" className="btn secondary" onClick={() => handleDelete(inv._id)} style={{ color: '#fca5a5' }}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

