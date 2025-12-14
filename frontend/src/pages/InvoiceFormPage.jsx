import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';

export default function InvoiceFormPage() {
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
  const [box, setBox] = useState('');
  const [expense, setExpense] = useState('');
  const [items, setItems] = useState([{ productId: '', description: '', qty: '', price: '' }]);
  const [loading, setLoading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    const loadData = async () => {
      try {
        setPageLoading(true);
        setError('');
        const [customersRes, productsRes] = await Promise.all([
          api.get('/customers'),
          api.get('/products')
        ]);
        setCustomers(customersRes.data);
        setProducts(productsRes.data);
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

  const totals = useMemo(() => {
    const subtotal = items.reduce((sum, i) => {
      const qty = Number(i.qty) || 0;
      const price = Number(i.price) || 0;
      return sum + qty * price;
    }, 0);
    const total = subtotal; // Total before expenses
    const expenseAmount = Number(expense) || 0;
    const balance = Math.max(total - expenseAmount, 0); // Balance after expenses
    const previousBalance = selectedCustomer?.previousBalance || selectedCustomer?.balance || 0;
    const grandTotal = balance + previousBalance; // Total including previous balance
    const paid = 0; // Will be set when invoice is created
    const totalBalance = grandTotal - paid; // Final balance
    
    return { subtotal, total, expense: expenseAmount, balance, previousBalance, grandTotal, paid, totalBalance };
  }, [items, expense, selectedCustomer]);

  const setItem = (idx, patch) => {
    setItems((prev) => prev.map((i, pidx) => (pidx === idx ? { ...i, ...patch } : i)));
  };

  const addItem = () => setItems((prev) => [...prev, { productId: '', description: '', qty: '', price: '' }]);
  const removeItem = (idx) => {
    if (items.length > 1) {
      setItems((prev) => prev.filter((_, pidx) => pidx !== idx));
    }
  };

  const fillProduct = (idx, productId) => {
    const product = products.find((p) => p._id === productId);
    if (product) {
      setItem(idx, {
        productId,
        description: product.name,
        price: product.price || ''
      });
    } else {
      setItem(idx, { productId, description: '', price: '' });
    }
  };

  const getLineTotal = (item) => {
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    return qty * price;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!customerId) {
      setError('Please select a customer');
      return;
    }
    if (items.some((i) => !i.description || !i.qty || !i.price)) {
      setError('Please fill all item fields');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await api.post('/invoices', {
        customerId,
        items: items.map((i) => ({
          productId: i.productId || null,
          description: i.description,
          qty: Number(i.qty || 0),
          price: Number(i.price || 0)
        })),
        status: 'sent',
        issuedAt: invoiceDate ? new Date(invoiceDate) : new Date(),
        dueAt: dueDate ? new Date(dueDate) : null,
        billNumber: billNumber || '',
        box: box || '',
        expense: Number(expense) || 0
      });
      navigate('/sales');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create invoice');
      setLoading(false);
    }
  };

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
    background: '#f8fafc',
    color: '#1e293b',
    fontSize: '0.95rem',
    transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
    boxSizing: 'border-box',
    fontFamily: 'inherit'
  };

  const inputHoverStyle = {
    borderColor: '#3b82f6',
    boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.1)'
  };

  const labelStyle = {
    display: 'block',
    marginBottom: '0.5rem',
    fontSize: '0.9rem',
    fontWeight: '600',
    color: '#cbd5e1',
    letterSpacing: '0.01em'
  };

  const cardStyle = {
    background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
    border: '1px solid rgba(226, 232, 240, 0.1)',
    borderRadius: '16px',
    padding: '2rem',
    marginBottom: '1.5rem',
    boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
    width: '100%',
    boxSizing: 'border-box',
    transition: 'all 0.3s ease',
    color: '#e2e8f0'
  };

  return (
    <div style={{ 
      width: '100%', 
      maxWidth: '100%', 
      margin: '0 auto', 
      padding: '2rem',
      boxSizing: 'border-box',
      background: '#0f172a'
    }}>
      {/* Company Header - KAM A.R.MARINE FOOD */}
      <div style={{
        background: 'white',
        padding: '2rem',
        marginBottom: '2rem',
        borderRadius: '12px',
        boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
        textAlign: 'center'
      }}>
        <div style={{ fontSize: '4rem', fontWeight: '900', color: '#2563eb', marginBottom: '0.5rem' }}>KAM</div>
        <div style={{ fontSize: '2rem', fontWeight: '800', color: '#000', marginBottom: '0.25rem' }}>A.R.MARINE FOOD</div>
        <div style={{ fontSize: '1rem', color: '#64748b', marginBottom: '1rem' }}>(SEA FOOD COMMISSION AGENT)</div>
        <div style={{ fontSize: '0.9rem', color: '#475569', lineHeight: '1.6' }}>
          <div>OFFICE: 12/25, PANDARAM ST, PURASAIWALKAM, CHENNAI 600 007</div>
          <div>SHOP: S3, CHINTHADRIPET FISH MARKET, CHENNAI.600 002</div>
          <div>PH: 044-28450963, 9840435757, 9444071998</div>
          <div>GST: 33AAIPM4183G1ZQ</div>
        </div>
      </div>

      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        marginBottom: '2rem',
        paddingBottom: '1rem',
        borderBottom: '2px solid rgba(226, 232, 240, 0.12)'
      }}>
        <h1 style={{ 
          margin: 0, 
          fontSize: '2rem', 
          fontWeight: '800', 
          color: '#e2e8f0'
        }}>
          Create New Invoice
        </h1>
        <button 
          className="btn secondary" 
          onClick={() => navigate('/sales')} 
          style={{ 
            padding: '0.875rem 1.75rem',
            borderRadius: '10px',
            fontWeight: '600',
            transition: 'all 0.3s ease'
          }}
        >
          Cancel
        </button>
      </div>

      {error && (
        <div style={{ 
          ...cardStyle, 
          background: 'rgba(239, 68, 68, 0.15)', 
          borderColor: 'rgba(239, 68, 68, 0.3)',
          marginBottom: '1.5rem'
        }}>
          <p style={{ color: '#fca5a5', margin: 0, fontWeight: '500' }}>{error}</p>
        </div>
      )}

      <form onSubmit={submit}>
        {/* Invoice Header Fields - Matching the format */}
        <div style={cardStyle}>
          <h2 style={{ 
            margin: '0 0 1.5rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#f8fafc', 
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
            paddingBottom: '0.75rem'
          }}>
            Invoice Details
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr', gap: '1rem', width: '100%', boxSizing: 'border-box' }}>
            <div style={{ minWidth: '200px' }}>
              <label style={labelStyle}>TO (Customer) *</label>
              <select 
                value={customerId} 
                onChange={(e) => setCustomerId(e.target.value)} 
                required
                style={{
                  ...inputStyle,
                  cursor: 'pointer',
                  width: '100%',
                  minWidth: '200px'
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
            <div style={{ minWidth: '150px' }}>
              <label style={labelStyle}>DATE *</label>
              <input 
                type="date" 
                value={invoiceDate} 
                onChange={(e) => setInvoiceDate(e.target.value)}
                required
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '150px'
                }}
              />
            </div>
            <div style={{ minWidth: '120px' }}>
              <label style={labelStyle}>B.NO</label>
              <input 
                type="text" 
                value={billNumber} 
                onChange={(e) => setBillNumber(e.target.value)}
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '120px'
                }}
                placeholder="Bill Number"
              />
            </div>
            <div style={{ minWidth: '120px' }}>
              <label style={labelStyle}>BOX</label>
              <input 
                type="text" 
                value={box} 
                onChange={(e) => setBox(e.target.value)}
                style={{
                  ...inputStyle,
                  width: '100%',
                  minWidth: '120px'
                }}
                placeholder="Box"
              />
            </div>
          </div>
        </div>

        {/* Items Section */}
        <div style={cardStyle}
          onMouseEnter={(e) => {
            e.currentTarget.style.boxShadow = '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)';
            e.currentTarget.style.transform = 'translateY(-2px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.boxShadow = '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)';
            e.currentTarget.style.transform = 'translateY(0)';
          }}
        >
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
              onMouseEnter={(e) => e.target.style.transform = 'scale(1.05)'}
              onMouseLeave={(e) => e.target.style.transform = 'scale(1)'}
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
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(34, 211, 238, 0.3)';
                  e.currentTarget.style.boxShadow = '0 8px 16px rgba(34, 211, 238, 0.2)';
                  e.currentTarget.style.transform = 'translateY(-4px)';
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(226, 232, 240, 0.15)';
                  e.currentTarget.style.boxShadow = '0 4px 6px rgba(0, 0, 0, 0.2)';
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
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
                      onMouseEnter={(e) => e.target.style.background = '#fecaca'}
                      onMouseLeave={(e) => e.target.style.background = '#fee2e2'}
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
                      onChange={(e) => setItem(idx, { description: e.target.value })}
                      required
                      style={inputStyle}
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

                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(100px, 1fr) minmax(120px, 1fr) minmax(120px, 1fr)', gap: '0.75rem', width: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
                    <div>
                      <label style={labelStyle}>Quantity *</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={item.qty}
                        onChange={(e) => setItem(idx, { qty: e.target.value })}
                        required
                        style={{
                          ...inputStyle,
                          WebkitAppearance: 'none',
                          MozAppearance: 'textfield'
                        }}
                        onFocus={(e) => e.target.style.borderColor = '#3b82f6'}
                        onBlur={(e) => e.target.style.borderColor = '#e2e8f0'}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Unit Price (₹) *</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.price}
                        onChange={(e) => setItem(idx, { price: e.target.value })}
                        required
                        style={{
                          ...inputStyle,
                          WebkitAppearance: 'none',
                          MozAppearance: 'textfield'
                        }}
                        onFocus={(e) => e.target.style.borderColor = '#3b82f6'}
                        onBlur={(e) => e.target.style.borderColor = '#e2e8f0'}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Line Total</label>
                      <div
                        style={{
                          width: '100%',
                          maxWidth: '100%',
                          padding: '1.5rem 1rem',
                          border: '3px solid #3b82f6',
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
                          color: '#ffffff',
                          fontWeight: '800',
                          fontSize: '1.6rem',
                          textAlign: 'center',
                          minHeight: '60px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxSizing: 'border-box',
                          wordBreak: 'break-word',
                          overflow: 'visible',
                          whiteSpace: 'normal',
                          lineHeight: '1.2',
                          boxShadow: '0 4px 6px rgba(102, 126, 234, 0.3)',
                          transition: 'all 0.3s ease',
                          position: 'relative'
                        }}
                        title={currency(getLineTotal(item))}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.transform = 'scale(1.02)';
                          e.currentTarget.style.boxShadow = '0 8px 12px rgba(102, 126, 234, 0.4)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.transform = 'scale(1)';
                          e.currentTarget.style.boxShadow = '0 4px 6px rgba(102, 126, 234, 0.3)';
                        }}
                      >
                        {currency(getLineTotal(item))}
                      </div>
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
            paddingBottom: '0.75rem'
          }}>
            Expenses
          </h2>
          <div>
            <label style={labelStyle}>Expense Amount</label>
            <input 
              type="number"
              min="0"
              step="0.01"
              value={expense}
              onChange={(e) => setExpense(e.target.value)}
              style={{
                ...inputStyle,
                WebkitAppearance: 'none',
                MozAppearance: 'textfield'
              }}
              placeholder=""
            />
          </div>
        </div>

        {/* Payment Details Section - Matching the format */}
        <div style={cardStyle}>
          <h2 style={{ 
            margin: '0 0 1.5rem 0', 
            fontSize: '1.5rem', 
            fontWeight: '700', 
            color: '#f8fafc', 
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
            paddingBottom: '0.75rem'
          }}>
            PAYMENT DETAILS
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '8px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <span style={{ color: '#cbd5e1', fontSize: '1rem', fontWeight: '600' }}>TOTAL:</span>
              <strong style={{ color: '#e2e8f0', fontSize: '1.2rem', fontWeight: '700' }}>{currency(totals.total)}</strong>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '8px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <span style={{ color: '#cbd5e1', fontSize: '1rem', fontWeight: '600' }}>EXPENSES:</span>
              <strong style={{ color: '#fca5a5', fontSize: '1.2rem', fontWeight: '700' }}>{currency(totals.expense)}</strong>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '8px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <span style={{ color: '#cbd5e1', fontSize: '1rem', fontWeight: '600' }}>BALANCE:</span>
              <strong style={{ color: '#e2e8f0', fontSize: '1.2rem', fontWeight: '700' }}>{currency(totals.balance)}</strong>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1rem',
              background: 'rgba(251, 191, 36, 0.15)',
              borderRadius: '8px',
              border: '2px solid rgba(251, 191, 36, 0.3)'
            }}>
              <span style={{ color: '#fde047', fontSize: '1rem', fontWeight: '600' }}>PREV.BALANCE:</span>
              <strong style={{ color: '#fde047', fontSize: '1.2rem', fontWeight: '700' }}>{currency(totals.previousBalance)}</strong>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1.5rem',
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              borderRadius: '12px',
              border: '3px solid #667eea',
              marginTop: '0.5rem'
            }}>
              <span style={{ color: '#ffffff', fontSize: '1.3rem', fontWeight: '700' }}>TOTAL:</span>
              <span style={{ color: '#ffffff', fontSize: '1.8rem', fontWeight: '800' }}>
                {currency(totals.grandTotal)}
              </span>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '8px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <span style={{ color: '#cbd5e1', fontSize: '1rem', fontWeight: '600' }}>PAID:</span>
              <strong style={{ color: '#86efac', fontSize: '1.2rem', fontWeight: '700' }}>{currency(totals.paid)}</strong>
            </div>
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              padding: '1.5rem',
              background: 'rgba(239, 68, 68, 0.15)',
              borderRadius: '12px',
              border: '2px solid rgba(239, 68, 68, 0.3)',
              marginTop: '0.5rem'
            }}>
              <span style={{ color: '#fca5a5', fontSize: '1.3rem', fontWeight: '700' }}>TOTAL BALANCE:</span>
              <span style={{ color: '#fca5a5', fontSize: '1.8rem', fontWeight: '800' }}>
                {currency(totals.totalBalance)}
              </span>
            </div>
          </div>
        </div>

        {/* Submit Button */}
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end', marginTop: '2rem' }}>
          <button 
            type="button" 
            className="btn secondary" 
            onClick={() => navigate('/sales')}
            style={{ padding: '0.875rem 2rem', fontSize: '1rem', transition: 'all 0.2s' }}
            onMouseEnter={(e) => e.target.style.transform = 'scale(1.05)'}
            onMouseLeave={(e) => e.target.style.transform = 'scale(1)'}
          >
            Cancel
          </button>
          <button 
            className="btn" 
            type="submit" 
            disabled={loading}
            style={{ 
              padding: '1rem 2.5rem', 
              fontSize: '1.1rem', 
              fontWeight: '700',
              transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
              border: 'none',
              boxShadow: '0 4px 6px rgba(102, 126, 234, 0.3)',
              letterSpacing: '0.02em'
            }}
            onMouseEnter={(e) => {
              if (!loading) {
                e.target.style.transform = 'translateY(-2px) scale(1.02)';
                e.target.style.boxShadow = '0 8px 12px rgba(102, 126, 234, 0.4)';
              }
            }}
            onMouseLeave={(e) => {
              e.target.style.transform = 'translateY(0) scale(1)';
              e.target.style.boxShadow = '0 4px 6px rgba(102, 126, 234, 0.3)';
            }}
          >
            {loading ? 'Creating...' : '✨ Create Invoice'}
          </button>
        </div>
      </form>
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}
