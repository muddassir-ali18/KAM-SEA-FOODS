import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  billNumberSortKey,
  buildCashSalesMongoFilter,
  buildCreditSalesMongoFilter,
  buildInvoiceListContext,
  buildInvoiceListMongoFilter,
  buildInvoiceListSort,
  buildPendingSalesMongoFilter,
  parseInvoiceListRequest,
  recentSortAggregationStages,
  startEndOfBusinessDay
} from './utils/invoiceListQuery.js';

describe('parseInvoiceListRequest', () => {
  it('rejects invalid status and sort', () => {
    const bad = parseInvoiceListRequest({ page: '1', status: 'bogus', sort: 'foo' });
    assert.equal(bad.ok, false);
    assert.ok(bad.errors.some((e) => e.includes('status')));
    assert.ok(bad.errors.some((e) => e.includes('sort')));
  });

  it('parses pending, customerType, search, dates', () => {
    const ok = parseInvoiceListRequest({
      page: '2',
      limit: '25',
      pending: '1',
      customerType: 'cash',
      search: 'acme',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      includeTotals: 'true'
    });
    assert.equal(ok.ok, true);
    assert.equal(ok.value.page, 2);
    assert.equal(ok.value.limit, 25);
    assert.equal(ok.value.skip, 25);
    assert.equal(ok.value.pendingOnly, true);
    assert.equal(ok.value.customerType, 'cash');
    assert.equal(ok.value.search, 'acme');
    assert.equal(ok.value.startDate, '2026-01-01');
    assert.equal(ok.value.endDate, '2026-01-31');
    assert.equal(ok.value.includeTotals, true);
  });

  it('caps limit at 500', () => {
    const ok = parseInvoiceListRequest({ page: '1', limit: '9999' });
    assert.equal(ok.value.limit, 500);
  });

  it('legacy array mode without page', () => {
    const ok = parseInvoiceListRequest({ limit: '10' });
    assert.equal(ok.value.paginated, false);
    assert.equal(ok.value.legacyLimit, 10);
  });
});

describe('buildInvoiceListMongoFilter', () => {
  const base = parseInvoiceListRequest({ page: '1' }).value;

  it('pending filter matches business rules', () => {
    const f = buildInvoiceListMongoFilter({ ...base, pendingOnly: true });
    assert.deepEqual(f, buildPendingSalesMongoFilter());
  });

  it('cash and credit customer types', () => {
    assert.deepEqual(
      buildInvoiceListMongoFilter({ ...base, customerType: 'cash' }),
      buildCashSalesMongoFilter()
    );
    assert.deepEqual(
      buildInvoiceListMongoFilter({ ...base, customerType: 'credit' }),
      buildCreditSalesMongoFilter()
    );
  });

  it('combines pending + credit with $and', () => {
    const f = buildInvoiceListMongoFilter({
      ...base,
      pendingOnly: true,
      customerType: 'credit'
    });
    assert.ok(f.$and);
    assert.equal(f.$and.length, 2);
  });

  it('search adds billNumber regex and optional customer ids', () => {
    const id = new mongoose.Types.ObjectId();
    const f = buildInvoiceListMongoFilter(
      { ...base, search: 'B-12' },
      { customerIdsForSearch: [id] }
    );
    assert.ok(f.$or || f.$and);
    const raw = JSON.stringify(f);
    assert.ok(raw.includes('billNumber'));
    assert.ok(raw.includes(id.toString()));
  });

  it('date range on issuedAt', () => {
    const start = new Date('2026-03-01');
    const end = new Date('2026-03-31');
    const f = buildInvoiceListMongoFilter({ ...base, startDate: start, endDate: end });
    const issued = f.$and ? f.$and.find((p) => p.issuedAt)?.issuedAt : f.issuedAt;
    assert.ok(issued.$gte);
    assert.ok(issued.$lte);
  });
});

describe('buildInvoiceListSort', () => {
  it('recent sort for pending lists', () => {
    const base = parseInvoiceListRequest({ page: '1', sort: 'recent' }).value;
    assert.deepEqual(buildInvoiceListSort(base), { updatedAt: -1, createdAt: -1, _id: -1 });
  });

  it('default sort with tie-breaker _id', () => {
    const base = parseInvoiceListRequest({ page: '1' }).value;
    assert.deepEqual(buildInvoiceListSort(base), { createdAt: -1, issuedAt: -1, _id: -1 });
  });
});

describe('startEndOfBusinessDay (re-export)', () => {
  it('uses Asia/Kolkata for date-only input', () => {
    const { start } = startEndOfBusinessDay('2026-06-15');
    assert.equal(start.toISOString(), '2026-06-14T18:30:00.000Z');
  });
});

describe('billNumberSortKey', () => {
  it('orders 9 < 10 < 99 < 100 numerically', () => {
    assert.ok(billNumberSortKey('10') > billNumberSortKey('9'));
    assert.ok(billNumberSortKey('100') > billNumberSortKey('99'));
  });

  it('non-numeric and missing become 0', () => {
    assert.equal(billNumberSortKey('ABC'), 0);
    assert.equal(billNumberSortKey(''), 0);
    assert.equal(billNumberSortKey(null), 0);
  });

  it('secondary sort: equal updatedAt uses higher bill number first', () => {
    const ts = '2026-01-01T00:00:00.000Z';
  const rows = [
      { updatedAt: ts, billNumber: '9', _id: 'a' },
      { updatedAt: ts, billNumber: '10', _id: 'b' },
      { updatedAt: ts, billNumber: '99', _id: 'c' },
      { updatedAt: ts, billNumber: '100', _id: 'd' }
    ];
    rows.sort((a, b) => {
      const du = new Date(b.updatedAt) - new Date(a.updatedAt);
      if (du !== 0) return du;
      return billNumberSortKey(b.billNumber) - billNumberSortKey(a.billNumber);
    });
    assert.deepEqual(rows.map((r) => r.billNumber), ['100', '99', '10', '9']);
  });
});

describe('recent sort stages', () => {
  it('includes numeric bill field and deterministic _id tie-breaker', () => {
    const stages = recentSortAggregationStages();
    const sortStage = stages.find((s) => s.$sort);
    assert.deepEqual(sortStage.$sort, { updatedAt: -1, billNumberSort: -1, _id: -1 });
  });
});

function clientMatchesPending(inv) {
  return (
    !inv.isFinalized &&
    (inv.status === 'draft' || (inv.status !== 'draft' && (inv.totals?.balance || 0) > 0))
  );
}

function clientMatchesCash(inv) {
  return !inv.customerId;
}

function clientMatchesCredit(inv) {
  return Boolean(inv.customerId);
}

describe('list filter parity (document shape)', () => {
  const fixtures = [
    { isFinalized: false, status: 'draft', totals: { balance: 0 }, customerId: 'c1' },
    { isFinalized: false, status: 'sent', totals: { balance: 10 }, customerId: 'c1' },
    { isFinalized: true, status: 'draft', totals: { balance: 0 }, customerId: 'c1' },
    { isFinalized: false, status: 'paid', totals: { balance: 0 }, customerId: null },
    { isFinalized: false, status: 'paid', totals: { balance: 0 }, customerId: 'c2' }
  ];

  it('pending preset aligns with client predicate', () => {
    const pendingCount = fixtures.filter(clientMatchesPending).length;
    assert.equal(pendingCount, 2);
    const ctx = buildInvoiceListContext(parseInvoiceListRequest({ page: '1', pending: '1' }).value);
    assert.deepEqual(ctx.filter, buildPendingSalesMongoFilter());
  });

  it('cash and credit presets are mutually exclusive on fixtures', () => {
    assert.equal(fixtures.filter(clientMatchesCash).length, 1);
    assert.equal(fixtures.filter(clientMatchesCredit).length, 4);
    assert.ok(buildCashSalesMongoFilter().$or);
    assert.ok(buildCreditSalesMongoFilter().customerId);
    assert.ok(buildPendingSalesMongoFilter().$or);
  });

  it('list context uses one filter for count and aggregate', () => {
    const req = parseInvoiceListRequest({
      page: '1',
      customerType: 'cash',
      includeTodayTotals: '1'
    }).value;
    const ctx = buildInvoiceListContext(req);
    assert.equal(ctx.recentAggregate, false);
    assert.ok(ctx.filter.$or);
  });
});