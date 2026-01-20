import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function ProfitLossPage() {
  const [data, setData] = useState(null);
  const [range, setRange] = useState('mtd');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const res = await api.get(`/reports/profit-loss?range=${range}`);
        setData(res.data);
      } catch (err) {
        if (err.response?.status === 401) return;
        console.error('Error loading profit & loss:', err);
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

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  if (loading) {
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
          <p style={{ color: '#94a3b8' }}>Loading profit & loss...</p>
        </div>
      </div>
    );
  }

  if (!data) return null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
      {/* Header */}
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
              Profit & Loss
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Financial summary: Sales - Purchases - Expenses = Profit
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
                      : 'rgba(255, 255, 255, 0.06)',
                    color: range === key ? '#ffffff' : '#cbd5e1',
                    fontSize: '0.875rem',
                    fontWeight: '600',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease'
                  }}
                  onMouseEnter={(e) => {
                    if (range !== key) {
                      e.target.style.background = 'rgba(255, 255, 255, 0.1)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (range !== key) {
                      e.target.style.background = 'rgba(255, 255, 255, 0.06)';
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
                      'Sales (Revenue)': data.sales || 0,
                      'Purchases': data.purchases || 0,
                      'Amount (Sales - Purchases)': data.amount || 0,
                      'Expenses': data.expenses || 0,
                      'Profit (Amount - Expenses)': data.profit || 0
                    }
                  ];
                  printPreview(printData, `Profit & Loss - ${rangeLabels[range]}`);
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
                      'Sales (Revenue)': data.sales || 0,
                      'Purchases': data.purchases || 0,
                      'Amount (Sales - Purchases)': data.amount || 0,
                      'Expenses': data.expenses || 0,
                      'Profit (Amount - Expenses)': data.profit || 0
                    }
                  ];
                  exportToExcel(excelData, `profit_loss_${range}`, Object.keys(excelData[0] || {}));
                }}
                className="btn secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
              >
                 Save as Excel
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Profit & Loss Calculation Display */}
      <div className="card" style={{
        background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(226, 232, 240, 0.1)',
        borderRadius: '16px',
        padding: '3rem',
        boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)'
      }}>
        <div style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '2rem',
          maxWidth: '800px',
          margin: '0 auto'
        }}>
          {/* Step 1: Sales - Purchases = Amount */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '2rem'
          }}>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.5rem'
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
                Step 1: Sales - Purchases
              </h2>
            </div>
            <div style={{ 
              display: 'flex', 
              flexDirection: 'column', 
              gap: '1rem',
              fontSize: '1.1rem'
            }}>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '1rem',
                background: 'rgba(34, 211, 238, 0.1)',
                borderRadius: '8px',
                border: '1px solid rgba(34, 211, 238, 0.2)'
              }}>
                <span style={{ color: '#cbd5e1', fontWeight: '600' }}>Sales (Revenue)</span>
                <span style={{ color: '#22d3ee', fontWeight: '700', fontSize: '1.2rem', fontFamily: 'monospace' }}>
                  {currency(data.sales)}
                </span>
              </div>
              <div style={{ 
                textAlign: 'center', 
                color: '#94a3b8',
                fontSize: '1.5rem',
                fontWeight: '600'
              }}>
                −
              </div>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '1rem',
                background: 'rgba(239, 68, 68, 0.1)',
                borderRadius: '8px',
                border: '1px solid rgba(239, 68, 68, 0.2)'
              }}>
                <span style={{ color: '#cbd5e1', fontWeight: '600' }}>Purchases</span>
                <span style={{ color: '#fca5a5', fontWeight: '700', fontSize: '1.2rem', fontFamily: 'monospace' }}>
                  {currency(data.purchases)}
                </span>
              </div>
              <div style={{ 
                textAlign: 'center', 
                color: '#94a3b8',
                fontSize: '1.5rem',
                fontWeight: '600',
                marginTop: '0.5rem'
              }}>
                =
              </div>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '1.5rem',
                background: 'rgba(255, 255, 255, 0.06)',
                borderRadius: '8px',
                border: '2px solid rgba(226, 232, 240, 0.2)',
                marginTop: '0.5rem'
              }}>
                <span style={{ color: '#e2e8f0', fontWeight: '700', fontSize: '1.1rem' }}>Amount</span>
                <span style={{ 
                  color: data.amount >= 0 ? '#86efac' : '#fca5a5', 
                  fontWeight: '800', 
                  fontSize: '1.5rem', 
                  fontFamily: 'monospace'
                }}>
                  {currency(data.amount)}
                </span>
              </div>
            </div>
          </div>

          {/* Step 2: Amount - Expenses = Profit */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '2rem'
          }}>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.5rem'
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
                Step 2: Amount - Expenses
              </h2>
            </div>
            <div style={{ 
              display: 'flex', 
              flexDirection: 'column', 
              gap: '1rem',
              fontSize: '1.1rem'
            }}>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '1rem',
                background: 'rgba(255, 255, 255, 0.06)',
                borderRadius: '8px',
                border: '2px solid rgba(226, 232, 240, 0.2)'
              }}>
                <span style={{ color: '#cbd5e1', fontWeight: '600' }}>Amount</span>
                <span style={{ 
                  color: data.amount >= 0 ? '#86efac' : '#fca5a5', 
                  fontWeight: '700', 
                  fontSize: '1.2rem', 
                  fontFamily: 'monospace'
                }}>
                  {currency(data.amount)}
                </span>
              </div>
              <div style={{ 
                textAlign: 'center', 
                color: '#94a3b8',
                fontSize: '1.5rem',
                fontWeight: '600'
              }}>
                −
              </div>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '1rem',
                background: 'rgba(239, 68, 68, 0.1)',
                borderRadius: '8px',
                border: '1px solid rgba(239, 68, 68, 0.2)'
              }}>
                <span style={{ color: '#cbd5e1', fontWeight: '600' }}>Expenses</span>
                <span style={{ color: '#fca5a5', fontWeight: '700', fontSize: '1.2rem', fontFamily: 'monospace' }}>
                  {currency(data.expenses)}
                </span>
              </div>
              <div style={{ 
                textAlign: 'center', 
                color: '#94a3b8',
                fontSize: '1.5rem',
                fontWeight: '600',
                marginTop: '0.5rem'
              }}>
                =
              </div>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                padding: '2rem',
                background: data.profit >= 0 
                  ? 'linear-gradient(135deg, rgba(34, 197, 94, 0.2), rgba(16, 185, 129, 0.15))'
                  : 'linear-gradient(135deg, rgba(239, 68, 68, 0.2), rgba(220, 38, 38, 0.15))',
                borderRadius: '12px',
                border: `2px solid ${data.profit >= 0 ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                marginTop: '0.5rem',
                boxShadow: data.profit >= 0 
                  ? '0 8px 16px rgba(34, 197, 94, 0.2)'
                  : '0 8px 16px rgba(239, 68, 68, 0.2)'
              }}>
                <span style={{ 
                  color: '#e2e8f0', 
                  fontWeight: '800', 
                  fontSize: '1.3rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em'
                }}>
                  Profit
                </span>
                <span style={{ 
                  color: data.profit >= 0 ? '#86efac' : '#fca5a5', 
                  fontWeight: '900', 
                  fontSize: '2rem', 
                  fontFamily: 'monospace',
                  textShadow: data.profit >= 0 
                    ? '0 2px 8px rgba(34, 197, 94, 0.3)'
                    : '0 2px 8px rgba(239, 68, 68, 0.3)'
                }}>
                  {currency(data.profit)}
                </span>
              </div>
            </div>
          </div>

          {/* Summary Cards */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginTop: '1rem'
          }}>
            <div style={{
              background: 'rgba(34, 211, 238, 0.1)',
              border: '1px solid rgba(34, 211, 238, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              textAlign: 'center'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Sales</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#22d3ee' }}>
                {currency(data.sales)}
              </p>
            </div>
            <div style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              textAlign: 'center'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Purchases</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
                {currency(data.purchases)}
              </p>
            </div>
            <div style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(226, 232, 240, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              textAlign: 'center'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Net Amount</p>
              <p style={{ 
                margin: 0, 
                fontSize: '1.5rem', 
                fontWeight: '700', 
                color: data.amount >= 0 ? '#86efac' : '#fca5a5'
              }}>
                {currency(data.amount)}
              </p>
            </div>
            <div style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.2)',
              borderRadius: '12px',
              padding: '1.5rem',
              textAlign: 'center'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Expenses</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
                {currency(data.expenses)}
              </p>
            </div>
            <div style={{
              background: data.profit >= 0 
                ? 'rgba(34, 197, 94, 0.15)'
                : 'rgba(239, 68, 68, 0.15)',
              border: `1px solid ${data.profit >= 0 ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              borderRadius: '12px',
              padding: '1.5rem',
              textAlign: 'center'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Net Profit</p>
              <p style={{ 
                margin: 0, 
                fontSize: '1.5rem', 
                fontWeight: '700', 
                color: data.profit >= 0 ? '#86efac' : '#fca5a5'
              }}>
                {currency(data.profit)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

