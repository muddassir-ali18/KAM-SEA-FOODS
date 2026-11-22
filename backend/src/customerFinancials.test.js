import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerFinancials,
  buildSingleCustomerFinancials,
  collectionAppliedAmount,
  getTodayMidnightMs,
  indexCollectionAmountsByCustomer,
  indexInvoicesByCustomer,
  parseCustomerListQuery
} from './utils/customerFinancials.js';

const todayMs = getTodayMidnightMs(new Date('2026-03-15T15:00:00Z'));

function customer(id, overrides = {}) {
  return { _id: id, name: `Customer ${id}`, ...overrides };
}

function inv(customerId, issuedAt, totals) {
  return { customerId, issuedAt, totals };
}

describe('collectionAppliedAmount', () => {
  it('subtracts discount from amount', () => {
    assert.equal(collectionAppliedAmount({ amount: 1000, discount: 150 }), 850);
    assert.equal(collectionAppliedAmount({ amount: 100, discount: 200 }), 0);
  });
});

describe('buildCustomerFinancials', () => {
  it('new customer with no invoices', () => {
    const customers = [customer('c1')];
    const result = buildCustomerFinancials(
      customers,
      indexInvoicesByCustomer([]),
      indexCollectionAmountsByCustomer([]),
      todayMs
    );
    assert.equal(result[0].previousBalance, 0);
    assert.equal(result[0].balance, 0);
    assert.equal(result[0].invoiceCount, 0);
  });

  it('uses manualPreviousBalance when set', () => {
    const customers = [customer('c1', { manualPreviousBalance: 200 })];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-01', { balance: 500, total: 500 })
    ]);
    const [row] = buildCustomerFinancials(customers, invoices, new Map(), todayMs);
    assert.equal(row.previousBalance, 200);
  });

  it('today vs previous invoice buckets', () => {
    const customers = [customer('c1')];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-14', { balance: 40, total: 100, paid: 60 }),
      inv('c1', '2026-03-15', { balance: 0, total: 50, paid: 50 })
    ]);
    const [row] = buildCustomerFinancials(
      customers,
      invoices,
      indexCollectionAmountsByCustomer([]),
      todayMs
    );
    assert.equal(row.previousBalance, 40);
    assert.equal(row.todaysPurchase, 50);
    assert.equal(row.total, 90);
  });

  it('includes collection amounts in receivedAmount', () => {
    const customers = [customer('c1')];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-15', { balance: 0, total: 100, paid: 30 })
    ]);
    const collections = indexCollectionAmountsByCustomer([
      { customerId: 'c1', amount: 20 }
    ]);
    const [row] = buildCustomerFinancials(customers, invoices, collections, todayMs);
    assert.equal(row.receivedAmount, 50);
    assert.equal(row.balance, 50);
  });

  it('manual balance overrides calculated balance', () => {
    const customers = [customer('c1', { manualBalance: 7 })];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-15', { balance: 0, total: 100, paid: 0 })
    ]);
    const [row] = buildCustomerFinancials(
      customers,
      invoices,
      indexCollectionAmountsByCustomer([]),
      todayMs
    );
    assert.equal(row.balance, 7);
  });

  it('fully paid prior invoices contribute 0 to previous balance', () => {
    const customers = [customer('c1')];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-10', { balance: 0, total: 100, paid: 100 })
    ]);
    const [row] = buildCustomerFinancials(
      customers,
      invoices,
      indexCollectionAmountsByCustomer([]),
      todayMs
    );
    assert.equal(row.previousBalance, 0);
  });

  it('multiple customers stay independent', () => {
    const customers = [customer('c1'), customer('c2')];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-10', { balance: 10, total: 10 }),
      inv('c2', '2026-03-10', { balance: 99, total: 99 })
    ]);
    const rows = buildCustomerFinancials(
      customers,
      invoices,
      indexCollectionAmountsByCustomer([]),
      todayMs
    );
    const byId = Object.fromEntries(rows.map((r) => [r._id, r]));
    assert.equal(byId.c1.previousBalance, 10);
    assert.equal(byId.c2.previousBalance, 99);
  });

  it('buildSingleCustomerFinancials matches batch for same inputs', () => {
    const c = customer('c1', { manualReceivedAmount: null });
    const invoices = [
      inv('c1', '2026-03-14', { balance: 25, total: 80, paid: 55 }),
      inv('c1', '2026-03-15', { balance: 10, total: 60, paid: 50 })
    ];
    const collections = [{ customerId: 'c1', amount: 15 }];
    const single = buildSingleCustomerFinancials(c, invoices, collections, todayMs);
    const batch = buildCustomerFinancials(
      [c],
      indexInvoicesByCustomer(invoices),
      indexCollectionAmountsByCustomer(collections),
      todayMs
    )[0];
    assert.deepEqual(
      {
        previousBalance: single.previousBalance,
        todaysPurchase: single.todaysPurchase,
        total: single.total,
        receivedAmount: single.receivedAmount,
        balance: single.balance
      },
      {
        previousBalance: batch.previousBalance,
        todaysPurchase: batch.todaysPurchase,
        total: batch.total,
        receivedAmount: batch.receivedAmount,
        balance: batch.balance
      }
    );
  });
});

describe('parseCustomerListQuery', () => {
  it('defaults to legacy array mode', () => {
    assert.equal(parseCustomerListQuery({}).paginated, false);
  });
});