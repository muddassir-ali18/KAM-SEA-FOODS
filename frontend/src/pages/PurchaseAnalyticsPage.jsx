import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const presets = ['today', '7d', 'mtd', 'qtd', 'ytd', 'all'];

const COLORS = ['#2563eb', '#22d3ee', '#34d399', '#fbbf24', '#f87171', '#a78bfa', '#fb7185'];

export default function PurchaseAnalyticsPage() {
  const [range, setRange] = useState('mtd');
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async (r) => {
    setLoading(true);
    try {
      const res = await api.get(`/reports/purchases/analytics?range=${r}`);
      setAnalytics(res.data);
    } catch (err) {
      console.error('Failed to load analytics', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(range);
  }, [range]);

  if (loading) {
    return (
      <div className="card" style={{ textAlign: 'center', padding: '3rem' }}>
        <p>Loading analytics...</p>
      </div>
    );
  }

  if (!analytics) return null;

  const handlePrintPreview = () => {
    const printData = [
      ...(analytics.dailyPurchases || []).map(d => ({
        'Date': d._id,
        'Total': d.total || 0,
        'Purchase Count': d.count || 0
      })),
      ...(analytics.byStatus || []).map(s => ({
        'Status': s._id,
        'Total': s.total || 0,
        'Count': s.count || 0
      })),
      ...(analytics.bySupplier || []).map(s => ({
        'Supplier': s._id,
        'Total': s.total || 0
      })),
      ...(analytics.topProducts || []).map(p => ({
        'Product': p._id || 'Unknown',
        'Quantity Purchased': p.qty || 0,
        'Total': p.total || 0,
        'Avg Price': p.total / (p.qty || 1)
      }))
    ];
    printPreview(printData, `Purchase Analytics - ${range}`);
  };

  const handleExcelExport = () => {
    const excelData = [
      ...(analytics.dailyPurchases || []).map(d => ({
        'Date': d._id,
        'Total': d.total || 0,
        'Purchase Count': d.count || 0
      })),
      ...(analytics.byStatus || []).map(s => ({
        'Status': s._id,
        'Total': s.total || 0,
        'Count': s.count || 0
      })),
      ...(analytics.bySupplier || []).map(s => ({
        'Supplier': s._id,
        'Total': s.total || 0
      })),
      ...(analytics.topProducts || []).map(p => ({
        'Product': p._id || 'Unknown',
        'Quantity Purchased': p.qty || 0,
        'Total': p.total || 0,
        'Avg Price': p.total / (p.qty || 1)
      }))
    ];
    exportToExcel(excelData, `purchase_analytics_${range}`, Object.keys(excelData[0] || {}));
  };

  return (
    <div className="grid" style={{ gap: '1.5rem' }}>
      <div className="card" style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', flex: 1, minWidth: '200px' }}>
          <span style={{ color: '#cbd5e1' }}>Time Range:</span>
          <select value={range} onChange={(e) => setRange(e.target.value)} style={{ minWidth: '150px' }}>
            {presets.map((p) => (
              <option key={p} value={p}>
                {p === '7d' ? 'Last 7 Days' : 
                 p === 'mtd' ? 'This Month' :
                 p === 'qtd' ? 'This Quarter' :
                 p === 'ytd' ? 'This Year' :
                 p === 'all' ? 'All Time' :
                 'Today'}
              </option>
            ))}
          </select>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn secondary" onClick={handlePrintPreview} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            🖨️ Print Preview
          </button>
          <button className="btn secondary" onClick={handleExcelExport} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            📊 Save as Excel
          </button>
        </div>
      </div>

      {/* Daily Purchase Trend */}
      {analytics.dailyPurchases && analytics.dailyPurchases.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Daily Purchase Trend</h3>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={analytics.dailyPurchases}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(226,232,240,0.1)" />
              <XAxis dataKey="_id" stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <Tooltip 
                contentStyle={{ 
                  background: 'rgba(15, 23, 42, 0.95)', 
                  border: '1px solid rgba(226,232,240,0.2)',
                  borderRadius: '8px',
                  color: '#e2e8f0'
                }}
                formatter={(value) => currency(value)}
              />
              <Legend />
              <Line type="monotone" dataKey="total" stroke="#2563eb" strokeWidth={2} name="Total" />
              <Line type="monotone" dataKey="count" stroke="#22d3ee" strokeWidth={2} name="Purchase Count" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Purchases by Status */}
        {analytics.byStatus && analytics.byStatus.length > 0 && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Purchases by Status</h3>
            <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <Pie
                  data={analytics.byStatus}
                  dataKey="total"
                  nameKey="_id"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={({ _id, total }) => `${_id}: ${currency(total)}`}
                >
                  {analytics.byStatus.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ 
                    background: 'rgba(15, 23, 42, 0.95)', 
                    border: '1px solid rgba(226,232,240,0.2)',
                    borderRadius: '8px',
                    color: '#e2e8f0'
                  }}
                  formatter={(value) => currency(value)}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="grid" style={{ marginTop: '1rem', gap: '0.5rem' }}>
              {analytics.byStatus.map((s) => (
                <div key={s._id} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'rgba(255,255,255,0.03)', borderRadius: '6px' }}>
                  <span style={{ textTransform: 'capitalize' }}>{s._id}:</span>
                  <strong>{currency(s.total)} ({s.count} purchases)</strong>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Payment Methods */}
        {analytics.paymentMethods && analytics.paymentMethods.length > 0 && (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Payment Methods</h3>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={analytics.paymentMethods}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(226,232,240,0.1)" />
                <XAxis dataKey="_id" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <Tooltip 
                  contentStyle={{ 
                    background: 'rgba(15, 23, 42, 0.95)', 
                    border: '1px solid rgba(226,232,240,0.2)',
                    borderRadius: '8px',
                    color: '#e2e8f0'
                  }}
                  formatter={(value) => currency(value)}
                />
                <Bar dataKey="amount" fill="#2563eb" name="Amount" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Top Suppliers */}
      {analytics.bySupplier && analytics.bySupplier.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Top Suppliers by Total</h3>
          <ResponsiveContainer width="100%" height={400}>
            <BarChart data={analytics.bySupplier} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(226,232,240,0.1)" />
              <XAxis type="number" stroke="#94a3b8" style={{ fontSize: '12px' }} />
              <YAxis dataKey="_id" type="category" stroke="#94a3b8" style={{ fontSize: '12px' }} width={100} />
              <Tooltip 
                contentStyle={{ 
                  background: 'rgba(15, 23, 42, 0.95)', 
                  border: '1px solid rgba(226,232,240,0.2)',
                  borderRadius: '8px',
                  color: '#e2e8f0'
                }}
                formatter={(value) => currency(value)}
              />
              <Bar dataKey="total" fill="#22d3ee" name="Total" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Top Products */}
      {analytics.topProducts && analytics.topProducts.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Top Products/Services</h3>
          <div style={{ overflowX: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Product/Service</th>
                  <th>Quantity Purchased</th>
                  <th>Total</th>
                  <th>Avg Price</th>
                </tr>
              </thead>
              <tbody>
                {analytics.topProducts.map((p, idx) => (
                  <tr key={idx}>
                    <td><strong>{p._id || 'Unknown'}</strong></td>
                    <td>{p.qty.toFixed(2)}</td>
                    <td><strong>{currency(p.total)}</strong></td>
                    <td>{currency(p.total / (p.qty || 1))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}

