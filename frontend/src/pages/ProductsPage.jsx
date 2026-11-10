import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { fetchProducts, fetchSuppliersLite } from '../api/resourceCache.js';
import { sortByName } from '../utils/sortByName.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState({ name: '', price: '', supplierName: '', measurementUnit: 'kg' });
  const [editingId, setEditingId] = useState(null);
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const [productsData, suppliersData] = await Promise.all([
        fetchProducts(),
        fetchSuppliersLite()
      ]);
      setProducts(Array.isArray(productsData) ? productsData : []);
      setSuppliers(sortByName(Array.isArray(suppliersData) ? suppliersData : []));
    } catch (err) {
      // Don't show error if it's an auth issue (will be handled by interceptor)
      if (err.response?.status === 401) {
        return; // Interceptor will handle redirect
      }
      setError(err.response?.data?.message || 'Failed to load products');
      console.error('Error loading products:', err);
      setProducts([]);
      setSuppliers([]);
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
        name: form.name,
        price: Number(form.price || 0),
        supplierName: form.supplierName,
        measurementUnit: form.measurementUnit
      };
      
      if (editingId) {
        await api.put(`/products/${editingId}`, payload);
      } else {
        await api.post('/products', payload);
      }

      setForm({ name: '', price: '', supplierName: '', measurementUnit: 'kg' });
      setEditingId(null);
      await load();
    } catch (err) {
      console.error('Error submitting product:', err);
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const edit = (product) => {
    setForm({
      name: product.name || '',
      price: String(product.price ?? ''),
      supplierName: product.supplierName || '',
      measurementUnit: product.measurementUnit || 'kg'
    });
    setEditingId(product._id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setForm({ name: '', price: '', supplierName: '', measurementUnit: 'kg' });
    setEditingId(null);
  };

  const remove = async (id) => {
    if (!confirm('Delete this product?')) return;
    try {
      await api.delete(`/products/${id}`);
      load();
    } catch (err) {
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
  };

  const handlePrintPreview = () => {
    const printData = products.map(p => ({
      Name: p.name,
      'Supplier Name': p.supplierName || '',
      Price: p.price,
      'Unit': p.measurementUnit || 'kg'
    }));
    printPreview(printData, 'Products');
  };

  const handleExport = () => {
    const excelData = products.map(p => ({
      Name: p.name,
      'Supplier Name': p.supplierName || '',
      Price: p.price,
      'Unit': p.measurementUnit || 'kg'
    }));
    exportToExcel(excelData, 'products', ['Name', 'Supplier Name', 'Price', 'Unit']);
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
          await api.post('/products', {
            name: row.Name || row.name || '',
            price: Number(row.Price || row.price || 0),
            supplierName: row['Supplier Name'] || row.supplierName || row['Supplier'] || '',
            measurementUnit: row.Unit || row['Measurement Unit'] || row.measurementUnit || 'kg'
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

  if (loading && products.length === 0) {
    return <div className="card"><p>Loading products...</p></div>;
  }

  return (
    <div className="grid" style={{ gap: '1.5rem' }}>
      {error && (
        <div className="card" style={{ background: 'rgba(239, 68, 68, 0.15)', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <p style={{ color: '#fca5a5', margin: 0 }}>{error}</p>
        </div>
      )}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ flex: 1, minWidth: '200px' }}>
            <h3 style={{ marginTop: 0, marginBottom: 0 }}>{editingId ? 'Edit Product/Service' : 'Add Product/Service'}</h3>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {importing ? 'Importing...' : ' Import Excel'}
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
        <form className="form-grid cols-4" onSubmit={submit}>
          <div className="form-field">
            <label>Name *</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })} required style={{ textTransform: 'uppercase' }} />
          </div>
          <div className="form-field">
            <label>Supplier Name</label>
            <select value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })}>
              <option value="">Select supplier...</option>
              {suppliers.map((s) => (
                <option key={s._id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label>Price *</label>
            <input
              type="text"
              inputMode="decimal"
              value={form.price}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '' || /^\d*\.?\d*$/.test(value)) {
                  setForm({ ...form, price: value });
                }
              }}
              required
            />
          </div>
          <div className="form-field">
            <label>Measurement Unit *</label>
            <select value={form.measurementUnit} onChange={(e) => setForm({ ...form, measurementUnit: e.target.value })} required>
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
          <div className="form-actions">
            <button className="btn" type="submit">{editingId ? 'Update Product' : 'Save Product'}</button>
            {editingId && (
              <button className="btn secondary" type="button" onClick={cancelEdit}>Cancel</button>
            )}
          </div>
        </form>
      </div>
      <div className="card">
        <h3>Products/Services</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Supplier Name</th>
              <th>Price</th>
              <th>Unit</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? (
              <tr>
                <td colSpan="5" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  {loading ? 'Loading products...' : 'No products found. Add a product using the form above.'}
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr key={p._id}>
                  <td>{p.name}</td>
                  <td>{p.supplierName || '-'}</td>
                  <td>{currency(p.price)}</td>
                  <td>{p.measurementUnit || 'kg'}</td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button className="btn secondary" onClick={() => edit(p)}>Edit</button>
                      <button className="btn secondary" onClick={() => remove(p._id)}>Delete</button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}

