import { WRITE_INTENTS, READ_INTENTS } from '../nlu/intentParser.js';

const STAFF_WRITE = new Set(['create_collection']);
const STAFF_READ = new Set(['search_customer', 'check_balance', 'navigate', 'create_collection']);

export function canRoleUseIntent(role, intent) {
  if (!role) return false;
  if (role === 'admin' || role === 'sub_admin') {
    return WRITE_INTENTS.has(intent) || READ_INTENTS.has(intent) || intent === 'unknown';
  }
  if (role === 'staff') {
    if (WRITE_INTENTS.has(intent)) return STAFF_WRITE.has(intent);
    return STAFF_READ.has(intent) || intent === 'unknown' || intent === 'navigate';
  }
  return false;
}

export function rolePathPrefix(role) {
  if (role === 'sub_admin') return '/accountant';
  return '';
}

export const ROLE_ROUTES = {
  dashboard: { admin: '/', sub_admin: '/accountant', staff: '/collections' },
  sales: { admin: '/sales', sub_admin: '/accountant/invoice', staff: null },
  pendingSales: { admin: '/pending-sales', sub_admin: '/accountant/pending-sales', staff: null },
  cashSales: { admin: '/cash-sales', sub_admin: '/accountant/cash-sales', staff: null },
  collections: { admin: '/collections', sub_admin: '/accountant/collections', staff: '/collections' },
  customers: { admin: '/customers', sub_admin: '/accountant/customers', staff: null },
  purchases: { admin: '/purchases', sub_admin: '/accountant/purchases', staff: null },
  pendingPurchases: { admin: '/pending-purchases', sub_admin: '/accountant/pending-purchases', staff: null },
  expenses: { admin: '/expenses', sub_admin: '/accountant/expenses', staff: null },
  products: { admin: '/products', sub_admin: '/accountant/products', staff: null },
  suppliers: { admin: '/suppliers', sub_admin: '/accountant/suppliers', staff: null },
  stocks: { admin: '/stocks', sub_admin: '/accountant/stocks', staff: null },
  settings: { admin: '/settings', sub_admin: '/accountant/settings', staff: null },
  reports: { admin: '/reports', sub_admin: null, staff: null }
};

export function resolveNavPath(pathKey, role) {
  const map = ROLE_ROUTES[pathKey];
  if (!map) return null;
  return map[role] ?? null;
}