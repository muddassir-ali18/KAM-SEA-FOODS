import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildInvoiceTotals } from './utils/invoiceFinancials.js';

describe('buildInvoiceTotals', () => {
  it('rounds bill amount and applies previous balance to grand total', () => {
    const items = [{ qty: 3, price: 33.33 }];
    const totals = buildInvoiceTotals({
      items,
      expense: 0,
      previousBalance: 100,
      paid: 50
    });
    assert.equal(totals.subtotal, 99.99);
    assert.equal(totals.billAmount, 100);
    assert.ok(Math.abs(totals.roundOff - 0.01) < 0.0001);
    assert.equal(totals.grandTotal, 200);
    assert.equal(totals.totalBalance, 150);
  });

  it('subtracts expense before rounding', () => {
    const totals = buildInvoiceTotals({
      items: [{ qty: 1, price: 1000.4 }],
      expense: 0.4,
      previousBalance: 0,
      paid: 0
    });
    assert.equal(totals.billAmount, 1000);
    assert.equal(totals.roundOff, 0);
  });
});
