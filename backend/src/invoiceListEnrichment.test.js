import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attachListPreviousBalanceToInvoices,
  buildPaginationMeta,
  collectCustomerIdsFromInvoices,
  computeCustomerPreviousBalancesForList,
  parseInvoiceListQuery
} from './utils/invoiceListEnrichment.js';
import { outstandingFromStoredTotals } from './utils/invoiceFinancials.js';

const fixedToday = new Date('2026-03-15T12:00:00Z');

function row(customerId, issuedAt, balance, extra = {}) {
  return {
    customerId,
    issuedAt,
    totals: { balance, ...extra }
  };
}

describe('computeCustomerPreviousBalancesForList', () => {
  it('returns 0 when customer has no invoices', () => {
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      [],
      [{ _id: 'c1' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 0);
  });

  it('uses manualPreviousBalance when set (ignores calculated)', () => {
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      [row('c1', '2026-03-10', 500)],
      [{ _id: 'c1', manualPreviousBalance: 1200 }],
      fixedToday
    );
    assert.equal(map.get('c1'), 1200);
  });

  it('sums only invoices before today', () => {
    const rows = [
      row('c1', '2026-03-14', 100),
      row('c1', '2026-03-15', 200),
      row('c1', '2026-03-16', 50)
    ];
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      rows,
      [{ _id: 'c1' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 100);
  });

  it('handles multiple customers independently', () => {
    const rows = [
      row('c1', '2026-03-01', 40),
      row('c2', '2026-03-01', 80)
    ];
    const map = computeCustomerPreviousBalancesForList(
      ['c1', 'c2'],
      rows,
      [{ _id: 'c1' }, { _id: 'c2' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 40);
    assert.equal(map.get('c2'), 80);
  });

  it('treats midnight boundary consistently', () => {
    const rows = [row('c1', '2026-03-15T00:00:00Z', 75)];
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      rows,
      [{ _id: 'c1' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 0);
  });

  it('sums identical issuedAt dates', () => {
    const d = '2026-03-10T08:00:00Z';
    const rows = [row('c1', d, 30), row('c1', d, 20)];
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      rows,
      [{ _id: 'c1' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 50);
  });

  it('list logic uses totals.balance not outstandingFromStoredTotals', () => {
    const rows = [
      {
        customerId: 'c1',
        issuedAt: '2026-03-01',
        totals: { balance: 5, grandTotal: 100, paid: 10 }
      }
    ];
    const map = computeCustomerPreviousBalancesForList(
      ['c1'],
      rows,
      [{ _id: 'c1' }],
      fixedToday
    );
    assert.equal(map.get('c1'), 5);
    const alt = outstandingFromStoredTotals(rows[0].totals);
    assert.equal(alt, 90);
    assert.notEqual(map.get('c1'), alt);
  });

  it('attachListPreviousBalanceToInvoices embeds on populated customer', () => {
    const invoices = [
      {
        _id: 'i1',
        customerId: { _id: 'c1', name: 'A' }
      }
    ];
    const balances = new Map([['c1', 999]]);
    attachListPreviousBalanceToInvoices(invoices, balances);
    assert.equal(invoices[0].customerId.previousBalance, 999);
  });
});

describe('parseInvoiceListQuery', () => {
  it('legacy: no page returns array mode', () => {
    const p = parseInvoiceListQuery({});
    assert.equal(p.paginated, false);
    assert.equal(p.legacyLimit, null);
  });

  it('legacy limit without page', () => {
    const p = parseInvoiceListQuery({ limit: '25' });
    assert.equal(p.paginated, false);
    assert.equal(p.legacyLimit, 25);
  });

  it('paginated mode with defaults', () => {
    const p = parseInvoiceListQuery({ page: '2' });
    assert.equal(p.paginated, true);
    assert.equal(p.page, 2);
    assert.equal(p.limit, 50);
    assert.equal(p.skip, 50);
  });

  it('caps page limit at 500', () => {
    const p = parseInvoiceListQuery({ page: '1', limit: '9000' });
    assert.equal(p.limit, 500);
  });
});

describe('buildPaginationMeta', () => {
  it('calculates next and previous flags', () => {
    assert.deepEqual(buildPaginationMeta({ page: 1, limit: 10, total: 25 }), {
      page: 1,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: false
    });
    assert.deepEqual(buildPaginationMeta({ page: 3, limit: 10, total: 25 }), {
      page: 3,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true
    });
  });

  it('empty collection', () => {
    const meta = buildPaginationMeta({ page: 1, limit: 50, total: 0 });
    assert.equal(meta.totalPages, 0);
    assert.equal(meta.hasNextPage, false);
  });
});

describe('collectCustomerIdsFromInvoices', () => {
  it('deduplicates populated and raw ids', () => {
    const ids = collectCustomerIdsFromInvoices([
      { customerId: { _id: 'c1', name: 'X' } },
      { customerId: 'c1' },
      { customerId: null }
    ]);
    assert.deepEqual(ids.sort(), ['c1']);
  });
});