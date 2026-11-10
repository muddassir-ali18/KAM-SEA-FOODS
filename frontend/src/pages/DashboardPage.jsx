import { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { SummaryCards } from '../components/SummaryCards.jsx';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function DashboardPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [range, setRange] = useState('mtd');
  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState([]);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const [summaryRes, invoicesRes] = await Promise.all([
          api.get(`/reports/summary?range=${range}`),
          api.get('/invoices')
        ]);
        setSummary(summaryRes.data);
        setInvoices(invoicesRes.data || []);
      } catch (err) {
        if (err.response?.status === 401) return;
        console.error('Error loading dashboard:', err);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, [range]);

  const rangeLabels = {
    today: 'Today',
    '7d': 'Last 7 Days',
    mtd: 'This Month',
    qtd: 'This Quarter',
    ytd: 'This Year',
    all: 'All Time'
  };

  const recentInvoices = useMemo(
    () => [...invoices].sort((a, b) => new Date(b.issuedAt) - new Date(a.issuedAt)).slice(0, 5),
    [invoices]
  );

  const todaysInvoices = useMemo(() => {
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    return invoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate.getTime() === day.getTime();
    });
  }, [invoices]);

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
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (!summary) return <p>Loading dashboard...</p>;

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const invoiceGrandTotal = (inv) =>
    inv.totals?.grandTotal ?? inv.totals?.total ?? 0;

  const renderProductsCell = (inv) => (
    inv.items && inv.items.length > 0 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        {inv.items.slice(0, 2).map((item, idx) => (
          <span key={idx} style={{
            display: 'block',
            padding: '0.25rem 0.5rem',
            background: 'rgba(34, 211, 238, 0.1)',
            borderRadius: '4px',
            fontSize: '0.75rem',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            maxWidth: '220px'
          }}>
            {item.description || (typeof item.productId === 'object' ? item.productId?.name : '') || 'N/A'} ({item.qty || 0} × {currency(item.price || 0)})
          </span>
        ))}
        {inv.items.length > 2 && (
          <span style={{ color: '#94a3b8', fontSize: '0.7rem', fontStyle: 'italic' }}>
            +{inv.items.length - 2} more
          </span>
        )}
      </div>
    ) : (
      <span style={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.8rem' }}>No items</span>
    )
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header with Date Range Selector */}
      <div style={{ 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'flex-end',
        flexWrap: 'wrap',
        gap: '1rem',
        marginBottom: '1rem'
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
            Overview of your business performance
          </p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ 
            display: 'flex', 
            gap: '0.5rem', 
            flexWrap: 'wrap',
            background: 'rgba(255, 255, 255, 0.04)',
            padding: '0.5rem',
            borderRadius: '12px',
            border: '1px solid rgba(226, 232, 240, 0.1)'
          }}>
            {Object.entries(rangeLabels).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setRange(key)}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: range === key 
                    ? 'linear-gradient(90deg, #2563eb, #22d3ee)' 
                    : 'transparent',
                  color: range === key ? '#ffffff' : '#cbd5e1',
                  cursor: 'pointer',
                  fontWeight: range === key ? '600' : '500',
                  fontSize: '0.875rem',
                  transition: 'all 0.2s ease',
                  boxShadow: range === key ? '0 4px 6px rgba(37, 99, 235, 0.25)' : 'none'
                }}
                onMouseEnter={(e) => {
                  if (range !== key) {
                    e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (range !== key) {
                    e.target.style.background = 'transparent';
                  }
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => {
                const printData = [
                  {
                    'Range': rangeLabels[range],
                    'Revenue': summary.revenue || 0,
                    'Collected': summary.collected || 0,
                    'Expenses': summary.expenses || 0,
                    'Profit': summary.profit || 0,
                    'Outstanding': (summary.revenue || 0) - (summary.collected || 0)
                  },
                  ...recentInvoices.map(inv => ({
                    'Customer': inv.customerId?.name || 'Unknown',
                    'Date': new Date(inv.issuedAt).toLocaleDateString(),
                    'Amount': invoiceGrandTotal(inv),
                  }))
                ];
                printPreview(printData, `Dashboard - ${rangeLabels[range]}`);
              }}
              className="btn secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
               Print Preview
            </button>
            <button
              onClick={() => {
                const excelData = [
                  {
                    'Range': rangeLabels[range],
                    'Revenue': summary.revenue || 0,
                    'Collected': summary.collected || 0,
                    'Expenses': summary.expenses || 0,
                    'Profit': summary.profit || 0,
                    'Outstanding': (summary.revenue || 0) - (summary.collected || 0)
                  },
                  ...recentInvoices.map(inv => ({
                    'Customer': inv.customerId?.name || 'Unknown',
                    'Date': new Date(inv.issuedAt).toLocaleDateString(),
                    'Amount': invoiceGrandTotal(inv),
                  }))
                ];
                exportToExcel(excelData, `dashboard_${range}`, Object.keys(excelData[0] || {}));
              }}
              className="btn secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              Save as Excel
            </button>
          </div>
        </div>
      </div>

      {/* Summary Cards */}
      <SummaryCards summary={summary} />

      {todaysInvoices.length > 0 && (
        <div className="card" style={{
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(34, 211, 238, 0.2)',
          borderRadius: '16px',
          padding: '0',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden'
        }}>
          <div style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '2px solid rgba(34, 211, 238, 0.2)',
            background: 'rgba(34, 211, 238, 0.05)'
          }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '700', color: '#22d3ee' }}>
              Today&apos;s Sales ({todaysInvoices.length})
            </h3>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Customer</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Products</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>B.NO</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Entered By</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Total</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Paid</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.75rem', textTransform: 'uppercase' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {todaysInvoices.map((inv) => (
                  <tr
                    key={inv._id}
                    style={{ cursor: 'pointer', borderBottom: '1px solid rgba(226, 232, 240, 0.08)' }}
                    onClick={() => navigate(`/invoices/${inv._id}`)}
                  >
                    <td style={{ padding: '0.75rem 1rem', color: '#e2e8f0', fontWeight: 600 }}>{inv.customerId?.name || 'Unknown'}</td>
                    <td style={{ padding: '0.75rem 1rem' }}>{renderProductsCell(inv)}</td>
                    <td style={{ padding: '0.75rem 1rem', color: '#94a3b8', fontSize: '0.875rem' }}>{inv.billNumber || '—'}</td>
                    <td style={{ padding: '0.75rem 1rem' }}>
                      <span style={{
                        padding: '0.25rem 0.75rem',
                        borderRadius: '6px',
                        background: inv.createdBy?.role === 'sub_admin' ? 'rgba(251, 191, 36, 0.15)' : 'rgba(34, 211, 238, 0.15)',
                        color: inv.createdBy?.role === 'sub_admin' ? '#fde047' : '#22d3ee',
                        fontSize: '0.8rem'
                      }}>
                        {inv.createdBy?.username || 'Admin'}
                      </span>
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#e2e8f0' }}>{currency(invoiceGrandTotal(inv))}</td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#86efac' }}>{currency(inv.totals?.paid || 0)}</td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#fde047' }}>{currency(inv.totals?.balance ?? inv.totals?.totalBalance ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Invoices & Quick Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        <div className="card" style={{ 
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          color: '#e2e8f0',
        }}>
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center',
            marginBottom: '1.5rem',
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            paddingBottom: '1rem'
          }}>
            <h3 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '700', color: '#f8fafc' }}>
              Recent Invoices
            </h3>
            <span style={{ 
              fontSize: '0.875rem', 
              color: '#94a3b8',
              background: 'rgba(255, 255, 255, 0.06)',
              padding: '0.25rem 0.75rem',
              borderRadius: '6px'
            }}>
              Last 5
            </span>
          </div>
          {recentInvoices.length === 0 ? (
            <p style={{ color: '#64748b', textAlign: 'center', padding: '2rem 0' }}>No recent invoices</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ margin: 0 }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.7rem', textTransform: 'uppercase' }}>Customer</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.7rem', textTransform: 'uppercase' }}>Products</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.7rem', textTransform: 'uppercase' }}>Entered By</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', color: '#cbd5e1', fontSize: '0.7rem', textTransform: 'uppercase' }}>Date</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.7rem', textTransform: 'uppercase' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {recentInvoices.map((inv) => (
                    <tr
                      key={inv._id}
                      style={{ cursor: 'pointer', borderBottom: '1px solid rgba(226, 232, 240, 0.08)' }}
                      onClick={() => navigate(`/invoices/${inv._id}`)}
                    >
                      <td style={{ padding: '0.75rem', color: '#e2e8f0', fontWeight: 600, fontSize: '0.9rem' }}>{inv.customerId?.name || 'Unknown'}</td>
                      <td style={{ padding: '0.75rem' }}>{renderProductsCell(inv)}</td>
                      <td style={{ padding: '0.75rem', fontSize: '0.8rem', color: '#22d3ee' }}>{inv.createdBy?.username || 'Admin'}</td>
                      <td style={{ padding: '0.75rem', color: '#94a3b8', fontSize: '0.8rem' }}>{new Date(inv.issuedAt).toLocaleDateString()}</td>
                      <td style={{ padding: '0.75rem', textAlign: 'right', fontWeight: 700 }}>{currency(invoiceGrandTotal(inv))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick Stats */}
        <div className="card" style={{ 
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          color: '#e2e8f0'
        }}>
          <h3 style={{ 
            margin: '0 0 1.5rem 0', 
            fontSize: '1.25rem', 
            fontWeight: '700', 
            color: '#f8fafc',
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            paddingBottom: '1rem'
          }}>
            Quick Insights
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '10px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>
                Collection Rate
              </p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {summary.revenue > 0 
                  ? ((summary.collected / summary.revenue) * 100).toFixed(1) 
                  : '0'}%
              </p>
            </div>
            <div style={{
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '10px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>
                Profit Margin
              </p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: summary.profit >= 0 ? '#86efac' : '#fca5a5' }}>
                {summary.revenue > 0 
                  ? ((summary.profit / summary.revenue) * 100).toFixed(1) 
                  : '0'}%
              </p>
            </div>
            <div style={{
              padding: '1rem',
              background: 'rgba(255, 255, 255, 0.04)',
              borderRadius: '10px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>
                Outstanding Amount
              </p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fde047' }}>
                {currency(summary.revenue - summary.collected)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

