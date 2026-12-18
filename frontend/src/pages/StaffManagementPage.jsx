import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { StatusBadge } from '../components/stitch/StatusBadge.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import {
  addExtendedMockUser,
  getExtendedMockUsers,
  ROLE_PERMISSION_MATRIX
} from '../services/mockErpService.js';
import { CREATABLE_ROLES, validateCreateUserForm } from '../utils/createUser.js';

const MATRIX_ROWS = [
  {
    capability: 'RBAC & Role Policies',
    super_admin: { label: 'Full Control', variant: 'success' },
    admin: { label: 'View Staff', variant: 'neutral' },
    accountant: { label: 'No Access', variant: 'error' },
    sales: { label: 'No Access', variant: 'error' }
  },
  {
    capability: 'All Business CRUD (Inventory, Purchases, Invoices)',
    super_admin: { label: 'Full CRUD', variant: 'success' },
    admin: { label: 'Full CRUD', variant: 'success' },
    accountant: { label: 'Read Only', variant: 'neutral' },
    sales: { label: 'Stock View', variant: 'neutral' }
  },
  {
    capability: 'Accounts, Ledgers, Receivables & Payables',
    super_admin: { label: 'Full Access', variant: 'success' },
    admin: { label: 'Full CRUD', variant: 'success' },
    accountant: { label: 'Full Accounts', variant: 'success' },
    sales: { label: 'No Access', variant: 'error' }
  },
  {
    capability: 'Profit & Loss (P&L)',
    super_admin: { label: 'Full Access', variant: 'success' },
    admin: { label: 'Full Access', variant: 'success' },
    accountant: { label: 'Restricted', variant: 'error' },
    sales: { label: 'Restricted', variant: 'error' }
  },
  {
    capability: 'POS (Point of Sale)',
    super_admin: { label: 'Full Access', variant: 'success' },
    admin: { label: 'Full Access', variant: 'success' },
    accountant: { label: 'No Access', variant: 'error' },
    sales: { label: 'Primary POS', variant: 'secondary' }
  },
  {
    capability: 'Role-Scoped Reports',
    super_admin: { label: 'All + Audit', variant: 'secondary' },
    admin: { label: 'All + P&L', variant: 'secondary' },
    accountant: { label: 'Ledger & Tax', variant: 'secondary' },
    sales: { label: 'POS & Shift', variant: 'secondary' }
  }
];

function roleBadgeClass(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'super_admin') return 'bg-primary text-on-primary';
  if (r === 'admin') return 'bg-secondary-container text-on-secondary-container';
  if (r === 'sub_admin' || r === 'accountant') return 'bg-tertiary-container text-on-tertiary-container';
  return 'bg-success-container text-on-success-container';
}

function roleScopeText(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'super_admin') return 'Role Governance, RBAC Matrix & All Reports';
  if (r === 'admin') return 'All Details, Full CRUD & P&L Reports';
  if (r === 'sub_admin' || r === 'accountant') return 'Accounts, Ledgers & Tax Reports (No P&L)';
  if (r === 'staff') return 'Attendance Register & Counter Collection Entry';
  return 'POS Terminal & Daily Sales Reports';
}

export default function StaffManagementPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [backendUsers, setBackendUsers] = useState([]);
  const [mockUsers, setMockUsers] = useState(() => getExtendedMockUsers());
  const [form, setForm] = useState({
    username: '',
    email: '',
    role: 'sub_admin',
    password: ''
  });

  useEffect(() => {
    let active = true;
    async function loadUsers() {
      if (user?.isMockSession) return;
      try {
        const res = await api.get('/users');
        if (!active) return;
        setBackendUsers(Array.isArray(res.data) ? res.data : []);
      } catch {
        // Non-admin or offline keeps clean fallback
      }
    }
    loadUsers();
    return () => {
      active = false;
    };
  }, [user]);

  const combinedUsers = useMemo(() => {
    if (backendUsers.length === 0) return mockUsers;
    const realIds = new Set(backendUsers.map((u) => String(u.username || '').toLowerCase()));
    const extraMock = mockUsers.filter((m) => !realIds.has(String(m.username || '').toLowerCase()));
    return [...backendUsers, ...extraMock];
  }, [backendUsers, mockUsers]);

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!user?.isMockSession && CREATABLE_ROLES.includes(form.role)) {
      const check = validateCreateUserForm(form);
      if (!check.valid) {
        showToast(check.message, 'error');
        return;
      }
      try {
        await api.post('/users', check.values);
        const res = await api.get('/users').catch(() => ({ data: [] }));
        setBackendUsers(Array.isArray(res.data) ? res.data : []);
        setForm({ username: '', email: '', role: 'sub_admin', password: '' });
        setShowCreateForm(false);
        showToast(`Created staff account "${check.values.username}"`);
        return;
      } catch (err) {
        showToast(err.response?.data?.message || 'Failed to create staff user', 'error');
        return;
      }
    }

    const updated = addExtendedMockUser({
      username: form.username.trim(),
      email: form.email.trim(),
      role: form.role
    });
    setMockUsers(updated);
    setForm({ username: '', email: '', role: 'sub_admin', password: '' });
    setShowCreateForm(false);
    showToast(`Added "${form.username}" to RBAC preview directory`);
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Management' }, { label: 'Staff Management' }]}
      headerRight={
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">
            Super Admin • RBAC
          </span>
        </div>
      }
      showDefaultHeaderTools={false}
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-md">
        <div>
          <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
            RBAC &amp; Staff Permissions
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Role-based access control for Super Admin, Admin, Accountant, and Sales across KAM SEA FOODS ERP.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary transition-colors shadow-sm font-label text-label-lg shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person_add</span>
          <span>Create Staff User</span>
        </button>
      </div>

      {/* 4 Role Scope Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md items-stretch">
        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-primary text-on-primary font-label text-label-md shrink-0">Super Admin</span>
              <span className="material-symbols-outlined text-[20px] text-primary" aria-hidden="true">admin_panel_settings</span>
            </div>
            <p className="font-headline text-title-md text-primary mt-2">Role-Based Governance</p>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Defines roles, RBAC permission matrix, staff assignments, and full audit &amp; financial reports.
            </p>
          </div>
          <p className="font-label text-label-md text-secondary pt-2 border-t border-outline-variant/50">Reports: All + RBAC Audit</p>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label text-label-md shrink-0">Admin</span>
              <span className="material-symbols-outlined text-[20px] text-secondary" aria-hidden="true">verified_user</span>
            </div>
            <p className="font-headline text-title-md text-primary mt-2">All Details &amp; Full CRUD</p>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Create, Read, Update, and Delete across Sales, Purchases, Inventory, Finance, and P&amp;L.
            </p>
          </div>
          <p className="font-label text-label-md text-secondary pt-2 border-t border-outline-variant/50">Reports: Full Business &amp; P&amp;L</p>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-tertiary-container text-on-tertiary-container font-label text-label-md shrink-0">Accountant</span>
              <span className="material-symbols-outlined text-[20px] text-tertiary" aria-hidden="true">account_balance</span>
            </div>
            <p className="font-headline text-title-md text-primary mt-2">Accounts &amp; Ledger (No P&amp;L)</p>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Full access to ledgers, receivables, payables, collections, and expenses. Profit &amp; Loss restricted.
            </p>
          </div>
          <p className="font-label text-label-md text-warning pt-2 border-t border-outline-variant/50">Reports: Ledgers &amp; Tax (No P&amp;L)</p>
        </article>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-md shadow-sm h-full flex flex-col justify-between gap-2">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-md shrink-0">Sales</span>
              <span className="material-symbols-outlined text-[20px] text-success" aria-hidden="true">point_of_sale</span>
            </div>
            <p className="font-headline text-title-md text-primary mt-2">POS &amp; Counter Billing</p>
            <p className="font-body text-body-sm text-on-surface-variant mt-1">
              Dedicated Point of Sale terminal, customer billing, quick receipts, and shift collections.
            </p>
          </div>
          <p className="font-label text-label-md text-secondary pt-2 border-t border-outline-variant/50">Reports: POS &amp; Daily Sales</p>
        </article>
      </section>

      {/* Create Staff User Form */}
      {showCreateForm && (
        <section className="bg-surface-container-lowest border border-secondary/40 rounded-md p-gutter-lg shadow-sm">
          <h2 className="font-headline text-title-lg text-primary mb-gutter-md">Create New Staff Account</h2>
          <form onSubmit={handleSaveUser} className="grid grid-cols-1 md:grid-cols-4 gap-gutter-md items-end">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Username / Full Name *</span>
              <input
                type="text"
                required
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                placeholder="e.g. karthik_r"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Email / Login ID *</span>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="karthik@kamseafoods.in"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Assigned Role *</span>
              <select
                value={form.role}
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              >
                <option value="sub_admin">Accountant (sub_admin)</option>
                <option value="admin">Admin (Full CRUD)</option>
                <option value="sales">Sales (POS Preview)</option>
                <option value="super_admin">Super Admin (Governance Preview)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Initial Password *</span>
              <input
                type="password"
                required
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                placeholder="Min 8 characters"
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="md:col-span-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-3 py-2 rounded border border-outline-variant font-label text-label-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
              >
                Save User
              </button>
            </div>
          </form>
        </section>
      )}

      {/* RBAC Permission Matrix */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-title-lg text-primary">Role-Based Access Control (RBAC) Matrix</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Module and report permissions enforced per role across KAM SEA FOODS ERP ({ROLE_PERMISSION_MATRIX.length} policies tracked).
            </p>
          </div>
          <Link
            to="/reports"
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface-container-lowest hover:bg-surface-container-low font-label text-label-md text-primary shrink-0"
          >
            Preview Role Reports
          </Link>
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Module / Capability</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Super Admin</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Admin</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Accountant</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Sales</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {MATRIX_ROWS.map((row) => (
                <tr key={row.capability}>
                  <td className="px-gutter-md py-3 font-body text-body-md font-medium text-on-surface">{row.capability}</td>
                  <td className="px-gutter-md py-3"><StatusBadge variant={row.super_admin.variant}>{row.super_admin.label}</StatusBadge></td>
                  <td className="px-gutter-md py-3"><StatusBadge variant={row.admin.variant}>{row.admin.label}</StatusBadge></td>
                  <td className="px-gutter-md py-3"><StatusBadge variant={row.accountant.variant}>{row.accountant.label}</StatusBadge></td>
                  <td className="px-gutter-md py-3"><StatusBadge variant={row.sales.variant}>{row.sales.label}</StatusBadge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Staff Directory */}
      <section className="bg-surface-container-lowest border border-outline-variant rounded-md shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-outline-variant">
          <h2 className="font-headline text-title-lg text-primary">Active Staff Accounts ({combinedUsers.length})</h2>
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-variant border-b border-outline-variant">
              <tr>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Name</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Login ID</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Role</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Workspace &amp; Report Scope</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase">Status</th>
                <th className="px-gutter-md py-3 font-label text-label-md text-on-surface-variant uppercase text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/60">
              {combinedUsers.map((u) => (
                <tr key={u._id} className="hover:bg-surface-container-low/50">
                  <td className="px-gutter-md py-3.5 font-body text-body-md font-medium text-on-surface">{u.username}</td>
                  <td className="px-gutter-md py-3.5 font-mono text-mono-md text-on-surface-variant">{u.email || `${u.username}@kamseafoods.com`}</td>
                  <td className="px-gutter-md py-3.5">
                    <span className={`px-2.5 py-0.5 rounded-full font-label text-label-md shrink-0 ${roleBadgeClass(u.role)}`}>
                      {u.role === 'sub_admin' ? 'accountant' : u.role}
                    </span>
                  </td>
                  <td className="px-gutter-md py-3.5 font-body text-body-sm text-on-surface">{roleScopeText(u.role)}</td>
                  <td className="px-gutter-md py-3.5"><StatusBadge variant="success">Active</StatusBadge></td>
                  <td className="px-gutter-md py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => showToast(`Inspecting role scope for ${u.username} (${u.role})`)}
                      className="px-2.5 py-1 rounded border border-outline-variant font-label text-label-md hover:bg-surface-container-low"
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </ErpShell>
  );
}
