import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../hooks/useAuth.jsx';
import { ErpShell } from '../components/stitch/ErpShell.jsx';
import { useToast } from '../components/stitch/ToastContext.jsx';
import { getBusinessSettings, saveBusinessSettings } from '../services/mockErpService.js';

export default function BusinessSettingsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get('tab') === 'branches' ? 'payments' : 'profile';
  const [tab, setTab] = useState(initialTab);
  const [settings, setSettings] = useState(() => getBusinessSettings());
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  useEffect(() => {
    if (searchParams.get('tab') === 'branches') {
      setTab('payments');
    }
  }, [searchParams]);

  const handleSaveSettings = (e) => {
    e.preventDefault();
    saveBusinessSettings(settings);
    showToast('KAM SEA FOODS settings saved locally.');
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword.length < 8) {
      showToast('New password must be at least 8 characters long', 'error');
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    if (user?.isMockSession) {
      showToast('Demo account password cannot be changed in preview mode', 'warning');
      return;
    }
    try {
      await api.put('/users/change-password', {
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword
      });
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast('Account password updated');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update password', 'error');
    }
  };

  return (
    <ErpShell
      breadcrumbs={[{ label: 'Management' }, { label: 'Business Settings' }]}
      mainClassName="max-w-5xl"
      showDefaultHeaderTools
    >
      <div>
        <h1 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
          KAM SEA FOODS — Business Settings
        </h1>
        <p className="font-body text-body-md text-on-surface-variant">
          Configure company profile, GST tax rates, invoice numbering, and payment modes.
        </p>
      </div>

      {/* Settings Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-outline-variant pb-2">
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
            tab === 'profile'
              ? 'bg-secondary text-on-secondary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          Business Profile
        </button>
        <button
          type="button"
          onClick={() => setTab('invoice')}
          className={`px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
            tab === 'invoice'
              ? 'bg-secondary text-on-secondary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          Invoice &amp; Tax (GST)
        </button>
        <button
          type="button"
          onClick={() => setTab('payments')}
          className={`px-3.5 py-1.5 rounded font-label text-label-md transition-colors ${
            tab === 'payments'
              ? 'bg-secondary text-on-secondary'
              : 'bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
          }`}
        >
          Payments &amp; Branches
        </button>
      </div>

      {/* Tab 1: Business Profile */}
      {tab === 'profile' && (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm">
          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Company Legal Name</span>
              <input
                type="text"
                value={settings.businessName}
                onChange={(e) => setSettings((s) => ({ ...s, businessName: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-semibold"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">GSTIN</span>
              <input
                type="text"
                value={settings.gstin}
                onChange={(e) => setSettings((s) => ({ ...s, gstin: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Currency &amp; Number Format</span>
              <input
                type="text"
                value="INR (₹) — Indian Lakhs/Crores"
                readOnly
                className="rounded border border-outline-variant bg-surface-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Timezone</span>
              <input
                type="text"
                value="Asia/Kolkata (IST)"
                readOnly
                className="rounded border border-outline-variant bg-surface-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="md:col-span-2 flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Registered Market Address</span>
              <textarea
                rows="2"
                value={settings.address}
                onChange={(e) => setSettings((s) => ({ ...s, address: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
              >
                Save Business Profile
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Tab 2: Invoice & GST */}
      {tab === 'invoice' && (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
          <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Invoice Prefix</span>
              <input
                type="text"
                value={settings.invoicePrefix}
                onChange={(e) => setSettings((s) => ({ ...s, invoicePrefix: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md font-mono"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Fresh Seafood GST Rate</span>
              <select
                value={settings.defaultGstRate}
                onChange={(e) => setSettings((s) => ({ ...s, defaultGstRate: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              >
                <option value="0">0% (Exempt Fresh Fish)</option>
                <option value="5">5% (Processed / Frozen)</option>
              </select>
            </label>
            <div className="md:col-span-2 flex justify-end pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 rounded bg-secondary text-on-secondary hover:bg-primary font-label text-label-lg"
              >
                Save Tax &amp; Invoice Rules
              </button>
            </div>
          </form>

          <form onSubmit={handlePasswordChange} className="pt-4 border-t border-outline-variant grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-end">
            <div className="md:col-span-3">
              <h2 className="font-headline text-title-md text-primary">Account Security — Change Password</h2>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Current Password</span>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, currentPassword: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">New Password</span>
              <input
                type="password"
                required
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, newPassword: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface">Confirm New Password</span>
              <input
                type="password"
                required
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                className="rounded border border-outline-variant px-3 py-2 text-body-md"
              />
            </label>
            <div className="md:col-span-3 flex justify-end">
              <button
                type="submit"
                className="px-4 py-2 rounded border border-outline-variant hover:bg-surface-container-low font-label text-label-md text-primary"
              >
                Update Account Password
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Tab 3: Payments & Branches */}
      {tab === 'payments' && (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-md p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-headline text-title-lg text-primary">Accepted Payment Modes</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              Cash, UPI / GPay, NEFT/IMPS Bank Transfer, Cheque ({settings.razorpayMode})
            </p>
          </div>
          <div className="p-4 rounded bg-surface-container-low border border-outline-variant/60 flex items-center justify-between gap-2">
            <div>
              <p className="font-body text-body-md font-medium text-on-surface">Multi-Branch &amp; Cold Warehouse Settings</p>
              <p className="font-body text-body-sm text-on-surface-variant">Kasimedu Main Hub, Cold Room A, Chiller 2</p>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-surface-variant text-on-surface-variant font-label text-label-md shrink-0">
              Proposed
            </span>
          </div>
        </section>
      )}
    </ErpShell>
  );
}
