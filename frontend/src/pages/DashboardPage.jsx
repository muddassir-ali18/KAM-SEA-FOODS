import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { DEFAULT_INVOICE_PAGE_SIZE } from '../api/resourceCache.js';
import { SummaryCards } from '../components/SummaryCards.jsx';
import InvoiceSalesDashboardTables from '../components/InvoiceSalesDashboardTables.jsx';
import { SummaryCardsSkeleton, TableSkeleton } from '../components/LoadingSkeletons.jsx';
import InvoiceTablePagination from '../components/InvoiceTablePagination.jsx';
import { usePaginatedInvoices } from '../hooks/usePaginatedInvoices.js';

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [range, setRange] = useState('mtd');
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const {
    invoices,
    meta: invoiceMeta,
    loading: invoicesLoading,
    error: invoicesError
  } = usePaginatedInvoices({ page, limit: DEFAULT_INVOICE_PAGE_SIZE, searchTerm });

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setSummaryLoading(true);
        setSummaryError(false);
        const summaryRes = await api.get(`/reports/summary?range=${range}`);
        if (!cancelled) setSummary(summaryRes.data);
      } catch (err) {
        if (err.response?.status !== 401) {
          console.error('Error loading dashboard summary:', err);
          if (!cancelled) setSummaryError(true);
        }
      } finally {
        if (!cancelled) setSummaryLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [range]);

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem'
        }}
      >
        <div style={{ flex: 1, minWidth: '200px' }}>
          <h1
            style={{
              margin: 0,
              fontSize: '2.5rem',
              fontWeight: '800',
              background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              marginBottom: '0.5rem'
            }}
          >
            Dashboard
          </h1>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>Overview of your business performance</p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              gap: '0.5rem',
              flexWrap: 'wrap',
              background: 'rgba(255, 255, 255, 0.04)',
              padding: '0.5rem',
              borderRadius: '12px',
              border: '1px solid rgba(226, 232, 240, 0.1)'
            }}
          >
            {Object.entries(rangeLabels).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: range === key ? 'linear-gradient(90deg, #2563eb, #22d3ee)' : 'transparent',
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

      {summaryLoading ? (
        <SummaryCardsSkeleton />
      ) : summaryError ? (
        <p style={{ color: '#fca5a5' }}>Unable to load summary metrics. Try changing the range or refreshing.</p>
      ) : summary ? (
        <SummaryCards summary={summary} />
      ) : null}

      <motionOrStaticSearch searchTerm={searchTerm} setSearchTerm={setSearchTerm} />

      {invoicesLoading ? (
        <TableSkeleton rows={8} />
      ) : invoicesError ? (
        <p style={{ color: '#fca5a5', textAlign: 'center' }}>Could not load invoices.</p>
      ) : (
        <>
          <InvoiceSalesDashboardTables
            invoices={invoices}
            searchTerm={searchTerm}
            invoiceLinkBase="/invoices"
            showEnteredBy
            serverPaginated={!invoiceMeta?.clientFiltered}
          />
          <InvoiceTablePagination meta={invoiceMeta} onPageChange={setPage} disabled={invoicesLoading} />
        </>
      )}

      {summary && !summaryLoading && (
        <div
          className="card"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '16px',
            padding: '2rem',
            boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
            color: '#e2e8f0'
          }}
        >
          <h3
            style={{
              margin: '0 0 1.5rem 0',
              fontSize: '1.25rem',
              fontWeight: '700',
              color: '#f8fafc',
              borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
              paddingBottom: '1rem'
            }}
          >
            Quick Insights
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.25rem' }}>
            <Insight
              label="Collection Rate"
              value={`${summary.revenue > 0 ? ((summary.collected / summary.revenue) * 100).toFixed(1) : '0'}%`}
            />
            <Insight
              label="Profit Margin"
              value={`${summary.revenue > 0 ? ((summary.profit / summary.revenue) * 100).toFixed(1) : '0'}%`}
              valueColor={summary.profit >= 0 ? '#86efac' : '#fca5a5'}
            />
            <Insight label="Outstanding Amount" value={currency(summary.revenue - summary.collected)} valueColor="#fde047" />
          </div>
        </div>
      )}
    </div>
  );
}

function Insight({ label, value, valueColor = '#e2e8f0' }) {
  return (
    <div
      style={{
        padding: '1rem',
        background: 'rgba(255, 255, 255, 0.04)',
        borderRadius: '10px',
        border: '1px solid rgba(226, 232, 240, 0.1)'
      }}
    >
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