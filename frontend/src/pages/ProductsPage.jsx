import { useEffect, useState, useRef } from 'react';
import { api } from '../api/client.js';
import { exportToExcel, readExcelFile, downloadTemplate } from '../utils/excel.js';

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ name: '', price: '' });
  const [importing, setImporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  const load = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.get('/products');
      console.log('Products loaded:', res.data);
      setProducts(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      // Don't show error if it's an auth issue (will be handled by interceptor)
      if (err.response?.status === 401) {
        return; // Interceptor will handle redirect
      }
      setError(err.response?.data?.message || 'Failed to load products');
      console.error('Error loading products:', err);
      setProducts([]);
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
        price: Number(form.price || 0)
      };
      
      console.log('Submitting product:', payload);
      const response = await api.post('/products', payload);
      console.log('Product created:', response.data);
      
      setForm({ name: '', price: '' });
      await load();
    } catch (err) {
      console.error('Error submitting product:', err);
      alert('Error: ' + (err.response?.data?.message || err.message));
    }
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

  const handleExport = () => {
    const excelData = products.map(p => ({
      Name: p.name,
      Price: p.price
    }));
    exportToExcel(excelData, 'products', ['Name', 'Price']);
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
            price: Number(row.Price || row.price || 0)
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3rem' }}>
          <h3 style={{ marginTop: 0, marginBottom: 0 }}>Add Product/Service</h3>
          <div className="grid" style={{ gridAutoFlow: 'column', gap: '1rem' }}>
            <button className="btn secondary" onClick={() => downloadTemplate('products')}>
              📥 Download Template
            </button>
            <label className="btn secondary" style={{ cursor: 'pointer', margin: 0 }}>
              {importing ? 'Importing...' : '📤 Import Excel'}
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                onChange={handleImport}
                disabled={importing}
                style={{ display: 'none' }}
              />
            </label>
            <button className="btn secondary" onClick={handleExport}>
              📊 Export Excel
            </button>
          </div>
        </div>
        <form className="grid" style={{ gap: '0.5rem' }} onSubmit={submit}>
          <div>
            <label>Name</label>
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div>
            <label>Price</label>
            <input
              type="number"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              required
            />
          </div>
          <button className="btn">Save</button>
        </form>
      </div>
      <div className="card">
        <h3>Products/Services</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Price</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.length === 0 ? (
              <tr>
                <td colSpan="3" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  {loading ? 'Loading products...' : 'No products found. Add a product using the form above.'}
                </td>
              </tr>
            ) : (
              products.map((p) => (
                <tr key={p._id}>
                  <td>{p.name}</td>
                  <td>{currency(p.price)}</td>
                  <td>
                    <button className="btn secondary" onClick={() => remove(p._id)}>
                      Delete
                    </button>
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

