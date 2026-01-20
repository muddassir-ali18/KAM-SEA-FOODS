import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function AccountantDashboardPage() {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const navigate = useNavigate();

  const formatCurrency = (amount) => {
    return `₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

  const handlePrintPreview = () => {
    const printData = invoices.map(inv => ({
      'Customer': inv.customerId?.name || 'Unknown',
      'Invoice ID': inv._id,
      'Issued Date': new Date(inv.issuedAt).toLocaleDateString(),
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
      const excelData = invoices.map(inv => ({
        'Customer': inv.customerId?.name || 'Unknown',
        'Invoice ID': inv._id,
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

  // Filter invoices
  const filteredTodaysInvoices = todaysInvoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv._id.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesSearch;
  });

  const filteredOldInvoices = oldInvoices.filter(inv => {
    const matchesSearch = !searchTerm || 
      (inv.customerId?.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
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
              Dashboard
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              View and manage all sales invoices
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button 
              className="btn secondary" 
              onClick={handlePrintPreview}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              🖨️ Print Preview
            </button>
            <button 
              className="btn secondary" 
              onClick={() => handleExport('xlsx')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              📊 Save as Excel
            </button>
            <button className="btn secondary" onClick={() => handleExport('csv')}>
              CSV
            </button>
            <button className="btn secondary" onClick={() => handleExport('pdf')}>
              PDF
            </button>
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
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', position: 'sticky', left: 0, zIndex: 5, background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.9) 0%, rgba(30, 41, 59, 0.7) 100%)', minWidth: '150px' }}>Customer</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '200px' }}>Products</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>B.NO</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '150px' }}>Entered By</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Due Date</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Prev. Balance</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Subtotal</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Expense</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Total</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Paid</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredTodaysInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredTodaysInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer',
                      background: 'transparent'
                    }}
                    onClick={(e) => {
                      // Don't navigate if clicking on status dropdown or its parent
                      if (e.target.closest('select') || e.target.closest('span[style*="cursor: pointer"]')) {
                        return;
                      }
                      navigate(`/accountant/invoices/${inv._id}`);
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem', position: 'sticky', left: 0, zIndex: 4, background: index % 2 === 0 ? '#1e293b' : '#1e293b' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.875rem', maxWidth: '300px', verticalAlign: 'top' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.875rem', position: 'sticky', left: 0, zIndex: 4, background: index % 2 === 0 ? '#1e293b' : '#1e293b' }}>
                      {inv.billNumber || '-'}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.875rem' }}>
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
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.dueAt ? new Date(inv.dueAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#fde047', fontSize: '0.9rem', fontWeight: '600' }}>
                      {currency(inv.customerId?.previousBalance || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.expense || inv.expense || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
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
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', position: 'sticky', left: 0, zIndex: 5, background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.9) 0%, rgba(30, 41, 59, 0.7) 100%)', minWidth: '150px' }}>Customer</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '200px' }}>Products</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>B.NO</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '150px' }}>Entered By</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Due Date</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Prev. Balance</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Subtotal</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Expense</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Total</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Paid</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'right', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {filteredOldInvoices.map((inv, index) => (
                  <tr 
                    key={inv._id}
                    style={{
                      borderBottom: index < filteredOldInvoices.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                      transition: 'all 0.2s ease',
                      cursor: 'pointer',
                      background: 'transparent'
                    }}
                    onClick={(e) => {
                      // Don't navigate if clicking on status dropdown or its parent
                      if (e.target.closest('select') || e.target.closest('span[style*="cursor: pointer"]')) {
                        return;
                      }
                      navigate(`/accountant/invoices/${inv._id}`);
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem', position: 'sticky', left: 0, zIndex: 4, background: index % 2 === 0 ? '#1e293b' : '#1e293b' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </strong>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.875rem', maxWidth: '300px', verticalAlign: 'top' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.875rem', position: 'sticky', left: 0, zIndex: 4, background: index % 2 === 0 ? '#1e293b' : '#1e293b' }}>
                      {inv.billNumber || '-'}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.875rem' }}>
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
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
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
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {new Date(inv.issuedAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      })}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {inv.dueAt ? new Date(inv.dueAt).toLocaleDateString('en-IN', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                      }) : '-'}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#fde047', fontSize: '0.9rem', fontWeight: '600' }}>
                      {currency(inv.customerId?.previousBalance || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.subtotal || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#fca5a5', fontSize: '0.9rem' }}>
                      {currency(inv.totals?.expense || inv.expense || 0)}
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </strong>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                      <span style={{ 
                        color: '#86efac',
                        fontSize: '0.95rem',
                        fontWeight: '600'
                      }}>
                        {currency(inv.totals?.paid || 0)}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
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
