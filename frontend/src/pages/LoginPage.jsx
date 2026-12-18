import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.jsx';
import { getDefaultRouteForRole } from '../services/mockErpService.js';

export default function LoginPage() {
  const { user, login, loading, error } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState('admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showResetNotice, setShowResetNotice] = useState(false);
  const [rememberTerminal, setRememberTerminal] = useState(true);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (user) {
      navigate(getDefaultRouteForRole(user.role), { replace: true });
    }
  }, [user, navigate]);

  const handleSignIn = async (e) => {
    e.preventDefault();
    setLocalError('');
    if (!username.trim() || !password) {
      setLocalError('Please enter your Staff ID or email and password.');
      return;
    }
    const loggedUser = await login(username.trim(), password, role);
    if (loggedUser) {
      if (!rememberTerminal) {
        try {
          sessionStorage.setItem('kam_ephemeral_terminal', '1');
        } catch {
          // ignore
        }
      }
      navigate(getDefaultRouteForRole(loggedUser.role), { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-background text-on-surface font-body grid grid-cols-1 lg:grid-cols-12">
      {/* Left Brand & Operations Panel */}
      <section className="hidden lg:flex lg:col-span-5 bg-primary text-on-primary p-gutter-xl flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-md bg-secondary flex items-center justify-center text-on-secondary shadow-sm">
              <span className="material-symbols-outlined text-[26px]" aria-hidden="true">set_meal</span>
            </div>
            <div>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-on-primary tracking-tight">
                KAM SEA FOODS
              </p>
              <p data-design-text-token="label-md" className="font-label text-label-md text-inverse-primary">
                Wholesale, Distribution &amp; Retail ERP
              </p>
            </div>
          </div>

          <div className="mt-section max-w-md">
            <h1 data-design-text-token="display-lg" className="font-headline text-display-lg text-on-primary text-balance">
              Daily Seafood Trade &amp; Ledger Control
            </h1>
            <p data-design-text-token="body-lg" className="font-body text-body-lg text-on-primary-container mt-gutter-md text-pretty">
              Dedicated internal operations portal for KAM SEA FOODS billing, customer collections, supplier payables, and cold-storage batch stock.
            </p>
          </div>
        </div>

        <div className="pt-gutter-sm border-t border-inverse-primary/20 max-w-md">
          <span data-design-text-token="body-sm" className="font-body text-body-sm text-on-primary-container">
            KAM SEA FOODS • Chennai Central
          </span>
        </div>
      </section>

      {/* Right Sign-In Form */}
      <main className="lg:col-span-7 flex items-center justify-center p-gutter-lg sm:p-gutter-xl">
        <div className="w-full max-w-md">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center gap-3 mb-gutter-lg">
            <div className="w-10 h-10 rounded-md bg-primary flex items-center justify-center text-on-primary">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">set_meal</span>
            </div>
            <div>
              <p data-design-text-token="title-lg" className="font-headline text-title-lg text-primary">
                KAM SEA FOODS
              </p>
              <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                Internal ERP Portal
              </p>
            </div>
          </div>

          <div className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg sm:p-gutter-xl shadow-sm">
            <header className="mb-gutter-lg">
              <h2 data-design-text-token="headline-lg" className="font-headline text-headline-lg text-primary">
                Sign in to your account
              </h2>
              <p data-design-text-token="body-md" className="font-body text-body-md text-on-surface-variant mt-1">
                Enter your KAM SEA FOODS staff credentials to continue.
              </p>
            </header>

            <form id="login-form" className="flex flex-col gap-gutter-md" onSubmit={handleSignIn}>
              <label className="flex flex-col gap-1.5">
                <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                  Role
                </span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
                    badge
                  </span>
                  <select
                    id="login-role"
                    required
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-10 pr-8 py-2.5 text-body-md text-on-surface focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none transition-colors duration-state-change"
                  >
                    <option value="super_admin">Super Admin</option>
                    <option value="admin">Admin</option>
                    <option value="sub_admin">Accountant</option>
                    <option value="sales">Sales (POS)</option>
                    <option value="staff">Attendance</option>
                  </select>
                </div>
              </label>

              {/* COMPONENT: input-field-icon */}
              <label data-component-id="input-field-icon" data-component-type="input-field" data-component-variant="with-icon" className="flex flex-col gap-1.5">
                <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                  Staff ID or Email
                </span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
                    person
                  </span>
                  <input
                    id="login-username"
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Enter staff ID or email"
                    autoComplete="username"
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-10 pr-3 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none transition-colors duration-state-change"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span data-design-text-token="label-md" className="font-label text-label-md text-on-surface">
                    Password
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowResetNotice((prev) => !prev)}
                    className="font-label text-label-md text-secondary hover:text-primary transition-colors duration-state-change"
                  >
                    <span data-design-text-token="label-md">Forgot password?</span>
                  </button>
                </div>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
                    lock
                  </span>
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full rounded bg-surface-container-lowest border border-outline-variant pl-10 pr-11 py-2.5 text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none transition-colors duration-state-change"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2.5 p-1 text-on-surface-variant hover:text-on-surface rounded transition-colors duration-state-change"
                  >
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      {showPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </label>

              <div className="flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberTerminal}
                    onChange={(e) => setRememberTerminal(e.target.checked)}
                    className="rounded-sm border-outline text-secondary focus:ring-secondary"
                  />
                  <span data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">
                    Keep me signed in on this terminal
                  </span>
                </label>
              </div>

              {showResetNotice && (
                <div id="reset-notice" className="rounded bg-secondary-container text-on-secondary-container p-3 flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] mt-0.5" aria-hidden="true">info</span>
                  <p data-design-text-token="body-sm" className="font-body text-body-sm">
                    Contact your KAM SEA FOODS administrator to reset your password.
                  </p>
                </div>
              )}

              {(localError || error) && (
                <div role="alert" className="rounded bg-error-container text-on-error-container p-3 flex items-start gap-2">
                  <span className="material-symbols-outlined text-[18px] mt-0.5 shrink-0" aria-hidden="true">error</span>
                  <p className="font-body text-body-sm">{localError || error}</p>
                </div>
              )}

              {/* COMPONENT: button-primary */}
              <button
                data-component-id="button-primary"
                data-component-type="button"
                data-component-variant="primary"
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-3 mt-1 rounded bg-secondary text-on-secondary hover:bg-primary active:bg-navy-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-secondary transition-colors duration-state-change shadow-sm cursor-pointer disabled:opacity-60"
              >
                <span data-design-text-token="label-lg" className="font-label text-label-lg">
                  {loading ? 'Signing In...' : 'Sign In to ERP'}
                </span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_forward</span>
              </button>
            </form>
          </div>

          <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant text-center mt-gutter-md">
            KAM SEA FOODS • Private Internal System
          </p>
        </div>
      </main>
    </div>
  );
}
