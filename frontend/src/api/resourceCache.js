import { api } from './client.js';

const store = new Map();
const DEFAULT_TTL_MS = 45_000;

export function invalidateCache(...keys) {
  if (!keys.length) {
    store.clear();
    return;
  }
  keys.forEach((key) => store.delete(key));
}

export async function fetchResource(cacheKey, url, { ttl = DEFAULT_TTL_MS, force = false } = {}) {
  const now = Date.now();
  const hit = store.get(cacheKey);
  if (!force && hit && now - hit.at < ttl) {
    return hit.data;
  }
  const res = await api.get(url);
  store.set(cacheKey, { data: res.data, at: now });
  return res.data;
}

export const fetchCustomers = (opts) => fetchResource('customers', '/customers', opts);
export const fetchSuppliers = (opts) => fetchResource('suppliers', '/suppliers', opts);
export const fetchProducts = (opts) => fetchResource('products', '/products', opts);
export const fetchInvoices = (opts) => fetchResource('invoices', '/invoices', opts);
export const fetchStocks = (opts) => fetchResource('stocks', '/stocks', opts);
export const fetchCustomersLite = (opts) => fetchResource('customers-lite', '/customers?lite=1', opts);
export const fetchSuppliersLite = (opts) => fetchResource('suppliers-lite', '/suppliers?lite=1', opts);
