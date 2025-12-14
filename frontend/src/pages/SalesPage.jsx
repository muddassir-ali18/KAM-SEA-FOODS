import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { Link } from 'react-router-dom';
import { exportToExcel } from '../utils/excel.js';

export default function SalesPage() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editingStatus, setEditingStatus] = useState(null); // { invoiceId, status }
  const [updating, setUpdating] = useState(false);

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const handleStatusChange = async (inv, newStatus) => {
    if (newStatus === inv.status) {
      setEditingStatus(null);
      return;
    }

    // If status is changed to "partial", prompt for partial payment amount
    if (newStatus === 'partial') {
      console.log('Partial status selected, preparing prompt...');
      const total = inv.totals?.total || 0;
      const currentPaid = inv.totals?.paid || 0;
      const maxAmount = total - currentPaid;
      
      // Use requestAnimationFrame to ensure prompt appears after React state update
      requestAnimationFrame(() => {
        console.log('Showing prompt now...');
        const paidAmount = prompt(
          `Enter partial payment amount:\n\nTotal Invoice: ${formatCurrency(total)}\nAlready Paid: ${formatCurrency(currentPaid)}\nRemaining Balance: ${formatCurrency(maxAmount)}\n\nEnter the ADDITIONAL amount being paid now:`,
          maxAmount > 0 ? String(maxAmount) : '0'
        );
        
        console.log('Prompt result:', paidAmount);
        
        if (paidAmount === null || paidAmount === '') {
          // User cancelled, reset status
          setEditingStatus({ invoiceId: inv._id, status: inv.status });
          return;
        }
        
        const additionalPaid = parseFloat(paidAmount) || 0;
        
        if (isNaN(additionalPaid) || additionalPaid < 0 || additionalPaid > maxAmount) {
          alert('Invalid amount. Please enter a value between 0 and ' + formatCurrency(maxAmount));
          setEditingStatus({ invoiceId: inv._id, status: inv.status });
          return;
        }
        
        // Add the additional payment to the existing paid amount
        const newTotalPaid = currentPaid + additionalPaid;
        
        (async () => {
          try {
            setUpdating(true);
            const customerId = typeof inv.customerId === 'object' && inv.customerId?._id 
              ? inv.customerId._id 
              : inv.customerId;
            
            await api.put(`/invoices/${inv._id}`, {
              customerId: customerId,
              items: inv.items || [],
              status: 'partial',
              issuedAt: inv.issuedAt,
              dueAt: inv.dueAt,
              paid: newTotalPaid
            });
            await loadInvoices();
            setEditingStatus(null);
          } catch (err) {
            alert('Error updating status: ' + (err.response?.data?.message || err.message));
            setEditingStatus({ invoiceId: inv._id, status: inv.status });
          } finally {
            setUpdating(false);
          }
        })();
      });
    } else {
      // For other statuses, proceed normally
      try {
        setUpdating(true);
        const customerId = typeof inv.customerId === 'object' && inv.customerId?._id 
          ? inv.customerId._id 
          : inv.customerId;
        
        await api.put(`/invoices/${inv._id}`, {
          customerId: customerId,
          items: inv.items || [],
          status: newStatus,
          issuedAt: inv.issuedAt,
          dueAt: inv.dueAt
        });
        await loadInvoices();
        setEditingStatus(null);
      } catch (err) {
        alert('Error updating status: ' + (err.response?.data?.message || err.message));
        setEditingStatus({ invoiceId: inv._id, status: inv.status });
      } finally {
        setUpdating(false);
      }
    }
  };

  const loadInvoices = async () => {
    try {
      setLoading(true);
      const res = await api.get('/invoices');
      setInvoices(res.data || []);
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

  const handleExport = async (format) => {
    if (format === 'xlsx') {
      const excelData = invoices.map(inv => ({
        'Customer': inv.customerId?.name || 'Unknown',
        'Invoice ID': inv._id,
        'Status': inv.status,
        'Issued Date': new Date(inv.issuedAt).toLocaleDateString(),
        'Due Date': inv.dueAt ? new Date(inv.dueAt).toLocaleDateString() : '',
        'Subtotal': inv.totals?.subtotal || 0,
        'Tax': inv.totals?.tax || 0,
        'Total': inv.totals?.total || 0,
        'Paid': inv.totals?.paid || 0,
        'Balance': inv.totals?.balance || 0
      }));
      exportToExcel(excelData, 'invoices', Object.keys(excelData[0] || {}));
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

  const todaysInvoices = invoices.filter(inv => {
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() === today.getTime();
  });

  const oldInvoices = invoices.filter(inv => {
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() < today.getTime();
  });

  // Calculate summary statistics for all invoices
  const summary = invoices.reduce((acc, inv) => {
    acc.totalRevenue += inv.totals?.total || 0;
    acc.totalCollected += inv.totals?.paid || 0;
    acc.totalBalance += inv.totals?.balance || 0;
    acc.counts[inv.status] = (acc.counts[inv.status] || 0) + 1;
    return acc;
  }, { totalRevenue: 0, totalCollected: 0, totalBalance: 0, counts: {} });

  // Calculate today's sales statistics
  const todaysSummary = todaysInvoices.reduce((acc, inv) => {
    acc.totalRevenue += inv.totals?.total || 0;
    acc.totalCollected += inv.totals?.paid || 0;
    acc.totalBalance += inv.totals?.balance || 0;
    acc.counts[inv.status] = (acc.counts[inv.status] || 0) + 1;
    return acc;
  }, { totalRevenue: 0, totalCollected: 0, totalBalance: 0, counts: {} });

  // Filter invoices
  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv._id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Filter today's and old invoices separately
  const filteredTodaysInvoices = todaysInvoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv._id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredOldInvoices = oldInvoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv._id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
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
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading invoices...</p>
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
              Sales
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage and track all your invoices
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Link 
              className="btn" 
              to="/invoices/new"
              style={{
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                color: '#fff',
                border: 'none',
                padding: '0.75rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.2s ease',
                boxShadow: '0 4px 6px rgba(37, 99, 235, 0.25)'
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
              <span>✨</span> New Invoice
            </Link>
            <Link 
              className="btn secondary" 
              to="/sales/analytics"
              style={{ textDecoration: 'none' }}
            >
              📊 Analytics
            </Link>
            <button 
              className="btn secondary" 
              onClick={() => handleExport('xlsx')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              📊 Excel
            </button>
            <button className="btn secondary" onClick={() => handleExport('csv')}>
              CSV
            </button>
            <button className="btn secondary" onClick={() => handleExport('pdf')}>
              PDF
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
              border: '1px solid rgba(34, 211, 238, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Revenue</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#22d3ee' }}>
                {currency(todaysSummary.totalRevenue)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(34, 211, 238, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Collected</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
                {currency(todaysSummary.totalCollected)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(34, 211, 238, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Outstanding</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fde047' }}>
                {currency(todaysSummary.totalBalance)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(34, 211, 238, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Invoices</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {todaysInvoices.length}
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
                {currency(summary.totalRevenue)}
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
                {currency(summary.totalCollected)}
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Invoices</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {invoices.length}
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
              placeholder="🔍 Search by customer or invoice ID..."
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
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{
              padding: '0.75rem 1rem',
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(226, 232, 240, 0.12)',
              borderRadius: '10px',
              color: '#e2e8f0',
              fontSize: '0.95rem',
              cursor: 'pointer',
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
            <option value="all">All Status</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="sent">Sent</option>
          </select>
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
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Invoice #</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Issued</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredTodaysInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredTodaysInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1.25rem 1.5rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      #{inv._id.slice(-8)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      {editingStatus?.invoiceId === inv._id ? (
                        <select
                          value={editingStatus.status}
                          onChange={(e) => {
                            const newStatus = e.target.value;
                            setEditingStatus({ ...editingStatus, status: newStatus });
                            handleStatusChange(inv, newStatus);
                          }}
                          onBlur={() => {
                            // Only reset if status hasn't changed (user clicked away without changing)
                            if (editingStatus.status === inv.status) {
                              setEditingStatus(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.target.blur();
                            } else if (e.key === 'Escape') {
                              setEditingStatus(null);
                            }
                          }}
                          autoFocus
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            background: editingStatus.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' : 
                                        editingStatus.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' : 
                                        'rgba(239, 68, 68, 0.2)',
                            color: editingStatus.status === 'paid' ? '#86efac' : 
                                   editingStatus.status === 'partial' ? '#fde047' : '#fca5a5',
                            border: `2px solid #22d3ee`,
                            outline: 'none',
                            cursor: 'pointer',
                            boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)'
                          }}
                        >
                          <option value="draft">Draft</option>
                          <option value="sent">Sent</option>
                          <option value="paid">Paid</option>
                          <option value="partial">Partial</option>
                          <option value="overdue">Overdue</option>
                        </select>
                      ) : (
                        <span 
                          style={{ 
                            display: 'inline-block',
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            background: inv.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' : 
                                        inv.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' : 
                                        'rgba(239, 68, 68, 0.2)',
                            color: inv.status === 'paid' ? '#86efac' : 
                                   inv.status === 'partial' ? '#fde047' : '#fca5a5',
                            border: `1px solid ${inv.status === 'paid' ? 'rgba(34, 197, 94, 0.3)' : 
                                    inv.status === 'partial' ? 'rgba(251, 191, 36, 0.3)' : 
                                    'rgba(239, 68, 68, 0.3)'}`,
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}
                          onClick={() => setEditingStatus({ invoiceId: inv._id, status: inv.status })}
                          onMouseEnter={(e) => {
                            e.target.style.transform = 'scale(1.05)';
                            e.target.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)';
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.transform = 'scale(1)';
                            e.target.style.boxShadow = 'none';
                          }}
                        >
                          {inv.status}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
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
              {searchTerm || statusFilter !== 'all' 
                ? 'No old invoices match your filters' 
                : 'No old invoices found.'}
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Customer</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Invoice #</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Status</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Issued</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Entered By</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Total</th>
                  <th style={{ padding: '1.25rem 1.5rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.875rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredOldInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredOldInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <td style={{ padding: '1.25rem 1.5rem' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem', fontFamily: 'monospace' }}>
                      #{inv._id.slice(-8)}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'center' }}>
                      {editingStatus?.invoiceId === inv._id ? (
                        <select
                          value={editingStatus.status}
                          onChange={(e) => {
                            const newStatus = e.target.value;
                            setEditingStatus({ ...editingStatus, status: newStatus });
                            handleStatusChange(inv, newStatus);
                          }}
                          onBlur={() => {
                            // Only reset if status hasn't changed (user clicked away without changing)
                            if (editingStatus.status === inv.status) {
                              setEditingStatus(null);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.target.blur();
                            } else if (e.key === 'Escape') {
                              setEditingStatus(null);
                            }
                          }}
                          autoFocus
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            background: editingStatus.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' : 
                                        editingStatus.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' : 
                                        'rgba(239, 68, 68, 0.2)',
                            color: editingStatus.status === 'paid' ? '#86efac' : 
                                   editingStatus.status === 'partial' ? '#fde047' : '#fca5a5',
                            border: `2px solid #22d3ee`,
                            outline: 'none',
                            cursor: 'pointer',
                            boxShadow: '0 0 0 3px rgba(34, 211, 238, 0.15)'
                          }}
                        >
                          <option value="draft">Draft</option>
                          <option value="sent">Sent</option>
                          <option value="paid">Paid</option>
                          <option value="partial">Partial</option>
                          <option value="overdue">Overdue</option>
                        </select>
                      ) : (
                        <span 
                          style={{ 
                            display: 'inline-block',
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            textTransform: 'uppercase',
                            letterSpacing: '0.05em',
                            background: inv.status === 'paid' ? 'rgba(34, 197, 94, 0.2)' : 
                                        inv.status === 'partial' ? 'rgba(251, 191, 36, 0.2)' : 
                                        'rgba(239, 68, 68, 0.2)',
                            color: inv.status === 'paid' ? '#86efac' : 
                                   inv.status === 'partial' ? '#fde047' : '#fca5a5',
                            border: `1px solid ${inv.status === 'paid' ? 'rgba(34, 197, 94, 0.3)' : 
                                    inv.status === 'partial' ? 'rgba(251, 191, 36, 0.3)' : 
                                    'rgba(239, 68, 68, 0.3)'}`,
                            cursor: 'pointer',
                            transition: 'all 0.2s ease'
                          }}
                          onClick={() => setEditingStatus({ invoiceId: inv._id, status: inv.status })}
                          onMouseEnter={(e) => {
                            e.target.style.transform = 'scale(1.05)';
                            e.target.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.2)';
                          }}
                          onMouseLeave={(e) => {
                            e.target.style.transform = 'scale(1)';
                            e.target.style.boxShadow = 'none';
                          }}
                        >
                          {inv.status}
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                      <span style={{ 
                        display: 'inline-block',
                        padding: '0.25rem 0.75rem',
                        borderRadius: '6px',
                        background: inv.createdBy?.role === 'accountant' ? 'rgba(251, 191, 36, 0.15)' : 'rgba(34, 211, 238, 0.15)',
                        color: inv.createdBy?.role === 'accountant' ? '#fde047' : '#22d3ee',
                        fontWeight: '500',
                        fontSize: '0.8rem'
                      }}>
                        {inv.createdBy?.username || 'Admin'}
                      </span>
                    </td>
                    <td style={{ padding: '1.25rem 1.5rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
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
    </div>
  );
}

