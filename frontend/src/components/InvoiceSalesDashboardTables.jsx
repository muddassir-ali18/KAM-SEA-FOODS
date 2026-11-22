import { memo, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

function InvoiceSalesDashboardTables({
  invoices = [],
  searchTerm = '',
  invoiceLinkBase = '/invoices',
  showEnteredBy = false,
  serverPaginated = false,
}) {
  const navigate = useNavigate();

  const currency = (amount = 0) =>
    Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const todaysInvoices = useMemo(() => invoices.filter((inv) => {
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() === today.getTime();
  }), [invoices, today]);

  const oldInvoices = useMemo(() => invoices.filter((inv) => {
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate.getTime() < today.getTime();
  }), [invoices, today]);

  const matchesSearch = (inv) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return (
      (inv.customerId?.name || '').toLowerCase().includes(q) ||
      inv._id.toLowerCase().includes(q)
    );
  };

  const filteredTodaysInvoices = todaysInvoices.filter(matchesSearch);
  const filteredOldInvoices = oldInvoices.filter(matchesSearch);

  if (!filteredTodaysInvoices.length && !filteredOldInvoices.length) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
        <p style={{ margin: 0 }}>No invoices match your filters on this page.</p>
        {serverPaginated && !searchTerm ? (
          <p style={{ margin: '0.75rem 0 0', fontSize: '0.85rem' }}>
            Today / prior sections show the current results page only — use search to scan all invoices.
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <>
      {serverPaginated && !searchTerm ? (
        <p style={{ margin: '0 0 1rem', color: '#64748b', fontSize: '0.85rem' }}>
          Sales tables below reflect the current page of results (not the full invoice history).
        </p>
      ) : null}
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
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Due Date</th>
                  {showEnteredBy && (
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '150px' }}>Entered By</th>
                  )}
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
                      navigate(`${invoiceLinkBase}/${inv._id}`);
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
                    {showEnteredBy && (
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
                    )}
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
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '80px' }}>SMS</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'center', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '100px' }}>WhatsApp</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Issued</th>
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '120px' }}>Due Date</th>
                  {showEnteredBy && (
                  <th style={{ padding: '0.75rem 1rem', borderBottom: '2px solid rgba(226, 232, 240, 0.12)', textAlign: 'left', color: '#cbd5e1', fontWeight: '600', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em', minWidth: '150px' }}>Entered By</th>
                  )}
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
                      navigate(`${invoiceLinkBase}/${inv._id}`);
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
                    {showEnteredBy && (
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
                    )}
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
    </>
  );
}

export default memo(InvoiceSalesDashboardTables);
