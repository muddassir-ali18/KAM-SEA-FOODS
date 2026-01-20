import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { SummaryCards } from '../components/SummaryCards.jsx';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [range, setRange] = useState('mtd');
  const [loading, setLoading] = useState(true);
  const [recentInvoices, setRecentInvoices] = useState([]);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const [summaryRes, invoicesRes] = await Promise.all([
          api.get(`/reports/summary?range=${range}`),
          api.get('/invoices?limit=5')
        ]);
        setSummary(summaryRes.data);
        setRecentInvoices(invoicesRes.data || []);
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
                    'Amount': inv.totals?.total || 0,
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
                    'Amount': inv.totals?.total || 0,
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

      {/* Recent Invoices & Quick Stats */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Recent Invoices */}
        <div className="card" style={{ 
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          color: '#e2e8f0'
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {recentInvoices.map((inv) => (
                <div 
                  key={inv._id}
                  style={{
                    padding: '1rem',
                    background: 'rgba(255, 255, 255, 0.04)',
                    borderRadius: '10px',
                    border: '1px solid rgba(226, 232, 240, 0.1)',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                    e.currentTarget.style.borderColor = 'rgba(34, 211, 238, 0.2)';
                    e.currentTarget.style.transform = 'translateX(4px)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                    e.currentTarget.style.borderColor = 'rgba(226, 232, 240, 0.1)';
                    e.currentTarget.style.transform = 'translateX(0)';
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <p style={{ margin: 0, fontWeight: '600', color: '#e2e8f0', fontSize: '0.95rem' }}>
                        {inv.customerId?.name || 'Unknown Customer'}
                      </p>
                      <p style={{ margin: '0.25rem 0 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                        {new Date(inv.issuedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <p style={{ margin: 0, fontWeight: '700', color: '#e2e8f0', fontSize: '1rem' }}>
                        {currency(inv.totals?.total || 0)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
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

