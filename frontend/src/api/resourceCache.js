import { api } from './client.js';

const DEFAULT_TTL_MS = 45_000;
export const DEFAULT_INVOICE_PAGE_SIZE = 50;

/**
 * @param {(url: string) => Promise<unknown>} getData
 */
export function createResourceCache(getData) {
  const store = new Map();
  /** @type {Map<string, Promise<unknown>>} */
  const inFlight = new Map();
  const versions = new Map();

  function bumpVersion(key) {
    versions.set(key, (versions.get(key) || 0) + 1);
  }

  function invalidateCache(...keys) {
    if (!keys.length) {
      store.clear();
      inFlight.clear();
      versions.clear();
      return;
    }
    keys.forEach((key) => {
      store.delete(key);
      inFlight.delete(key);
      bumpVersion(key);
    });
  }

  function invalidateCacheByPrefix(prefix) {
    for (const key of [...store.keys(), ...inFlight.keys()]) {
      if (key === prefix || key.startsWith(`${prefix}:`)) {
        store.delete(key);
        inFlight.delete(key);
        bumpVersion(key);
      }
    }
  }

  async function fetchResource(cacheKey, url, { ttl = DEFAULT_TTL_MS, force = false } = {}) {
    const now = Date.now();
    const hit = store.get(cacheKey);
    if (!force && hit && now - hit.at < ttl) {
      return hit.data;
    }

    const pending = inFlight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const versionAtStart = versions.get(cacheKey) || 0;

    const promise = (async () => {
      try {
        const data = await getData(url);
        if ((versions.get(cacheKey) || 0) === versionAtStart) {
          store.set(cacheKey, { data, at: Date.now() });
        }
        return data;
      } finally {
        if (inFlight.get(cacheKey) === promise) {
          inFlight.delete(cacheKey);
        }
      }
    })();

    inFlight.set(cacheKey, promise);
    return promise;
  }

  return { fetchResource, invalidateCache, invalidateCacheByPrefix };
}

const { fetchResource, invalidateCache, invalidateCacheByPrefix } = createResourceCache((url) =>
  api.get(url).then((res) => res.data)
);

let invoiceAggregateCache = null;
let invoiceAggregateAt = 0;
/** @type {Promise<{ data: unknown[]; total: number; limit: number; totalPages: number }>|null} */
let invoiceAggregateInFlight = null;

export function customerFinancialsCacheKey(customerId) {
  return `customer-financials:${customerId}`;
}

export function invoicePageCacheKey(page, limit = DEFAULT_INVOICE_PAGE_SIZE) {
  return `invoices:page:${page}:limit:${limit}`;
}

/** Stable cache key for filtered list queries */
export function invoiceQueryCacheKey(query = {}) {
  const entries = Object.entries(query)
    .filter(([, v]) => v != null && v !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`);
  return `invoices:q:${entries.join('&')}`;
}

export function buildInvoicesQueryString(query = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value != null && value !== '') params.set(key, String(value));
  });
  const qs = params.toString();
  return qs ? `/invoices?${qs}` : '/invoices';
}

export function normalizePaginatedInvoices(payload) {
  if (Array.isArray(payload)) {
    return {
      data: payload,
      page: 1,
      limit: payload.length,
      total: payload.length,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false
    };
  }
  const data = payload?.data ?? [];
  return {
    data,
    page: payload?.page ?? 1,
    limit: payload?.limit ?? data.length,
    total: payload?.total ?? data.length,
    totalPages: payload?.totalPages ?? 1,
    hasNextPage: Boolean(payload?.hasNextPage),
    hasPreviousPage: Boolean(payload?.hasPreviousPage),
    totals: payload?.totals,
    todayTotals: payload?.todayTotals
  };
}

export async function fetchInvoicesFiltered(query = {}, { force = false } = {}) {
  const q = { ...query };
  if (!q.page) q.page = 1;
  if (!q.limit) q.limit = DEFAULT_INVOICE_PAGE_SIZE;
  const cacheKey = invoiceQueryCacheKey(q);
  const url = buildInvoicesQueryString(q);
  const raw = await fetchResource(cacheKey, url, { force });
  return normalizePaginatedInvoices(raw);
}

export function invalidateInvoiceCaches() {
  invalidateCache('invoices');
  invalidateCacheByPrefix('invoices');
  invoiceAggregateCache = null;
  invoiceAggregateAt = 0;
  invoiceAggregateInFlight = null;
}

export { invalidateCache };

export const fetchCustomers = (opts) => fetchResource('customers', '/customers', opts);
export const fetchCustomerFinancials = (customerId, opts = {}) =>
  fetchResource(customerFinancialsCacheKey(customerId), `/customers/${customerId}/financials`, opts);
export const fetchSuppliers = (opts) => fetchResource('suppliers', '/suppliers', opts);
export const fetchProducts = (opts) => fetchResource('products', '/products', opts);
export const fetchInvoices = (opts) => fetchResource('invoices', '/invoices', opts);
export const fetchStocks = (opts) => fetchResource('stocks', '/stocks', opts);
export const fetchCustomersLite = (opts) => fetchResource('customers-lite', '/customers?lite=1', opts);
export const fetchSuppliersLite = (opts) => fetchResource('suppliers-lite', '/suppliers?lite=1', opts);

export async function fetchInvoicesPage({ page = 1, limit = DEFAULT_INVOICE_PAGE_SIZE, force = false } = {}) {
  const cacheKey = invoicePageCacheKey(page, limit);
  const url = `/invoices?page=${page}&limit=${limit}`;
  const raw = await fetchResource(cacheKey, url, { force });
  return normalizePaginatedInvoices(raw);
}

export async function fetchInvoicesAggregated({ limit = DEFAULT_INVOICE_PAGE_SIZE, force = false } = {}) {
  const now = Date.now();
  if (!force && invoiceAggregateCache && now - invoiceAggregateAt < DEFAULT_TTL_MS) {
    return invoiceAggregateCache;
  }

  if (!force && invoiceAggregateInFlight) {
    return invoiceAggregateInFlight;
  }

  const promise = (async () => {
    const first = await fetchInvoicesPage({ page: 1, limit, force });
    let all = [...first.data];
    if (first.totalPages > 1) {
      const rest = await Promise.all(
        Array.from({ length: first.totalPages - 1 }, (_, i) => fetchInvoicesPage({ page: i + 2, limit }))
      );
      for (const chunk of rest) {
        all = all.concat(chunk.data);
      }
    }
    const result = { data: all, total: first.total, limit, totalPages: first.totalPages };
    invoiceAggregateCache = result;
    invoiceAggregateAt = Date.now();
    return result;
  })();

  invoiceAggregateInFlight = promise;
  try {
    return await promise;
  } finally {
    if (invoiceAggregateInFlight === promise) {
      invoiceAggregateInFlight = null;
    }
  }
}