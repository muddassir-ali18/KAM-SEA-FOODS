import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_INVOICE_PAGE_SIZE, fetchInvoicesFiltered } from '../api/resourceCache.js';

/**
 * Server-filtered paginated invoices.
 * @param {Record<string, string|number|boolean|undefined>} baseQuery e.g. { pending: '1', sort: 'recent' }
 */
export function useServerInvoiceList({
  baseQuery = {},
  page = 1,
  limit = DEFAULT_INVOICE_PAGE_SIZE,
  searchTerm = '',
  debounceMs = 0
} = {}) {
  const [invoices, setInvoices] = useState([]);
  const [meta, setMeta] = useState(null);
  const [totals, setTotals] = useState(null);
  const [todayTotals, setTodayTotals] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [debouncedSearch, setDebouncedSearch] = useState(searchTerm);

  useEffect(() => {
    if (!debounceMs) {
      setDebouncedSearch(searchTerm);
      return undefined;
    }
    const t = setTimeout(() => setDebouncedSearch(searchTerm), debounceMs);
    return () => clearTimeout(t);
  }, [searchTerm, debounceMs]);

  const query = useMemo(() => {
    const q = {
      ...baseQuery,
      page,
      limit
    };
    const s = (debouncedSearch || '').trim();
    if (s) q.search = s;
    else delete q.search;
    return q;
  }, [baseQuery, page, limit, debouncedSearch]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchInvoicesFiltered(query);
      setInvoices(result.data);
      setMeta({
        page: result.page,
        limit: result.limit,
        total: result.total,
        totalPages: result.totalPages,
        hasNextPage: result.hasNextPage,
        hasPreviousPage: result.hasPreviousPage
      });
      setTotals(result.totals ?? null);
      setTodayTotals(result.todayTotals ?? null);
    } catch (err) {
      if (err.response?.status !== 401) setError(err);
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load]);

  return { invoices, meta, totals, todayTotals, loading, error, reload: load, query };
}