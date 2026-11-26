import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([]);
  const [form, setForm] = useState({ category: '', vendor: '', amount: '', notes: '' });
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingCell, setEditingCell] = useState(null);
  const [editValue, setEditValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/expenses');
      const expensesData = Array.isArray(res.data) ? res.data : [];
      setExpenses(expensesData);
      console.log('Loaded expenses:', expensesData.length);
    } catch (err) {
      console.error('Error loading expenses:', err);
      if (err.response?.status === 401) return;
      setError(err.response?.data?.message || 'Failed to load expenses');
      setExpenses([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        category: form.category,
        vendor: form.vendor,
        amount: Number(form.amount),
        notes: form.notes
      };
      if (editingId) {
        await api.put(`/expenses/${editingId}`, payload);
      } else {
        await api.post('/expenses', { ...payload, occurredAt: new Date().toISOString() });
      }

      setForm({ category: '', vendor: '', amount: '', notes: '' });
      setEditingId(null);
      setShowAddForm(false);
      await load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const editExpense = (expense) => {
    setForm({
      category: expense.category || '',
      vendor: expense.vendor || '',
      amount: String(expense.amount ?? ''),
      notes: expense.notes || ''
    });
    setEditingId(expense._id);
    setShowAddForm(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setForm({ category: '', vendor: '', amount: '', notes: '' });
    setEditingId(null);
    setShowAddForm(false);
  };

  const startEditing = (rowId, field, currentValue) => {
    setEditingCell({ rowId, field });
    setEditValue(currentValue || '');
  };

  const saveCell = async (rowId, field) => {
    if (!editingCell || editingCell.rowId !== rowId || editingCell.field !== field) return;
    
    const expense = expenses.find(e => e._id === rowId);
    if (!expense) return;

    const updateData = { ...expense };
    
    if (field === 'amount') {
      updateData.amount = Number(editValue) || 0;
    } else if (field === 'occurredAt') {
      updateData.occurredAt = editValue;
    } else {
      updateData[field] = editValue;
    }

    try {
      setSaving(true);
      await api.put(`/expenses/${rowId}`, updateData);
      await load();
      setEditingCell(null);
      setEditValue('');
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
      setEditingCell(null);
      setEditValue('');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      saveCell(rowId, field);
      
      const fields = ['category', 'vendor', 'amount', 'notes', 'occurredAt'];
      const currentIndex = fields.indexOf(field);
      const nextIndex = e.shiftKey ? currentIndex - 1 : currentIndex + 1;
      
      if (nextIndex >= 0 && nextIndex < fields.length) {
        const nextField = fields[nextIndex];
        const expense = expenses.find(e => e._id === rowId);
        if (expense) {
          const nextValue = expense[nextField] || '';
          setTimeout(() => startEditing(rowId, nextField, nextValue), 100);
        }
      }
    }
  };

  const remove = async (id) => {
    if (!confirm('Delete this expense?')) return;
    try {
      await api.delete(`/expenses/${id}`);
      await load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      setImporting(true);
      const data = await readExcelFile(file);
      
      for (const row of data) {
        await api.post('/expenses', {
          category: row.Category || row.category || '',
          vendor: row.Vendor || row.vendor || '',
          amount: Number(row.Amount || row.amount || 0),
          notes: row.Notes || row.notes || '',
          occurredAt: row.Date || row.date || row.occurredAt || new Date().toISOString()
        });
      }
      
      await load();
      alert(`Imported ${data.length} expenses`);
    } catch (err) {
      alert('Import error: ' + (err.message || 'Failed to import'));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePrintPreview = () => {
    const printData = expenses.map(e => ({
      Category: e.category,
      Vendor: e.vendor || '',
      Amount: e.amount,
      Notes: e.notes || '',
      Date: new Date(e.occurredAt).toISOString().split('T')[0]
    }));
    printPreview(printData, 'Expenses');
  };

  const handleExport = async (format) => {
    if (format === 'xlsx') {
      const data = expenses.map(e => ({
        Category: e.category,
        Vendor: e.vendor || '',
        Amount: e.amount,
        Notes: e.notes || '',
        Date: new Date(e.occurredAt).toISOString().split('T')[0]
      }));
      exportToExcel(data, 'expenses', ['Category', 'Vendor', 'Amount', 'Notes', 'Date']);
    } else if (format === 'csv') {
      const csv = [
        ['Category', 'Vendor', 'Amount', 'Notes', 'Date'].join(','),
        ...expenses.map(e => [
          `"${e.category}"`,
          `"${e.vendor || ''}"`,
          e.amount,
          `"${(e.notes || '').replace(/"/g, '""')}"`,
          new Date(e.occurredAt).toISOString().split('T')[0]
        ].join(','))
      ].join('\n');
      
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'expenses.csv';
      a.click();
      URL.revokeObjectURL(url);
    } else if (format === 'pdf') {
      window.open(`/api/exports/expenses/pdf?from=&to=`, '_blank');
    }
  };

  const currency = (amount = 0) => {
    return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    try {
      return new Date(dateString).toLocaleDateString('en-IN');
    } catch {
      return '-';
    }
  };

  // Calculate today's expenses
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayEnd = new Date(today);
  todayEnd.setHours(23, 59, 59, 999);

  const todaysExpenses = expenses.filter(exp => {
    if (!exp.occurredAt) return false;
    const expDate = new Date(exp.occurredAt);
    expDate.setHours(0, 0, 0, 0);
    return expDate.getTime() === today.getTime();
  });

  // Calculate today's expense total
  const todaysExpenseTotal = todaysExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0);

  // Calculate all time expense total
  const allTimeExpenseTotal = expenses.reduce((sum, exp) => sum + (exp.amount || 0), 0);

  const filteredExpenses = expenses.filter((exp) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      (exp.category || '').toLowerCase().includes(q) ||
      (exp.vendor || '').toLowerCase().includes(q) ||
      (exp.notes || '').toLowerCase().includes(q)
    );
  });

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
              Expenses
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Track and manage your business expenses
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {importing ? 'Importing...' : ' Import'}
              <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleImport} disabled={importing} style={{ display: 'none' }} />
            </label>
            <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Print Preview
            </button>
            <button className="btn secondary" onClick={() => handleExport('xlsx')} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
               Save as Excel
            </button>
            <button className="btn secondary" onClick={() => handleExport('pdf')}>
              PDF
            </button>
          </div>
        </div>

        {/* Today's Expense Summary Cards */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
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
            Today's Expense
          </h2>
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Expense</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
                {currency(todaysExpenseTotal)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Today's Count</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {todaysExpenses.length}
              </p>
            </div>
          </div>
        </div>

        {/* All Time Expense Summary Cards */}
        <div style={{ marginBottom: '2rem' }}>
          <h2 style={{ 
            margin: '0 0 1rem 0', 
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
            All Time Expense
          </h2>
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
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Expense</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#fca5a5' }}>
                {currency(allTimeExpenseTotal)}
              </p>
            </div>
            <div style={{
              background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              boxShadow: '0 4px 6px rgba(0, 0, 0, 0.2)'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.5rem' }}>Total Count</p>
              <p style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: '#e2e8f0' }}>
                {expenses.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div style={{
        display: 'flex',
        gap: '1rem',
        alignItems: 'center',
        flexWrap: 'wrap',
        marginBottom: '1.5rem'
      }}>
        <div style={{ flex: 1, minWidth: '300px', position: 'relative' }}>
          <input
            type="text"
            placeholder=" Search expenses by category, vendor, or notes..."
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
              fontSize: '0.95rem'
            }}
          />
          <span style={{
            position: 'absolute',
            left: '1rem',
            top: '50%',
            transform: 'translateY(-50%)',
            color: '#94a3b8',
            pointerEvents: 'none'
          }}>🔍</span>
          {searchTerm && (
            <button
              type="button"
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
                cursor: 'pointer',
                color: '#fca5a5'
              }}
              title="Clear search"
            >
              ×
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          className="btn"
          style={{
            background: showAddForm ? 'linear-gradient(90deg, #1d4ed8, #1e40af)' : 'linear-gradient(90deg, #2563eb, #22d3ee)',
            border: 'none',
            padding: '0.875rem 1.75rem',
            borderRadius: '12px',
            fontWeight: '600'
          }}
        >
          {showAddForm ? '✕ Close Form' : '✨ Add Expense'}
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', alignItems: 'stretch' }}>
        {showAddForm && (
        <div className="card" style={{ 
          order: 2,
          height: 'fit-content',
          background: 'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.08), rgba(255, 255, 255, 0.02)), rgba(255, 255, 255, 0.03)',
          border: '1px solid rgba(226, 232, 240, 0.1)',
          borderRadius: '16px',
          padding: '2rem',
          boxShadow: '0 25px 50px rgba(0, 0, 0, 0.3)'
        }}>
          <h2 style={{ 
            margin: '0 0 1.5rem 0',
            fontSize: '1.5rem',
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
              height: '24px', 
              background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
              borderRadius: '2px',
              display: 'inline-block'
            }}></span>
            Add Expense
          </h2>
          {editingId && (
            <p style={{ margin: '0 0 1rem 0', color: '#fde047', fontSize: '0.9rem' }}>Editing expense — update fields and save</p>
          )}
          <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <label style={{ 
                display: 'block', 
                marginBottom: '0.5rem',
                fontSize: '0.9rem',
                fontWeight: '600',
                color: '#cbd5e1'
              }}>
                Category *
              </label>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                required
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
                placeholder="e.g., Office Supplies"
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
                Vendor
              </label>
              <input
                type="text"
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value.toUpperCase() })}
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
                placeholder="Vendor name"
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
                Amount *
              </label>
              <input
                type="number"
                step="0.01"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                required
                style={{ 
                  width: '100%', 
                  padding: '0.875rem 1rem',
                  borderRadius: '10px',
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(226, 232, 240, 0.12)',
                  color: '#e2e8f0',
                  fontSize: '0.95rem',
                  fontFamily: 'monospace',
                  transition: 'all 0.2s ease'
                }}
                placeholder="0.00"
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
              <input
                type="text"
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
                  transition: 'all 0.2s ease'
                }}
                placeholder="Additional notes"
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
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
            <button 
              type="submit" 
              className="btn" 
              style={{ 
                background: 'linear-gradient(90deg, #2563eb, #22d3ee)',
                border: 'none',
                padding: '0.875rem 1.5rem',
                borderRadius: '10px',
                fontWeight: '600'
              }}
            >
              {editingId ? 'Update Expense' : '✨ Add Expense'}
            </button>
            {editingId && (
              <button type="button" className="btn secondary" onClick={cancelEdit}>Cancel</button>
            )}
            </div>
          </form>
        </div>
        )}

        {/* Expenses Table */}
        <div className="card table-scroll-fit" style={{ 
          order: 1,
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
                  Expense Records
                </h2>
                <p style={{ margin: 0, fontSize: '0.85rem', color: '#94a3b8' }}>
                  {loading ? 'Loading...' : `${expenses.length} expense${expenses.length !== 1 ? 's' : ''} • Click cells to edit`}
                </p>
              </div>
              {saving && (
                <span style={{ 
                  color: '#22d3ee', 
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <span style={{ 
                    width: '12px', 
                    height: '12px', 
                    border: '2px solid rgba(34, 211, 238, 0.3)', 
                    borderTop: '2px solid #22d3ee', 
                    borderRadius: '50%', 
                    animation: 'spin 0.8s linear infinite'
                  }}></span>
                  Saving...
                </span>
              )}
            </div>
          </div>

          <div style={{ 
            overflowX: 'auto', 
            overflowY: 'auto', 
            maxHeight: 'calc(100vh - 400px)',
            minHeight: '400px'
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
                <p style={{ margin: 0 }}>Loading expenses...</p>
              </div>
            ) : error ? (
              <div style={{ 
                padding: '3rem', 
                textAlign: 'center', 
                color: '#fca5a5',
                background: 'rgba(239, 68, 68, 0.1)',
                margin: '1rem',
                borderRadius: '10px'
              }}>
                {error}
              </div>
            ) : expenses.length === 0 ? (
              <div style={{ 
                padding: '4rem', 
                textAlign: 'center', 
                color: '#94a3b8'
              }}>
                <div style={{ fontSize: '4rem', marginBottom: '1rem' }}>📝</div>
                <p style={{ margin: 0, fontSize: '1.1rem' }}>
                  No expenses found. Add an expense using the form on the left.
                </p>
              </div>
            ) : (
              <table style={{ 
                width: '100%', 
                borderCollapse: 'collapse',
                background: 'transparent',
                color: '#e2e8f0'
              }}>
                <thead>
                  <tr style={{ background: 'rgba(255, 255, 255, 0.04)' }}>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '150px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Category</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '150px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Vendor</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'right', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '120px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Amount</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '250px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Notes</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'left', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '130px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Date</th>
                    <th style={{ 
                      padding: '1.25rem 1.5rem', 
                      border: '1px solid rgba(226, 232, 240, 0.1)', 
                      textAlign: 'center', 
                      fontWeight: '600', 
                      background: 'rgba(255, 255, 255, 0.04)',
                      minWidth: '100px',
                      color: '#cbd5e1',
                      fontSize: '0.875rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.05em'
                    }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((ex, index) => (
                    <tr 
                      key={ex._id} 
                      style={{ 
                        background: index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)',
                        transition: 'all 0.2s ease',
                        cursor: 'pointer'
                      }}
                      onClick={() => setSelectedExpense(ex)}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'rgba(255, 255, 255, 0.06)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = index % 2 === 0 ? 'transparent' : 'rgba(255, 255, 255, 0.02)';
                      }}
                    >
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)', 
                          cursor: 'text',
                          color: '#e2e8f0'
                        }}
                        onClick={(e) => { e.stopPropagation(); startEditing(ex._id, 'category', ex.category); }}
                      >
                        {editingCell?.rowId === ex._id && editingCell?.field === 'category' ? (
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(ex._id, 'category')}
                            onKeyDown={(e) => handleKeyDown(e, ex._id, 'category')}
                            autoFocus
                            style={{ 
                              width: '100%', 
                              border: '2px solid #22d3ee', 
                              padding: '0.5rem', 
                              borderRadius: '6px', 
                              outline: 'none',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        ) : (
                          <span style={{ fontWeight: '500' }}>{ex.category || '-'}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)', 
                          cursor: 'text',
                          color: '#cbd5e1'
                        }}
                        onClick={(e) => { e.stopPropagation(); startEditing(ex._id, 'vendor', ex.vendor); }}
                      >
                        {editingCell?.rowId === ex._id && editingCell?.field === 'vendor' ? (
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(ex._id, 'vendor')}
                            onKeyDown={(e) => handleKeyDown(e, ex._id, 'vendor')}
                            autoFocus
                            style={{ 
                              width: '100%', 
                              border: '2px solid #22d3ee', 
                              padding: '0.5rem', 
                              borderRadius: '6px', 
                              outline: 'none',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        ) : (
                          <span>{ex.vendor || '-'}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)', 
                          textAlign: 'right', 
                          fontFamily: 'monospace', 
                          cursor: 'text',
                          color: '#fca5a5',
                          fontWeight: '600'
                        }}
                        onClick={(e) => { e.stopPropagation(); startEditing(ex._id, 'amount', ex.amount); }}
                      >
                        {editingCell?.rowId === ex._id && editingCell?.field === 'amount' ? (
                          <input
                            type="number"
                            step="0.01"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(ex._id, 'amount')}
                            onKeyDown={(e) => handleKeyDown(e, ex._id, 'amount')}
                            autoFocus
                            style={{ 
                              width: '100%', 
                              border: '2px solid #22d3ee', 
                              padding: '0.5rem', 
                              borderRadius: '6px', 
                              outline: 'none', 
                              textAlign: 'right', 
                              fontFamily: 'monospace',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        ) : (
                          <span>{currency(ex.amount || 0)}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)', 
                          cursor: 'text',
                          color: '#cbd5e1',
                          fontSize: '0.9rem'
                        }}
                        onClick={(e) => { e.stopPropagation(); startEditing(ex._id, 'notes', ex.notes); }}
                      >
                        {editingCell?.rowId === ex._id && editingCell?.field === 'notes' ? (
                          <input
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(ex._id, 'notes')}
                            onKeyDown={(e) => handleKeyDown(e, ex._id, 'notes')}
                            autoFocus
                            style={{ 
                              width: '100%', 
                              border: '2px solid #22d3ee', 
                              padding: '0.5rem', 
                              borderRadius: '6px', 
                              outline: 'none',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        ) : (
                          <span>{ex.notes || '-'}</span>
                        )}
                      </td>
                      <td 
                        style={{ 
                          padding: '1rem 1.5rem', 
                          border: '1px solid rgba(226, 232, 240, 0.1)', 
                          cursor: 'text',
                          color: '#94a3b8',
                          fontSize: '0.875rem'
                        }}
                        onClick={(e) => { e.stopPropagation(); startEditing(ex._id, 'occurredAt', ex.occurredAt ? new Date(ex.occurredAt).toISOString().split('T')[0] : ''); }}
                      >
                        {editingCell?.rowId === ex._id && editingCell?.field === 'occurredAt' ? (
                          <input
                            type="date"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => saveCell(ex._id, 'occurredAt')}
                            onKeyDown={(e) => handleKeyDown(e, ex._id, 'occurredAt')}
                            autoFocus
                            style={{ 
                              width: '100%', 
                              border: '2px solid #22d3ee', 
                              padding: '0.5rem', 
                              borderRadius: '6px', 
                              outline: 'none',
                              background: 'rgba(255, 255, 255, 0.1)',
                              color: '#e2e8f0',
                              fontSize: '0.9rem'
                            }}
                          />
                        ) : (
                          <span>{formatDate(ex.occurredAt)}</span>
                        )}
                      </td>
                      <td style={{ 
                        padding: '1rem 1.5rem', 
                        border: '1px solid rgba(226, 232, 240, 0.1)',
                        textAlign: 'center'
                      }}>
                        <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
                          <button 
                            className="btn secondary" 
                            onClick={() => setSelectedExpense(ex)}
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
                            onClick={(e) => { e.stopPropagation(); editExpense(ex); }} 
                            style={{ 
                              padding: '0.5rem 1rem',
                              fontSize: '0.85rem',
                              background: 'rgba(251, 191, 36, 0.15)',
                              color: '#fde047',
                              border: '1px solid rgba(251, 191, 36, 0.3)',
                              transition: 'all 0.2s ease'
                            }}
                          >
                            Edit
                          </button>
                          <button 
                            className="btn secondary" 
                            onClick={(e) => { e.stopPropagation(); remove(ex._id); }} 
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

      {/* Expense Details Modal */}
      {selectedExpense && (
        <div 
          role="dialog"
          aria-modal="true"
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
          onClick={() => setSelectedExpense(null)}
        >
          <div 
            className="card"
            style={{
              background: '#1e293b',
              border: '1px solid #334155',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '700px',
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
              onClick={() => setSelectedExpense(null)}
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#fca5a5',
                borderRadius: '8px',
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                fontSize: '1.2rem',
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
              ×
            </button>

            {/* Header */}
            <div style={{ marginBottom: '2rem' }}>
              <h2 style={{ 
                margin: 0, 
                fontSize: '2rem', 
                fontWeight: '800', 
                background: 'linear-gradient(90deg, #e2e8f0, #cbd5e1)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                marginBottom: '0.5rem'
              }}>
                Expense Details
              </h2>
              <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
                {formatDate(selectedExpense.occurredAt)}
              </p>
            </div>

            {/* Expense Information - Excel Sheet Format */}
            <div style={{
              background: '#0f172a',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              marginBottom: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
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
                Expense Information
              </h3>
              <div style={{ overflowX: 'auto' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.9rem',
                  background: 'rgba(255, 255, 255, 0.02)',
                  border: '2px solid rgba(226, 232, 240, 0.2)'
                }}>
                  <thead>
                    <tr style={{ 
                      background: 'rgba(34, 211, 238, 0.15)',
                      borderBottom: '2px solid rgba(226, 232, 240, 0.3)'
                    }}>
                      <th style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.3)', 
                        textAlign: 'left', 
                        fontWeight: '700', 
                        color: '#e2e8f0',
                        fontSize: '0.875rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        minWidth: '150px'
                      }}>
                        Field
                      </th>
                      <th style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.3)', 
                        textAlign: 'left', 
                        fontWeight: '700', 
                        color: '#e2e8f0',
                        fontSize: '0.875rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em'
                      }}>
                        Value
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr style={{ 
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Category
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#e2e8f0',
                        fontWeight: '500'
                      }}>
                        {selectedExpense.category}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'transparent',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Vendor
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        fontWeight: '500'
                      }}>
                        {selectedExpense.vendor || '-'}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'rgba(255, 255, 255, 0.02)',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Amount
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#fca5a5',
                        fontFamily: 'monospace',
                        fontWeight: '700',
                        fontSize: '1.1rem'
                      }}>
                        {currency(selectedExpense.amount || 0)}
                      </td>
                    </tr>
                    <tr style={{ 
                      background: 'transparent',
                      borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                    }}>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        fontWeight: '600',
                        color: '#cbd5e1',
                        background: 'rgba(255, 255, 255, 0.03)'
                      }}>
                        Date
                      </td>
                      <td style={{ 
                        padding: '0.875rem 1rem', 
                        border: '1px solid rgba(226, 232, 240, 0.2)', 
                        color: '#cbd5e1',
                        fontWeight: '500'
                      }}>
                        {formatDate(selectedExpense.occurredAt)}
                      </td>
                    </tr>
                    {selectedExpense.notes && (
                      <tr style={{ 
                        background: 'rgba(255, 255, 255, 0.02)',
                        borderBottom: '1px solid rgba(226, 232, 240, 0.2)'
                      }}>
                        <td style={{ 
                          padding: '0.875rem 1rem', 
                          border: '1px solid rgba(226, 232, 240, 0.2)', 
                          fontWeight: '600',
                          color: '#cbd5e1',
                          background: 'rgba(255, 255, 255, 0.03)',
                          verticalAlign: 'top'
                        }}>
                          Notes
                        </td>
                        <td style={{ 
                          padding: '0.875rem 1rem', 
                          border: '1px solid rgba(226, 232, 240, 0.2)', 
                          color: '#cbd5e1',
                          fontWeight: '500',
                          whiteSpace: 'pre-wrap',
                          lineHeight: '1.6'
                        }}>
                          {selectedExpense.notes}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Timestamps */}
            <div style={{
              background: '#0f172a',
              border: '1px solid rgba(226, 232, 240, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem'
            }}>
              <h3 style={{ 
                margin: '0 0 1rem 0', 
                fontSize: '1.2rem', 
                fontWeight: '700', 
                color: '#e2e8f0',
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
                Timestamps
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.25rem' }}>Created</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                    {selectedExpense.createdAt ? new Date(selectedExpense.createdAt).toLocaleString('en-IN') : '-'}
                  </p>
                </div>
                <div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#94a3b8', marginBottom: '0.25rem' }}>Last Updated</p>
                  <p style={{ margin: 0, fontSize: '0.95rem', color: '#cbd5e1' }}>
                    {selectedExpense.updatedAt ? new Date(selectedExpense.updatedAt).toLocaleString('en-IN') : '-'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
