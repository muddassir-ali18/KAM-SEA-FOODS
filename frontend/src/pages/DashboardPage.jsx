import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { fetchInvoices } from '../api/resourceCache.js';
import { SummaryCards } from '../components/SummaryCards.jsx';
import InvoiceSalesDashboardTables from '../components/InvoiceSalesDashboardTables.jsx';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [range, setRange] = useState('mtd');
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [invoices, setInvoices] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setSummaryLoading(true);
        const summaryRes = await api.get(`/reports/summary?range=${range}`);
        if (!cancelled) setSummary(summaryRes.data);
      } catch (err) {
        if (err.response?.status !== 401) console.error('Error loading dashboard summary:', err);
      } finally {
        if (!cancelled) setSummaryLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [range]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setInvoicesLoading(true);
        const data = await fetchInvoices();
        if (!cancelled) setInvoices(data || []);
      } catch (err) {
        if (err.response?.status !== 401) console.error('Error loading invoices:', err);
      } finally {
        if (!cancelled) setInvoicesLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const rangeLabels = {
    today: 'Today',
    '7d': 'Last 7 Days',
    mtd: 'This Month',
    qtd: 'This Quarter',
    ytd: 'This Year',
    all: 'All Time'
  };

  const currency = (amount = 0) =>
    Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);

  const loading = summaryLoading && !summary;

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
          }} />
          <p style={{ color: '#94a3b8', margin: 0 }}>Loading dashboard...</p>
        </div>
      </div>
    );
  }

  if (!summary) return <p>Loading dashboard...</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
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
                type="button"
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
                  fontSize: '0.875rem'
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.875rem' }}>
            Bill totals and collected amounts follow the selected range
          </p>
        </div>
      </div>

      <SummaryCards summary={summary} />

      <motionOrStaticSearch searchTerm={searchTerm} setSearchTerm={setSearchTerm} />

      {invoicesLoading ? (
        <p style={{ color: '#94a3b8', textAlign: 'center' }}>Loading sales...</p>
      ) : (
        <InvoiceSalesDashboardTables
          invoices={invoices}
          searchTerm={searchTerm}
          invoiceLinkBase="/invoices"
          showEnteredBy
        />
      )}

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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.25rem' }}>
          <Insight label="Collection Rate" value={`${summary.revenue > 0 ? ((summary.collected / summary.revenue) * 100).toFixed(1) : '0'}%`} />
          <Insight
            label="Profit Margin"
            value={`${summary.revenue > 0 ? ((summary.profit / summary.revenue) * 100).toFixed(1) : '0'}%`}
            valueColor={summary.profit >= 0 ? '#86efac' : '#fca5a5'}
          />
          <Insight label="Outstanding Amount" value={currency(summary.revenue - summary.collected)} valueColor="#fde047" />
        </div>
      </div>
    </div>
  );
}

function Insight({ label, value, valueColor = '#e2e8f0' }) {
  return (
    <div style={{
      padding: '1rem',
      background: 'rgba(255, 255, 255, 0.04)',
      borderRadius: '10px',
      border: '1px solid rgba(226, 232, 240, 0.1)'
    }}>
      <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>{label}</p>
      <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: valueColor }}>{value}</p>
    </div>
  );
}

function motionOrStaticSearch({ searchTerm, setSearchTerm }) {
  return (
    <div style={{ position: 'relative', flex: '1', minWidth: '250px', maxWidth: '480px' }}>
      <input
        type="text"
        placeholder="Search by customer or invoice ID..."
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        style={{
          width: '100%',
          padding: '0.75rem 1rem',
          background: 'rgba(255, 255, 255, 0.06)',
          border: '1px solid rgba(226, 232, 240, 0.12)',
          borderRadius: '10px',
          color: '#e2e8f0',
          fontSize: '0.95rem'
        }}
      />
    </div>
  );
}
