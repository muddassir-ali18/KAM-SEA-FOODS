import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createResourceCache,
  invoicePageCacheKey,
  invoiceQueryCacheKey,
  normalizePaginatedInvoices
} from './resourceCache.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('fetchResource deduplicates concurrent in-flight requests', async () => {
  let calls = 0;
  const { fetchResource } = createResourceCache(async () => {
    calls += 1;
    await delay(25);
    return [{ id: 1 }];
  });

  const [a, b, c] = await Promise.all([
    fetchResource('invoices', '/invoices'),
    fetchResource('invoices', '/invoices'),
    fetchResource('invoices', '/invoices'),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
});

test('invalidateCache prevents stale write from overlapping fetch', async () => {
  let calls = 0;
  const { fetchResource, invalidateCache } = createResourceCache(async () => {
    const pass = ++calls;
    await delay(30);
    return { pass };
  });

  const slow = fetchResource('customers', '/customers');
  invalidateCache('customers');

  const fresh = fetchResource('customers', '/customers');
  const [slowResult, freshResult] = await Promise.all([slow, fresh]);

  assert.equal(calls, 2);
  assert.equal(slowResult.pass, 1);
  assert.equal(freshResult.pass, 2);

  const cached = await fetchResource('customers', '/customers');
  assert.equal(cached.pass, 2);
});

test('five parallel mounts coalesce to one network round-trip', async () => {
  const LATENCY_MS = 40;
  let calls = 0;
  const { fetchResource } = createResourceCache(async () => {
    calls += 1;
    await delay(LATENCY_MS);
    return [];
  });

  const started = Date.now();
  await Promise.all(
    Array.from({ length: 5 }, () => fetchResource('invoices', '/invoices', { force: true }))
  );
  const elapsed = Date.now() - started;

  assert.equal(calls, 1, 'expected a single HTTP call');
  assert.ok(elapsed < LATENCY_MS * 2, `elapsed ${elapsed}ms should be ~one round-trip, not five`);
});

test('invoiceQueryCacheKey is stable for filter params', () => {
  const a = invoiceQueryCacheKey({ page: 1, customerType: 'cash', pending: '1' });
  const b = invoiceQueryCacheKey({ pending: '1', page: 1, customerType: 'cash' });
  assert.equal(a, b);
  assert.ok(a.includes('customerType=cash'));
});

test('normalizePaginatedInvoices accepts array legacy or paginated envelope', () => {
  const legacy = [{ _id: '1' }, { _id: '2' }];
  const fromLegacy = normalizePaginatedInvoices(legacy);
  assert.equal(fromLegacy.data.length, 2);
  assert.equal(fromLegacy.total, 2);

  const page = normalizePaginatedInvoices({
    data: [{ _id: 'a' }],
    page: 2,
    limit: 50,
    total: 120,
    totalPages: 3,
    hasNextPage: true,
    hasPreviousPage: true
  });
  assert.equal(page.page, 2);
  assert.equal(page.hasNextPage, true);
  assert.equal(invoicePageCacheKey(2, 50), 'invoices:page:2:limit:50');
});

test('invalidateCacheByPrefix clears matching invoice page keys', async () => {
  let calls = 0;
  const { fetchResource, invalidateCacheByPrefix } = createResourceCache(async (url) => {
    calls += 1;
    return url;
  });
  await fetchResource('invoices:page:1:limit:50', '/p1');
  await fetchResource('products', '/products');
  assert.equal(calls, 2);
  invalidateCacheByPrefix('invoices');
  await fetchResource('invoices:page:1:limit:50', '/p1');
  await fetchResource('products', '/products');
  assert.equal(calls, 3);
});

test('TTL cache is used until force or invalidation', async () => {
  let calls = 0;
  const { fetchResource, invalidateCache } = createResourceCache(async () => {
    calls += 1;
    return calls;
  });

  const first = await fetchResource('products', '/products', { ttl: 60_000 });
  const second = await fetchResource('products', '/products', { ttl: 60_000 });
  assert.equal(first, 1);
  assert.equal(second, 1);
  assert.equal(calls, 1);

  invalidateCache('products');
  const third = await fetchResource('products', '/products', { ttl: 60_000 });
  assert.equal(third, 2);
  assert.equal(calls, 2);
});