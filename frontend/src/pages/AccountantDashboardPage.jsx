import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { readExcelFile, exportToExcel, downloadTemplate } from '../utils/excel.js';
import { useAuth } from '../hooks/useAuth.jsx';

export default function AccountantDashboardPage() {
  const { user } = useAuth();
  const [salesData, setSalesData] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showCustomers, setShowCustomers] = useState(false);
  const [searchCustomer, setSearchCustomer] = useState('');
  const fileInputRef = useRef(null);
  const today = new Date().toISOString().split('T')[0];

  useEffect(() => {
    loadCustomers();
  }, []);

  const loadCustomers = async () => {
    try {
      const res = await api.get('/customers');
      setCustomers(res.data || []);
    } catch (err) {
      console.error('Error loading customers:', err);
    }
  };

  const handleExcelImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      setLoading(true);
      setError('');
      const data = await readExcelFile(file);
      
      // Map Excel data to sales format
      const mappedData = data.map((row, index) => ({
        customerName: row['Customer Name'] || row['Customer'] || row.customerName || '',
        invoiceNumber: row['Invoice Number'] || row['Invoice #'] || row.invoiceNumber || '',
        date: row['Date'] || row.date || today,
        items: [
          {
            description: row['Item Description'] || row['Description'] || row.description || '',
            qty: Number(row['Quantity'] || row['Qty'] || row['KGS'] || row.qty || 1),
            price: Number(row['Price'] || row['Rate'] || row.price || 0)
          }
        ],
        expense: Number(row['Expense'] || row.expense || 0),
        billNumber: row['B.NO'] || row['Bill Number'] || row.billNumber || '',
        box: row['BOX'] || row.box || '',
        total: Number(row['Total'] || row.total || 0),
        paid: Number(row['Paid'] || row.paid || 0)
      }));

      setSalesData(mappedData);
      setSuccess(`Loaded ${mappedData.length} sales records from Excel`);
    } catch (err) {
      setError('Error reading Excel file: ' + (err.message || 'Invalid file format'));
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const addRow = () => {
    setSalesData([...salesData, {
      customerName: '',
      invoiceNumber: '',
      date: today,
      items: [{ description: '', qty: '', price: '' }],
      expense: '',
      billNumber: '',
      box: '',
      total: 0,
      paid: 0
    }]);
  };

  const removeRow = (index) => {
    setSalesData(salesData.filter((_, i) => i !== index));
  };

  const updateRow = (index, field, value) => {
    const newData = [...salesData];
    if (field.includes('.')) {
      const [parent, child] = field.split('.');
      if (parent === 'items' && child) {
        const itemIndex = 0; // For simplicity, we'll work with first item
        if (!newData[index].items[itemIndex]) {
          newData[index].items[itemIndex] = { description: '', qty: '', price: '' };
        }
        newData[index].items[itemIndex] = { 
          ...newData[index].items[itemIndex], 
          [child]: child === 'qty' || child === 'price' ? Number(value) || 0 : value 
        };
      }
    } else {
      if (field === 'expense' || field === 'paid') {
        newData[index][field] = Number(value) || 0;
      } else {
        newData[index][field] = value;
      }
    }
    setSalesData(newData);
  };

  const calculateRowTotal = (row) => {
    const subtotal = row.items.reduce((sum, item) => sum + (item.qty * item.price), 0);
    return subtotal - row.expense;
  };

  const submitSales = async () => {
    if (salesData.length === 0) {
      setError('Please add sales data first');
      return;
    }

    try {
      setSubmitting(true);
      setError('');
      setSuccess('');

      for (const sale of salesData) {
        // Find customer by name
        const customer = customers.find(c => 
          c.name.toLowerCase() === sale.customerName.toLowerCase()
        );

        if (!customer) {
          setError(`Customer "${sale.customerName}" not found. Please create customer first.`);
          setSubmitting(false);
          return;
        }

        // Prepare items
        const invoiceItems = sale.items.map(item => ({
          description: item.description || '',
          qty: Number(item.qty) || 1,
          price: Number(item.price) || 0
        }));

        // Calculate totals
        const subtotal = invoiceItems.reduce((sum, item) => sum + (item.qty * item.price), 0);
        const expense = Number(sale.expense) || 0;
        const total = subtotal - expense;
        const paid = Number(sale.paid) || 0;
        const balance = Math.max(total - paid, 0);

        await api.post('/invoices', {
          customerId: customer._id,
          items: invoiceItems,
          status: paid >= total ? 'paid' : (paid > 0 ? 'partial' : 'sent'),
          issuedAt: sale.date || today,
          billNumber: sale.billNumber || '',
          box: sale.box || '',
          expense: expense,
          paid: paid
        });
      }

      setSuccess(`Successfully created ${salesData.length} invoice(s) for today's sales!`);
      setSalesData([]);
    } catch (err) {
      setError('Error submitting sales: ' + (err.response?.data?.message || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  const exportTemplate = () => {
    const template = [{
      'Customer Name': 'Customer Name',
      'Invoice Number': 'INV-001',
      'Date': today,
      'Item Description': 'Item Description',
      'Quantity': 1,
      'Price': 100,
      'Expense': 0,
      'B.NO': '',
      'BOX': '',
      'Paid': 0
    }];
    exportToExcel(template, 'todays_sales_template', Object.keys(template[0]));
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
      {/* Header */}
      <div>
        <div style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          marginBottom: '2rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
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
              Today's Sales Entry
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Enter today's sales data via Excel import or manual entry
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button 
              className="btn secondary" 
              onClick={() => setShowCustomers(!showCustomers)}
              style={{
                background: showCustomers ? 'rgba(34, 211, 238, 0.2)' : 'transparent',
                border: `1px solid ${showCustomers ? '#22d3ee' : 'rgba(226, 232, 240, 0.2)'}`
              }}
            >
              👥 {showCustomers ? 'Hide' : 'Show'} Customers ({customers.length})
            </button>
            <button className="btn secondary" onClick={exportTemplate}>
              📥 Download Template
            </button>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {loading ? 'Loading...' : '📤 Import Excel'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleExcelImport}
                disabled={loading}
                style={{ display: 'none' }}
              />
            </label>
            <button 
              className="btn" 
              onClick={addRow}
              style={{
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none'
              }}
            >
              + Add Row
            </button>
          </div>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div style={{ 
          padding: '1rem 1.5rem',
          background: 'rgba(239, 68, 68, 0.15)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          borderRadius: '12px',
          color: '#fca5a5'
        }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ 
          padding: '1rem 1.5rem',
          background: 'rgba(34, 197, 94, 0.15)',
          border: '1px solid rgba(34, 197, 94, 0.3)',
          borderRadius: '12px',
          color: '#86efac'
        }}>
          {success}
        </div>
      )}

      {/* Customer Details Section */}
      {showCustomers && (
        <div className="card" style={{ 
          padding: 0,
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)',
          overflow: 'hidden'
        }}>
          <div style={{ 
            padding: '1.5rem', 
            borderBottom: '2px solid rgba(226, 232, 240, 0.12)',
            background: 'rgba(255, 255, 255, 0.02)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <h2 style={{ 
              margin: 0, 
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
              Customer Details ({customers.length} customers)
            </h2>
            <input
              type="text"
              placeholder="Search customers..."
              value={searchCustomer}
              onChange={(e) => setSearchCustomer(e.target.value)}
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(226, 232, 240, 0.12)',
                color: '#e2e8f0',
                fontSize: '0.9rem',
                minWidth: '250px'
              }}
            />
          </div>
          <div style={{ overflowX: 'auto', maxHeight: '500px', overflowY: 'auto' }}>
            <table style={{ 
              width: '100%', 
              borderCollapse: 'collapse',
              background: 'transparent',
              color: '#e2e8f0'
            }}>
              <thead style={{ position: 'sticky', top: 0, background: 'rgba(15, 23, 42, 0.95)', zIndex: 10 }}>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Name</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Email</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Phone</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Previous Balance</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Today's Purchase</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Total</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Received</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase' }}>Balance</th>
                </tr>
              </thead>
              <tbody>
                {customers
                  .filter(customer => 
                    !searchCustomer || 
                    customer.name?.toLowerCase().includes(searchCustomer.toLowerCase()) ||
                    customer.contacts?.email?.toLowerCase().includes(searchCustomer.toLowerCase()) ||
                    customer.contacts?.phone?.includes(searchCustomer)
                  )
                  .map((customer, index) => (
                    <tr 
                      key={customer._id}
                      style={{ 
                        background: index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)',
                        transition: 'all 0.2s ease',
                        cursor: 'pointer'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)';
                      }}
                      onClick={() => {
                        // Auto-fill customer name in sales data if there's an empty row
                        const emptyRowIndex = salesData.findIndex(row => !row.customerName);
                        if (emptyRowIndex >= 0) {
                          updateRow(emptyRowIndex, 'customerName', customer.name);
                        } else {
                          // Add new row with customer name
                          addRow();
                          setTimeout(() => {
                            const newIndex = salesData.length;
                            updateRow(newIndex, 'customerName', customer.name);
                          }, 100);
                        }
                        setShowCustomers(false);
                      }}
                    >
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                        <strong style={{ color: '#e2e8f0', fontSize: '0.95rem' }}>
                          {customer.name}
                        </strong>
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', color: '#94a3b8', fontSize: '0.9rem' }}>
                        {customer.contacts?.email || '-'}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', color: '#94a3b8', fontSize: '0.9rem' }}>
                        {customer.contacts?.phone || '-'}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#fde047', fontSize: '0.9rem', fontWeight: '600' }}>
                        {currency(customer.previousBalance || 0)}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#22d3ee', fontSize: '0.9rem', fontWeight: '600' }}>
                        {currency(customer.todaysPurchase || 0)}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#e2e8f0', fontSize: '0.9rem', fontWeight: '600' }}>
                        {currency(customer.total || 0)}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: '#86efac', fontSize: '0.9rem', fontWeight: '600' }}>
                        {currency(customer.receivedAmount || 0)}
                      </td>
                      <td style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', color: customer.balance > 0 ? '#fca5a5' : '#86efac', fontSize: '0.9rem', fontWeight: '600' }}>
                        {currency(customer.balance || 0)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {customers.filter(customer => 
              !searchCustomer || 
              customer.name?.toLowerCase().includes(searchCustomer.toLowerCase()) ||
              customer.contacts?.email?.toLowerCase().includes(searchCustomer.toLowerCase()) ||
              customer.contacts?.phone?.includes(searchCustomer)
            ).length === 0 && (
              <div style={{ 
                padding: '3rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <p style={{ margin: 0, fontSize: '1rem' }}>
                  {searchCustomer ? 'No customers found matching your search.' : 'No customers available.'}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sales Data Table */}
      <div className="card" style={{ 
        padding: 0,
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
          <h2 style={{ 
            margin: 0, 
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
            Sales Data ({salesData.length} rows)
          </h2>
        </div>

        {salesData.length === 0 ? (
          <div style={{ 
            padding: '4rem', 
            textAlign: 'center', 
            color: '#94a3b8'
          }}>
            <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>📊</div>
            <p style={{ margin: 0, fontSize: '1.1rem' }}>
              No sales data. Import from Excel or add rows manually.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ 
              width: '100%', 
              borderCollapse: 'collapse',
              background: 'transparent',
              color: '#e2e8f0'
            }}>
              <thead>
                <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '150px' }}>Customer</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '120px' }}>Invoice #</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'left', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '150px' }}>Description</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '100px' }}>Qty</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '100px' }}>Price</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '100px' }}>Expense</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '100px' }}>Total</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '100px' }}>Paid</th>
                  <th style={{ padding: '1rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center', fontWeight: '600', color: '#cbd5e1', fontSize: '0.875rem', textTransform: 'uppercase', minWidth: '80px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {salesData.map((row, index) => (
                  <tr 
                    key={index}
                    style={{ 
                      background: index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)',
                      transition: 'all 0.2s ease'
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)';
                    }}
                  >
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', position: 'relative' }}>
                      <input
                        type="text"
                        value={row.customerName}
                        onChange={(e) => updateRow(index, 'customerName', e.target.value)}
                        placeholder="Customer Name"
                        list={`customer-list-${index}`}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                      <datalist id={`customer-list-${index}`}>
                        {customers.map(customer => (
                          <option key={customer._id} value={customer.name}>
                            {customer.contacts?.phone ? `${customer.name} (${customer.contacts.phone})` : customer.name}
                          </option>
                        ))}
                      </datalist>
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="text"
                        value={row.invoiceNumber}
                        onChange={(e) => updateRow(index, 'invoiceNumber', e.target.value)}
                        placeholder="Invoice #"
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="text"
                        value={row.items[0]?.description || ''}
                        onChange={(e) => updateRow(index, 'items.description', e.target.value)}
                        placeholder="Item Description"
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="number"
                        step="0.01"
                        value={row.items[0]?.qty || 1}
                        onChange={(e) => updateRow(index, 'items.qty', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem',
                          textAlign: 'right'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="number"
                        step="0.01"
                        value={row.items[0]?.price || ''}
                        onChange={(e) => updateRow(index, 'items.price', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem',
                          textAlign: 'right'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="number"
                        step="0.01"
                        value={row.expense || ''}
                        onChange={(e) => updateRow(index, 'expense', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem',
                          textAlign: 'right'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'right', fontFamily: 'monospace', fontWeight: '600', color: '#e2e8f0' }}>
                      {currency(calculateRowTotal(row))}
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)' }}>
                      <input
                        type="number"
                        step="0.01"
                        value={row.paid || ''}
                        onChange={(e) => updateRow(index, 'paid', e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          borderRadius: '6px',
                          background: 'rgba(255, 255, 255, 0.06)',
                          border: '1px solid rgba(226, 232, 240, 0.12)',
                          color: '#e2e8f0',
                          fontSize: '0.9rem',
                          textAlign: 'right'
                        }}
                      />
                    </td>
                    <td style={{ padding: '0.75rem', border: '1px solid rgba(226, 232, 240, 0.1)', textAlign: 'center' }}>
                      <button
                        onClick={() => removeRow(index)}
                        style={{
                          padding: '0.5rem 1rem',
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid rgba(239, 68, 68, 0.3)',
                          color: '#fca5a5',
                          borderRadius: '6px',
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease'
                        }}
                        onMouseEnter={(e) => {
                          e.target.style.background = 'rgba(239, 68, 68, 0.25)';
                        }}
                        onMouseLeave={(e) => {
                          e.target.style.background = 'rgba(239, 68, 68, 0.15)';
                        }}
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Submit Button */}
        {salesData.length > 0 && (
          <div style={{ 
            padding: '1.5rem', 
            borderTop: '2px solid rgba(226, 232, 240, 0.12)',
            background: 'rgba(255, 255, 255, 0.02)',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '1rem'
          }}>
            <button
              onClick={() => setSalesData([])}
              className="btn secondary"
              disabled={submitting}
            >
              Clear All
            </button>
            <button
              onClick={submitSales}
              className="btn"
              disabled={submitting}
              style={{
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none',
                padding: '0.875rem 2rem',
                fontSize: '1rem',
                fontWeight: '600'
              }}
            >
              {submitting ? 'Submitting...' : `✨ Submit ${salesData.length} Sales Record(s)`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

