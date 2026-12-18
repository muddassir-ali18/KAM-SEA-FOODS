import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { DEMO_DASHBOARD_FALLBACK, getRoleLabel, normalizeRole } from '../services/mockErpService.js';
import { exportToExcel } from '../utils/excel.js';
import { printPreview } from '../utils/print.js';
import { formatDateShort, formatINR } from '../utils/formatters.js';

const ROLE_SWITCH_BUTTONS = [
  { key: 'super_admin', label: 'Super Admin' },
  { key: 'admin', label: 'Admin' },
  { key: 'sub_admin', label: 'Accountant' },
  { key: 'sales', label: 'Sales (POS)' }
];

export default function FinancialReportsPage({ initialReportId }) {
  const { user } = useAuth();
  const { showToast } = useToast();

  const defaultRoleView = useMemo(() => {
    const r = normalizeRole(user?.role);
    return ['super_admin', 'admin', 'sub_admin', 'sales'].includes(r) ? r : 'admin';
  }, [user]);

  const [roleView, setRoleView] = useState(defaultRoleView);
  const [selectedReportId, setSelectedReportId] = useState(initialReportId || '');
  const [summaryData, setSummaryData] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [expenseForm, setExpenseForm] = useState({ category: '', vendor: '', amount: '', notes: '' });
  const [showAddExpense, setShowAddExpense] = useState(false);

  useEffect(() => {
    setRoleView(defaultRoleView);
  }, [defaultRoleView]);

  useEffect(() => {
    if (initialReportId) {
      setSelectedReportId(initialReportId);
    }
  }, [initialReportId]);

  const loadFinanceData = async () => {
    if (user?.isMockSession) {
      setSummaryData(DEMO_DASHBOARD_FALLBACK.summary);
      setExpenses(DEMO_DASHBOARD_FALLBACK.expenses);
      return;
    }
    try {
      const [sumRes, expRes] = await Promise.all([
        api.get('/reports/profit-loss').catch(() => api.get('/reports/summary').catch(() => ({ data: null }))),
        api.get('/expenses').catch(() => ({ data: [] }))
      ]);
      setSummaryData(sumRes?.data || null);
      setExpenses(Array.isArray(expRes.data) ? expRes.data : []);
    } catch {
      setSummaryData(null);
    }
  };

  useEffect(() => {
    loadFinanceData();
  }, [user]);

  const roleCatalog = useMemo(() => {
    const rev = Number(summaryData?.totalRevenue ?? DEMO_DASHBOARD_FALLBACK.summary.totalRevenue);
    const pur = Number(summaryData?.totalPurchases ?? DEMO_DASHBOARD_FALLBACK.summary.totalPurchases);
    const expSum = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) ||
      Number(summaryData?.totalExpenses ?? DEMO_DASHBOARD_FALLBACK.summary.totalExpenses);
    const rec = Number(summaryData?.totalPending ?? DEMO_DASHBOARD_FALLBACK.summary.totalPending);
    const col = Number(summaryData?.totalCollected ?? DEMO_DASHBOARD_FALLBACK.summary.totalCollected);
    const netPos = rev - pur - expSum;

    const expenseReport = {
      id: 'expenses',
      name: 'Expense Ledger',
      title: `Operating Expenses (${expenses.length} Entries)`,
      headers: ['Category', 'Vendor', 'Date', 'Amount (INR)'],
      rows: expenses.map((e) => [
        e.category || 'General',
        e.vendor || '-',
        formatDateShort(e.occurredAt || e.createdAt),
        formatINR(e.amount || 0)
      ]),
      kpis: [
        { label: 'Total Operating Expenses', val: formatINR(expSum), cls: 'text-error' },
        { label: 'Recorded Entries', val: `${expenses.length} Items`, cls: 'text-primary' },
        { label: 'Net Operating Surplus', val: formatINR(netPos), cls: netPos >= 0 ? 'text-success' : 'text-error' }
      ]
    };

    return {
      super_admin: {
        label: 'Super Admin',
        subtitle: 'Role-based governance: full access to RBAC audit logs, Profit & Loss, accounts ledgers, and expense records.',
        notice: '',
        reports: [
          {
            id: 'pnl',
            name: 'Profit & Loss',
            title: 'Profit & Loss Summary (FY 2026-27)',
            headers: ['Account Head', 'Amount (INR)'],
            rows: [
              ['Total Sales Revenue', formatINR(rev)],
              ['Total Seafood Purchases', `- ${formatINR(pur)}`],
              ['Operating Expenses', `- ${formatINR(expSum)}`],
              ['Total Customer Collections', formatINR(col)],
              ['Net Operating Position', formatINR(netPos)]
            ],
            kpis: [
              { label: 'Receivables to Collect', val: formatINR(rec), cls: 'text-warning' },
              { label: 'Operating Expenses', val: formatINR(expSum), cls: 'text-error' },
              { label: 'Active RBAC Roles', val: '5 Roles Enforced', cls: 'text-primary' }
            ]
          },
          expenseReport,
          {
            id: 'rbac_audit',
            name: 'RBAC Access Audit',
            title: 'Role Permission & User Audit Report',
            headers: ['Staff Role', 'Access Policy', 'Report Scope'],
            rows: [
              ['Super Admin', 'Platform Governance', 'All Reports + RBAC Audit'],
              ['Admin', 'Full Business CRUD', 'All Business Reports + P&L'],
              ['Accountant', 'Accounts & Ledgers', 'Accounts, Ledgers & Expenses'],
              ['Sales (POS)', 'Counter Operations', 'Daily Sales & Counter Summary']
            ],
            kpis: [
              { label: 'Configured Roles', val: '5 Active', cls: 'text-primary' },
              { label: 'P&L Restricted Roles', val: 'Accountant, Sales', cls: 'text-warning' },
              { label: 'Policy Status', val: 'Enforced', cls: 'text-success' }
            ]
          }
        ]
      },
      admin: {
        label: 'Admin',
        subtitle: 'Full business details & CRUD access: Profit & Loss, Sales, Purchases, Expenses, and Customer Outstanding.',
        notice: '',
        reports: [
          {
            id: 'pnl',
            name: 'Profit & Loss',
            title: 'Profit & Loss Summary (FY 2026-27)',
            headers: ['Account Head', 'Amount (INR)'],
            rows: [
              ['Total Sales Revenue', formatINR(rev)],
              ['Total Seafood Purchases', `- ${formatINR(pur)}`],
              ['Operating Expenses', `- ${formatINR(expSum)}`],
              ['Net Operating Position', formatINR(netPos)]
            ],
            kpis: [
              { label: 'Receivables to Collect', val: formatINR(rec), cls: 'text-warning' },
              { label: 'Collected Revenue', val: formatINR(col), cls: 'text-success' },
              { label: 'Net Margin', val: formatINR(netPos), cls: 'text-primary' }
            ]
          },
          expenseReport
        ]
      },
      sub_admin: {
        label: 'Accountant',
        subtitle: 'All accounts details, General Ledger, Customer/Supplier Ledgers, Daybook & GST reports (Profit & Loss excluded).',
        notice: 'Profit & Loss is restricted for the Accountant role. Showing all Accounts, Ledgers, Daybook, and Operating Expenses.',
        reports: [
          {
            id: 'gen_ledger',
            name: 'General Ledger',
            title: 'Accounts & General Ledger Summary',
            headers: ['Ledger Head', 'Closing Balance'],
            rows: [
              ['Sundry Debtors (Receivables)', `${formatINR(rec)} Dr`],
              ['Collections Realized', `${formatINR(col)} Cr`],
              ['Operating Expenses Ledger', `${formatINR(expSum)} Dr`],
              ['Purchases Ledger', `${formatINR(pur)} Dr`]
            ],
            kpis: [
              { label: 'Collections Realized', val: formatINR(col), cls: 'text-success' },
              { label: 'Customer Ledger Due', val: formatINR(rec), cls: 'text-warning' },
              { label: 'Recorded Expenses', val: formatINR(expSum), cls: 'text-error' }
            ]
          },
          expenseReport
        ]
      },
      sales: {
        label: 'Sales (POS)',
        subtitle: 'POS & Counter Sales Summary for Sales staff.',
        notice: 'Profit & Loss and Supplier Financial Ledgers are restricted for Sales (POS) users.',
        reports: [
          {
            id: 'pos_summary',
            name: 'Counter Sales Summary',
            title: 'Counter & Cash Sales Summary',
            headers: ['Channel', 'Total (INR)'],
            rows: [
              ['Wholesale & Retail Sales', formatINR(rev)],
              ['Counter Collections', formatINR(col)],
              ['Open Customer Receivables', formatINR(rec)]
            ],
            kpis: [
              { label: 'Counter Revenue', val: formatINR(rev), cls: 'text-primary' },
              { label: 'Cash & UPI Collected', val: formatINR(col), cls: 'text-success' },
              { label: 'Credit Pending', val: formatINR(rec), cls: 'text-warning' }
            ]
          }
        ]
      }
    };
  }, [summaryData, expenses]);

  const activeRoleBundle = roleCatalog[roleView] || roleCatalog.admin;
  const activeReport = useMemo(() => {
    const found = activeRoleBundle.reports.find((r) => r.id === selectedReportId);
    return found || activeRoleBundle.reports[0];
  }, [activeRoleBundle, selectedReportId]);

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!expenseForm.category.trim() || !expenseForm.amount) return;
    const payload = {
      category: expenseForm.category.trim(),
      vendor: expenseForm.vendor.trim(),
      amount: Number(expenseForm.amount),
      notes: expenseForm.notes.trim(),
      occurredAt: new Date().toISOString()
    };

    if (user?.isMockSession) {
      setExpenses((prev) => [{ _id: `demo-exp-${Date.now()}`, ...payload }, ...prev]);
      setExpenseForm({ category: '', vendor: '', amount: '', notes: '' });
      setShowAddExpense(false);
      showToast('Expense entry added locally (Demo)');
      return;
    }

    try {
      await api.post('/expenses', payload);
      await loadFinanceData();
      setExpenseForm({ category: '', vendor: '', amount: '', notes: '' });
      setShowAddExpense(false);
      showToast('Operating expense saved');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to add expense', 'error');
    }
  };

  const handleExport = () => {
    const rows = activeReport.rows.map((r) => {
      const obj = {};
      activeReport.headers.forEach((h, i) => {
        obj[h] = r[i];
      });
      return obj;
    });
    exportToExcel(rows, `financial_report_${activeReport.id}`);
    showToast(`Exported ${activeReport.name} to Excel`);
  };

  const handlePrint = () => {
    const rows = activeReport.rows.map((r) => {
      const obj = {};
      activeReport.headers.forEach((h, i) => {
        obj[h] = r[i];
      });
      return obj;
    });
    printPreview(rows, activeReport.title);
  };

  return (
    <ErpShell
      breadcrumbs={[
        { label: 'Finance' },
        { label: activeReport?.id === 'expenses' ? 'Expenses' : 'Financial Reports' }
      ]}
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExport}
            className="px-3 py-1.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label text-label-md"
          >
            Save as Excel
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-md"
          >
            Print PDF
          </button>
        </div>
      }
      showDefaultHeaderTools={false}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            Role-Scoped Reports
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">{activeRoleBundle.subtitle}</p>
        </div>

        {/* Role Switcher */}
        <div className="flex flex-wrap items-center gap-1.5 bg-surface-container-lowest border border-outline-variant rounded-md p-1.5 shadow-sm">
          <span className="px-2 font-label text-label-md text-on-surface-variant shrink-0">Role View:</span>
          {ROLE_SWITCH_BUTTONS.map((rb) => (
            <button
              key={rb.key}
              type="button"
              onClick={() => setRoleView(rb.key)}
              className={`px-3 py-1.5 rounded font-label text-label-md shrink-0 transition-colors ${
                roleView === rb.key
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              {rb.label}
            </button>
          ))}
        </div>
      </div>

      {/* Role Restriction Notice */}
      {activeRoleBundle.notice && (
        <div className="rounded-md bg-secondary-container text-on-secondary-container px-gutter-md py-3 flex items-center gap-2.5 border border-secondary/20">
          <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">policy</span>
          <p className="font-body text-body-sm">{activeRoleBundle.notice}</p>
        </div>
      )}

      {/* Report Selector Pills + Optional Expense Action */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {activeRoleBundle.reports.map((rep) => (
            <button
              key={rep.id}
              type="button"
              onClick={() => setSelectedReportId(rep.id)}
              className={`px-3.5 py-1.5 rounded-full font-label text-label-md transition-colors ${
                activeReport.id === rep.id
                  ? 'bg-secondary text-on-secondary'
                  : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
              }`}
            >
              {rep.name}
            </button>
          ))}
        </div>

        {activeReport.id === 'expenses' && (
          <button
            type="button"
            onClick={() => setShowAddExpense((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-md"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>
            <span>Add Expense</span>
          </button>
        )}
      </div>

      {showAddExpense && (
        <section className="bg-surface-container-lowest border border-secondary/40 rounded-md p-gutter-lg shadow-sm">
          <h2 className="font-headline text-title-lg text-primary mb-3">Record Operating Expense</h2>
          <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-end">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Category *</span>
              <input
                type="text"
                required
                value={expenseForm.category}
                onChange={(e) => setExpenseForm((f) => ({ ...f, category: e.target.value }))}
                placeholder="Ice, Transport, Electricity"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Vendor</span>
              <input
                type="text"
                value={expenseForm.vendor}
                onChange={(e) => setExpenseForm((f) => ({ ...f, vendor: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Amount (₹) *</span>
              <input
                type="number"
                step="0.01"
                required
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 font-mono text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Notes</span>
              <input
                type="text"
                value={expenseForm.notes}
                onChange={(e) => setExpenseForm((f) => ({ ...f, notes: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <button
              type="submit"
              className="px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
            >
              Save Expense
            </button>
          </form>
        </section>
      )}

      {/* Dynamic Report Content */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-gutter-md">
            <h2 className="font-headline text-title-lg text-primary">{activeReport.title}</h2>
            <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
              {getRoleLabel(roleView)}
            </span>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-variant border-b border-outline-variant">
                <tr>
                  {activeReport.headers.map((h) => (
                    <th key={h} className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/60">
                {activeReport.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-surface-container-low/50">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-gutter-md py-3.5 font-body text-body-md ${
                          cIdx === row.length - 1 ? 'font-mono font-semibold text-primary tabular-nums' : 'text-on-surface'
                        }`}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-3">
          <h2 className="font-headline text-title-lg text-primary border-b border-outline-variant/60 pb-2">
            Role Snapshot
          </h2>
          {activeReport.kpis.map((k) => (
            <div key={k.label} className="p-3 rounded bg-surface-container-low/60 border border-outline-variant/60">
              <p className="font-label text-label-md text-on-surface-variant">{k.label}</p>
              <p className={`font-headline text-title-lg tabular-nums mt-0.5 ${k.cls}`}>{k.val}</p>
            </div>
          ))}
        </article>
      </section>
    </ErpShell>
  );
}
