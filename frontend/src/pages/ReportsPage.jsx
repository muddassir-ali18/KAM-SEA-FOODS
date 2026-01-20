import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';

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

  const handlePrintPreview = () => {
    const printData = [
      {
        'Range': range.toUpperCase(),
        'Revenue': summary.revenue || 0,
        'Collected': summary.collected || 0,
        'Expenses': summary.expenses || 0,
        'Profit': summary.profit || 0
      },
      ...expenses.map(e => ({
        'Category': e._id || 'Uncategorized',
        'Amount': e.amount || 0,
        'Count': e.count || 0
      }))
    ];
    printPreview(printData, `Reports - ${range.toUpperCase()}`);
  };

  const handleExcelExport = () => {
    const excelData = [
      {
        'Range': range.toUpperCase(),
        'Revenue': summary.revenue || 0,
        'Collected': summary.collected || 0,
        'Expenses': summary.expenses || 0,
        'Profit': summary.profit || 0
      },
      ...expenses.map(e => ({
        'Category': e._id || 'Uncategorized',
        'Amount': e.amount || 0,
        'Count': e.count || 0
      }))
    ];
    exportToExcel(excelData, `reports_${range}`, Object.keys(excelData[0] || {}));
  };

  return (
    <div className="grid" style={{ gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flex: 1, minWidth: '200px' }}>
          <span>Range</span>
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            {presets.map((p) => (
              <option key={p} value={p}>
                {p.toUpperCase()}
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

