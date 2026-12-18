import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.jsx';
import { BrandMark } from './BrandMark.jsx';
import { useToast } from './ToastContext.jsx';
import { getRoleLabel, normalizeRole } from '../../services/mockErpService.js';
import { formatISTClock } from '../../utils/formatters.js';

function getNavGroupsForRole(role) {
  const r = normalizeRole(role);

  if (r === 'sales') {
    return [
      {
        heading: 'Sales & Counter',
        items: [
          { label: 'POS Terminal', to: '/pos', icon: 'point_of_sale', matchPrefixes: ['/pos', '/sales-pos'] },
          { label: 'Invoices', to: '/sales', icon: 'receipt_long', matchPrefixes: ['/sales', '/invoices', '/pending-sales', '/cash-sales', '/bills'] },
          { label: 'Customers', to: '/customers', icon: 'groups', matchPrefixes: ['/customers'] },
          { label: 'Collections', to: '/collections', icon: 'payments', matchPrefixes: ['/collections'] }
        ]
      },
      {
        heading: 'Stock & Reports',
        items: [
          { label: 'Stock Availability', to: '/stocks', icon: 'inventory_2', matchPrefixes: ['/stocks', '/products'] },
          { label: 'Sales Reports', to: '/reports', icon: 'summarize', matchPrefixes: ['/reports', '/sales/analytics'] }
        ]
      }
    ];
  }

  if (r === 'staff') {
    return [
      {
        heading: 'Management',
        items: [
          { label: 'Attendance Register', to: '/attendance', icon: 'fact_check', matchPrefixes: ['/attendance'] },
          { label: 'Collections', to: '/collections', icon: 'payments', matchPrefixes: ['/collections'] },
          { label: 'Business Settings', to: '/settings', icon: 'settings', matchPrefixes: ['/settings'] }
        ]
      }
    ];
  }

  if (r === 'sub_admin') {
    return [
      {
        heading: 'Overview',
        items: [
          { label: 'Dashboard', to: '/', icon: 'dashboard', exact: true }
        ]
      },
      {
        heading: 'Sales',
        items: [
          { label: 'Invoices', to: '/accountant', icon: 'receipt_long', matchPrefixes: ['/accountant', '/sales', '/invoices', '/pending-sales', '/cash-sales', '/bills'] },
          { label: 'Customers', to: '/customers', icon: 'groups', matchPrefixes: ['/customers'] },
          { label: 'Collections', to: '/collections', icon: 'payments', matchPrefixes: ['/collections'] }
        ]
      },
      {
        heading: 'Purchases',
        items: [
          { label: 'Suppliers', to: '/suppliers', icon: 'local_shipping', matchPrefixes: ['/suppliers'] },
          { label: 'Purchases', to: '/purchases', icon: 'shopping_cart', matchPrefixes: ['/purchases', '/pending-purchases'] }
        ]
      },
      {
        heading: 'Inventory',
        items: [
          { label: 'Stock Overview', to: '/stocks', icon: 'inventory_2', matchPrefixes: ['/stocks'] },
          { label: 'Seafood Products', to: '/products', icon: 'phishing', matchPrefixes: ['/products'] }
        ]
      },
      {
        heading: 'Finance',
        items: [
          { label: 'Expenses', to: '/expenses', icon: 'account_balance_wallet', matchPrefixes: ['/expenses'] },
          { label: 'Profit & Loss', to: '/profit-loss', icon: 'trending_up', matchPrefixes: ['/profit-loss'] },
          { label: 'Financial Reports', to: '/reports', icon: 'summarize', matchPrefixes: ['/reports', '/sales/analytics', '/purchases/analytics'] }
        ]
      },
      {
        heading: 'Management',
        items: [
          { label: 'Business Settings', to: '/settings', icon: 'settings', matchPrefixes: ['/settings'] }
        ]
      }
    ];
  }

  // admin & super_admin full sidebar matching Stitch kam_sea_foods_dashboard
  return [
    {
      heading: 'Overview',
      items: [
        { label: 'Dashboard', to: '/', icon: 'dashboard', exact: true }
      ]
    },
    {
      heading: 'Sales',
      items: [
        { label: 'POS Terminal', to: '/pos', icon: 'point_of_sale', matchPrefixes: ['/pos', '/sales-pos'] },
        { label: 'Invoices', to: '/sales', icon: 'receipt_long', matchPrefixes: ['/sales', '/invoices', '/pending-sales', '/cash-sales', '/bills'] },
        { label: 'Customers', to: '/customers', icon: 'groups', matchPrefixes: ['/customers'] },
        { label: 'Collections', to: '/collections', icon: 'payments', matchPrefixes: ['/collections'] },
        { label: 'Sales Returns', to: '/proposed/orders-deliveries', icon: 'assignment_return', proposed: true, toastOnly: 'Sales Returns (Proposed Future Module)' }
      ]
    },
    {
      heading: 'Purchases',
      items: [
        { label: 'Suppliers', to: '/suppliers', icon: 'local_shipping', matchPrefixes: ['/suppliers'] },
        { label: 'Purchases', to: '/purchases', icon: 'shopping_cart', matchPrefixes: ['/purchases', '/pending-purchases'] },
        { label: 'Purchase Returns', to: '/purchases', icon: 'keyboard_return', proposed: true, toastOnly: 'Purchase Returns (Proposed Future Module)' }
      ]
    },
    {
      heading: 'Inventory',
      items: [
        { label: 'Stock Overview', to: '/stocks', icon: 'inventory_2', matchPrefixes: ['/stocks'] },
        { label: 'Seafood Products', to: '/products', icon: 'phishing', matchPrefixes: ['/products'] },
        { label: 'Seafood Batches', to: '/proposed/seafood-batches', icon: 'qr_code_2', proposed: true, matchPrefixes: ['/proposed/seafood-batches'] },
        { label: 'Stock Movements', to: '/proposed/seafood-batches', icon: 'swap_horiz', proposed: true, toastOnly: 'Stock Movements Ledger (Proposed Future Module)' },
        { label: 'Wastage & Spoilage', to: '/proposed/wastage-spoilage', icon: 'delete_sweep', proposed: true, matchPrefixes: ['/proposed/wastage-spoilage'] }
      ]
    },
    {
      heading: 'Operations',
      items: [
        { label: 'Orders & Deliveries', to: '/proposed/orders-deliveries', icon: 'shopping_bag', proposed: true, matchPrefixes: ['/proposed/orders-deliveries'] },
        { label: 'Branches & Warehouses', to: '/settings?tab=branches', icon: 'storefront', proposed: true }
      ]
    },
    {
      heading: 'Finance',
      items: [
        { label: 'Expenses', to: '/expenses', icon: 'account_balance_wallet', matchPrefixes: ['/expenses'] },
        { label: 'Profit & Loss', to: '/profit-loss', icon: 'trending_up', matchPrefixes: ['/profit-loss'] },
        { label: 'Financial Reports', to: '/reports', icon: 'summarize', matchPrefixes: ['/reports', '/sales/analytics', '/purchases/analytics'] }
      ]
    },
    {
      heading: 'Management',
      items: [
        { label: 'Staff & Roles', to: '/staff', icon: 'manage_accounts', matchPrefixes: ['/staff'] },
        { label: 'Attendance Register', to: '/attendance', icon: 'fact_check', matchPrefixes: ['/attendance'] },
        { label: 'Business Settings', to: '/settings', icon: 'settings', matchPrefixes: ['/settings'] }
      ]
    }
  ];
}

function isItemActive(item, pathname) {
  if (item.toastOnly) return false;
  if (item.exact) return pathname === item.to;
  if (item.matchPrefixes) {
    return item.matchPrefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  }
  return pathname === item.to;
}

export function ErpShell({
  breadcrumbs = [{ label: 'Overview' }, { label: 'Dashboard' }],
  headerRight,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search customer, B.No, or seafood...',
  showDefaultHeaderTools = false,
  mainClassName = 'max-w-[1440px]',
  mainGapClass = 'gap-gutter-lg',
  children
}) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const role = normalizeRole(user?.role);
  const navGroups = useMemo(() => getNavGroupsForRole(role), [role]);
  const displayName = user?.username || 'MGM';
  const roleLabel = getRoleLabel(role);
  const initial = displayName.charAt(0).toUpperCase() || 'M';
  const homePath = role === 'sales' ? '/pos' : role === 'staff' ? '/attendance' : '/';

  const handleSignOut = async () => {
    await logout();
    navigate('/login');
  };

  const renderNavLink = (item, isMobile = false) => {
    const active = isItemActive(item, location.pathname);
    const baseClasses = active
      ? 'bg-secondary text-on-secondary font-medium'
      : item.proposed
        ? 'text-on-primary-container/75 hover:bg-primary-container hover:text-on-primary transition-colors duration-state-change'
        : 'text-on-primary-container hover:bg-primary-container hover:text-on-primary transition-colors duration-state-change';

    const layoutClasses = item.proposed
      ? `sidebar-item flex items-center justify-between gap-2 px-2.5 py-2 rounded-DEFAULT ${baseClasses}`
      : `sidebar-item flex items-center gap-2.5 px-2.5 py-2 rounded-DEFAULT ${baseClasses}`;

    if (item.toastOnly) {
      return (
        <button
          key={item.label}
          type="button"
          onClick={() => {
            showToast(item.toastOnly, 'info');
            if (isMobile) setMobileOpen(false);
          }}
          className={`${layoutClasses} w-full text-left`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">{item.icon}</span>
            <span data-design-text-token="body-md" className="sidebar-label font-body text-body-md truncate">{item.label}</span>
          </span>
          {item.proposed && (
            <span data-design-text-token="label-md" className="sidebar-label px-1.5 py-0.5 rounded-full bg-primary-container text-inverse-primary font-label text-label-md shrink-0">
              Proposed
            </span>
          )}
        </button>
      );
    }

    return (
      <Link
        key={item.label}
        to={item.to}
        onClick={() => isMobile && setMobileOpen(false)}
        aria-current={active ? 'page' : undefined}
        className={layoutClasses}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">{item.icon}</span>
          <span data-design-text-token="body-md" className="sidebar-label font-body text-body-md truncate">{item.label}</span>
        </span>
        {item.proposed && (
          <span data-design-text-token="label-md" className="sidebar-label px-1.5 py-0.5 rounded-full bg-primary-container text-inverse-primary font-label text-label-md shrink-0">
            Proposed
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen flex bg-background text-on-surface font-body">
      {/* Collapsible Sidebar */}
      <aside
        id="erp-sidebar"
        className={`hidden lg:flex flex-col shrink-0 bg-primary text-on-primary border-r border-navy-900 min-h-screen transition-colors duration-surface-enter ${
          sidebarCollapsed ? 'w-[76px] sidebar-collapsed' : 'w-[264px]'
        }`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-inverse-primary/15">
          <BrandMark collapsed={sidebarCollapsed} to={homePath} />
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded hover:bg-primary-container text-inverse-primary transition-colors duration-state-change shrink-0"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {sidebarCollapsed ? 'menu' : 'menu_open'}
            </span>
          </button>
        </div>

        {/* Navigation Groups */}
        <nav aria-label="Main Navigation" className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-5">
          {navGroups.map((group) => (
            <div key={group.heading}>
              <p
                data-design-text-token="label-md"
                className="sidebar-label px-2.5 mb-1.5 font-label text-label-md text-inverse-primary/80 uppercase tracking-wider"
              >
                {group.heading}
              </p>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => (
                  <li key={item.label}>{renderNavLink(item, false)}</li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-inverse-primary/15">
          <button
            type="button"
            onClick={handleSignOut}
            className="sidebar-item w-full flex items-center gap-2.5 px-2.5 py-2 rounded-DEFAULT text-on-primary-container hover:bg-primary-container hover:text-on-primary transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">logout</span>
            <span data-design-text-token="body-md" className="sidebar-label font-body text-body-md">Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Sticky Header */}
        <header className="h-16 bg-surface-container-lowest border-b border-outline-variant px-gutter-md lg:px-gutter-lg flex items-center justify-between gap-gutter-md sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded hover:bg-surface-container-low text-on-surface shrink-0"
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">menu</span>
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-body-sm min-w-0">
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span key={`${crumb.label}-${idx}`} className="flex items-center gap-1.5 min-w-0">
                    {idx > 0 && (
                      <span className="material-symbols-outlined text-[16px] text-on-surface-variant shrink-0" aria-hidden="true">
                        chevron_right
                      </span>
                    )}
                    {crumb.to && !isLast ? (
                      <Link
                        to={crumb.to}
                        data-design-text-token="body-sm"
                        className="font-body text-body-sm text-on-surface-variant hover:text-primary truncate"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        data-design-text-token={isLast ? 'label-lg' : 'body-sm'}
                        className={`truncate ${isLast ? 'font-label text-label-lg text-primary' : 'font-body text-body-sm text-on-surface-variant'}`}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {headerRight}
            {showDefaultHeaderTools && (
              <>
                {onSearchChange && (
                  <div className="hidden md:flex items-center relative w-72">
                    <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true">
                      search
                    </span>
                    <input
                      type="search"
                      value={searchValue ?? ''}
                      onChange={(e) => onSearchChange(e.target.value)}
                      placeholder={searchPlaceholder}
                      className="w-full rounded bg-surface border border-outline-variant pl-9 pr-3 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant/70 focus:border-secondary focus:ring-2 focus:ring-secondary/20 focus:outline-none"
                    />
                  </div>
                )}
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/60">
                  <span className="material-symbols-outlined text-[16px] text-secondary" aria-hidden="true">schedule</span>
                  <span data-design-text-token="mono-md" className="font-mono text-mono-md text-on-surface">
                    {formatISTClock()}
                  </span>
                </div>
                <div className="flex items-center gap-2 pl-2 border-l border-outline-variant">
                  <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-label-md">
                    {initial}
                  </div>
                  <div className="hidden sm:block leading-tight">
                    <p data-design-text-token="label-md" className="font-label text-label-md text-on-surface">{displayName}</p>
                    <p data-design-text-token="body-sm" className="font-body text-body-sm text-on-surface-variant">{roleLabel}</p>
                  </div>
                </div>
              </>
            )}
          </div>
        </header>

        {/* Main Workspace */}
        <main className={`flex-1 p-gutter-md lg:p-gutter-lg ${mainClassName} w-full mx-auto flex flex-col ${mainGapClass}`}>
          {children}
        </main>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div id="mobile-drawer" className="fixed inset-0 z-40 lg:hidden flex">
          <div onClick={() => setMobileOpen(false)} className="fixed inset-0 bg-inverse-surface/50" />
          <aside className="relative w-72 max-w-[85vw] bg-primary text-on-primary min-h-screen p-4 flex flex-col gap-4 z-50 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-inverse-primary/20 pb-3">
              <BrandMark to={homePath} onNavigate={() => setMobileOpen(false)} />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="p-1 text-on-primary shrink-0"
              >
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
              </button>
            </div>
            <nav className="flex-1 flex flex-col gap-4">
              {navGroups.map((group) => (
                <div key={group.heading}>
                  <p className="px-2.5 mb-1 font-label text-label-sm text-inverse-primary/80 uppercase tracking-wider">
                    {group.heading}
                  </p>
                  <ul className="flex flex-col gap-0.5">
                    {group.items.map((item) => (
                      <li key={item.label}>{renderNavLink(item, true)}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="pt-3 border-t border-inverse-primary/20">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-DEFAULT text-on-primary-container hover:bg-primary-container hover:text-on-primary"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">logout</span>
                <span className="font-body text-body-md">Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
