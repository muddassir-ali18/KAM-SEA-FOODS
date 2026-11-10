import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import InvoiceSalesDashboardTables from '../components/InvoiceSalesDashboardTables.jsx';
import { fetchInvoices } from '../api/resourceCache.js';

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
      const data = await fetchInvoices();
      setInvoices(data || []);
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

      <InvoiceSalesDashboardTables
        invoices={invoices}
        searchTerm={searchTerm}
        invoiceLinkBase="/accountant/invoices"
      />
    </div>
  );
}
