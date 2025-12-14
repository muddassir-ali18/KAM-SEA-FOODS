import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '', billingAddress: '', notes: '' });
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingCell, setEditingCell] = useState(null); // { rowId, field }
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerInvoices, setCustomerInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/customers');
      setCustomers(res.data);
    } catch (err) {
      // Don't show error if it's an auth issue (will be handled by interceptor)
      if (err.response?.status === 401) {
        return; // Interceptor will handle redirect
      }
      setError(err.response?.data?.message || 'Failed to load customers');
      console.error('Error loading customers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/customers', {
        name: form.name,
        contacts: { email: form.email, phone: form.phone },
        billingAddress: form.billingAddress,
        notes: form.notes
      });
      setForm({ name: '', email: '', phone: '', billingAddress: '', notes: '' });
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const remove = async (id) => {
    if (!confirm('Delete this customer?')) return;
    try {
      await api.delete(`/customers/${id}`);
      load();
      if (selectedCustomer?._id === id) {
        setSelectedCustomer(null);
        setCustomerInvoices([]);
      }
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const loadCustomerDetails = async (customerId) => {
    if (!customerId) {
      setSelectedCustomer(null);
      setCustomerInvoices([]);
      return;
    }
    
    try {
      setLoadingInvoices(true);
      const customer = customers.find(c => c._id === customerId);
      if (customer) {
        setSelectedCustomer(customer);
      }
      
      // Load all invoices and filter by customerId
      const invoicesRes = await api.get('/invoices');
      const allInvoices = invoicesRes.data || [];
      const filteredInvoices = allInvoices.filter(inv => 
        inv.customerId?._id === customerId || inv.customerId === customerId
      );
      // Sort by date, newest first
      filteredInvoices.sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt));
      setCustomerInvoices(filteredInvoices);
    } catch (err) {
      console.error('Error loading customer details:', err);
      setCustomerInvoices([]);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const startEditing = (rowId, field, currentValue) => {
    setEditingCell({ rowId, field });
    // For financial fields, show the numeric value without currency formatting
    if (['previousBalance', 'todaysPurchase', 'total', 'receivedAmount', 'balance'].includes(field)) {
      const numValue = typeof currentValue === 'number' ? currentValue : parseFloat(String(currentValue || '0').replace(/[₹,\s]/g, '')) || 0;
      setEditValue(numValue.toString());
    } else {
      setEditValue(currentValue || '');
    }
    setTimeout(() => {
      const input = document.querySelector(`input[data-cell-id="${rowId}-${field}"]`);
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);
  };


  const cancelEditing = () => {
    setEditingCell(null);
    setEditValue('');
  };

  const saveCell = async (rowId, field) => {
    if (saving) return;
    
    setSaving(true);
    try {
      const customer = customers.find(c => c._id === rowId);
      if (!customer) return;

      const updateData = {
        name: customer.name,
        contacts: {
          email: customer.contacts?.email || '',
          phone: customer.contacts?.phone || ''
        },
        billingAddress: customer.billingAddress || '',
        notes: customer.notes || ''
      };

      // Get current values (use manual if set, otherwise use calculated)
      const currentTotal = customer.manualTotal !== null && customer.manualTotal !== undefined 
        ? customer.manualTotal 
        : customer.total || 0;
      const currentReceivedAmount = customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined 
        ? customer.manualReceivedAmount 
        : customer.receivedAmount || 0;

      if (field === 'name') {
        updateData.name = editValue.trim();
      } else if (field === 'email') {
        updateData.contacts.email = editValue.trim();
      } else if (field === 'phone') {
        updateData.contacts.phone = editValue.trim();
      } else if (field === 'billingAddress') {
        updateData.billingAddress = editValue.trim();
      } else if (field === 'notes') {
        updateData.notes = editValue.trim();
      } else if (field === 'previousBalance') {
        const numValue = parseFloat(editValue) || 0;
        updateData.manualPreviousBalance = numValue;
      } else if (field === 'todaysPurchase') {
        const numValue = parseFloat(editValue) || 0;
        updateData.manualTodaysPurchase = numValue;
      } else if (field === 'total') {
        const numValue = parseFloat(editValue) || 0;
        updateData.manualTotal = numValue;
        // Recalculate balance: Balance = Total - Received Amount
        const newReceivedAmount = currentReceivedAmount;
        updateData.manualBalance = Math.max(numValue - newReceivedAmount, 0);
      } else if (field === 'receivedAmount') {
        const numValue = parseFloat(editValue) || 0;
        updateData.manualReceivedAmount = numValue;
        // Automatically recalculate balance: Balance = Total - Received Amount
        const newTotal = currentTotal;
        updateData.manualBalance = Math.max(newTotal - numValue, 0);
      } else if (field === 'balance') {
        const numValue = parseFloat(editValue) || 0;
        updateData.manualBalance = numValue;
      }

      await api.put(`/customers/${rowId}`, updateData);
      setEditingCell(null);
      setEditValue('');
      load(); // Reload to get updated data
    } catch (err) {
      alert('Error saving: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e, rowId, field) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCell(rowId, field);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditing();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      saveCell(rowId, field);
      // Move to next cell (same field, next row)
      const currentIndex = customers.findIndex(c => c._id === rowId);
      const nextCustomer = customers[currentIndex + 1];
      if (nextCustomer) {
        setTimeout(() => {
          const fields = ['name', 'email', 'phone', 'billingAddress', 'notes', 'previousBalance', 'todaysPurchase', 'total', 'receivedAmount', 'balance'];
          const currentFieldIndex = fields.indexOf(field);
          if (currentFieldIndex >= 0) {
            const nextField = fields[currentFieldIndex];
            let nextValue;
            if (nextField === 'name') {
              nextValue = nextCustomer.name;
            } else if (nextField === 'email') {
              nextValue = nextCustomer.contacts?.email;
            } else if (nextField === 'phone') {
              nextValue = nextCustomer.contacts?.phone;
            } else if (nextField === 'billingAddress') {
              nextValue = nextCustomer.billingAddress;
            } else if (nextField === 'notes') {
              nextValue = nextCustomer.notes;
            } else {
              nextValue = nextCustomer[nextField] || 0;
            }
            startEditing(nextCustomer._id, nextField, nextValue);
          }
        }, 100);
      }
    } else if (e.key === 'ArrowRight' && !e.shiftKey) {
      // Move to next column
      e.preventDefault();
      const fields = ['name', 'email', 'phone', 'previousBalance', 'todaysPurchase', 'total', 'receivedAmount', 'balance'];
      const currentFieldIndex = fields.indexOf(field);
      if (currentFieldIndex < fields.length - 1) {
        saveCell(rowId, field);
        const nextField = fields[currentFieldIndex + 1];
        const customer = customers.find(c => c._id === rowId);
        let nextValue;
        if (nextField === 'name') {
          nextValue = customer.name;
        } else if (nextField === 'email') {
          nextValue = customer.contacts?.email;
        } else if (nextField === 'phone') {
          nextValue = customer.contacts?.phone;
        } else if (nextField === 'billingAddress') {
          nextValue = customer.billingAddress;
        } else if (nextField === 'notes') {
          nextValue = customer.notes;
        } else {
          nextValue = customer[nextField] || 0;
        }
        setTimeout(() => startEditing(rowId, nextField, nextValue), 100);
      }
    } else if (e.key === 'ArrowLeft' && !e.shiftKey) {
      // Move to previous column
      e.preventDefault();
      const fields = ['name', 'email', 'phone', 'previousBalance', 'todaysPurchase', 'total', 'receivedAmount', 'balance'];
      const currentFieldIndex = fields.indexOf(field);
      if (currentFieldIndex > 0) {
        saveCell(rowId, field);
        const nextField = fields[currentFieldIndex - 1];
        const customer = customers.find(c => c._id === rowId);
        let nextValue;
        if (nextField === 'name') {
          nextValue = customer.name;
        } else if (nextField === 'email') {
          nextValue = customer.contacts?.email;
        } else if (nextField === 'phone') {
          nextValue = customer.contacts?.phone;
        } else if (nextField === 'billingAddress') {
          nextValue = customer.billingAddress;
        } else if (nextField === 'notes') {
          nextValue = customer.notes;
        } else {
          nextValue = customer[nextField] || 0;
        }
        setTimeout(() => startEditing(rowId, nextField, nextValue), 100);
      }
    }
  };

  const handleExport = () => {
    const excelData = customers.map(c => ({
      Name: c.name,
      Phone: c.contacts?.phone || '',
      'Previous Balance': c.previousBalance || 0,
      'Today\'s Purchase': c.todaysPurchase || 0,
      'Total': c.total || 0,
      'Received Amount': c.receivedAmount || 0,
      'Balance': c.balance || 0
    }));
    exportToExcel(excelData, 'customers', ['Name', 'Phone', 'Previous Balance', 'Today\'s Purchase', 'Total', 'Received Amount', 'Balance']);
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setImporting(true);
    try {
      const data = await readExcelFile(file);
      let success = 0;
      let errors = 0;
      
      for (const row of data) {
        try {
          await api.post('/customers', {
            name: row.Name || row.name || '',
            contacts: {
              email: row.Email || row.email || '',
              phone: row.Phone || row.phone || ''
            },
            billingAddress: row['Billing Address'] || row.billingAddress || '',
            notes: row['Notes'] || row.notes || ''
          });
          success++;
        } catch (err) {
          errors++;
          console.error('Failed to import row:', row, err);
        }
      }
      
      alert(`Import complete: ${success} added, ${errors} failed`);
      load();
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Calculate summary statistics
  const summary = customers.reduce((acc, c) => {
    acc.totalCustomers += 1;
    acc.totalOutstanding += c.balance || 0;
    acc.totalReceived += c.receivedAmount || 0;
    acc.totalAmount += c.total || 0;
    return acc;
  }, { totalCustomers: 0, totalOutstanding: 0, totalReceived: 0, totalAmount: 0 });

  if (loading && customers.length === 0) {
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
          <p style={{ color: '#94a3b8' }}>Loading customers...</p>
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
              Customers
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage customer information and financial records
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button className="btn secondary" onClick={() => downloadTemplate('customers')}>
              📥 Template
            </button>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {importing ? 'Importing...' : '📤 Import'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImport}
                disabled={importing}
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
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Customers</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {summary.totalCustomers}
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
              {currency(summary.totalOutstanding)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Received</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
              {currency(summary.totalReceived)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Amount</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {currency(summary.totalAmount)}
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
        gridTemplateColumns: '350px 1fr', 
        gap: '2rem', 
        alignItems: 'start'
      }}>
        {/* Left: Add Customer Form */}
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
            Add Customer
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
                Name *
              </label>
              <input 
                value={form.name} 
                onChange={(e) => setForm({ ...form, name: e.target.value })} 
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
                  Email
                </label>
                <input 
                  type="email"
                  value={form.email} 
                  onChange={(e) => setForm({ ...form, email: e.target.value })} 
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
                  Phone
                </label>
                <input 
                  type="tel"
                  value={form.phone} 
                  onChange={(e) => setForm({ ...form, phone: e.target.value })} 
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
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Billing Address
              </label>
              <textarea
                rows="3"
                value={form.billingAddress}
                onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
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
                placeholder="Additional notes about the customer"
              />
            </div>
            <button 
              type="submit"
              className="btn" 
              style={{ 
                marginTop: '0.5rem',
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none',
                padding: '0.875rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600',
                transition: 'all 0.2s ease'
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
              ✨ Add Customer
            </button>
          </form>
        </div>
        {/* Right: Customers Table */}
        <div className="card" style={{ 
          padding: 0,
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden'
        }}>
          <div style={{ 
            padding: '1.5rem', 
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            background: 'rgba(255, 255, 255, 0.02)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h2 style={{ 
                  margin: 0, 
                  marginBottom: '0.5rem',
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
                  Customer Records
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                  {loading ? 'Loading...' : `${customers.length} customer${customers.length !== 1 ? 's' : ''} • Click cells to edit`}
                </p>
              </div>
              {saving && (
                <span style={{ 
                  color: '#22d3ee', 
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <span style={{ 
                    width: '12px', 
                    height: '12px', 
                    border: '2px solid rgba(34, 211, 238, 0.3)', 
                    borderTop: '2px solid #22d3ee', 
                    borderRadius: '50%', 
                    animation: 'spin 0.8s linear infinite'
                  }}></span>
                  Saving...
                </span>
              )}
            </div>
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
                <p style={{ margin: 0 }}>Loading customers...</p>
              </div>
            ) : customers.length === 0 ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>👥</div>
                <p style={{ margin: 0, fontSize: '1.1rem' }}>
                  No customers found. Add a customer using the form on the left.
                </p>
              </div>
            ) : (
              <table 
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  background: 'transparent',
                  color: '#e2e8f0'
                }}
              >
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)', position: 'sticky', top: 0, zIndex: 10 }}>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '150px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Name</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '180px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Email</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '130px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Phone</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '200px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Billing Address</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '200px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Notes</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '140px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Previous Balance</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '140px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Today's Purchase</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '120px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Total</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '140px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Received Amount</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '120px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Balance</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'center',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '120px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Invoices</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '130px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Created</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'center',
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '100px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c, index) => (
                    <tr 
                      key={c._id}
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
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          fontWeight: '500',
                          cursor: 'text',
                          color: '#e2e8f0'
                        }}
                        onClick={() => startEditing(c._id, 'name', c.name)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'name' ? (
                          <input
                            data-cell-id={`${c._id}-name`}
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'name')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'name')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{c.name}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          color: '#cbd5e1',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'email', c.contacts?.email)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'email' ? (
                          <input
                            data-cell-id={`${c._id}-email`}
                            type="email"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'email')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'email')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{c.contacts?.email || '-'}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          color: '#cbd5e1',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'phone', c.contacts?.phone)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'phone' ? (
                          <input
                            data-cell-id={`${c._id}-phone`}
                            type="tel"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'phone')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'phone')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{c.contacts?.phone || '-'}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          color: '#cbd5e1',
                          cursor: 'text',
                          fontSize: '0.875rem'
                        }}
                        onClick={() => startEditing(c._id, 'billingAddress', c.billingAddress)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'billingAddress' ? (
                          <textarea
                            data-cell-id={`${c._id}-billingAddress`}
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'billingAddress')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                saveCell(c._id, 'billingAddress');
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelEditing();
                              }
                            }}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              resize: 'vertical',
                              minHeight: '60px',
                              fontFamily: 'inherit'
                            }}
                            rows={2}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem', whiteSpace: 'pre-wrap' }}>
                            {c.billingAddress || '-'}
                          </span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          color: '#cbd5e1',
                          cursor: 'text',
                          fontSize: '0.875rem'
                        }}
                        onClick={() => startEditing(c._id, 'notes', c.notes)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'notes' ? (
                          <textarea
                            data-cell-id={`${c._id}-notes`}
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'notes')}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                saveCell(c._id, 'notes');
                              } else if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelEditing();
                              }
                            }}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              resize: 'vertical',
                              minHeight: '60px',
                              fontFamily: 'inherit'
                            }}
                            rows={2}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem', whiteSpace: 'pre-wrap' }}>
                            {c.notes || '-'}
                          </span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          textAlign: 'right',
                          fontFamily: 'monospace',
                          color: '#cbd5e1',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'previousBalance', c.previousBalance)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'previousBalance' ? (
                          <input
                            data-cell-id={`${c._id}-previousBalance`}
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'previousBalance')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'previousBalance')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              textAlign: 'right',
                              fontFamily: 'monospace'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{currency(c.previousBalance || 0)}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          textAlign: 'right',
                          fontFamily: 'monospace',
                          color: '#cbd5e1',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'todaysPurchase', c.todaysPurchase)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'todaysPurchase' ? (
                          <input
                            data-cell-id={`${c._id}-todaysPurchase`}
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'todaysPurchase')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'todaysPurchase')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              textAlign: 'right',
                              fontFamily: 'monospace'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{currency(c.todaysPurchase || 0)}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          textAlign: 'right',
                          fontFamily: 'monospace',
                          fontWeight: '600',
                          color: '#e2e8f0',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'total', c.total)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'total' ? (
                          <input
                            data-cell-id={`${c._id}-total`}
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => {
                              setEditValue(e.target.value);
                              // Update balance in real-time: Balance = Total - Received Amount
                              const newTotal = parseFloat(e.target.value) || 0;
                              const currentReceivedAmount = c.manualReceivedAmount !== null && c.manualReceivedAmount !== undefined 
                                ? c.manualReceivedAmount 
                                : c.receivedAmount || 0;
                              const newBalance = Math.max(newTotal - currentReceivedAmount, 0);
                              setCustomers(prev => prev.map(cust => 
                                cust._id === c._id 
                                  ? { ...cust, total: newTotal, balance: newBalance }
                                  : cust
                              ));
                            }}
                            onBlur={() => saveCell(c._id, 'total')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'total')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              textAlign: 'right',
                              fontFamily: 'monospace',
                              fontWeight: '600'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{currency(c.total || 0)}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          textAlign: 'right',
                          fontFamily: 'monospace',
                          color: '#86efac',
                          fontWeight: '500',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'receivedAmount', c.receivedAmount)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'receivedAmount' ? (
                          <input
                            data-cell-id={`${c._id}-receivedAmount`}
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => {
                              setEditValue(e.target.value);
                              // Automatically update balance in real-time: Balance = Total - Received Amount
                              const newReceivedAmount = parseFloat(e.target.value) || 0;
                              const currentTotal = c.manualTotal !== null && c.manualTotal !== undefined 
                                ? c.manualTotal 
                                : c.total || 0;
                              const newBalance = Math.max(currentTotal - newReceivedAmount, 0);
                              setCustomers(prev => prev.map(cust => 
                                cust._id === c._id 
                                  ? { ...cust, receivedAmount: newReceivedAmount, balance: newBalance }
                                  : cust
                              ));
                            }}
                            onBlur={() => saveCell(c._id, 'receivedAmount')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'receivedAmount')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              textAlign: 'right',
                              fontFamily: 'monospace'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{currency(c.receivedAmount || 0)}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)',
                          textAlign: 'right',
                          fontFamily: 'monospace',
                          fontWeight: '600',
                          color: (c.balance || 0) > 0 ? '#fca5a5' : '#86efac',
                          cursor: 'text'
                        }}
                        onClick={() => startEditing(c._id, 'balance', c.balance)}
                      >
                        {editingCell?.rowId === c._id && editingCell?.field === 'balance' ? (
                          <input
                            data-cell-id={`${c._id}-balance`}
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(c._id, 'balance')}
                            onKeyDown={(e) => handleKeyDown(e, c._id, 'balance')}
                            style={{
                              width: '100%',
                              border: '2px solid #22d3ee',
                              padding: '0.5rem',
                              fontSize: '0.9rem',
                              outline: 'none',
                              borderRadius: '6px',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)',
                              textAlign: 'right',
                              fontFamily: 'monospace',
                              fontWeight: '600',
                              color: parseFloat(editValue) > 0 ? '#fca5a5' : '#86efac'
                            }}
                          />
                        ) : (
                          <span style={{ display: 'block', minHeight: '1.5rem' }}>{currency(c.balance || 0)}</span>
                        )}
                      </td>
                      <td style={{ 
                        padding: '1rem 1.5rem', 
                        border: '1px solid rgba(226, 232, 240, 0.1)',
                        textAlign: 'center',
                        color: '#cbd5e1',
                        fontSize: '0.9rem'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'center' }}>
                          <span style={{ fontWeight: '600', color: '#e2e8f0' }}>
                            {c.invoiceCount || 0}
                          </span>
                          {c.lastInvoiceDate && (
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              Last: {new Date(c.lastInvoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ 
                        padding: '1rem 1.5rem', 
                        border: '1px solid rgba(226, 232, 240, 0.1)',
                        color: '#cbd5e1',
                        fontSize: '0.85rem'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <span style={{ color: '#e2e8f0' }}>
                            {c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN', { 
                              day: '2-digit', 
                              month: 'short', 
                              year: 'numeric' 
                            }) : '-'}
                          </span>
                          {c.updatedAt && c.updatedAt !== c.createdAt && (
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              Updated: {new Date(c.updatedAt).toLocaleDateString('en-IN', { 
                                day: '2-digit', 
                                month: 'short' 
                              })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ 
                        padding: '1rem 1.5rem', 
                        border: '1px solid rgba(226, 232, 240, 0.1)',
                        textAlign: 'center'
                      }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                          <button 
                            className="btn secondary" 
                            onClick={() => loadCustomerDetails(c._id)}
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
                            onClick={() => remove(c._id)}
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

      {/* Customer Details Modal */}
      {selectedCustomer && (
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
            padding: '2rem'
          }}
          onClick={() => {
            setSelectedCustomer(null);
            setCustomerInvoices([]);
          }}
        >
          <div 
            className="card"
            style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '900px',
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
              onClick={() => {
                setSelectedCustomer(null);
                setCustomerInvoices([]);
              }}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                cursor: 'pointer',
                fontSize: '0.9rem',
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
              ✕ Close
            </button>

            {/* Customer Header */}
            <div style={{ marginBottom: '2rem', paddingRight: '4rem' }}>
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
                {selectedCustomer.name}
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Customer Details & Transaction History
              </p>
            </div>

            {/* Customer Information Grid */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(2, 1fr)', 
              gap: '1.5rem',
              marginBottom: '2rem'
            }}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Email</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.contacts?.email || '-'}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Phone</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.contacts?.phone || '-'}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Invoices</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.invoiceCount || 0}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Last Invoice</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.lastInvoiceDate 
                    ? new Date(selectedCustomer.lastInvoiceDate).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric' 
                      })
                    : 'Never'}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Created Date</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                  {selectedCustomer.createdAt 
                    ? new Date(selectedCustomer.createdAt).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : '-'}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Last Updated</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                  {selectedCustomer.updatedAt 
                    ? new Date(selectedCustomer.updatedAt).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : '-'}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                gridColumn: 'span 2'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Billing Address</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                  {selectedCustomer.billingAddress || '-'}
                </p>
              </div>
              {selectedCustomer.notes && (
                <div style={{
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(226, 232, 240, 0.1)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  gridColumn: 'span 2'
                }}>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Notes</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                    {selectedCustomer.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Financial Summary */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(4, 1fr)', 
              gap: '1rem',
              marginBottom: '2rem'
            }}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Previous Balance</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#cbd5e1' }}>
                  {currency(selectedCustomer.previousBalance || 0)}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Purchase</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#e2e8f0' }}>
                  {currency(selectedCustomer.todaysPurchase || 0)}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#e2e8f0' }}>
                  {currency(selectedCustomer.total || 0)}
                </p>
              </div>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(226, 232, 240, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Balance</p>
                <p style={{ 
                  margin: 0, 
                  fontSize: '1.1rem', 
                  fontWeight: '700', 
                  color: (selectedCustomer.balance || 0) > 0 ? '#fca5a5' : '#86efac'
                }}>
                  {currency(selectedCustomer.balance || 0)}
                </p>
              </div>
            </div>

            {/* Customer Invoices */}
            <div>
              <h3 style={{ 
                margin: '0 0 1rem 0',
                fontSize: '1.25rem',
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
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Recent Invoices ({customerInvoices.length})
              </h3>
              
              {loadingInvoices ? (
                <div style={{ padding: '2rem', textAlign: 'center' }}>
                  <div style={{ 
                    width: '40px', 
                    height: '40px', 
                    border: '4px solid rgba(34, 211, 238, 0.2)', 
                    borderTop: '4px solid #22d3ee', 
                    borderRadius: '50%', 
                    animation: 'spin 1s linear infinite',
                    margin: '0 auto 1rem auto'
                  }}></div>
                  <p style={{ color: '#94a3b8' }}>Loading invoices...</p>
                </div>
              ) : customerInvoices.length === 0 ? (
                <div style={{ 
                  padding: '2rem', 
                  textAlign: 'center', 
                  background: 'rgba(255, 255, 255, 0.04)',
                  borderRadius: '12px',
                  border: '1px solid rgba(226, 232, 240, 0.1)'
                }}>
                  <p style={{ margin: 0, color: '#94a3b8' }}>No invoices found for this customer.</p>
                </div>
              ) : (
                <div style={{ 
                  background: 'rgba(255, 255, 255, 0.04)',
                  borderRadius: '12px',
                  border: '1px solid rgba(226, 232, 240, 0.1)',
                  overflow: 'hidden'
                }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'rgba(255, 255, 255, 0.06)' }}>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'left',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Date</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'left',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Invoice #</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'right',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Amount</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'center',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Status</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'right',
                          fontSize: '0.875rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerInvoices.slice(0, 10).map((inv, idx) => (
                        <tr 
                          key={inv._id}
                          style={{ 
                            borderBottom: idx < customerInvoices.slice(0, 10).length - 1 ? '1px solid rgba(226, 232, 240, 0.1)' : 'none',
                            transition: 'background 0.2s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent';
                          }}
                        >
                          <td style={{ padding: '0.875rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                            {new Date(inv.issuedAt).toLocaleDateString('en-IN')}
                          </td>
                          <td style={{ padding: '0.875rem 1rem', color: '#94a3b8', fontSize: '0.85rem', fontFamily: 'monospace' }}>
                            #{inv._id.slice(-8)}
                          </td>
                          <td style={{ padding: '0.875rem 1rem', textAlign: 'right', color: '#e2e8f0', fontWeight: '600', fontFamily: 'monospace' }}>
                            {currency(inv.totals?.total || 0)}
                          </td>
                          <td style={{ padding: '0.875rem 1rem', textAlign: 'center' }}>
                            <span style={{
                              padding: '0.3em 0.7em',
                              borderRadius: '6px',
                              fontSize: '0.75rem',
                              fontWeight: '600',
                              ...(inv.status === 'paid' 
                                ? { background: 'rgba(34, 197, 94, 0.2)', color: '#86efac', border: '1px solid rgba(34, 197, 94, 0.3)' }
                                : inv.status === 'partial'
                                ? { background: 'rgba(251, 191, 36, 0.2)', color: '#fde047', border: '1px solid rgba(251, 191, 36, 0.3)' }
                                : { background: 'rgba(59, 130, 246, 0.2)', color: '#93c5fd', border: '1px solid rgba(59, 130, 246, 0.3)' }
                              )
                            }}>
                              {inv.status}
                            </span>
                          </td>
                          <td style={{ 
                            padding: '0.875rem 1rem', 
                            textAlign: 'right', 
                            color: (inv.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac',
                            fontWeight: '600',
                            fontFamily: 'monospace'
                          }}>
                            {currency(inv.totals?.balance || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {customerInvoices.length > 10 && (
                    <div style={{ 
                      padding: '1rem', 
                      textAlign: 'center', 
                      borderTop: '1px solid rgba(226, 232, 240, 0.1)',
                      color: '#94a3b8',
                      fontSize: '0.875rem'
                    }}>
                      Showing 10 of {customerInvoices.length} invoices
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}
