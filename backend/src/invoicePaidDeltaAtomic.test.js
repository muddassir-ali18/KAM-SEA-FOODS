import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  invoiceHasStoredGrandTotal,
  InvoiceVersionConflictError
} from './utils/invoicePaidDeltaAtomic.js';
import {
  invoiceTotalsAfterLinkedCollectionDelta,
  invoiceTotalsAfterLinkedCollectionPayment
} from './utils/invoiceFinancials.js';

describe('invoiceHasStoredGrandTotal', () => {
  it('treats explicit zero as stored', () => {
    assert.equal(invoiceHasStoredGrandTotal({ grandTotal: 0 }), true);
  });

  it('treats null and undefined as legacy missing', () => {
    assert.equal(invoiceHasStoredGrandTotal({ grandTotal: null }), false);
    assert.equal(invoiceHasStoredGrandTotal({}), false);
  });

  it('treats positive grandTotal as stored', () => {
    assert.equal(invoiceHasStoredGrandTotal({ grandTotal: 320 }), true);
  });
});

describe('InvoiceVersionConflictError', () => {
  it('exposes HTTP 409', () => {
    const err = new InvoiceVersionConflictError('abc');
    assert.equal(err.statusCode, 409);
  });
});

describe('balance math parity (grandTotal branch)', () => {
  it('calculates balance from updated paid', () => {
    const totals = invoiceTotalsAfterLinkedCollectionPayment(
      { totals: { grandTotal: 320, previousBalance: 100 } },
      50
    );
    assert.equal(totals.paid, 50);
    assert.equal(totals.balance, 270);
    assert.equal(totals.totalBalance, 270);
  });

  it('floors paid at zero on decrease via delta helper', () => {
    const totals = invoiceTotalsAfterLinkedCollectionDelta(
      { totals: { grandTotal: 100, paid: 30 } },
      -50
    );
    assert.equal(totals.paid, 0);
    assert.equal(totals.balance, 100);
  });
});