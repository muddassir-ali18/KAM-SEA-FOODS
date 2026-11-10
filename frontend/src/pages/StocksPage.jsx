import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { fetchProducts, fetchSuppliersLite } from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function StocksPage() {
  const [stocks, setStocks] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ 
    productId: '', 
    supplierName: '', 
    quantity: '', 
    unit: 'kg', 
    notes: '' 
  });
  const [editingId, setEditingId] = useState(null);
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const [stocksRes, productsData, suppliersData] = await Promise.all([
        api.get('/stocks').catch(err => {
          console.error('Error loading stocks:', err);
          return { data: [] };
        }),
        fetchProducts().catch((err) => {
          console.error('Error loading products:', err);
          return [];
        }),
        fetchSuppliersLite().catch((err) => {
          console.error('Error loading suppliers:', err);
          return [];
        })
      ]);
      setStocks(Array.isArray(stocksRes.data) ? stocksRes.data : []);
      setProducts(Array.isArray(productsData) ? productsData : []);
      setSuppliers(sortByName(Array.isArray(suppliersData) ? suppliersData : []));
    } catch (err) {
      if (err.response?.status === 401) {
        return;
      }
      const errorMessage = err.response?.data?.message || err.message || 'Failed to load stocks';
      setError(errorMessage);
      console.error('Error loading stocks:', err);
      setStocks([]);
      setProducts([]);
      setSuppliers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSupplierSelect = (supplierName) => {
    setForm({
      ...form,
      supplierName: supplierName || '',
      productId: '' // Reset product when supplier changes
    });
  };

  const handleProductSelect = (productId) => {
    const product = products.find(p => p._id === productId);
    if (product) {
      setForm({
        ...form,
        productId: product._id,
        supplierName: product.supplierName || form.supplierName,
        unit: product.measurementUnit || 'kg'
      });
    } else {
      setForm({ ...form, productId: productId || '', unit: 'kg' });
    }
  };

  // Filter products by selected supplier
  const filteredProducts = form.supplierName 
    ? products.filter(p => p.supplierName === form.supplierName)
    : products;

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        productId: form.productId,
        supplierName: form.supplierName,
        quantity: Number(form.quantity || 0),
        unit: form.unit,
        notes: form.notes
      };

      if (editingId) {
        await api.put(`/stocks/${editingId}`, payload);
      } else {
        await api.post('/stocks', payload);
      }

      setForm({ 
        productId: '', 
        supplierName: '', 
        quantity: '', 
        unit: 'kg', 
        notes: '' 
      });
      setEditingId(null);
      await load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const edit = (stock) => {
    setForm({
      productId: stock.productId?._id || stock.productId || '',
      supplierName: stock.supplierName || '',
      quantity: stock.quantity?.toString() || '0',
      unit: stock.unit || 'kg',
      notes: stock.notes || ''
    });
    setEditingId(stock._id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setForm({ 
      productId: '', 
      supplierName: '', 
      quantity: '', 
      unit: 'kg', 
      location: '', 
      minStockLevel: '', 
      maxStockLevel: '', 
      notes: '' 
    });
    setEditingId(null);
  };

  const remove = async (id) => {
    if (!confirm('Delete this stock entry?')) return;
    try {
      await api.delete(`/stocks/${id}`);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const handlePrintPreview = () => {
    const printData = stocks.map(s => ({
      'Product Name': s.productId?.name || s.productName || '',
      'Supplier': s.supplierName || '',
      'Quantity': s.quantity || 0,
      'Unit': s.unit || 'kg',
      'Status': (s.quantity || 0) === 0 ? 'Out of Stock' : 'In Stock'
    }));
    printPreview(printData, 'Stocks');
  };

  const handleExport = () => {
    const excelData = stocks.map(s => ({
      'Product Name': s.productId?.name || s.productName || '',
      'Supplier': s.supplierName || '',
      'Quantity': s.quantity || 0,
      'Unit': s.unit || 'kg',
      'Status': (s.quantity || 0) === 0 ? 'Out of Stock' : 'In Stock'
    }));
    exportToExcel(excelData, 'stocks', ['Product Name', 'Supplier', 'Quantity', 'Unit', 'Status']);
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
          const product = products.find(p => 
            p.name === (row['Product Name'] || row.productName)
          );
          
          await api.post('/stocks', {
            productId: product?._id || '',
            supplierName: row.Supplier || row.supplierName || '',
            quantity: Number(row.Quantity || row.quantity || 0),
            unit: row.Unit || row.unit || 'kg'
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

  const getStockStatus = (stock) => {
    const quantity = stock.quantity || 0;
    if (quantity === 0) return { text: 'Out of Stock', color: '#ef4444' };
    return { text: 'In stock', color: '#10b981' };
  };

  if (loading && stocks.length === 0) {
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
          <p style={{ color: '#94a3b8' }}>Loading stocks...</p>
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
              Stock Management
            </h1>
            <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.95rem' }}>
              Track and manage inventory levels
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
      </div>

      {error && (
        <div className="card" style={{ background: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}

      {/* Add/Edit Stock Form */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>
          {editingId ? 'Edit Stock Entry' : 'Add Stock Entry'}
        </h3>
        <form onSubmit={submit} className="form-grid cols-4">
          <div className="form-field">
            <label>Supplier Name *</label>
            <select 
              value={form.supplierName} 
              onChange={(e) => handleSupplierSelect(e.target.value)}
              required
            >
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Product *</label>
            <select 
              value={form.productId} 
              onChange={(e) => handleProductSelect(e.target.value)}
              required
              disabled={!!editingId || !form.supplierName}
            >
              <option value="">{form.supplierName ? 'Select product...' : 'Select supplier first...'}</option>
              {filteredProducts.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Quantity *</label>
            <input
              type="text"
              inputMode="decimal"
              value={form.quantity}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '' || /^\d*\.?\d*$/.test(value)) {
                  setForm({ ...form, quantity: value });
                }
              }}
              required
            />
          </div>
          <div className="form-field">
            <label>Unit *</label>
            <select 
              value={form.unit} 
              onChange={(e) => setForm({ ...form, unit: e.target.value })} 
              required
            >
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="l">l</option>
              <option value="ml">ml</option>
              <option value="pcs">pcs</option>
              <option value="box">box</option>
              <option value="pack">pack</option>
              <option value="other">other</option>
            </select>
          </div>
          <div className="form-field form-field-full">
            <label>Notes</label>
            <textarea 
              value={form.notes} 
              onChange={(e) => setForm({ ...form, notes: e.target.value })} 
              rows="3"
            />
          </div>
          <div className="form-actions">
            <button type="submit" className="btn">
              {editingId ? 'Update Stock' : 'Add Stock'}
            </button>
            {editingId && (
              <button type="button" className="btn secondary" onClick={cancelEdit}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Stocks Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>Stock List</h3>
        {stocks.length === 0 ? (
          <p style={{ color: '#94a3b8', textAlign: 'center', padding: '2rem' }}>
            No stock entries yet. Add one above.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Product Name</th>
                <th>Supplier</th>
                <th>Purchase Info</th>
                <th>Quantity</th>
                <th>Unit</th>
                <th>Status</th>
                <th>Notes</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {stocks.map((stock) => {
                const status = getStockStatus(stock);
                return (
                  <tr key={stock._id}>
                    <td>{stock.productId?.name || stock.productName || '-'}</td>
                    <td>{stock.supplierName || '-'}</td>
                    <td style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
                      {stock.purchaseId ? (
                        <div>
                          <div style={{ fontWeight: '600', color: '#cbd5e1' }}>
                            {stock.purchaseId?.supplier || stock.supplierName || 'N/A'}
                          </div>
                          {stock.purchaseId?.invoiceNumber && (
                            <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                              Inv: {stock.purchaseId.invoiceNumber}
                            </div>
                          )}
                          {stock.purchaseDate && (
                            <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
                              {new Date(stock.purchaseDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span style={{ fontStyle: 'italic' }}>Manual Entry</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '600' }}>
                      {stock.quantity || 0}
                    </td>
                    <td>{stock.unit || 'kg'}</td>
                    <td style={{ minWidth: '6.5rem', whiteSpace: 'nowrap' }}>
                      <span style={{
                        display: 'inline-block',
                        padding: '0.25rem 0.75rem',
                        borderRadius: '999px',
                        fontSize: '0.75rem',
                        fontWeight: '600',
                        whiteSpace: 'nowrap',
                        background: `${status.color}20`,
                        color: status.color,
                        border: `1px solid ${status.color}40`
                      }}>
                        {status.text}
                      </span>
                    </td>
                    <td style={{ maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {stock.notes || '-'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button 
                          className="btn secondary" 
                          onClick={() => edit(stock)}
                          style={{ padding: '0.5rem 1rem', fontSize: '0.875rem' }}
                        >
                          Edit
                        </button>
                        <button 
                          className="btn secondary" 
                          onClick={() => remove(stock._id)}
                          style={{ padding: '0.5rem 1rem', fontSize: '0.875rem', background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

