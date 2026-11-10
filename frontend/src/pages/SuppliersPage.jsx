import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { fetchSuppliers, invalidateCache } from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '', notes: '', previousBalance: '' });
  const [editingId, setEditingId] = useState(null);
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingCell, setEditingCell] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await fetchSuppliers();
      setSuppliers(sortByName(data || []));
    } catch (err) {
      if (err.response?.status === 401) {
        return;
      }
      setError(err.response?.data?.message || 'Failed to load suppliers');
      console.error('Error loading suppliers:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const buildSupplierPayload = () => ({
    name: form.name,
    contacts: { email: form.email, phone: form.phone },
    address: form.address,
    notes: form.notes,
    previousBalance: parseFloat(form.previousBalance) || 0
  });

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = buildSupplierPayload();
      if (editingId) {
        await api.put(`/suppliers/${editingId}`, payload);
      } else {
        await api.post('/suppliers', payload);
      }
      setForm({ name: '', email: '', phone: '', address: '', notes: '', previousBalance: '' });
      invalidateCache('suppliers');
      setEditingId(null);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const editSupplier = (supplier) => {
    setForm({
      name: supplier.name || '',
      email: supplier.contacts?.email || '',
      phone: supplier.contacts?.phone || '',
      address: supplier.address || '',
      notes: supplier.notes || '',
      previousBalance: supplier.previousBalance != null ? String(supplier.previousBalance) : ''
    });
    setEditingId(supplier._id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setForm({ name: '', email: '', phone: '', address: '', notes: '', previousBalance: '' });
    setEditingId(null);
  };

  const remove = async (id) => {
    if (!confirm('Delete this supplier?')) return;
    try {
      await api.delete(`/suppliers/${id}`);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const startEditing = (rowId, field, currentValue) => {
    setEditingCell({ rowId, field });
    if (['previousBalance', 'todaysPurchase', 'total', 'paid', 'balance'].includes(field)) {
      const numValue = typeof currentValue === 'number' ? currentValue : parseFloat(String(currentValue || '0').replace(/[₹,\s]/g, '')) || 0;
      setEditValue(numValue.toString());
    } else {
      setEditValue(currentValue || '');
    }
    setTimeout(() => {
      const input = document.querySelector(`input[data-cell-id="${rowId}-${field}"]`);
      if (input) {
        input.focus();
        input.select();
      }
    }, 0);
  };

  const cancelEditing = () => {
    setEditingCell(null);
    setEditValue('');
  };

  const saveCell = async (rowId, field) => {
    if (saving) return;
    
    setSaving(true);
    try {
      const supplier = suppliers.find(s => s._id === rowId);
      if (!supplier) return;

      const updateData = {
        name: supplier.name,
        contacts: {
          email: supplier.contacts?.email || '',
          phone: supplier.contacts?.phone || ''
        },
        address: supplier.address || '',
        notes: supplier.notes || '',
        previousBalance: supplier.previousBalance || 0
      };

      if (field === 'name') {
        updateData.name = editValue.trim();
      } else if (field === 'email') {
        updateData.contacts.email = editValue.trim();
      } else if (field === 'phone') {
        updateData.contacts.phone = editValue.trim();
      } else if (field === 'address') {
        updateData.address = editValue.trim();
      } else if (field === 'notes') {
        updateData.notes = editValue.trim();
      } else if (field === 'previousBalance') {
        const numValue = parseFloat(editValue) || 0;
        updateData.previousBalance = numValue;
      }

      await api.put(`/suppliers/${rowId}`, updateData);
      setEditingCell(null);
      setEditValue('');
      load();
    } catch (err) {
      alert('Error saving: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (e, rowId, field) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      saveCell(rowId, field);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelEditing();
    }
  };

  const formatCurrency = (value) => {
    if (value === null || value === undefined) return '₹0';
    return `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const handlePrintPreview = () => {
    const printData = suppliers.map(s => ({
      Name: s.name,
      Phone: s.contacts?.phone || '',
      Email: s.contacts?.email || '',
      Address: s.address || '',
      'Previous Balance': s.previousBalance || 0,
      'Today\'s Purchase': s.todaysPurchase || 0,
      'Total': s.total || 0,
      'Paid': s.paid || 0,
      'Balance': s.balance || 0
    }));
    printPreview(printData, 'Suppliers');
  };

  const handleExport = () => {
    const excelData = suppliers.map(s => ({
      Name: s.name,
      Phone: s.contacts?.phone || '',
      Email: s.contacts?.email || '',
      Address: s.address || '',
      'Previous Balance': s.previousBalance || 0,
      'Today\'s Purchase': s.todaysPurchase || 0,
      'Total': s.total || 0,
      'Paid': s.paid || 0,
      'Balance': s.balance || 0
    }));
    exportToExcel(excelData, 'suppliers', ['Name', 'Phone', 'Email', 'Address', 'Previous Balance', 'Today\'s Purchase', 'Total', 'Paid', 'Balance']);
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    setImporting(true);
    try {
      const data = await readExcelFile(file);
      let success = 0;
      let errors = 0;
      
      for (const row of data) {
        try {
          await api.post('/suppliers', {
            name: row.Name || row.name || '',
            contacts: {
              email: row.Email || row.email || '',
              phone: row.Phone || row.phone || ''
            },
            address: row.Address || row.address || '',
            notes: row.Notes || row.notes || '',
            previousBalance: parseFloat(row['Previous Balance'] || row.previousBalance || 0)
          });
          success++;
        } catch (err) {
          errors++;
          console.error('Failed to import row:', row, err);
        }
      }
      
      alert(`Import complete: ${success} added, ${errors} failed`);
      load();
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const summary = suppliers.reduce((acc, s) => {
    acc.totalSuppliers += 1;
    acc.totalOutstanding += s.balance || 0;
    acc.totalPaid += s.paid || 0;
    acc.totalAmount += s.total || 0;
    return acc;
  }, { totalSuppliers: 0, totalOutstanding: 0, totalPaid: 0, totalAmount: 0 });

  if (loading && suppliers.length === 0) {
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
          <p style={{ color: '#94a3b8' }}>Loading suppliers...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', padding: '1.5rem' }}>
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
              Suppliers
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Manage supplier information and financial records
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
            <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Print Preview
            </button>
            <button className="btn secondary" onClick={handleExport} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Save as Excel
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '2rem'
        }}>
          <div className="card" style={{ padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Suppliers</div>
            <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#22d3ee' }}>{summary.totalSuppliers}</div>
          </div>
          <div className="card" style={{ padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Outstanding</div>
            <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#fca5a5' }}>{formatCurrency(summary.totalOutstanding)}</div>
          </div>
          <div className="card" style={{ padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Paid</div>
            <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#86efac' }}>{formatCurrency(summary.totalPaid)}</div>
          </div>
          <div className="card" style={{ padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Amount</div>
            <div style={{ fontSize: '1.75rem', fontWeight: '700', color: '#cbd5e1' }}>{formatCurrency(summary.totalAmount)}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="card" style={{ background: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}

      {/* Add Supplier Form */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>{editingId ? 'Edit Supplier' : 'Add Supplier'}</h3>
        <form onSubmit={submit} className="grid" style={{ gap: '1rem', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <div>
            <label>Name *</label>
            <input 
              value={form.name} 
              onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })} 
              required 
              style={{ textTransform: 'uppercase' }}
            />
          </div>
          <div>
            <label>Phone</label>
            <input 
              type="text"
              value={form.phone} 
              onChange={(e) => setForm({ ...form, phone: e.target.value })} 
            />
          </div>
          <div>
            <label>Email</label>
            <input 
              type="email"
              value={form.email} 
              onChange={(e) => setForm({ ...form, email: e.target.value })} 
            />
          </div>
          <div>
            <label>Address</label>
            <input 
              value={form.address} 
              onChange={(e) => setForm({ ...form, address: e.target.value })} 
            />
          </div>
          <div>
            <label>Previous Balance</label>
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
            />
          </div>
          <div>
            <label>Notes</label>
            <input 
              value={form.notes} 
              onChange={(e) => setForm({ ...form, notes: e.target.value })} 
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button type="submit" className="btn">{editingId ? 'Update Supplier' : 'Add Supplier'}</button>
            {editingId && (
              <button type="button" className="btn secondary" onClick={cancelEdit}>Cancel</button>
            )}
          </div>
        </form>
      </div>

      {/* Suppliers Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Suppliers List</h3>
        {suppliers.length === 0 ? (
          <p style={{ color: '#94a3b8', textAlign: 'center', padding: '2rem' }}>No suppliers yet. Add one above.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Address</th>
                <th>Previous Balance</th>
                <th>Today's Purchase</th>
                <th>Total</th>
                <th>Paid</th>
                <th>Balance</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {suppliers.map((supplier) => (
                <tr key={supplier._id}>
                  <td>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'name' ? (
                      <input
                        type="text"
                        data-cell-id={`${supplier._id}-name`}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveCell(supplier._id, 'name')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'name')}
                        style={{ width: '100%', padding: '0.5rem' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'name', supplier.name)}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {supplier.name}
                      </span>
                    )}
                  </td>
                  <td>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'phone' ? (
                      <input
                        type="text"
                        data-cell-id={`${supplier._id}-phone`}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveCell(supplier._id, 'phone')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'phone')}
                        style={{ width: '100%', padding: '0.5rem' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'phone', supplier.contacts?.phone || '')}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {supplier.contacts?.phone || '-'}
                      </span>
                    )}
                  </td>
                  <td>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'email' ? (
                      <input
                        type="email"
                        data-cell-id={`${supplier._id}-email`}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveCell(supplier._id, 'email')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'email')}
                        style={{ width: '100%', padding: '0.5rem' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'email', supplier.contacts?.email || '')}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {supplier.contacts?.email || '-'}
                      </span>
                    )}
                  </td>
                  <td>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'address' ? (
                      <input
                        type="text"
                        data-cell-id={`${supplier._id}-address`}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveCell(supplier._id, 'address')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'address')}
                        style={{ width: '100%', padding: '0.5rem' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'address', supplier.address || '')}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {supplier.address || '-'}
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'previousBalance' ? (
                      <input
                        type="text"
                        inputMode="decimal"
                        data-cell-id={`${supplier._id}-previousBalance`}
                        value={editValue}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === '' || /^\d*\.?\d*$/.test(value)) {
                            setEditValue(value);
                          }
                        }}
                        onBlur={() => saveCell(supplier._id, 'previousBalance')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'previousBalance')}
                        style={{ width: '100%', padding: '0.5rem', textAlign: 'right' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'previousBalance', supplier.previousBalance || 0)}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {formatCurrency(supplier.previousBalance || 0)}
                      </span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', color: '#cbd5e1' }}>
                    {formatCurrency(supplier.todaysPurchase || 0)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#cbd5e1' }}>
                    {formatCurrency(supplier.total || 0)}
                  </td>
                  <td style={{ textAlign: 'right', color: '#86efac' }}>
                    {formatCurrency(supplier.paid || 0)}
                  </td>
                  <td style={{ textAlign: 'right', color: supplier.balance > 0 ? '#fca5a5' : '#86efac' }}>
                    {formatCurrency(supplier.balance || 0)}
                  </td>
                  <td>
                    {editingCell?.rowId === supplier._id && editingCell?.field === 'notes' ? (
                      <input
                        type="text"
                        data-cell-id={`${supplier._id}-notes`}
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveCell(supplier._id, 'notes')}
                        onKeyDown={(e) => handleKeyDown(e, supplier._id, 'notes')}
                        style={{ width: '100%', padding: '0.5rem' }}
                        autoFocus
                      />
                    ) : (
                      <span 
                        onClick={() => startEditing(supplier._id, 'notes', supplier.notes || '')}
                        style={{ cursor: 'pointer', padding: '0.25rem' }}
                      >
                        {supplier.notes || '-'}
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button 
                      className="btn secondary" 
                      onClick={() => editSupplier(supplier)}
                      style={{ padding: '0.5rem 1rem', fontSize: '0.875rem' }}
                    >
                      Edit
                    </button>
                    <button 
                      className="btn secondary" 
                      onClick={() => remove(supplier._id)}
                      style={{ padding: '0.5rem 1rem', fontSize: '0.875rem' }}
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
  );
}






