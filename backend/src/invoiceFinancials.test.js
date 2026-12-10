import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  buildInvoiceTotals,
  computePreviousBalanceAtIssue,
  invoiceTotalsAfterLinkedCollectionDelta,
  invoiceTotalsAfterLinkedCollectionPayment,
  outstandingFromStoredTotals,
  planLinkedCollectionPutInvoiceDeltas,
  selectPreviousInvoicesBeforeIssue,
  storedInvoiceGrandTotal
} from './utils/invoiceFinancials.js';

describe('buildInvoiceTotals', () => {
  it('rounds to nearest 0/5 rupee pattern', () => {
    const cases = [
      [223, 220],
      [226, 225],
      [227, 230],
      [229, 230]
    ];
    for (const [raw, expected] of cases) {
      const totals = buildInvoiceTotals({
        items: [{ qty: 1, price: raw }],
        expense: 0,
        previousBalance: 0,
        paid: 0
      });
      assert.equal(totals.billAmount, expected, `expected ${raw} -> ${expected}`);
    }
  });

  it('outstandingFromStoredTotals prefers grandTotal minus paid', () => {
    assert.equal(outstandingFromStoredTotals({ grandTotal: 100, paid: 10, balance: 5 }), 90);
    assert.equal(outstandingFromStoredTotals({ balance: 12 }), 12);
  });

  it('invoiceTotalsAfterLinkedCollectionPayment uses stored grandTotal', () => {
    const invoice = {
      items: [],
      totals: { grandTotal: 320, previousBalance: 100, paid: 50, balance: 270 }
    };
    const result = invoiceTotalsAfterLinkedCollectionPayment(invoice, 150);
    assert.equal(result.paid, 150);
    assert.equal(result.balance, 170);
    assert.equal(result.totalBalance, 170);
  });

  it('storedInvoiceGrandTotal matches buildInvoiceTotals when grandTotal omitted', () => {
    const invoice = {
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      totals: { previousBalance: 50, expense: 0 }
    };
    const expected = buildInvoiceTotals({
      items: invoice.items,
      expense: 0,
      previousBalance: 50,
      paid: 0
    }).grandTotal;
    assert.equal(storedInvoiceGrandTotal(invoice), expected);
  });

  it('invoiceTotalsAfterLinkedCollectionDelta applies payment delta', () => {
    const invoice = { totals: { grandTotal: 200, paid: 40, balance: 160 } };
    const result = invoiceTotalsAfterLinkedCollectionDelta(invoice, 25);
    assert.equal(result.paid, 65);
    assert.equal(result.balance, 135);
  });

  it('planLinkedCollectionPutInvoiceDeltas uses diff on same invoice', () => {
    const deltas = planLinkedCollectionPutInvoiceDeltas('x', 'x', 30, 45);
    assert.deepEqual(deltas, [{ invoiceId: 'x', paidDelta: 15 }]);
  });

  it('applies previous balance after bill round-off', () => {
    const totals = buildInvoiceTotals({
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      previousBalance: 100,
      paid: 50
    });
    assert.equal(totals.billAmount, 220);
    assert.equal(totals.grandTotal, 320);
    assert.equal(totals.totalBalance, 270);
  });
});

describe('getCustomerPreviousBalanceBeforeInvoice logic', () => {
  const mk = (id, issuedAt, totals) => ({
    _id: id,
    issuedAt,
    totals
  });

  it('first invoice uses manualPreviousBalance', () => {
    const all = [mk('i1', '2026-03-15', { balance: 0 })];
    const prev = selectPreviousInvoicesBeforeIssue(all, '2026-03-15', 'i1');
    const amount = computePreviousBalanceAtIssue(prev, { manualPreviousBalance: 500 });
    assert.equal(amount, 500);
  });

  it('multiple prior invoices sum outstanding', () => {
    const all = [
      mk('i1', '2026-03-01', { grandTotal: 200, paid: 50, balance: 150 }),
      mk('i2', '2026-03-10', { balance: 30 })
    ];
    const prev = selectPreviousInvoicesBeforeIssue(all, '2026-03-15', null);
    const amount = computePreviousBalanceAtIssue(prev, {});
    assert.equal(amount, 150 + 30);
  });

  it('excludes current invoice when editing', () => {
    const all = [
      mk('i1', '2026-03-01', { balance: 40 }),
      mk('i2', '2026-03-12', { balance: 20 })
    ];
    const prev = selectPreviousInvoicesBeforeIssue(all, '2026-03-12', 'i2');
    assert.equal(prev.length, 1);
    assert.equal(computePreviousBalanceAtIssue(prev, {}), 40);
  });

  it('ignores manual balance when prior invoices exist', () => {
    const all = [mk('i1', '2026-03-01', { balance: 75 })];
    const prev = selectPreviousInvoicesBeforeIssue(all, '2026-03-20', null);
    const amount = computePreviousBalanceAtIssue(prev, { manualPreviousBalance: 999 });
    assert.equal(amount, 75);
  });

  it('two prior invoices on same calendar day both count before a later issue date', () => {
    const all = [
      mk('i1', '2026-03-10T08:00:00Z', { balance: 10 }),
      mk('i2', '2026-03-10T20:00:00Z', { balance: 20 })
    ];
    const prev = selectPreviousInvoicesBeforeIssue(all, '2026-03-15', null);
    assert.equal(prev.length, 2);
    assert.equal(computePreviousBalanceAtIssue(prev, {}), 30);
  });
});
