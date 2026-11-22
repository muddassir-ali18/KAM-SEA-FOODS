import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_INVOICE_PAGE_SIZE,
  fetchInvoicesAggregated,
  fetchInvoicesPage
} from '../api/resourceCache.js';

/**
 * Server-paginated invoice list. When searchTerm is set, uses cached aggregated
 * pages so search/filter semantics match the legacy full-list behavior.
 */
export function usePaginatedInvoices({ page = 1, limit = DEFAULT_INVOICE_PAGE_SIZE, searchTerm = '' } = {}) {
  const [invoices, setInvoices] = useState([]);
  const [meta, setMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = (searchTerm || '').trim().toLowerCase();
      if (q) {
        const { data, total } = await fetchInvoicesAggregated({ limit });
        const filtered = data.filter((inv) => {
          const name = (inv.customerId?.name || '').toLowerCase();
          const bill = (inv.billNumber || '').toLowerCase();
          const id = String(inv._id || '').toLowerCase();
          return name.includes(q) || bill.includes(q) || id.includes(q);
        });
        const totalPages = Math.max(1, Math.ceil(filtered.length / limit));
        const safePage = Math.min(Math.max(page, 1), totalPages);
        const start = (safePage - 1) * limit;
        const slice = filtered.slice(start, start + limit);
        setInvoices(slice);
        setMeta({
          page: safePage,
          limit,
          total: filtered.length,
          totalPages,
          hasNextPage: safePage < totalPages,
          hasPreviousPage: safePage > 1,
          clientFiltered: true
        });
      } else {
        const result = await fetchInvoicesPage({ page, limit });
        setInvoices(result.data);
        setMeta({
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages,
          hasNextPage: result.hasNextPage,
          hasPreviousPage: result.hasPreviousPage,
          clientFiltered: false
        });
      }
    } catch (err) {
      if (err.response?.status !== 401) {
        setError(err);
      }
    } finally {
      setLoading(false);
    }
  }, [page, limit, searchTerm]);

  useEffect(() => {
    load();
  }, [load]);

  return { invoices, meta, loading, error, reload: load };
}

/** Aggregated list for summaries / client-only filters (pending, cash, etc.). */
export function useAggregatedInvoices({ select, enabled = true } = {}) {
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(enabled);
  const [total, setTotal] = useState(0);

  const load = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const { data, total: t } = await fetchInvoicesAggregated();
      const next = typeof select === 'function' ? select(data) : data;
      setInvoices(next);
      setTotal(t);
    } catch (err) {
      if (err.response?.status !== 401) console.error(err);
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  }, [enabled, select]);

  useEffect(() => {
    load();
  }, [load]);

  return { invoices, loading, total, reload: load };
}