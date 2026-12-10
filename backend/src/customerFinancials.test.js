import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  approvedCustomerReceived,
  buildCustomerFinancials,
  buildSingleCustomerFinancials,
  collectionAppliedAmount,
  customerOutstandingFromParts,
  classifyInvoiceBusinessDay,
  getTodayMidnightMs,
  indexCollectionAmountsByCustomer,
  indexInvoicesByCustomer,
  invoiceIdSetFromInvoices,
  classifyCollectionInvoiceLink,
  COLLECTION_INVOICE_LINK,
  isUnlinkedCollection,
  parseCustomerListQuery,
  RECEIVED_AMOUNT_SOURCE,
  resolveReceivedAmountSource,
  roundCustomerMoney
} from './utils/customerFinancials.js';

const financialRefDate = new Date('2026-03-15T15:00:00Z');

function customer(id, overrides = {}) {
  return { _id: id, name: `Customer ${id}`, ...overrides };
}

function inv(customerId, issuedAt, totals) {
  return { customerId, issuedAt, totals };
}

describe('collection invoice link classification (B2.1)', () => {
  const invoices = [{ _id: 'aaaaaaaaaaaaaaaaaaaaaaaa' }];
  const ids = invoiceIdSetFromInvoices(invoices);

  it('classifies null invoiceId as legitimate unlinked', () => {
    assert.equal(
      classifyCollectionInvoiceLink({ invoiceId: null }, ids),
      COLLECTION_INVOICE_LINK.UNLINKED
    );
    assert.equal(isUnlinkedCollection({ invoiceId: null }, ids), true);
  });

  it('classifies existing invoiceId as linked', () => {
    assert.equal(
      classifyCollectionInvoiceLink({ invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa' }, ids),
      COLLECTION_INVOICE_LINK.LINKED
    );
  });

  it('classifies malformed invoiceId as invalid_reference', () => {
    assert.equal(
      classifyCollectionInvoiceLink({ invoiceId: 'not-an-object-id' }, ids),
      COLLECTION_INVOICE_LINK.INVALID_REFERENCE
    );
  });

  it('classifies missing invoice ObjectId as orphan_invoice', () => {
    assert.equal(
      classifyCollectionInvoiceLink({ invoiceId: 'bbbbbbbbbbbbbbbbbbbbbbbb' }, ids),
      COLLECTION_INVOICE_LINK.ORPHAN_INVOICE
    );
  });
});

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
      financialRefDate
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
    const [row] = buildCustomerFinancials(customers, invoices, new Map(), financialRefDate);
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
      financialRefDate
    );
    assert.equal(row.previousBalance, 40);
    assert.equal(row.todaysPurchase, 50);
    assert.equal(row.total, 90);
  });

  it('includes unlinked collection amounts in receivedAmount', () => {
    const customers = [customer('c1')];
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-15', { balance: 0, total: 100, paid: 30 })
    ]);
    const collections = indexCollectionAmountsByCustomer([
      { customerId: 'c1', amount: 20 }
    ]);
    const [row] = buildCustomerFinancials(customers, invoices, collections, financialRefDate);
    assert.equal(row.receivedAmount, 50);
    assert.equal(row.canonicalReceivedAmount, 50);
    assert.equal(row.receivedAmountSource, RECEIVED_AMOUNT_SOURCE.CANONICAL);
    assert.equal(row.balance, 50);
  });

  it('does not add a linked collection that is already in invoice paid', () => {
    const invoices = [
      { _id: 'inv1', customerId: 'c1', issuedAt: '2026-03-15', totals: { balance: 20, total: 100, paid: 80 } }
    ];
    const ids = invoiceIdSetFromInvoices(invoices);
    const collections = [
      { customerId: 'c1', invoiceId: 'inv1', amount: 50, discount: 0 },
      { customerId: 'c1', invoiceId: null, amount: 15, discount: 5 }
    ];
    const [row] = buildCustomerFinancials(
      [customer('c1')],
      indexInvoicesByCustomer(invoices),
      indexCollectionAmountsByCustomer(collections, ids),
      financialRefDate
    );
    assert.equal(row.receivedAmount, 90);
    assert.equal(approvedCustomerReceived(invoices, collections, ids), 90);
    assert.equal(row.balance, customerOutstandingFromParts(100, 90));
  });

  it('excludes orphan and invalid invoice references from customer received', () => {
    const invoices = [
      { _id: 'inv1', customerId: 'c1', issuedAt: '2026-03-15', totals: { balance: 100, total: 100, paid: 0 } }
    ];
    const ids = invoiceIdSetFromInvoices(invoices);
    const missingId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const collections = [
      { customerId: 'c1', invoiceId: 'deleted-invoice', amount: 25, discount: 0 },
      { customerId: 'c1', invoiceId: missingId, amount: 40, discount: 0 },
      { customerId: 'c1', invoiceId: '', amount: 5, discount: 0 },
      { customerId: 'c1', invoiceId: null, amount: 3, discount: 0 }
    ];
    assert.equal(
      classifyCollectionInvoiceLink(collections[0], ids),
      COLLECTION_INVOICE_LINK.INVALID_REFERENCE
    );
    assert.equal(
      classifyCollectionInvoiceLink(collections[1], ids),
      COLLECTION_INVOICE_LINK.ORPHAN_INVOICE
    );
    assert.equal(classifyCollectionInvoiceLink(collections[2], ids), COLLECTION_INVOICE_LINK.UNLINKED);
    assert.equal(isUnlinkedCollection(collections[0], ids), false);
    assert.equal(approvedCustomerReceived(invoices, collections, ids), 8);
  });

  it('sums multiple invoices once and rounds the received total', () => {
    const invoices = [
      { _id: 'a', customerId: 'c1', issuedAt: '2026-03-10', totals: { balance: 0, total: 10, paid: 0.1 } },
      { _id: 'b', customerId: 'c1', issuedAt: '2026-03-15', totals: { balance: 0, total: 10, paid: 0.2 } }
    ];
    const collections = [{ customerId: 'c1', amount: 0.2, discount: 0 }];
    const received = approvedCustomerReceived(invoices, collections, invoiceIdSetFromInvoices(invoices));
    assert.equal(received, 0.5);
    assert.equal(roundCustomerMoney(0.1 + 0.2), 0.3);
  });

  it('keeps manual received and does not mutate the customer', () => {
    const source = customer('c1', { manualReceivedAmount: 5, manualBalance: 7 });
    const [row] = buildCustomerFinancials(
      [source],
      indexInvoicesByCustomer([
        inv('c1', '2026-03-15', { balance: 0, total: 100, paid: 40 })
      ]),
      indexCollectionAmountsByCustomer([{ customerId: 'c1', amount: 20 }]),
      financialRefDate
    );
    assert.equal(row.receivedAmount, 5);
    assert.equal(row.balance, 7);
    assert.equal(source.manualReceivedAmount, 5);
  });

  it('ignores cash invoices with no customer when indexing', () => {
    const indexed = indexInvoicesByCustomer([
      { customerId: null, issuedAt: '2026-03-15', totals: { paid: 80, total: 80, balance: 0 } },
      inv('c1', '2026-03-15', { paid: 10, total: 10, balance: 0 })
    ]);
    const [row] = buildCustomerFinancials(
      [customer('c1')],
      indexed,
      indexCollectionAmountsByCustomer([]),
      financialRefDate
    );
    assert.equal(row.receivedAmount, 10);
    assert.equal(row.invoiceCount, 1);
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
      financialRefDate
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
      financialRefDate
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
      financialRefDate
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
    const collections = [
      { customerId: 'c1', invoiceId: 'keep', amount: 55, discount: 0 },
      { customerId: 'c1', amount: 15 }
    ];
    const withIds = [
      { _id: 'keep', ...invoices[0] },
      invoices[1]
    ];
    const ids = invoiceIdSetFromInvoices(withIds);
    const single = buildSingleCustomerFinancials(c, withIds, collections, financialRefDate, ids);
    const batch = buildCustomerFinancials(
      [c],
      indexInvoicesByCustomer(withIds),
      indexCollectionAmountsByCustomer(collections, ids),
      financialRefDate
    )[0];
    assert.equal(single.receivedAmount, 55 + 50 + 15);
    assert.notEqual(single.receivedAmount, 55 + 50 + 55 + 15);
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

describe('B1 additive received fields', () => {
  it('canonicalReceivedAmount ignores manualReceivedAmount', () => {
    const invoices = [
      {
        _id: 'inv1',
        customerId: 'c1',
        issuedAt: '2026-03-15',
        totals: { balance: 0, total: 100, paid: 80 }
      }
    ];
    const collections = [
      { customerId: 'c1', amount: 30, discount: 0, invoiceId: null },
      { customerId: 'c1', amount: 15, discount: 0, invoiceId: null }
    ];
    const ids = invoiceIdSetFromInvoices(invoices);
    const c = customer('c1', { manualReceivedAmount: 45 });
    const [row] = buildCustomerFinancials(
      [c],
      indexInvoicesByCustomer(invoices),
      indexCollectionAmountsByCustomer(collections, ids),
      financialRefDate
    );
    assert.equal(row.receivedAmount, 45);
    assert.equal(row.canonicalReceivedAmount, 125);
    assert.equal(row.receivedAmountSource, RECEIVED_AMOUNT_SOURCE.MANUAL_OVERRIDE);
    assert.equal(approvedCustomerReceived(invoices, collections, ids), 125);
    const single = buildSingleCustomerFinancials(c, invoices, collections, financialRefDate, ids);
    assert.equal(single.canonicalReceivedAmount, 125);
    assert.equal(single.receivedAmount, 45);
    assert.equal(single.receivedAmountSource, RECEIVED_AMOUNT_SOURCE.MANUAL_OVERRIDE);
  });

  it('linked collections are not double-counted in canonicalReceivedAmount', () => {
    const invoices = [
      {
        _id: 'inv1',
        customerId: 'c1',
        issuedAt: '2026-03-15',
        totals: { balance: 20, total: 100, paid: 80 }
      }
    ];
    const collections = [
      { customerId: 'c1', invoiceId: 'inv1', amount: 50, discount: 0 },
      { customerId: 'c1', invoiceId: null, amount: 10, discount: 0 }
    ];
    const ids = invoiceIdSetFromInvoices(invoices);
    const [row] = buildCustomerFinancials(
      [customer('c1')],
      indexInvoicesByCustomer(invoices),
      indexCollectionAmountsByCustomer(collections, ids),
      financialRefDate
    );
    assert.equal(row.canonicalReceivedAmount, 90);
    assert.equal(row.receivedAmountSource, RECEIVED_AMOUNT_SOURCE.CANONICAL);
    assert.equal(resolveReceivedAmountSource({ manualReceivedAmount: 45 }), RECEIVED_AMOUNT_SOURCE.MANUAL_OVERRIDE);
    assert.equal(resolveReceivedAmountSource({ manualReceivedAmount: null }), RECEIVED_AMOUNT_SOURCE.CANONICAL);
  });
});

describe('Asia/Kolkata invoice day classification', () => {
  const refDate = new Date('2026-03-15T12:00:00.000Z');

  it('classifies instants around Kolkata midnight on 2026-03-15', () => {
    assert.equal(
      classifyInvoiceBusinessDay('2026-03-14T18:29:59.999Z', refDate),
      'previous'
    );
    assert.equal(classifyInvoiceBusinessDay('2026-03-14T18:30:00.000Z', refDate), 'today');
    assert.equal(
      classifyInvoiceBusinessDay('2026-03-15T18:29:59.999Z', refDate),
      'today'
    );
    assert.equal(classifyInvoiceBusinessDay('2026-03-15T18:30:00.000Z', refDate), 'later');
  });

  it('buckets previous balance and todays purchase like list APIs', () => {
    const invoices = indexInvoicesByCustomer([
      inv('c1', '2026-03-14T18:29:59.999Z', { balance: 11, total: 11 }),
      inv('c1', '2026-03-14T18:30:00.000Z', { balance: 0, total: 22 })
    ]);
    const [row] = buildCustomerFinancials(
      [customer('c1')],
      invoices,
      indexCollectionAmountsByCustomer([]),
      refDate
    );
    assert.equal(row.previousBalance, 11);
    assert.equal(row.todaysPurchase, 22);
    assert.equal(row.total, 33);
  });

  it('does not depend on host process timezone', () => {
    const previousTz = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      assert.equal(
        classifyInvoiceBusinessDay('2026-03-14T18:30:00.000Z', refDate),
        'today'
      );
    } finally {
      if (previousTz === undefined) delete process.env.TZ;
      else process.env.TZ = previousTz;
    }
  });

  it('getTodayMidnightMs matches start of business day', () => {
    assert.equal(
      getTodayMidnightMs(refDate),
      new Date('2026-03-14T18:30:00.000Z').getTime()
    );
  });
});

describe('manual financial override precedence', () => {
  const refDate = financialRefDate;
  const baseInvoices = indexInvoicesByCustomer([
    inv('c1', '2026-03-14', { balance: 40, total: 100, paid: 60 }),
    inv('c1', '2026-03-15', { balance: 10, total: 50, paid: 40 })
  ]);
  const baseCollections = indexCollectionAmountsByCustomer([{ customerId: 'c1', amount: 5 }]);

  it('only manualReceivedAmount: balance is total minus displayed received', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualReceivedAmount: 12 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.receivedAmount, 12);
    assert.equal(row.total, 90);
    assert.equal(row.balance, 78);
  });

  it('only manualBalance: keeps calculated total and received', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualBalance: 3 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.receivedAmount, 105);
    assert.equal(row.total, 90);
    assert.equal(row.balance, 3);
  });

  it('manualReceivedAmount and manualBalance both apply to display fields', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualReceivedAmount: 12, manualBalance: 3 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.receivedAmount, 12);
    assert.equal(row.balance, 3);
  });

  it('manualTotal and manualReceivedAmount drive balance when balance not manual', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualTotal: 200, manualReceivedAmount: 50 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.total, 200);
    assert.equal(row.receivedAmount, 50);
    assert.equal(row.balance, 150);
  });

  it('manualTodaysPurchase flows into total when manualTotal absent', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualTodaysPurchase: 99 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.todaysPurchase, 99);
    assert.equal(row.total, 139);
  });

  it('zero is a valid manual override', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualReceivedAmount: 0, manualPreviousBalance: 0 })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.previousBalance, 0);
    assert.equal(row.receivedAmount, 0);
    assert.equal(row.todaysPurchase, 50);
    assert.equal(row.total, 50);
    assert.equal(row.balance, 50);
  });

  it('null and undefined manual fields use calculated values', () => {
    const [row] = buildCustomerFinancials(
      [customer('c1', { manualReceivedAmount: null, manualBalance: undefined })],
      baseInvoices,
      baseCollections,
      refDate
    );
    assert.equal(row.receivedAmount, 105);
    assert.equal(row.balance, customerOutstandingFromParts(90, 105));
  });
});

describe('parseCustomerListQuery', () => {
  it('defaults to legacy array mode', () => {
    assert.equal(parseCustomerListQuery({}).paginated, false);
  });
});