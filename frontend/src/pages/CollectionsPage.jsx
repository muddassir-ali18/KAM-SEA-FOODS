import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import {
  customerFinancialsCacheKey,
  fetchCustomerFinancials,
  fetchCustomersLite,
  invalidateCache
} from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { collectionAppliedAmount } from '../utils/collectionAmount.js';

export default function CollectionsPage() {
  const { user } = useAuth();
  const showEnteredBy = user?.role === 'admin';
  const [collections, setCollections] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [form, setForm] = useState({
    customerId: '',
    amount: '',
    discount: '',
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'cash',
    notes: '',
    invoiceId: ''
  });
  const [editingId, setEditingId] = useState(null);
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState('');
  const [selectedCustomerFinancials, setSelectedCustomerFinancials] = useState(null);
  const [balanceLoading, setBalanceLoading] = useState(false);

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const formatDate = (date) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  };

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const [collectionsRes, customersData] = await Promise.all([
        api.get('/collections'),
        fetchCustomersLite()
      ]);
      setCollections(collectionsRes.data || []);
      setCustomers(sortByName(customersData || []));
    } catch (err) {
      if (err.response?.status === 401) return;
      setError(err.response?.data?.message || 'Failed to load collections');
      console.error('Error loading collections:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const resetForm = () => {
    setForm({
      customerId: '',
      amount: '',
      discount: '',
      paymentDate: new Date().toISOString().split('T')[0],
      paymentMethod: 'cash',
      notes: '',
      invoiceId: ''
    });
    setFormError('');
    setSelectedCustomerFinancials(null);
    setEditingId(null);
  };

  const matchCustomerId = (a, b) => String(a ?? '') === String(b ?? '');

  const applyCustomerFinancials = (customer) => {
    if (!customer) {
      setSelectedCustomerFinancials(null);
      return;
    }
    const previousBalance =
      customer.previousBalance ??
      customer.manualPreviousBalance ??
      0;
    const balanceDue =
      customer.manualBalance != null && customer.manualBalance !== undefined
        ? customer.manualBalance
        : customer.balance != null
          ? customer.balance
          : previousBalance;
    setSelectedCustomerFinancials({
      previousBalance: Number(previousBalance) || 0,
      balanceDue: Number(balanceDue) || 0
    });
  };

  // Refresh customer balances when selection changes (avoid stale cache / id mismatch)
  useEffect(() => {
    if (!form.customerId) {
      setSelectedCustomerFinancials(null);
      return;
    }
    const fromList = customers.find((c) => matchCustomerId(c._id, form.customerId));
    if (fromList) applyCustomerFinancials(fromList);

    let cancelled = false;
    (async () => {
      try {
        setBalanceLoading(true);
        const fresh = await fetchCustomerFinancials(form.customerId);
        if (cancelled) return;
        applyCustomerFinancials(fresh);
        if (fresh) {
          setCustomers((prev) =>
            sortByName(
              prev.map((c) =>
                matchCustomerId(c._id, form.customerId) ? { ...c, ...fresh } : c
              )
            )
          );
        }
      } catch (err) {
        if (!cancelled && err.response?.status !== 401) {
          console.error('Error loading customer balance:', err);
        }
      } finally {
        if (!cancelled) setBalanceLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [form.customerId]);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.customerId || !form.amount) {
      setFormError('Please fill all required fields');
      return;
    }

    setFormLoading(true);
    setFormError('');

    try {
      const amount = parseFloat(form.amount);
      const discount = form.discount === '' || form.discount == null ? 0 : parseFloat(form.discount);
      if (!Number.isFinite(amount) || amount < 0) {
        setFormError('Enter a valid amount');
        setFormLoading(false);
        return;
      }
      if (!Number.isFinite(discount) || discount < 0) {
        setFormError('Enter a valid discount');
        setFormLoading(false);
        return;
      }
      if (discount > amount) {
        setFormError('Discount cannot be greater than amount');
        setFormLoading(false);
        return;
      }
      const payload = {
        customerId: form.customerId,
        amount,
        discount,
        paymentDate: form.paymentDate,
        paymentMethod: form.paymentMethod,
        notes: form.notes || '',
        invoiceId: form.invoiceId?.trim() ? form.invoiceId.trim() : null
      };
      if (editingId) {
        await api.put(`/collections/${editingId}`, payload);
      } else {
        await api.post('/collections', payload);
      }
      const savedCustomerId = form.customerId;
      resetForm();
      setShowAddForm(false);
      invalidateCache('customers', 'customers-lite', customerFinancialsCacheKey(savedCustomerId));
      const [collectionsRes, customersData] = await Promise.all([
        api.get('/collections'),
        fetchCustomersLite()
      ]);
      setCollections(collectionsRes.data || []);
      setCustomers(sortByName(customersData || []));
    } catch (err) {
      setFormError(
        err.response?.data?.message ||
          (editingId ? 'Failed to update collection' : 'Failed to create collection')
      );
      console.error('Error saving collection:', err);
    } finally {
      setFormLoading(false);
    }
  };

  const editCollection = (collection) => {
    setForm({
      customerId: collection.customerId?._id || collection.customerId || '',
      amount: String(collection.amount ?? ''),
      discount:
        collection.discount != null && collection.discount !== '' ? String(collection.discount) : '',
      paymentDate: collection.paymentDate
        ? new Date(collection.paymentDate).toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0],
      paymentMethod: collection.paymentMethod || 'cash',
      notes: collection.notes || '',
      invoiceId: collection.invoiceId?._id || collection.invoiceId || ''
    });
    setEditingId(collection._id);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (id) => {
    if (!confirm('Delete this collection entry?')) return;
    try {
      await api.delete(`/collections/${id}`);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const handlePrintPreview = () => {
    const printData = filteredCollections.map((c) => {
      const row = {
        Customer: c.customerId?.name || 'Unknown',
        Amount: c.amount || 0,
        Discount: c.discount || 0,
        'Net Received': collectionAppliedAmount(c),
        'Payment Date': formatDate(c.paymentDate),
        'Payment Method': c.paymentMethod || 'cash',
        Notes: c.notes || ''
      };
      if (showEnteredBy) row['Entered By'] = c.enteredBy?.username || 'Unknown';
      return row;
    });
    printPreview(printData, 'Collections');
  };

  const handleExport = () => {
    const excelData = filteredCollections.map((c) => {
      const row = {
        Customer: c.customerId?.name || 'Unknown',
        Amount: c.amount || 0,
        Discount: c.discount || 0,
        'Net Received': collectionAppliedAmount(c),
        'Payment Date': formatDate(c.paymentDate),
        'Payment Method': c.paymentMethod || 'cash',
        Notes: c.notes || ''
      };
      if (showEnteredBy) {
        row['Entered By'] = c.enteredBy?.username || 'Unknown';
        row.Role = c.enteredBy?.role || '';
      }
      return row;
    });
    exportToExcel(excelData, 'collections', Object.keys(excelData[0] || {}));
  };

  // Filter collections based on search term
  const filteredCollections = collections.filter(c => {
    if (!searchTerm) return true;
    const search = searchTerm.toLowerCase();
    return (
      (c.customerId?.name || '').toLowerCase().includes(search) ||
      (showEnteredBy && (c.enteredBy?.username || '').toLowerCase().includes(search)) ||
      (c.paymentMethod || '').toLowerCase().includes(search) ||
      (c.notes || '').toLowerCase().includes(search)
    );
  });

  // Calculate summary statistics
  const summary = collections.reduce((acc, c) => {
    acc.totalAmount += collectionAppliedAmount(c);
    acc.totalDiscount += Number(c.discount) || 0;
    acc.totalCount += 1;
    return acc;
  }, { totalAmount: 0, totalDiscount: 0, totalCount: 0 });

  if (loading && collections.length === 0) {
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
          <p style={{ color: '#94a3b8' }}>Loading collections...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <style>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
      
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
              Collections
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Record payments received from customers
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
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Net Collected</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
              {currency(summary.totalAmount)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(234, 179, 8, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Discount</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#facc15' }}>
              {currency(summary.totalDiscount)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Entries</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#60a5fa' }}>
              {summary.totalCount}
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

      {/* Search and Add Collection Section */}
      <div style={{ 
        display: 'flex', 
        flexDirection: 'column',
        gap: '1.5rem'
      }}>
        {/* Search Bar and Add Button */}
        <div style={{
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ flex: 1, minWidth: '300px', position: 'relative' }}>
            <input
              type="text"
              placeholder={showEnteredBy ? '🔍 Search by customer, entered by, payment method, or notes...' : '🔍 Search by customer, payment method, or notes...'}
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
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="btn"
            style={{
              background: showAddForm ? 'linear-gradient(90deg, #1d4ed8, #1e40af)' : 'linear-gradient(90deg, #2563eb, #22d3ee)',
              border: 'none',
              padding: '0.875rem 1.75rem',
              borderRadius: '12px',
              fontWeight: '600',
              fontSize: '0.95rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              whiteSpace: 'nowrap'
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
            {showAddForm ? '✕ Close Form' : '✨ Add Collection'}
          </button>
        </div>

        {/* Add Collection Form - Collapsible */}
        {showAddForm && (
          <div className="card" style={{ 
            width: '100%',
            background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.1) 0%, rgba(34, 211, 238, 0.05) 100%)',
            border: '2px solid rgba(37, 99, 235, 0.2)',
            borderRadius: '16px',
            padding: '2.5rem',
            boxShadow: '0 20px 40px rgba(37, 99, 235, 0.2)',
            animation: 'slideDown 0.3s ease-out'
          }}>
            <h2 style={{ 
              margin: '0 0 2rem 0',
              fontSize: '1.75rem',
              fontWeight: '800',
              color: '#e2e8f0',
              borderBottom: '2px solid rgba(226, 232, 240, 0.2)',
              paddingBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              <span style={{ 
                width: '5px', 
                height: '28px', 
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                borderRadius: '3px',
                display: 'inline-block'
              }}></span>
              {editingId ? 'Edit Collection' : 'Add New Collection'}
            </h2>
            {formError && (
              <div style={{ 
                background: 'rgba(239, 68, 68, 0.15)', 
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '8px',
                padding: '1rem',
                marginBottom: '1.5rem'
              }}>
                <p style={{ color: '#fca5a5', margin: 0, fontSize: '0.9rem' }}>{formError}</p>
              </div>
            )}
            <form style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} onSubmit={submit}>
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Customer *
                </label>
                <select
                  value={form.customerId}
                  onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                  required
                >
                  <option value="">Select Customer</option>
                  {customers.map(c => (
                    <option key={c._id} value={c._id} style={{ background: '#1e293b', color: '#e2e8f0' }}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {form.customerId && (
                  <div style={{
                    marginTop: '0.75rem',
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(250, 204, 21, 0.1)',
                    border: '1px solid rgba(250, 204, 21, 0.2)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem'
                  }}>
                    {balanceLoading && !selectedCustomerFinancials ? (
                      <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Loading balance…</span>
                    ) : selectedCustomerFinancials ? (
                      <>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.9rem', color: '#cbd5e1', fontWeight: '600' }}>
                            Previous balance:
                          </span>
                          <span style={{ fontSize: '1rem', color: '#fde047', fontWeight: '700', fontFamily: 'monospace' }}>
                            {currency(selectedCustomerFinancials.previousBalance)}
                          </span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.9rem', color: '#cbd5e1', fontWeight: '600' }}>
                            Balance due:
                          </span>
                          <span style={{
                            fontSize: '1.1rem',
                            color: selectedCustomerFinancials.balanceDue > 0 ? '#fca5a5' : '#86efac',
                            fontWeight: '700',
                            fontFamily: 'monospace'
                          }}>
                            {currency(selectedCustomerFinancials.balanceDue)}
                          </span>
                        </div>
                      </>
                    ) : (
                      <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>Could not load balance for this customer.</span>
                    )}
                  </div>
                )}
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
                    Amount *
                  </label>
                  <input 
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.amount} 
                    onChange={(e) => setForm({ ...form, amount: e.target.value })} 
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
                <div>
                  <label style={{ 
                    display: 'block', 
                    marginBottom: '0.5rem',
                    fontSize: '0.9rem',
                    fontWeight: '600',
                    color: '#cbd5e1'
                  }}>
                    Payment Date *
                  </label>
                  <input 
                    type="date"
                    value={form.paymentDate} 
                    onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} 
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
              </div>
              <div>
                <label style={{
                  display: 'block',
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Discount
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.discount}
                  onChange={(e) => setForm({ ...form, discount: e.target.value })}
                  placeholder="0"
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
                />
                <p style={{ margin: '0.4rem 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                  Net applied:{' '}
                  {currency(
                    collectionAppliedAmount({
                      amount: parseFloat(form.amount) || 0,
                      discount: form.discount === '' ? 0 : parseFloat(form.discount) || 0
                    })
                  )}
                </p>
              </div>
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
                >
                  <option value="cash" style={{ background: '#1e293b', color: '#e2e8f0' }}>Cash</option>
                  <option value="bank" style={{ background: '#1e293b', color: '#e2e8f0' }}>Bank</option>
                  <option value="upi" style={{ background: '#1e293b', color: '#e2e8f0' }}>UPI</option>
                  <option value="cheque" style={{ background: '#1e293b', color: '#e2e8f0' }}>Cheque</option>
                  <option value="other" style={{ background: '#1e293b', color: '#e2e8f0' }}>Other</option>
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
                disabled={formLoading}
                style={{
                  background: formLoading ? 'rgba(37, 99, 235, 0.5)' : 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  border: 'none',
                  padding: '0.875rem 1.5rem',
                  borderRadius: '10px',
                  fontWeight: '600',
                  fontSize: '0.95rem',
                  cursor: formLoading ? 'not-allowed' : 'pointer',
                  transition: 'all 0.2s ease',
                  alignSelf: 'flex-start'
                }}
                onMouseEnter={(e) => {
                  if (!formLoading) {
                    e.target.style.transform = 'translateY(-2px)';
                    e.target.style.boxShadow = '0 6px 12px rgba(37, 99, 235, 0.35)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.target.style.transform = 'translateY(0)';
                  e.target.style.boxShadow = '0 4px 6px rgba(37, 99, 235, 0.25)';
                }}
              >
                {formLoading ? 'Submitting...' : editingId ? 'Update Collection' : 'Submit Collection'}
              </button>
            </form>
          </div>
        )}

        {/* Collections Table */}
        <div className="card" style={{ 
          padding: 0,
          width: '100%',
          maxWidth: '100%',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.6) 100%)',
          border: '2px solid rgba(226, 232, 240, 0.2)',
          borderRadius: '16px',
          boxShadow: '0 20px 40px rgba(0, 0, 0, 0.4)',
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
                  Collection Records
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                  {loading ? 'Loading...' : searchTerm 
                    ? `${filteredCollections.length} of ${collections.length} collection${collections.length !== 1 ? 's' : ''} found`
                    : `${collections.length} collection${collections.length !== 1 ? 's' : ''}`}
                </p>
              </div>
            </div>
          </div>
          <div style={{ 
            overflowX: 'hidden', 
            overflowY: 'visible',
            width: '100%',
            background: 'rgba(15, 23, 42, 0.3)'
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
                <p style={{ margin: 0 }}>Loading collections...</p>
              </div>
            ) : filteredCollections.length === 0 ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>💵</div>
                <p style={{ margin: 0, fontSize: '1.1rem', marginBottom: '0.5rem' }}>
                  {searchTerm ? 'No collections found matching your search.' : 'No collections found.'}
                </p>
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    style={{
                      marginTop: '1rem',
                      padding: '0.5rem 1rem',
                      background: 'rgba(37, 99, 235, 0.2)',
                      border: '1px solid rgba(37, 99, 235, 0.3)',
                      borderRadius: '8px',
                      color: '#60a5fa',
                      cursor: 'pointer',
                      fontSize: '0.875rem',
                      fontWeight: '600'
                    }}
                  >
                    Clear Search
                  </button>
                )}
                {!searchTerm && (
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.9rem' }}>
                    Add a collection using the form above.
                  </p>
                )}
              </div>
            ) : (
              <table className="table" style={{ margin: 0 }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Customer</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Amount</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Payment Date</th>
                    <th style={{
                      padding: '0.75rem 1rem',
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
                      textAlign: 'right',
                      color: '#cbd5e1',
                      fontWeight: '600',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Discount</th>
                    <th style={{
                      padding: '0.75rem 1rem',
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
                      textAlign: 'right',
                      color: '#cbd5e1',
                      fontWeight: '600',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Net</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Payment Method</th>
                    {showEnteredBy && (
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Entered By</th>
                    )}
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Notes</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'center',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.875rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCollections.map((c, index) => (
                    <tr 
                      key={c._id}
                      style={{ 
                        borderBottom: index < filteredCollections.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                        transition: 'all 0.2s ease'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        fontWeight: '600',
                        color: '#e2e8f0'
                      }}>
                        {c.customerId?.name || 'Unknown'}
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        fontWeight: '700',
                        color: '#86efac'
                      }}>
                        {currency(c.amount)}
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        color: '#cbd5e1',
                        fontSize: '0.875rem'
                      }}>
                        {formatDate(c.paymentDate)}
                      </td>
                      <td style={{
                        padding: '0.75rem 1rem',
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        color: '#facc15'
                      }}>
                        {currency(c.discount || 0)}
                      </td>
                      <td style={{
                        padding: '0.75rem 1rem',
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        fontWeight: '700',
                        color: '#86efac'
                      }}>
                        {currency(collectionAppliedAmount(c))}
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        color: '#cbd5e1',
                        textTransform: 'capitalize'
                      }}>
                        {c.paymentMethod || 'cash'}
                      </td>
                      {showEnteredBy && (
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        color: '#e2e8f0'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <span style={{ fontWeight: '600' }}>{c.enteredBy?.username || 'Unknown'}</span>
                          <span style={{ fontSize: '0.75rem', color: '#94a3b8', textTransform: 'capitalize' }}>
                            {c.enteredBy?.role || ''}
                          </span>
                        </div>
                      </td>
                      )}
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        color: '#cbd5e1',
                        fontSize: '0.875rem'
                      }}>
                        {c.notes || '-'}
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem',
                        textAlign: 'center'
                      }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                        <button 
                          className="btn secondary" 
                          onClick={() => editCollection(c)}
                          style={{ 
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem'
                          }}
                        >
                          Edit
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
    </div>
  );
}

