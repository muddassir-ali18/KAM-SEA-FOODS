import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoiceTotals,
  invoiceTotalsAfterLinkedCollectionDelta,
  invoiceTotalsAfterLinkedCollectionPayment,
  planLinkedCollectionPutInvoiceDeltas,
  storedInvoiceGrandTotal
} from './utils/invoiceFinancials.js';
import {
  buildCustomerFinancials,
  collectionAppliedAmount,
  indexCollectionAmountsByCustomer,
  indexInvoicesByCustomer
} from './utils/customerFinancials.js';

/** Mirrors POST /collections linked-invoice paid/balance update. */
function applyCollectionToInvoice(invoice, collectionPayload) {
  const applied = collectionAppliedAmount(collectionPayload);
  const paymentTotals = invoiceTotalsAfterLinkedCollectionDelta(invoice, applied);
  invoice.totals = { ...invoice.totals, ...paymentTotals };
  return applied;
}

/** Mirrors DELETE /collections linked-invoice reversal. */
function reverseCollectionOnInvoice(invoice, collectionRecord) {
  const applied = collectionAppliedAmount(collectionRecord);
  const paymentTotals = invoiceTotalsAfterLinkedCollectionDelta(invoice, -applied);
  invoice.totals = { ...invoice.totals, ...paymentTotals };
  return applied;
}

function mkInvoice(id, prevBalance = 0) {
  const totals = buildInvoiceTotals({
    items: [{ qty: 1, price: 200 }],
    expense: 0,
    previousBalance: prevBalance,
    paid: 0
  });
  return {
    _id: id,
    items: [{ qty: 1, price: 200 }],
    expense: 0,
    totals: { ...totals }
  };
}

/** Mirrors PUT /collections invoice reconciliation (after collection document updated). */
function applyPutInvoiceReconciliation(
  invoicesById,
  oldInvoiceId,
  newInvoiceId,
  oldCollectionRecord,
  newCollectionPayload
) {
  const oldApplied = collectionAppliedAmount(oldCollectionRecord);
  const newApplied = collectionAppliedAmount(newCollectionPayload);
  const deltas = planLinkedCollectionPutInvoiceDeltas(
    oldInvoiceId,
    newInvoiceId,
    oldApplied,
    newApplied
  );
  for (const { invoiceId, paidDelta } of deltas) {
    const invoice = invoicesById.get(invoiceId);
    if (!invoice) continue;
    const paymentTotals = invoiceTotalsAfterLinkedCollectionDelta(invoice, paidDelta);
    invoice.totals = { ...invoice.totals, ...paymentTotals };
  }
}

function invoiceWithPreviousBalance() {
  const totals = buildInvoiceTotals({
    items: [{ qty: 1, price: 223 }],
    expense: 0,
    previousBalance: 100,
    paid: 0
  });
  return { items: [{ qty: 1, price: 223 }], expense: 0, totals };
}

describe('linked collection invoice balance (grandTotal)', () => {
  it('A: invoice without previous balance', () => {
    const totals = buildInvoiceTotals({
      items: [{ qty: 2, price: 100 }],
      expense: 0,
      previousBalance: 0,
      paid: 0
    });
    const invoice = { items: [{ qty: 2, price: 100 }], expense: 0, totals: { ...totals } };

    applyCollectionToInvoice(invoice, { amount: 50, discount: 0 });

    assert.equal(invoice.totals.paid, 50);
    assert.equal(invoice.totals.balance, totals.grandTotal - 50);
    assert.equal(storedInvoiceGrandTotal(invoice), totals.grandTotal);
  });

  it('B: invoice with previous balance uses grand total', () => {
    const invoice = invoiceWithPreviousBalance();
    assert.equal(invoice.totals.grandTotal, 320);

    applyCollectionToInvoice(invoice, { amount: 50, discount: 0 });

    assert.equal(invoice.totals.paid, 50);
    assert.equal(invoice.totals.balance, 270);
    assert.equal(invoice.totals.totalBalance, 270);
  });

  it('C: partial collection with existing paid amount', () => {
    const invoice = invoiceWithPreviousBalance();
    invoice.totals.paid = 50;
    invoice.totals.balance = 270;

    applyCollectionToInvoice(invoice, { amount: 100, discount: 0 });

    assert.equal(invoice.totals.paid, 150);
    assert.equal(invoice.totals.balance, 170);
  });

  it('D: multiple linked collections accumulate paid correctly', () => {
    const invoice = invoiceWithPreviousBalance();

    applyCollectionToInvoice(invoice, { amount: 100, discount: 0 });
    assert.equal(invoice.totals.paid, 100);
    assert.equal(invoice.totals.balance, 220);

    applyCollectionToInvoice(invoice, { amount: 50, discount: 10 });
    assert.equal(invoice.totals.paid, 140);
    assert.equal(invoice.totals.balance, 180);
  });

  it('E: collection deletion reverses paid and balance', () => {
    const invoice = invoiceWithPreviousBalance();
    applyCollectionToInvoice(invoice, { amount: 100, discount: 0 });
    applyCollectionToInvoice(invoice, { amount: 40, discount: 0 });
    assert.equal(invoice.totals.paid, 140);

    reverseCollectionOnInvoice(invoice, { amount: 40, discount: 0 });

    assert.equal(invoice.totals.paid, 100);
    assert.equal(invoice.totals.balance, 220);
  });

  it('F: without previous balance matches grandTotal minus paid (not raw subtotal)', () => {
    const built = buildInvoiceTotals({
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      previousBalance: 0,
      paid: 0
    });
    const invoice = {
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      totals: { ...built }
    };
    assert.notEqual(built.total, built.grandTotal);

    applyCollectionToInvoice(invoice, { amount: 20, discount: 0 });

    assert.equal(invoice.totals.balance, built.grandTotal - 20);
    assert.equal(invoice.totals.balance, 200);
  });

  it('legacy invoice without grandTotal rebuilds from items', () => {
    const invoice = {
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      totals: {
        previousBalance: 100,
        paid: 0,
        total: 223,
        balance: 320
      }
    };
    assert.equal(storedInvoiceGrandTotal(invoice), 320);
    const after = invoiceTotalsAfterLinkedCollectionPayment(invoice, 50);
    assert.equal(after.balance, 270);
  });
});

describe('PUT /collections invoice reconciliation', () => {
  it('1: edit amount on linked collection (same invoice)', () => {
    const inv = mkInvoice('inv1', 100);
    const map = new Map([['inv1', inv]]);
    applyCollectionToInvoice(inv, { amount: 50, discount: 0 });
    assert.equal(inv.totals.paid, 50);

    applyPutInvoiceReconciliation(
      map,
      'inv1',
      'inv1',
      { amount: 50, discount: 0 },
      { amount: 80, discount: 0 }
    );
    assert.equal(inv.totals.paid, 80);
    assert.equal(inv.totals.balance, inv.totals.grandTotal - 80);
  });

  it('2: move collection from one invoice to another', () => {
    const invA = mkInvoice('invA', 50);
    const invB = mkInvoice('invB', 0);
    const map = new Map([
      ['invA', invA],
      ['invB', invB]
    ]);
    applyCollectionToInvoice(invA, { amount: 60, discount: 0 });
    assert.equal(invA.totals.paid, 60);

    applyPutInvoiceReconciliation(
      map,
      'invA',
      'invB',
      { amount: 60, discount: 0 },
      { amount: 60, discount: 0 }
    );
    assert.equal(invA.totals.paid, 0);
    assert.equal(invA.totals.balance, invA.totals.grandTotal);
    assert.equal(invB.totals.paid, 60);
    assert.equal(invB.totals.balance, invB.totals.grandTotal - 60);
  });

  it('3: remove invoice link', () => {
    const inv = mkInvoice('inv1', 100);
    const map = new Map([['inv1', inv]]);
    applyCollectionToInvoice(inv, { amount: 40, discount: 0 });

    applyPutInvoiceReconciliation(
      map,
      'inv1',
      null,
      { amount: 40, discount: 0 },
      { amount: 40, discount: 0 }
    );
    assert.equal(inv.totals.paid, 0);
    assert.equal(inv.totals.balance, inv.totals.grandTotal);
  });

  it('4: link previously unlinked collection to invoice', () => {
    const inv = mkInvoice('inv1', 100);
    const map = new Map([['inv1', inv]]);

    applyPutInvoiceReconciliation(
      map,
      null,
      'inv1',
      { amount: 35, discount: 0 },
      { amount: 35, discount: 0 }
    );
    assert.equal(inv.totals.paid, 35);
    assert.equal(inv.totals.balance, inv.totals.grandTotal - 35);
  });

  it('5: edit without changing invoice or amount is a no-op on invoices', () => {
    const inv = mkInvoice('inv1', 0);
    const map = new Map([['inv1', inv]]);
    applyCollectionToInvoice(inv, { amount: 25, discount: 0 });
    const snapshot = { ...inv.totals };

    applyPutInvoiceReconciliation(
      map,
      'inv1',
      'inv1',
      { amount: 25, discount: 0 },
      { amount: 25, discount: 0 }
    );
    assert.deepEqual(inv.totals, snapshot);
  });

  it('6: delete collection after prior edit uses final applied amount', () => {
    const inv = mkInvoice('inv1', 100);
    applyCollectionToInvoice(inv, { amount: 50, discount: 0 });
    applyPutInvoiceReconciliation(
      new Map([['inv1', inv]]),
      'inv1',
      'inv1',
      { amount: 50, discount: 0 },
      { amount: 70, discount: 10 }
    );
    assert.equal(inv.totals.paid, 60);

    reverseCollectionOnInvoice(inv, { amount: 70, discount: 10 });
    assert.equal(inv.totals.paid, 0);
    assert.equal(inv.totals.balance, inv.totals.grandTotal);
  });

  it('7: invoices with previous balances use grand total on PUT', () => {
    const inv = invoiceWithPreviousBalance();
    const map = new Map([['inv1', { ...inv, _id: 'inv1' }]]);
    const invoice = map.get('inv1');
    applyCollectionToInvoice(invoice, { amount: 20, discount: 0 });

    applyPutInvoiceReconciliation(
      map,
      'inv1',
      'inv1',
      { amount: 20, discount: 0 },
      { amount: 50, discount: 0 }
    );
    assert.equal(invoice.totals.paid, 50);
    assert.equal(invoice.totals.balance, 270);
  });

  it('8: legacy invoice missing grandTotal on target invoice after link', () => {
    const legacy = {
      _id: 'leg',
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      totals: { previousBalance: 100, paid: 0, total: 223, balance: 320 }
    };
    const map = new Map([['leg', legacy]]);

    applyPutInvoiceReconciliation(
      map,
      null,
      'leg',
      { amount: 0, discount: 0 },
      { amount: 30, discount: 0 }
    );
    assert.equal(legacy.totals.paid, 30);
    assert.equal(legacy.totals.balance, 290);
  });

  it('preserves other independent linked collections on same invoice', () => {
    const inv = mkInvoice('inv1', 0);
    applyCollectionToInvoice(inv, { amount: 100, discount: 0 });
    applyCollectionToInvoice(inv, { amount: 25, discount: 0 });
    assert.equal(inv.totals.paid, 125);

    applyPutInvoiceReconciliation(
      new Map([['inv1', inv]]),
      'inv1',
      'inv1',
      { amount: 25, discount: 0 },
      { amount: 40, discount: 0 }
    );
    assert.equal(inv.totals.paid, 140);
    assert.equal(inv.totals.balance, inv.totals.grandTotal - 140);
  });

  it('move collection updates amount on new invoice when amount also changes', () => {
    const invA = mkInvoice('invA', 0);
    const invB = mkInvoice('invB', 100);
    const map = new Map([
      ['invA', invA],
      ['invB', invB]
    ]);
    applyCollectionToInvoice(invA, { amount: 50, discount: 0 });

    applyPutInvoiceReconciliation(
      map,
      'invA',
      'invB',
      { amount: 50, discount: 0 },
      { amount: 70, discount: 10 }
    );
    assert.equal(invA.totals.paid, 0);
    assert.equal(invB.totals.paid, 60);
  });
});

describe('planLinkedCollectionPutInvoiceDeltas', () => {
  it('orders old invoice before new when ids differ', () => {
    const deltas = planLinkedCollectionPutInvoiceDeltas('a', 'b', 10, 20);
    assert.equal(deltas.length, 2);
    assert.equal(deltas[0].invoiceId, 'a');
    assert.equal(deltas[0].paidDelta, -10);
    assert.equal(deltas[1].invoiceId, 'b');
    assert.equal(deltas[1].paidDelta, 20);
  });
});

describe('customer financials unchanged by collection invoice helper', () => {
  const financialRefDate = new Date('2026-03-15T15:00:00Z');

  it('adds unlinked collections once and skips linked collections', () => {
    const customers = [{ _id: 'c1', name: 'Test' }];
    const invoiceRows = [
      {
        _id: 'inv1',
        customerId: 'c1',
        issuedAt: '2026-03-15',
        totals: { total: 100, paid: 30, grandTotal: 100, balance: 70 }
      }
    ];
    const invoices = indexInvoicesByCustomer(invoiceRows);
    const unlinked = indexCollectionAmountsByCustomer([
      { customerId: 'c1', amount: 20, discount: 0 }
    ]);
    const [row] = buildCustomerFinancials(customers, invoices, unlinked, financialRefDate);
    assert.equal(row.receivedAmount, 50);
    assert.equal(row.balance, 50);

    const linkedOnly = indexCollectionAmountsByCustomer(
      [{ customerId: 'c1', invoiceId: 'inv1', amount: 30, discount: 0 }],
      new Set(['inv1'])
    );
    const [linkedRow] = buildCustomerFinancials(customers, invoices, linkedOnly, financialRefDate);
    assert.equal(linkedRow.receivedAmount, 30);
    assert.equal(linkedRow.balance, 70);
  });
});