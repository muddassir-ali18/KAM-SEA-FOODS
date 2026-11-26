import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { fetchCustomers, fetchInvoicesAggregated, invalidateCache } from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel, readExcelFile, downloadTemplate, getImportField } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import {
  buildFullStatementRows,
  buildFullStatementText,
  buildMiniStatementRows,
  buildMiniStatementText
} from '../utils/customerStatement.js';

function cellString(value) {
  if (value == null) return '';
  return String(value).trim();
}

function cellEmail(value) {
  const s = cellString(value);
  if (!s) return '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : '';
}

function cellNumber(value) {
  if (value == null || value === '') return undefined;
  const n = parseFloat(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : undefined;
}

function buildCustomerImportPayload(row) {
  const name = cellString(
    getImportField(row, 'Name', 'Customer Name', 'Customer', 'Party Name', 'PARTY NAME')
  );
  if (name.length < 2) return null;

  const payload = {
    name,
    contacts: {
      email: cellEmail(getImportField(row, 'Email', 'E-mail', 'Email Id')),
      phone: cellString(
        getImportField(row, 'Phone', 'Mobile', 'Contact', 'Contact No', 'Phone Number', 'Mobile No')
      )
    },
    billingAddress: cellString(
      getImportField(row, 'Billing Address', 'Address', 'billingAddress')
    ),
    notes: cellString(getImportField(row, 'Notes', 'Remarks'))
  };

  const manualPreviousBalance = cellNumber(
    getImportField(row, 'Previous Balance', 'Prev Balance', 'Opening Balance', 'previousBalance')
  );
  const manualTodaysPurchase = cellNumber(
    getImportField(row, "Today's Purchase", 'Todays Purchase', "TODAY'S PURCHASE")
  );
  const manualTotal = cellNumber(getImportField(row, 'Total', 'Grand Total'));
  const manualReceivedAmount = cellNumber(
    getImportField(row, 'Received Amount', 'Received', 'Collection', 'Paid')
  );
  const manualBalance = cellNumber(getImportField(row, 'Balance', 'Outstanding', 'Due'));

  if (manualPreviousBalance != null) payload.manualPreviousBalance = manualPreviousBalance;
  if (manualTodaysPurchase != null) payload.manualTodaysPurchase = manualTodaysPurchase;
  if (manualTotal != null) payload.manualTotal = manualTotal;
  if (manualReceivedAmount != null) payload.manualReceivedAmount = manualReceivedAmount;
  if (manualBalance != null) payload.manualBalance = manualBalance;

  return payload;
}

export default function CustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '', billingAddress: '', notes: '', previousBalance: '' });
  const [editingId, setEditingId] = useState(null);
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerInvoices, setCustomerInvoices] = useState([]);
  const [customerCollections, setCustomerCollections] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const fileInputRef = useRef(null);

  const load = async ({ force = false } = {}) => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchCustomers({ force });
      const list = Array.isArray(data) ? data : data?.data || [];
      setCustomers(sortByName(list));
    } catch (err) {
      // Don't show error if it's an auth issue (will be handled by interceptor)
      if (err.response?.status === 401) {
        return; // Interceptor will handle redirect
      }
      setError(err.response?.data?.message || 'Failed to load customers');
      console.error('Error loading customers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const buildCustomerPayload = () => {
    const payload = {
      name: form.name,
      contacts: { email: form.email, phone: form.phone },
      billingAddress: form.billingAddress,
      notes: form.notes
    };
    if (form.previousBalance !== '') {
      payload.manualPreviousBalance = parseFloat(form.previousBalance) || 0;
    }
    return payload;
  };

  const resetCustomerForm = () => {
    setForm({ name: '', email: '', phone: '', billingAddress: '', notes: '', previousBalance: '' });
    setEditingId(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = buildCustomerPayload();
      if (editingId) {
        await api.put(`/customers/${editingId}`, payload);
      } else {
        await api.post('/customers', payload);
      }
      invalidateCache('customers');
      resetCustomerForm();
      setShowAddForm(false);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const editCustomer = (customer) => {
    setForm({
      name: customer.name || '',
      email: customer.contacts?.email || '',
      phone: customer.contacts?.phone || '',
      billingAddress: customer.billingAddress || '',
      notes: customer.notes || '',
      previousBalance:
        customer.manualPreviousBalance != null
          ? String(customer.manualPreviousBalance)
          : customer.previousBalance != null
            ? String(customer.previousBalance)
            : ''
    });
    setEditingId(customer._id);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (id) => {
    if (!confirm('Delete this customer?')) return;
    try {
      await api.delete(`/customers/${id}`);
      invalidateCache('customers');
      load();
      if (selectedCustomer?._id === id) {
        setSelectedCustomer(null);
        setCustomerInvoices([]);
        setCustomerCollections([]);
      }
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const loadCustomerDetails = async (customerId) => {
    if (!customerId) {
      setSelectedCustomer(null);
      setCustomerInvoices([]);
      setCustomerCollections([]);
      return;
    }
    
    try {
      setLoadingInvoices(true);
      const res = await api.get(`/customers/${customerId}/financials`);
      const data = res.data || {};
      setSelectedCustomer(data);
      setCustomerInvoices(Array.isArray(data.invoices) ? data.invoices : []);
      setCustomerCollections(Array.isArray(data.collections) ? data.collections : []);
    } catch (err) {
      console.error('Error loading customer details:', err);
      const customer = customers.find((c) => c._id === customerId);
      if (customer) setSelectedCustomer(customer);
      setCustomerInvoices([]);
      setCustomerCollections([]);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const handleMiniStatementPrint = () => {
    if (!selectedCustomer) return;
    printPreview(
      buildMiniStatementRows(selectedCustomer, customerInvoices, customerCollections),
      `Mini Statement — ${selectedCustomer.name}`
    );
  };

  const handleFullStatementPrint = () => {
    if (!selectedCustomer) return;
    printPreview(
      buildFullStatementRows(selectedCustomer, customerInvoices, customerCollections),
      `Statement — ${selectedCustomer.name}`
    );
  };

  const handleFullStatementExcel = () => {
    if (!selectedCustomer) return;
    const rows = buildFullStatementRows(selectedCustomer, customerInvoices, customerCollections);
    exportToExcel(rows, `statement-${selectedCustomer.name}`, Object.keys(rows[0] || {}));
  };

  const handleCustomerWhatsApp = () => {
    if (!selectedCustomer) return;
    const text = buildFullStatementText(selectedCustomer, customerInvoices, customerCollections);
    const phone = (selectedCustomer.contacts?.phone || '').replace(/\D/g, '');
    if (phone.length >= 10) {
      const url = `https://wa.me/${phone.startsWith('91') ? phone : `91${phone}`}?text=${encodeURIComponent(text)}`;
      window.open(url, '_blank');
      return;
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text);
      alert('Customer phone not set. Full statement copied to clipboard.');
    } else {
      alert(text);
    }
  };


  const handlePrintPreview = () => {
    const printData = customers.map(c => ({
      Name: c.name,
      Phone: c.contacts?.phone || '',
      'Previous Balance': c.previousBalance || 0,
      'Today\'s Purchase': c.todaysPurchase || 0,
      'Total': c.total || 0,
      'Received Amount': c.receivedAmount || 0,
      'Balance': c.balance || 0
    }));
    printPreview(printData, 'Customers');
  };

  const handleExport = () => {
    const excelData = customers.map(c => ({
      Name: c.name,
      Phone: c.contacts?.phone || '',
      'Previous Balance': c.previousBalance || 0,
      'Today\'s Purchase': c.todaysPurchase || 0,
      'Total': c.total || 0,
      'Received Amount': c.receivedAmount || 0,
      'Balance': c.balance || 0
    }));
    exportToExcel(excelData, 'customers', ['Name', 'Phone', 'Previous Balance', 'Today\'s Purchase', 'Total', 'Received Amount', 'Balance']);
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setImporting(true);
    try {
      const data = await readExcelFile(file);
      let success = 0;
      let errors = 0;
      let skipped = 0;
      let lastError = '';

      const customers = [];
      for (const row of data) {
        const payload = buildCustomerImportPayload(row);
        if (!payload) {
          skipped += 1;
          continue;
        }
        customers.push(payload);
      }

      if (!customers.length) {
        alert(
          `No rows to import. Use a column like Name or Customer Name (header row required). Skipped ${skipped} empty rows.`
        );
        return;
      }

      const IMPORT_BATCH = 200;

      const postImportBatch = async (batch) => {
        const res = await api.post('/customers/import', { customers: batch });
        return res.data;
      };

      try {
        for (let i = 0; i < customers.length; i += IMPORT_BATCH) {
          const batch = customers.slice(i, i + IMPORT_BATCH);
          const result = await postImportBatch(batch);
          success += result?.created ?? 0;
          errors += result?.failed ?? 0;
          const firstFail = result?.failures?.[0];
          if (firstFail) lastError = firstFail.message;
        }
      } catch (err) {
        const status = err.response?.status;
        if (status === 404 || status === 405) {
          for (const payload of customers) {
            try {
              await api.post('/customers', payload);
              success++;
            } catch (rowErr) {
              errors++;
              lastError = rowErr.response?.data?.message || rowErr.message;
            }
          }
        } else if (status === 504 || err.code === 'ECONNABORTED' || err.message?.includes('504')) {
          alert(
            'Import timed out (504). Wait for the server to wake up, then import again — large imports are sent in batches of up to 200.'
          );
          throw err;
        } else {
          throw err;
        }
      }

      invalidateCache('customers', 'customers-lite');

      const parts = [`${success} added`];
      if (errors) parts.push(`${errors} failed${lastError ? ` (e.g. ${lastError})` : ''}`);
      if (skipped) parts.push(`${skipped} blank rows skipped`);
      alert(`Import complete: ${parts.join(', ')}`);
      load({ force: true });
    } catch (err) {
      const msg = err.response?.data?.message || err.message;
      if (err.response?.status === 403) {
        alert('Import failed: your role cannot add customers. Log in as admin or sub-admin.');
      } else {
        alert('Import failed: ' + msg);
      }
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Filter customers based on search term
  const filteredCustomers = sortByName(
    customers.filter((c) => {
      if (!searchTerm) return true;
      const search = searchTerm.toLowerCase();
      return (
        (c.name || '').toLowerCase().includes(search) ||
        (c.contacts?.email || '').toLowerCase().includes(search) ||
        (c.contacts?.phone || '').toLowerCase().includes(search) ||
        (c.billingAddress || '').toLowerCase().includes(search)
      );
    })
  );

  // Calculate summary statistics
  const summary = customers.reduce((acc, c) => {
    acc.totalCustomers += 1;
    acc.totalOutstanding += c.balance || 0;
    acc.totalReceived += c.receivedAmount || 0;
    acc.totalAmount += c.total || 0;
    return acc;
  }, { totalCustomers: 0, totalOutstanding: 0, totalReceived: 0, totalAmount: 0 });

  if (loading && customers.length === 0) {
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
          <p style={{ color: '#94a3b8' }}>Loading customers...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      <style>{`
        @keyframes slideDown {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
      `}</style>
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
              Customers
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage customer information and financial records
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {importing ? 'Importing...' : ' Import'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImport}
                disabled={importing}
                style={{ display: 'none' }}
              />
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                 Print Preview
              </button>
              <button className="btn secondary" onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                 Save as Excel
              </button>
            </div>
          </div>
        </div>

        {/* Summary Cards */}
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
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Customers</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {summary.totalCustomers}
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
              {currency(summary.totalOutstanding)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Received</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#86efac' }}>
              {currency(summary.totalReceived)}
            </p>
          </div>
          <div style={{
            background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(226, 232, 240, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
            boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
          }}>
            <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Amount</p>
            <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
              {currency(summary.totalAmount)}
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="card" style={{ 
          background: 'rgba(239, 68, 68, 0.15)', 
          borderColor: 'rgba(239, 68, 68, 0.3)',
          padding: '1.5rem',
          borderRadius: '12px'
        }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}

      {/* Search and Add Customer Section */}
      <div style={{ 
        display: 'flex', 
        flexDirection: 'column',
        gap: '1.5rem'
      }}>
        {/* Search Bar and Add Button */}
        <div style={{
          display: 'flex',
          gap: '1rem',
          alignItems: 'center',
          flexWrap: 'wrap'
        }}>
          <div style={{ flex: 1, minWidth: '300px', position: 'relative' }}>
            <input
              type="text"
              placeholder=" Search customers by name, email, phone, or address..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.875rem 1rem 0.875rem 3rem',
                paddingRight: searchTerm ? '3rem' : '1rem',
                borderRadius: '12px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.2)',
                color: '#e2e8f0',
                fontSize: '0.95rem',
                transition: 'all 0.2s ease'
              }}
              onFocus={(e) => {
                e.target.style.borderColor = '#22d3ee';
                e.target.style.background = 'rgba(255, 255, 255, 0.1)';
                e.target.style.boxShadow = '0 0 0 3px rgba(34, 211, 238, 0.15)';
              }}
              onBlur={(e) => {
                e.target.style.borderColor = 'rgba(226, 232, 240, 0.2)';
                e.target.style.background = 'rgba(255, 255, 255, 0.06)';
                e.target.style.boxShadow = 'none';
              }}
            />
            <span style={{
              position: 'absolute',
              left: '1rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94a3b8',
              fontSize: '1.1rem',
              pointerEvents: 'none'
            }}>🔍</span>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'rgba(239, 68, 68, 0.2)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '6px',
                  width: '24px',
                  height: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  color: '#fca5a5',
                  fontSize: '0.875rem',
                  padding: 0,
                  transition: 'all 0.2s ease'
                }}
                onMouseEnter={(e) => {
                  e.target.style.background = 'rgba(239, 68, 68, 0.3)';
                  e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                }}
                onMouseLeave={(e) => {
                  e.target.style.background = 'rgba(239, 68, 68, 0.2)';
                  e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                }}
                title="Clear search"
              >
                ×
              </button>
            )}
          </div>
          <button
            onClick={() => setShowAddForm(!showAddForm)}
            className="btn"
            style={{
              background: showAddForm ? 'linear-gradient(90deg, #1d4ed8, #1e40af)' : 'linear-gradient(90deg, #2563eb, #22d3ee)',
              border: 'none',
              padding: '0.875rem 1.75rem',
              borderRadius: '12px',
              fontWeight: '600',
              fontSize: '0.95rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              whiteSpace: 'nowrap'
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
            {showAddForm ? '✕ Close Form' : '✨ Add New Customer'}
          </button>
        </div>

        {/* Add Customer Form - Collapsible */}
        {showAddForm && (
          <div className="card" style={{ 
            width: '100%',
            background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.1) 0%, rgba(34, 211, 238, 0.05) 100%)',
            border: '2px solid rgba(37, 99, 235, 0.2)',
            borderRadius: '16px',
            padding: '2.5rem',
            boxShadow: '0 20px 40px rgba(37, 99, 235, 0.2)',
            animation: 'slideDown 0.3s ease-out'
          }}>
            <h2 style={{ 
              margin: '0 0 2rem 0',
              fontSize: '1.75rem',
              fontWeight: '800',
              color: '#e2e8f0',
              borderBottom: '2px solid rgba(226, 232, 240, 0.2)',
              paddingBottom: '1rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              <span style={{ 
                width: '5px', 
                height: '28px', 
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                borderRadius: '3px',
                display: 'inline-block'
              }}></span>
              {editingId ? 'Edit Customer' : 'Add New Customer'}
            </h2>
          <form style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }} onSubmit={submit}>
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Name *
              </label>
              <input 
                value={form.name} 
                onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })} 
                required
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease',
                  textTransform: 'uppercase'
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
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Previous Balance (opening balance)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={form.previousBalance}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === '' || /^\d*\.?\d*$/.test(value)) {
                    setForm({ ...form, previousBalance: value });
                  }
                }}
                placeholder="0.00"
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem'
                }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Email
                </label>
                <input 
                  type="email"
                  value={form.email} 
                  onChange={(e) => setForm({ ...form, email: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
              <div>
                <label style={{ 
                  display: 'block', 
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: '600',
                  color: '#cbd5e1'
                }}>
                  Phone
                </label>
                <input 
                  type="tel"
                  value={form.phone} 
                  onChange={(e) => setForm({ ...form, phone: e.target.value })} 
                  style={{ 
                    width: '100%', 
                    padding: '0.875rem 1rem',
                    borderRadius: '10px',
                    background: 'rgba(255, 255, 255, 0.06)',
                    border: '1px solid rgba(226, 232, 240, 0.12)',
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
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Billing Address
              </label>
              <textarea
                rows="3"
                value={form.billingAddress}
                onChange={(e) => setForm({ ...form, billingAddress: e.target.value })}
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease',
                  resize: 'vertical',
                  fontFamily: 'inherit'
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
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Notes
              </label>
              <textarea
                rows="3"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem',
                  transition: 'all 0.2s ease',
                  resize: 'vertical',
                  fontFamily: 'inherit'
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
                placeholder="Additional notes about the customer"
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
            <button 
              type="submit"
              className="btn" 
              style={{ 
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none',
                padding: '0.875rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600',
                transition: 'all 0.2s ease'
              }}
            >
               {editingId ? 'Update Customer' : 'Add Customer'}
            </button>
            {editingId && (
              <button type="button" className="btn secondary" onClick={() => { resetCustomerForm(); setShowAddForm(false); }}>
                Cancel
              </button>
            )}
            </div>
          </form>
        </div>
        )}

        {/* Customer Records Table - Full Width Below Form */}
        <div className="card" style={{ 
          padding: 0,
          width: '100%',
          maxWidth: '100%',
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden'
        }}>
          <div style={{ 
            padding: '1.5rem', 
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            background: 'rgba(255, 255, 255, 0.02)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h2 style={{ 
                  margin: 0, 
                  marginBottom: '0.5rem',
                  fontSize: '1.5rem',
                  fontWeight: '700',
                  color: '#f8fafc',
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
                  Customer Records
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                  {loading ? 'Loading...' : searchTerm 
                    ? `${filteredCustomers.length} of ${customers.length} customer${customers.length !== 1 ? 's' : ''} found`
                    : `${customers.length} customer${customers.length !== 1 ? 's' : ''}`}
                </p>
              </div>
            </div>
          </div>
          <div style={{ 
            overflowX: 'hidden', 
            overflowY: 'visible',
            width: '100%',
            background: 'rgba(15, 23, 42, 0.3)'
          }}>
            {loading ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}>
                <div style={{ 
                  width: '50px', 
                  height: '50px', 
                  border: '4px solid rgba(34, 211, 238, 0.2)', 
                  borderTop: '4px solid #22d3ee', 
                  borderRadius: '50%', 
                  animation: 'spin 1s linear infinite'
                }}></div>
                <p style={{ margin: 0 }}>Loading customers...</p>
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>🔍</div>
                <p style={{ margin: 0, fontSize: '1.1rem', marginBottom: '0.5rem' }}>
                  {searchTerm ? 'No customers found matching your search.' : 'No customers found.'}
                </p>
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    style={{
                      marginTop: '1rem',
                      padding: '0.5rem 1rem',
                      background: 'rgba(37, 99, 235, 0.2)',
                      border: '1px solid rgba(37, 99, 235, 0.3)',
                      borderRadius: '8px',
                      color: '#60a5fa',
                      cursor: 'pointer',
                      fontSize: '0.8rem',
                      fontWeight: '600'
                    }}
                  >
                    Clear Search
                  </button>
                )}
                {!searchTerm && (
                  <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.9rem' }}>
                    Add a customer using the form above.
                  </p>
                )}
              </div>
            ) : (
              <table className="table" style={{ margin: 0 }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Name</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Email</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Phone</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Billing Address</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Notes</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Previous Balance</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Today's Purchase</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Grand Total</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Received Amount</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'right',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Balance</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'center',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Invoices</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'left',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Created</th>
                    <th style={{ 
                      padding: '0.75rem 1rem', 
                      borderBottom: '2px solid rgba(226, 232, 240, 0.12)', 
                      textAlign: 'center',
                      color: '#cbd5e1', 
                      fontWeight: '600', 
                      fontSize: '0.8rem', 
                      textTransform: 'uppercase', 
                      letterSpacing: '0.05em'
                    }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((c, index) => (
                    <tr 
                      key={c._id}
                      style={{ 
                        borderBottom: index < filteredCustomers.length - 1 ? '1px solid rgba(226, 232, 240, 0.08)' : 'none',
                        transition: 'all 0.2s ease',
                        cursor: 'pointer'
                      }}
                      onClick={() => loadCustomerDetails(c._id)}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.04)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'transparent';
                      }}
                    >
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <strong style={{ color: '#e2e8f0', fontSize: '0.875rem' }}>
                          {c.name}
                        </strong>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span style={{ color: '#cbd5e1', fontSize: '0.8rem' }}>{c.contacts?.email || '-'}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span style={{ color: '#cbd5e1', fontSize: '0.8rem' }}>{c.contacts?.phone || '-'}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span style={{ color: '#cbd5e1', fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>
                          {c.billingAddress || '-'}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <span style={{ color: '#cbd5e1', fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>
                          {c.notes || '-'}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <span style={{ color: '#fde047', fontSize: '0.8rem', fontFamily: 'monospace' }}>{currency(c.previousBalance || 0)}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <span style={{ color: '#e2e8f0', fontSize: '0.8rem', fontFamily: 'monospace' }}>{currency(c.todaysPurchase || 0)}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <span style={{ color: '#60a5fa', fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: '700' }}>{currency(c.total || 0)}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <span style={{ color: '#86efac', fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: '700' }}>{currency(c.receivedAmount || 0)}</span>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                        <span style={{ color: (c.balance || 0) > 0 ? '#fca5a5' : '#86efac', fontSize: '0.8rem', fontFamily: 'monospace', fontWeight: '700' }}>{currency(c.balance || 0)}</span>
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem', 
                        textAlign: 'center',
                        color: '#e2e8f0',
                        fontSize: '0.8rem'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', alignItems: 'center' }}>
                          <span style={{ fontWeight: '600', color: '#e2e8f0' }}>
                            {c.invoiceCount || 0}
                          </span>
                          {c.lastInvoiceDate && (
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              Last: {new Date(c.lastInvoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem', 
                        color: '#94a3b8',
                        fontSize: '0.8rem'
                      }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <span style={{ color: '#e2e8f0' }}>
                            {c.createdAt ? new Date(c.createdAt).toLocaleDateString('en-IN', { 
                              day: '2-digit', 
                              month: 'short', 
                              year: 'numeric' 
                            }) : '-'}
                          </span>
                          {c.updatedAt && c.updatedAt !== c.createdAt && (
                            <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                              Updated: {new Date(c.updatedAt).toLocaleDateString('en-IN', { 
                                day: '2-digit', 
                                month: 'short' 
                              })}
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ 
                        padding: '0.75rem 1rem', 
                        textAlign: 'center'
                      }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }} onClick={(e) => e.stopPropagation()}>
                          <button 
                            className="btn secondary" 
                            onClick={(e) => { e.stopPropagation(); editCustomer(c); }}
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem'
                            }}
                          >
                            Edit
                          </button>
                          <button 
                            className="btn secondary" 
                            onClick={(e) => { e.stopPropagation(); loadCustomerDetails(c._id); }}
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(34, 211, 238, 0.15)',
                              color: '#22d3ee',
                              border: '1px solid rgba(34, 211, 238, 0.3)',
                              transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                              e.target.style.background = 'rgba(34, 211, 238, 0.25)';
                              e.target.style.borderColor = 'rgba(34, 211, 238, 0.5)';
                            }}
                            onMouseLeave={(e) => {
                              e.target.style.background = 'rgba(34, 211, 238, 0.15)';
                              e.target.style.borderColor = 'rgba(34, 211, 238, 0.3)';
                            }}
                          >
                            Details
                          </button>
                          <button 
                            className="btn secondary" 
                            onClick={(e) => { e.stopPropagation(); remove(c._id); }}
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#fca5a5',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                              e.target.style.background = 'rgba(239, 68, 68, 0.25)';
                              e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                            }}
                            onMouseLeave={(e) => {
                              e.target.style.background = 'rgba(239, 68, 68, 0.15)';
                              e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            )}
          </div>
        </div>
      </div>

      {/* Customer Details Modal */}
      {selectedCustomer && (
        <div 
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-details-title"
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '2rem'
          }}
          onClick={() => {
            setSelectedCustomer(null);
            setCustomerInvoices([]);
            setCustomerCollections([]);
          }}
        >
          <div 
            className="card"
            style={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '900px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0, 0, 0, 0.5)',
              position: 'relative'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              onClick={() => {
                setSelectedCustomer(null);
            setCustomerInvoices([]);
            setCustomerCollections([]);
          }}
          style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                padding: '0.5rem 1rem',
                cursor: 'pointer',
                fontSize: '0.9rem',
                fontWeight: '600',
                transition: 'all 0.2s ease'
              }}
              onMouseEnter={(e) => {
                e.target.style.background = 'rgba(239, 68, 68, 0.25)';
                e.target.style.borderColor = 'rgba(239, 68, 68, 0.5)';
              }}
              onMouseLeave={(e) => {
                e.target.style.background = 'rgba(239, 68, 68, 0.15)';
                e.target.style.borderColor = 'rgba(239, 68, 68, 0.3)';
              }}
            >
              ✕ Close
            </button>

            {/* Customer Header */}
            <div style={{ marginBottom: '2rem', paddingRight: '4rem' }}>
              <h2
                id="customer-details-title"
                style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                marginBottom: '0.5rem'
              }}>
                {selectedCustomer.name}
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                Customer Details & Transaction History
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '1rem' }}>
                <button type="button" className="btn secondary" onClick={handleMiniStatementPrint}>
                  Mini Statement
                </button>
                <button type="button" className="btn secondary" onClick={handleFullStatementPrint}>
                  Full Statement
                </button>
                <button type="button" className="btn secondary" onClick={handleFullStatementExcel}>
                  Excel
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleCustomerWhatsApp}
                  style={{ background: 'linear-gradient(90deg, #25d366, #128c7e)', border: 'none' }}
                >
                  WhatsApp
                </button>
              </div>
            </div>

            {/* Customer Information Grid */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(2, 1fr)', 
              gap: '1.5rem',
              marginBottom: '2rem'
            }}>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Email</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.contacts?.email || '-'}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Phone</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.contacts?.phone || '-'}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Invoices</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.invoiceCount || 0}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Last Invoice</p>
                <p style={{ margin: 0, fontSize: '1rem', fontWeight: '600', color: '#e2e8f0' }}>
                  {selectedCustomer.lastInvoiceDate 
                    ? new Date(selectedCustomer.lastInvoiceDate).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric' 
                      })
                    : 'Never'}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Created Date</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                  {selectedCustomer.createdAt 
                    ? new Date(selectedCustomer.createdAt).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : '-'}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Last Updated</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                  {selectedCustomer.updatedAt 
                    ? new Date(selectedCustomer.updatedAt).toLocaleDateString('en-IN', { 
                        day: '2-digit', 
                        month: 'short', 
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                      })
                    : '-'}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem',
                gridColumn: 'span 2'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Billing Address</p>
                <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                  {selectedCustomer.billingAddress || '-'}
                </p>
              </div>
              {selectedCustomer.notes && (
                <div style={{
                  background: '#0f172a',
                  border: '1px solid #334155',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  gridColumn: 'span 2'
                }}>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Notes</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                    {selectedCustomer.notes}
                  </p>
                </div>
              )}
            </div>

            {/* Financial Summary */}
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(4, 1fr)', 
              gap: '1rem',
              marginBottom: '2rem'
            }}>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Previous Balance</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#cbd5e1' }}>
                  {currency(selectedCustomer.previousBalance || 0)}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Purchase</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#e2e8f0' }}>
                  {currency(selectedCustomer.todaysPurchase || 0)}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total</p>
                <p style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#e2e8f0' }}>
                  {currency(selectedCustomer.total || 0)}
                </p>
              </div>
              <div style={{
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '12px',
                padding: '1.25rem',
                textAlign: 'center'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Balance</p>
                <p style={{ 
                  margin: 0, 
                  fontSize: '1.1rem', 
                  fontWeight: '700', 
                  color: (selectedCustomer.balance || 0) > 0 ? '#fca5a5' : '#86efac'
                }}>
                  {currency(selectedCustomer.balance || 0)}
                </p>
              </div>
            </div>

            {/* Customer Invoices */}
            <div>
              <h3 style={{ 
                margin: '0 0 1rem 0',
                fontSize: '1.25rem',
                fontWeight: '700',
                color: '#f8fafc',
                borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
                paddingBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span style={{ 
                  width: '4px', 
                  height: '20px', 
                  background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                  borderRadius: '2px',
                  display: 'inline-block'
                }}></span>
                Recent Invoices ({customerInvoices.length})
              </h3>
              
              {loadingInvoices ? (
                <div style={{ padding: '2rem', textAlign: 'center' }}>
                  <div style={{ 
                    width: '40px', 
                    height: '40px', 
                    border: '4px solid rgba(34, 211, 238, 0.2)', 
                    borderTop: '4px solid #22d3ee', 
                    borderRadius: '50%', 
                    animation: 'spin 1s linear infinite',
                    margin: '0 auto 1rem auto'
                  }}></div>
                  <p style={{ color: '#94a3b8' }}>Loading invoices...</p>
                </div>
              ) : customerInvoices.length === 0 ? (
                <div style={{ 
                  padding: '2rem', 
                  textAlign: 'center', 
                  background: '#0f172a',
                  borderRadius: '12px',
                  border: '1px solid #334155'
                }}>
                  <p style={{ margin: 0, color: '#94a3b8' }}>No invoices found for this customer.</p>
                </div>
              ) : (
                <div style={{ 
                  background: '#0f172a',
                  borderRadius: '12px',
                  border: '1px solid #334155',
                  overflow: 'hidden'
                }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: '#1e293b' }}>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'left',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Date</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'left',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Invoice #</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'right',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Amount</th>
                        <th style={{ 
                          padding: '1rem', 
                          textAlign: 'center',
                          fontSize: '0.8rem',
                          fontWeight: '600',
                          color: '#cbd5e1',
                          borderBottom: '1px solid rgba(226, 232, 240, 0.1)'
                        }}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customerInvoices.slice(0, 10).map((inv, idx) => (
                        <tr 
                          key={inv._id}
                          style={{ 
                            borderBottom: idx < customerInvoices.slice(0, 10).length - 1 ? '1px solid rgba(226, 232, 240, 0.1)' : 'none',
                            transition: 'background 0.2s ease',
                            background: '#1e293b'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = '#334155';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = '#1e293b';
                          }}
                        >
                          <td style={{ padding: '0.875rem 1rem', color: '#cbd5e1', fontSize: '0.9rem' }}>
                            {new Date(inv.issuedAt).toLocaleDateString('en-IN')}
                          </td>
                          <td style={{ padding: '0.875rem 1rem', color: '#94a3b8', fontSize: '0.85rem', fontFamily: 'monospace' }}>
                            #{inv._id.slice(-8)}
                          </td>
                          <td style={{ padding: '0.875rem 1rem', textAlign: 'right', color: '#e2e8f0', fontWeight: '600', fontFamily: 'monospace' }}>
                            {currency(inv.totals?.total || 0)}
                          </td>
                          <td style={{ 
                            padding: '0.875rem 1rem', 
                            textAlign: 'right', 
                            color: (inv.totals?.balance || 0) > 0 ? '#fca5a5' : '#86efac',
                            fontWeight: '600',
                            fontFamily: 'monospace'
                          }}>
                            {currency(inv.totals?.balance || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {customerInvoices.length > 10 && (
                    <div style={{ 
                      padding: '1rem', 
                      textAlign: 'center', 
                      borderTop: '1px solid rgba(226, 232, 240, 0.1)',
                      color: '#94a3b8',
                      fontSize: '0.875rem'
                    }}>
                      Showing 10 of {customerInvoices.length} invoices
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}
