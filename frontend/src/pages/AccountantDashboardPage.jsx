import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import InvoiceSalesDashboardTables from '../components/InvoiceSalesDashboardTables.jsx';
import InvoiceTablePagination from '../components/InvoiceTablePagination.jsx';
import { TableSkeleton } from '../components/LoadingSkeletons.jsx';
import { DEFAULT_INVOICE_PAGE_SIZE } from '../api/resourceCache.js';
import { usePaginatedInvoices } from '../hooks/usePaginatedInvoices.js';
import SalesEntriesTable from '../components/SalesEntriesTable.jsx';

export default function AccountantDashboardPage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);

  const { invoices, meta, loading, reload } = usePaginatedInvoices({
    page,
    limit: DEFAULT_INVOICE_PAGE_SIZE,
    searchTerm
  });

  useEffect(() => {
    setPage(1);
  }, [searchTerm]);

  const handlePrintPreview = () => {
    const printData = invoices.map((inv) => ({
      Customer: inv.customerId?.name || 'Unknown',
      'Invoice ID': inv._id,
      'Issued Date': new Date(inv.issuedAt).toLocaleDateString(),
      'Due Date': inv.dueAt ? new Date(inv.dueAt).toLocaleDateString() : '',
      Subtotal: inv.totals?.subtotal || 0,
      Tax: inv.totals?.tax || 0,
      Total: inv.totals?.total || 0,
      Paid: inv.totals?.paid || 0,
      Balance: inv.totals?.balance || 0
    }));
    printPreview(printData, 'Sales Invoices');
  };

  const handleExport = async (format) => {
    if (format === 'xlsx') {
      const excelData = invoices.map((inv) => ({
        Customer: inv.customerId?.name || 'Unknown',
        'Invoice ID': inv._id,
        'Issued Date': new Date(inv.issuedAt).toLocaleDateString(),
        'Due Date': inv.dueAt ? new Date(inv.dueAt).toLocaleDateString() : '',
        Subtotal: inv.totals?.subtotal || 0,
        Tax: inv.totals?.tax || 0,
        Total: inv.totals?.total || 0,
        Paid: inv.totals?.paid || 0,
        Balance: inv.totals?.balance || 0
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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            marginBottom: '2rem',
            flexWrap: 'wrap',
            gap: '1rem'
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
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>View and manage all sales invoices</p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              🖨️ Print Preview
            </button>
            <button className="btn secondary" onClick={() => handleExport('xlsx')} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              📊 Save as Excel
            </button>
            <button className="btn secondary" onClick={() => handleExport('csv')}>
              CSV
            </button>
            <button className="btn secondary" onClick={() => handleExport('pdf')}>
              PDF
            </button>
            <button className="btn secondary" onClick={reload}>
              Refresh
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '1rem',
            marginBottom: '1.5rem',
            flexWrap: 'wrap',
            alignItems: 'center'
          }}
        >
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
            />
          </div>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={8} />
      ) : (
        <>
          <InvoiceSalesDashboardTables
            invoices={invoices}
            searchTerm={searchTerm}
            invoiceLinkBase="/accountant/invoices"
            serverPaginated={!meta?.clientFiltered}
          />
          <InvoiceTablePagination meta={meta} onPageChange={setPage} disabled={loading} />
          <SalesEntriesTable title="Credit Sales Entries" invoiceLinkPrefix="/accountant/invoices" showEditActions={false} />
        </>
      )}
    </div>
  );
}