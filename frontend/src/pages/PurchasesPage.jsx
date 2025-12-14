import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [form, setForm] = useState({
    supplier: '',
    invoiceNumber: '',
    purchaseDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'cash',
    paymentStatus: 'pending',
    notes: '',
    items: [{ description: '', qty: '', price: '', expense: '' }]
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/purchases');
      setPurchases(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(err.response?.data?.message || 'Failed to load purchases');
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const calculateTotals = (items) => {
    const subtotal = items.reduce((sum, item) => sum + (item.qty * item.price), 0);
    const expense = items.reduce((sum, item) => sum + (item.expense || 0), 0);
    const total = Math.max(subtotal - expense, 0);
    return { subtotal, expense, total };
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      
      // Validate items before submission
      const validItems = form.items.filter(item => 
        item.description && item.qty > 0 && item.price >= 0
      );
      
      if (validItems.length === 0) {
        alert('Please add at least one item with description, quantity > 0, and price >= 0');
        setSubmitting(false);
        return;
      }
      
      const totals = calculateTotals(validItems);
      totals.paid = 0;
      totals.balance = totals.total;

      const response =       await api.post('/purchases', {
        supplier: form.supplier,
        invoiceNumber: form.invoiceNumber || '', // Empty string will trigger auto-generation
        purchaseDate: form.purchaseDate ? new Date(form.purchaseDate).toISOString() : new Date().toISOString(),
        paymentMethod: form.paymentMethod,
        paymentStatus: form.paymentStatus,
        notes: form.notes,
        items: validItems,
        totals
      });

      const newPurchase = response.data;

      setForm({
        supplier: '',
        invoiceNumber: '',
        purchaseDate: new Date().toISOString().split('T')[0],
        paymentMethod: 'cash',
        paymentStatus: 'pending',
        notes: '',
        items: [{ description: '', qty: '', price: '', expense: '' }]
      });
      
      await load();
      
      // Automatically show details of the newly added purchase
      if (newPurchase && newPurchase._id) {
        // Use the response data which contains all purchase details
        setSelectedPurchase(newPurchase);
      }
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id) => {
    if (!confirm('Delete this purchase?')) return;
    try {
      await api.delete(`/purchases/${id}`);
      await load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const data = await readExcelFile(file);
      
      for (const row of data) {
        const items = [{
          description: row.Item || row.item || row.Description || row.description || '',
          qty: Number(row.Qty || row.qty || row.Quantity || row.quantity || 1),
          price: Number(row.Price || row.price || 0),
          expense: Number(row.Expense || row.expense || 0)
        }];

        const totals = calculateTotals(items);
        totals.paid = Number(row.Paid || row.paid || 0);
        totals.balance = totals.total - totals.paid;

        await api.post('/purchases', {
          supplier: row.Supplier || row.supplier || '',
          invoiceNumber: row['Invoice Number'] || row.invoiceNumber || '',
          purchaseDate: row.Date || row.date || row.purchaseDate || new Date().toISOString(),
          paymentMethod: row['Payment Method'] || row.paymentMethod || 'cash',
          paymentStatus: row['Payment Status'] || row.paymentStatus || 'pending',
          notes: row.Notes || row.notes || '',
          items,
          totals
        });
      }
      
      await load();
      alert(`Imported ${data.length} purchases`);
    } catch (err) {
      alert('Import error: ' + (err.message || 'Failed to import'));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleExport = () => {
    const data = purchases.map(p => ({
      Supplier: p.supplier,
      'Invoice Number': p.invoiceNumber || '',
      Date: new Date(p.purchaseDate).toISOString().split('T')[0],
      Subtotal: p.totals?.subtotal || 0,
      Expense: p.totals?.expense || 0,
      Total: p.totals?.total || 0,
      Paid: p.totals?.paid || 0,
      Balance: p.totals?.balance || 0
    }));
    exportToExcel(data, 'purchases', ['Supplier', 'Invoice Number', 'Date', 'Subtotal', 'Expense', 'Total', 'Paid', 'Balance']);
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    try {
      return new Date(dateString).toLocaleDateString('en-IN');
    } catch {
      return '-';
    }
  };

  const totals = purchases.reduce((acc, p) => {
    acc.total += p.totals?.total || 0;
    acc.paid += p.totals?.paid || 0;
    acc.balance += p.totals?.balance || 0;
    acc.count += 1;
    return acc;
  }, { total: 0, paid: 0, balance: 0, count: 0 });

  const updateItem = (index, field, value) => {
    const newItems = [...form.items];
    newItems[index] = { ...newItems[index], [field]: field === 'qty' || field === 'price' || field === 'expense' ? Number(value) || 0 : value };
    setForm({ ...form, items: newItems });
  };

  const addItem = () => {
    setForm({ ...form, items: [...form.items, { description: '', qty: '', price: '', expense: '' }] });
  };

  const removeItem = (index) => {
    if (form.items.length > 1) {
      setForm({ ...form, items: form.items.filter((_, i) => i !== index) });
    }
  };

  const formTotals = calculateTotals(form.items);

  if (loading && purchases.length === 0) {
    return (
      <div style={{ padding: '2rem' }}>
        <div className="card" style={{ padding: '3rem', textAlign: 'center' }}>
          <div style={{ 
            width: '50px', 
            height: '50px', 
            border: '4px solid rgba(34, 211, 238, 0.2)', 
            borderTop: '4px solid #22d3ee', 
            borderRadius: '50%', 
            animation: 'spin 1s linear infinite',
            margin: '0 auto 1rem auto'
          }}></div>
          <p style={{ color: '#94a3b8' }}>Loading purchases...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
      {/* Header */}
      <div>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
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
              Purchases
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Track inventory purchases and supplier transactions
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button className="btn secondary" onClick={() => downloadTemplate('purchases')}>
              📥 Template
            </button>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {submitting ? 'Importing...' : '📤 Import'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImport}
                disabled={submitting}
                style={{ display: 'none' }}
              />
            </label>
            <button className="btn secondary" onClick={handleExport}>
              📊 Excel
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
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Purchases</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {currency(totals.total)}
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
              {currency(totals.paid)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Outstanding</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
              {currency(totals.balance)}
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
              {totals.count}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="card" style={{ 
          background: 'rgba(239, 68, 68, 0.15)', 
          borderColor: 'rgba(239, 68, 68, 0.3)',
          padding: '1.5rem',
          borderRadius: '12px'
        }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}

      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: '400px 1fr', 
        gap: '2rem', 
        alignItems: 'start'
      }}>
        {/* Left: Add Purchase Form */}
        <div className="card" style={{ 
          position: 'sticky', 
          top: '1.5rem', 
          height: 'fit-content',
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)'
        }}>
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
            Add Purchase
          </h2>
          <form style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} onSubmit={submit}>
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Supplier *
              </label>
              <input 
                value={form.supplier} 
                onChange={(e) => setForm({ ...form, supplier: e.target.value })} 
                required
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Invoice # <span style={{ fontSize: '0.75rem', color: '#94a3b8', fontWeight: '400' }}>(Auto-generated if empty)</span>
                </label>
                <input 
                  value={form.invoiceNumber} 
                  onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} 
                  placeholder="Leave empty for auto-generation"
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Date
                </label>
                <input 
                  type="date"
                  value={form.purchaseDate} 
                  onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Payment Method
                </label>
                <select
                  value={form.paymentMethod} 
                  onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
                >
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank">Bank Transfer</option>
                  <option value="online">Online</option>
                  <option value="credit">Credit</option>
                </select>
              </div>
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Payment Status
                </label>
                <select
                  value={form.paymentStatus} 
                  onChange={(e) => setForm({ ...form, paymentStatus: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
                >
                  <option value="pending">Pending</option>
                  <option value="partial">Partial</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
            </div>

            {/* Items */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <label style={{ 
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Items *
                </label>
                <button type="button" onClick={addItem} style={{
                  padding: '0.5rem 1rem',
                  background: 'rgba(34, 211, 238, 0.15)',
                  border: '1px solid rgba(34, 211, 238, 0.3)',
                  color: '#22d3ee',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease'
                }}>
                  + Add Item
                </button>
              </div>
              {form.items.map((item, index) => (
                <div key={index} style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(226, 232, 240, 0.1)',
                  borderRadius: '10px',
                  padding: '1rem',
                  marginBottom: '0.75rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{ color: '#cbd5e1', fontSize: '0.85rem', fontWeight: '600' }}>Item {index + 1}</span>
                    {form.items.length > 1 && (
                      <button type="button" onClick={() => removeItem(index)} style={{
                        padding: '0.25rem 0.5rem',
                        background: 'rgba(239, 68, 68, 0.15)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#fca5a5',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        cursor: 'pointer'
                      }}>
                        Remove
                      </button>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <input
                      placeholder="Description"
                      value={item.description}
                      onChange={(e) => updateItem(index, 'description', e.target.value)}
                      required
                      style={{ 
                        width: '100%', 
                        padding: '0.75rem',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(226, 232, 240, 0.12)',
                        color: '#e2e8f0',
                        fontSize: '0.9rem'
                      }}
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                      <input
                        type="number"
                        placeholder="Qty"
                        value={item.qty}
                        onChange={(e) => updateItem(index, 'qty', e.target.value)}
                        required
                        min="0.01"
                        step="0.01"
                        style={{ 
                          padding: '0.75rem',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                      <input
                        type="number"
                        placeholder="Price"
                        value={item.price}
                        onChange={(e) => updateItem(index, 'price', e.target.value)}
                        required
                        min="0"
                        step="0.01"
                        style={{ 
                          padding: '0.75rem',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                      <input
                        type="number"
                        placeholder="Expense"
                        value={item.expense}
                        onChange={(e) => updateItem(index, 'expense', e.target.value)}
                        min="0"
                        step="0.01"
                        style={{ 
                          padding: '0.75rem',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                    </div>
                    <div style={{ 
                      padding: '0.5rem',
                      background: 'rgba(34, 211, 238, 0.1)',
                      borderRadius: '6px',
                      textAlign: 'right',
                      color: '#22d3ee',
                      fontWeight: '600',
                      fontSize: '0.9rem'
                    }}>
                      Line Total: {currency(Math.max((item.qty * item.price) - (item.expense || 0), 0))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Summary */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '10px',
              padding: '1rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ color: '#cbd5e1' }}>Subtotal:</span>
                <span style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(formTotals.subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ color: '#cbd5e1' }}>Expense:</span>
                <span style={{ color: '#e2e8f0', fontWeight: '600' }}>{currency(formTotals.expense)}</span>
              </div>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between',
                paddingTop: '0.5rem',
                borderTop: '1px solid rgba(226, 232, 240, 0.1)'
              }}>
                <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem' }}>Total:</span>
                <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem' }}>{currency(formTotals.total)}</span>
              </div>
            </div>

            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Notes
              </label>
              <textarea
                rows="3"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease',
                  resize: 'vertical',
                  fontFamily: 'inherit'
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
            <button 
              type="submit"
              className="btn" 
              disabled={submitting}
              style={{ 
                marginTop: '0.5rem',
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none',
                padding: '0.875rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600',
                transition: 'all 0.2s ease',
                opacity: submitting ? 0.6 : 1
              }}
              onMouseEnter={(e) => {
                if (!submitting) {
                  e.target.style.transform = 'translateY(-2px)';
                  e.target.style.boxShadow = '0 6px 12px rgba(37, 99, 235, 0.35)';
                }
              }}
              onMouseLeave={(e) => {
                e.target.style.transform = 'translateY(0)';
                e.target.style.boxShadow = 'none';
              }}
            >
              {submitting ? 'Adding...' : 'Add Purchase'}
            </button>
          </form>
        </div>

        {/* Right: Purchases List */}
        <div className="card" style={{
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '0',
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
              Purchase Records
            </h2>
            <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
              {loading ? 'Loading...' : `${purchases.length} purchase${purchases.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <div style={{ 
            overflowX: 'auto', 
            overflowY: 'auto', 
            maxHeight: 'calc(100vh - 400px)',
            minHeight: '400px'
          }}>
            {loading ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}>
                <div style={{ 
                  width: '50px', 
                  height: '50px', 
                  border: '4px solid rgba(34, 211, 238, 0.2)', 
                  borderTop: '4px solid #22d3ee', 
                  borderRadius: '50%', 
                  animation: 'spin 1s linear infinite'
                }}></div>
                <p style={{ margin: 0 }}>Loading purchases...</p>
              </div>
            ) : purchases.length === 0 ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>📦</div>
                <p style={{ margin: 0, fontSize: '1.1rem' }}>
                  No purchases found. Add a purchase using the form on the left.
                </p>
              </div>
            ) : (
              <table style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.9rem',
                background: 'transparent',
                color: '#e2e8f0'
              }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)', position: 'sticky', top: 0, zIndex: 10 }}>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Supplier</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Invoice #</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Date</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Paid</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                    <th style={{ padding: '1.25rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p, index) => (
                    <tr 
                      key={p._id}
                      style={{ 
                        background: index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)';
                      }}
                    >
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', fontWeight: '500', color: '#e2e8f0' }}>
                        {p.supplier}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', color: '#cbd5e1', fontFamily: 'monospace', fontSize: '0.85rem' }}>
                        {p.invoiceNumber || '-'}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', color: '#cbd5e1' }}>
                        {formatDate(p.purchaseDate)}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                        {currency(p.totals?.total || 0)}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#86efac', fontWeight: '500' }}>
                        {currency(p.totals?.paid || 0)}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: (p.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac' }}>
                        {currency(p.totals?.balance || 0)}
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center' }}>
                        <span style={{
                          padding: '0.3em 0.7em',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: '600',
                          ...(p.paymentStatus === 'paid' 
                            ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                            : p.paymentStatus === 'partial'
                            ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                            : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                          )
                        }}>
                          {p.paymentStatus}
                        </span>
                      </td>
                      <td style={{ padding: '1rem 1.5rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                          <button 
                            className="btn secondary" 
                            onClick={() => setSelectedPurchase(p)}
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(34, 211, 238, 0.15)',
                              color: '#22d3ee',
                              border: '1px solid rgba(34, 211, 238, 0.3)',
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
                            Details
                          </button>
                          <button 
                            className="btn secondary" 
                            onClick={() => remove(p._id)}
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#fca5a5',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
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
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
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
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '800px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative'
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
              ×
            </button>

            {/* Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                marginBottom: '0.5rem'
              }}>
                Purchase Details
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Invoice #{selectedPurchase.invoiceNumber || 'N/A'} • {formatDate(selectedPurchase.purchaseDate)}
              </p>
            </div>

            {/* Supplier Information - Excel Sheet Format */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ 
                  width: '4px', 
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Supplier Information
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '2px solid rgba(226, 232, 240, 0.2)'
                }}>
                  <thead>
                    <tr style={{ 
                      background: 'rgba(34, 211, 238, 0.15)',
                      borderBottom: '2px solid rgba(226, 232, 240, 0.3)'
                    }}>
                      <th style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.3)', 
                        textAlign: 'left', 
                        fontWeight: '700', 
                        color: '#e2e8f0',
                        fontSize: '0.875rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '150px'
                      }}>
                        Field
                      </th>
                      <th style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.3)', 
                        textAlign: 'left', 
                        fontWeight: '700', 
                        color: '#e2e8f0',
                        fontSize: '0.875rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}>
                        Value
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ 
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Supplier Name
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#e2e8f0',
                        fontWeight: '500'
                      }}>
                        {selectedPurchase.supplier}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'transparent',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Invoice Number
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        fontFamily: 'monospace',
                        fontWeight: '500'
                      }}>
                        {selectedPurchase.invoiceNumber || '-'}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Purchase Date
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        fontWeight: '500'
                      }}>
                        {formatDate(selectedPurchase.purchaseDate)}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'transparent',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Payment Method
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        textTransform: 'capitalize',
                        fontWeight: '500'
                      }}>
                        {selectedPurchase.paymentMethod}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Payment Status
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        fontWeight: '500'
                      }}>
                        <span style={{
                          padding: '0.3em 0.7em',
                          borderRadius: '6px',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          display: 'inline-block',
                          ...(selectedPurchase.paymentStatus === 'paid' 
                            ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                            : selectedPurchase.paymentStatus === 'partial'
                            ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                            : { background: 'rgba(239, 68, 68, 0.2)', color: '#fca5a5', border: '1px solid rgba(239, 68, 68, 0.3)' }
                          )
                        }}>
                          {selectedPurchase.paymentStatus}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Items */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ 
                  width: '4px', 
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Items ({selectedPurchase.items?.length || 0})
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem'
                }}>
                  <thead>
                    <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600' }}>Description</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600' }}>Qty</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600' }}>Price</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600' }}>Expense</th>
                      <th style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600' }}>Line Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedPurchase.items?.map((item, idx) => {
                      const lineTotal = Math.max((item.qty * item.price) - (item.expense || 0), 0);
                      return (
                        <tr key={idx} style={{ background: idx % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)' }}>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', color: '#e2e8f0' }}>
                            {item.description || '-'}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#cbd5e1' }}>
                            {item.qty}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#cbd5e1' }}>
                            {currency(item.price)}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#fca5a5' }}>
                            {currency(item.expense || 0)}
                          </td>
                          <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#22d3ee' }}>
                            {currency(lineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Financial Summary */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ 
                  width: '4px', 
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Financial Summary
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#cbd5e1' }}>Subtotal:</span>
                  <span style={{ color: '#e2e8f0', fontWeight: '600', fontFamily: 'monospace' }}>
                    {currency(selectedPurchase.totals?.subtotal || 0)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#cbd5e1' }}>Expense:</span>
                  <span style={{ color: '#fca5a5', fontWeight: '600', fontFamily: 'monospace' }}>
                    {currency(selectedPurchase.totals?.expense || 0)}
                  </span>
                </div>
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  paddingTop: '0.75rem',
                  borderTop: '1px solid rgba(226, 232, 240, 0.1)'
                }}>
                  <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem' }}>Total:</span>
                  <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem', fontFamily: 'monospace' }}>
                    {currency(selectedPurchase.totals?.total || 0)}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#cbd5e1' }}>Paid:</span>
                  <span style={{ color: '#86efac', fontWeight: '600', fontFamily: 'monospace' }}>
                    {currency(selectedPurchase.totals?.paid || 0)}
                  </span>
                </div>
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  paddingTop: '0.75rem',
                  borderTop: '1px solid rgba(226, 232, 240, 0.1)'
                }}>
                  <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem' }}>Balance:</span>
                  <span style={{ 
                    color: (selectedPurchase.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac', 
                    fontWeight: '700', 
                    fontSize: '1.1rem',
                    fontFamily: 'monospace'
                  }}>
                    {currency(selectedPurchase.totals?.balance || 0)}
                  </span>
                </div>
              </div>
            </div>

            {/* Notes */}
            {selectedPurchase.notes && (
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.5rem',
                marginBottom: '1.5rem'
              }}>
                <h3 style={{ 
                  margin: '0 0 1rem 0', 
                  fontSize: '1.2rem', 
                  fontWeight: '700', 
                  color: '#e2e8f0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <span style={{ 
                    width: '4px', 
                    height: '20px', 
                    background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                    borderRadius: '2px',
                    display: 'inline-block'
                  }}></span>
                  Notes
                </h3>
                <p style={{ margin: 0, color: '#cbd5e1', whiteSpace: 'pre-wrap', lineHeight: '1.6' }}>
                  {selectedPurchase.notes}
                </p>
              </div>
            )}

            {/* Timestamps */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ 
                  width: '4px', 
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Timestamps
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.25rem' }}>Created</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                    {selectedPurchase.createdAt ? new Date(selectedPurchase.createdAt).toLocaleString('en-IN') : '-'}
                  </p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.25rem' }}>Last Updated</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                    {selectedPurchase.updatedAt ? new Date(selectedPurchase.updatedAt).toLocaleString('en-IN') : '-'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

