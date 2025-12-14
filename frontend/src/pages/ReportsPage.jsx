import { useEffect, useState } from 'react';
import { api } from '../api/client.js';

const presets = ['today', '7d', 'mtd', 'qtd', 'ytd'];

export default function ReportsPage() {
  const [range, setRange] = useState('mtd');
  const [summary, setSummary] = useState(null);
  const [expenses, setExpenses] = useState([]);

  const load = async (r) => {
    const res = await api.get(`/reports/summary?range=${r}`);
    setSummary(res.data);
    const ex = await api.get(`/reports/expenses?range=${r}`);
    setExpenses(ex.data);
  };

  useEffect(() => {
    load(range);
  }, [range]);

  return (
    <div className="grid" style={{ gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
        <span>Range</span>
        <select value={range} onChange={(e) => setRange(e.target.value)}>
          {presets.map((p) => (
            <option key={p} value={p}>
              {p.toUpperCase()}
            </option>
          ))}
        </select>
      </div>
      {summary && (
        <div className="card grid cols-3">
          <Stat label="Revenue" value={currency(summary.revenue)} />
          <Stat label="Collected" value={currency(summary.collected)} />
          <Stat label="Expenses" value={currency(summary.expenses)} />
          <Stat label="Profit" value={currency(summary.profit)} />
        </div>
      )}
      <div className="card">
        <h3>Expenses by Category</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Category</th>
              <th>Amount</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((row) => (
              <tr key={row._id || 'unknown'}>
                <td>{row._id || 'Uncategorized'}</td>
                <td>{currency(row.amount)}</td>
                <td>{row.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <p style={{ margin: 0, color: '#64748b' }}>{label}</p>
      <h2 style={{ margin: '0.25rem 0' }}>{value}</h2>
    </div>
  );
}

function currency(amount = 0) {
  return Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount);
}

