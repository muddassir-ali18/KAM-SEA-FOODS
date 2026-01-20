import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';

export default function EditPendingPurchasesPage() {
  const { id } = useParams();
  const navigate = useNavigate();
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
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Load purchase and form data
  useEffect(() => {
    const loadData = async () => {
      try {
        setPageLoading(true);
        setError('');
        
        // Load purchase
        const purchaseRes = await api.get(`/purchases/${id}`);
        const purchaseData = purchaseRes.data;
        
        // Load form dropdowns
        const [suppliersRes, productsRes] = await Promise.all([
          api.get('/suppliers'),
          api.get('/products')
        ]);
        setSuppliers(suppliersRes.data);
        setProducts(productsRes.data);
        
        // Populate form with purchase data
        setSupplier(purchaseData.supplier || '');
        setPurchaseDate(purchaseData.purchaseDate ? new Date(purchaseData.purchaseDate).toISOString().split('T')[0] : new Date().toISOString().split('T')[0]);
        setInvoiceNumber(purchaseData.invoiceNumber || '');
        setBox(purchaseData.box || '');
        setPaymentMethod(purchaseData.paymentMethod || 'cash');
        setPaymentStatus(purchaseData.paymentStatus || 'pending');
        setPaidAmount(String(purchaseData.totals?.paid || 0));
        setNotes(purchaseData.notes || '');
        setExpense(String(purchaseData.totals?.expense || purchaseData.expense || 0));
        
        // Set items
        if (purchaseData.items && purchaseData.items.length > 0) {
          setItems(purchaseData.items.map(item => ({
            productId: item.productId?._id || item.productId || '',
            description: item.description || '',
            qty: String(item.qty || 0),
            price: String(item.price || 0),
            lineTotal: String((item.qty || 0) * (item.price || 0))
          })));
        } else {
          setItems([{ productId: '', description: '', qty: '', price: '', lineTotal: '' }]);
        }
      } catch (err) {
        if (err.response?.status === 401) {
          return;
        }
        setError(err.response?.data?.message || 'Failed to load purchase');
        console.error('Error loading purchase:', err);
      } finally {
        setPageLoading(false);
      }
    };
    
    if (id) {
      loadData();
    }
  }, [id]);

  // Load supplier details when supplier is selected
  useEffect(() => {
    if (supplier) {
      const supplierObj = suppliers.find(s => s.name === supplier);
      setSelectedSupplier(supplierObj);
    } else {
      setSelectedSupplier(null);
    }
  }, [supplier, suppliers]);

  const getLineTotal = (item) => {
    if (item.lineTotal !== '' && item.lineTotal !== undefined && item.lineTotal !== null) {
      return Number(item.lineTotal) || 0;
    }
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => {
      const lineTotal = getLineTotal(i);
      return sum + lineTotal;
    }, 0);
    const expenseAmount = Number(expense) || 0;
    const balance = Math.max(subtotal - expenseAmount, 0);
    const previousBalance = selectedSupplier?.previousBalance || 0;
    const grandTotal = balance + previousBalance;
    
    let paid = 0;
    if (paymentStatus === 'paid') {
      paid = grandTotal;
    } else if (paymentStatus === 'partial') {
      paid = Number(paidAmount) || 0;
    }
    const totalBalance = Math.max(grandTotal - paid, 0);
    
    return { subtotal, expense: expenseAmount, balance, previousBalance, grandTotal, paid, totalBalance };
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

  const submit = async (e) => {
    e.preventDefault();
    if (!supplier) {
      setError('Please select a supplier');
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
      setError('Paid amount cannot be greater than or equal to grand total. Please select "Paid" instead.');
      return;
    }
    setLoading(true);
    setError('');
    setSuccess('');
    try {
      const subtotal = items.reduce((sum, i) => {
        const lineTotal = getLineTotal(i);
        return sum + lineTotal;
      }, 0);
      const expenseAmount = Number(expense) || 0;
      const total = subtotal + expenseAmount;
      
      let paid = 0;
      if (paymentStatus === 'paid') {
        paid = total;
      } else if (paymentStatus === 'partial') {
        paid = Number(paidAmount) || 0;
      }
      const balance = Math.max(total - paid, 0);
      
      await api.put(`/purchases/${id}`, {
        supplier: supplier,
        items: items.map((i) => ({
          productId: i.productId || null,
          description: i.description,
          qty: Number(i.qty) || 0,
          price: Number(i.price) || 0
        })),
        expense: expenseAmount,
        invoiceNumber: invoiceNumber || '',
        box: box || '',
        purchaseDate: purchaseDate ? new Date(purchaseDate) : new Date(),
        paymentMethod: paymentMethod,
        paymentStatus: paymentStatus,
        notes: notes || '',
        totals: {
          subtotal,
          expense: expenseAmount,
          total,
          paid,
          balance
        }
      });
      
      setSuccess('Purchase updated successfully!');
      setTimeout(() => {
        navigate(-1);
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update purchase');
      setLoading(false);
    } finally {
      setLoading(false);
    }
  };

  if (pageLoading) {
    return (
      <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '2rem' }}>
        <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
          <p>Loading purchase...</p>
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

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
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
          Edit Purchase Bill
        </h1>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
          Invoice Number: {invoiceNumber || 'N/A'}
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
        {/* Supplier & Header Info */}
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
            Supplier & Purchase Details
          </h2>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: '250px' }}>
              <label style={labelStyle}>Supplier *</label>
              <select 
                value={supplier} 
                onChange={(e) => setSupplier(e.target.value)}
                required
                style={{
                  ...inputStyle,
                  cursor: 'pointer',
                  width: '100%',
                  minWidth: '200px'
                }}
              >
                <option value="">Select supplier...</option>
                {suppliers.map((s) => (
                  <option key={s._id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ minWidth: '150px' }}>
              <label style={labelStyle}>DATE *</label>
              <input 
                type="date" 
                value={purchaseDate} 
                onChange={(e) => setPurchaseDate(e.target.value)}
                required
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '150px'
                }}
              />
            </div>
            <div style={{ minWidth: '120px' }}>
              <label style={labelStyle}>INV.NO</label>
              <input 
                type="text" 
                value={invoiceNumber} 
                onChange={(e) => setInvoiceNumber(e.target.value)}
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '120px'
                }}
                placeholder="Invoice Number"
              />
            </div>
            <div style={{ minWidth: '120px' }}>
              <label style={labelStyle}>BOX</label>
              <input 
                type="text" 
                value={box} 
                onChange={(e) => setBox(e.target.value.toUpperCase())}
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '120px',
                  textTransform: 'uppercase'
                }}
                placeholder="Box"
              />
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', marginTop: '1rem' }}>
            <div>
              <label style={labelStyle}>Payment Method</label>
              <select 
                value={paymentMethod} 
                onChange={(e) => setPaymentMethod(e.target.value)}
                style={{
                  ...inputStyle,
                  cursor: 'pointer',
                  width: '100%'
                }}
              >
                <option value="cash">Cash</option>
                <option value="card">Card</option>
                <option value="bank">Bank</option>
                <option value="online">Online</option>
                <option value="credit">Credit</option>
              </select>
            </div>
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
                <option value="pending">Pending</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            </div>
            {paymentStatus === 'partial' && (
              <div>
                <label style={labelStyle}>Paid Amount *</label>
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
                  required
                  style={{
                    ...inputStyle,
                    width: '100%'
                  }}
                  placeholder="Enter paid amount"
                />
              </div>
            )}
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
              Purchase Items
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
                      value={item.productId} 
                      onChange={(e) => fillProduct(idx, e.target.value)}
                      style={{
                        ...inputStyle,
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
                    <label style={labelStyle}>Description *</label>
                    <input
                      placeholder="Item description"
                      value={item.description}
                      onChange={(e) => setItem(idx, { ...item, description: e.target.value.toUpperCase() })}
                      required
                      style={{ ...inputStyle, textTransform: 'uppercase' }}
                    />
                  </div>

                  <div style={{ 
                    display: 'grid', 
                    gridTemplateColumns: '1fr 1fr 1fr', 
                    gap: '1rem', 
                    width: '100%', 
                    boxSizing: 'border-box',
                    alignItems: 'flex-end'
                  }}>
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <label style={{ ...labelStyle, marginBottom: '0.5rem' }}>Quantity</label>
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
                          ...inputStyle,
                          height: '48px',
                          padding: '0.875rem 1rem',
                          fontSize: '1rem',
                          textAlign: 'left'
                        }}
                        placeholder="Optional"
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <label style={{ ...labelStyle, marginBottom: '0.5rem' }}>Unit Price (₹) *</label>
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
                          ...inputStyle,
                          height: '48px',
                          padding: '0.875rem 1rem',
                          fontSize: '1rem',
                          textAlign: 'left'
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                      <label style={{ ...labelStyle, marginBottom: '0.5rem' }}>Line Total</label>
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
                          height: '48px',
                          padding: '0.875rem 1rem',
                          fontSize: '1rem',
                          textAlign: 'center',
                          background: 'linear-gradient(135deg, rgba(102, 126, 234, 0.2) 0%, rgba(118, 75, 162, 0.2) 100%)',
                          borderColor: 'rgba(102, 126, 234, 0.3)',
                          color: '#ffffff',
                          fontWeight: '700',
                          boxShadow: '0 2px 4px rgba(102, 126, 234, 0.2)'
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

        {/* Expense & Summary */}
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
              
              <div>
                <label style={labelStyle}>Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={inputStyle}
                  placeholder="Additional notes"
                />
              </div>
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
          <button
            type="button"
            className="btn secondary"
            onClick={() => navigate(-1)}
            disabled={loading}
          >
            Cancel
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
            {loading ? 'Updating Purchase...' : '✨ Update Purchase'}
          </button>
        </div>
      </form>
    </div>
  );
}

