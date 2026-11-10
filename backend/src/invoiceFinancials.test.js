import { describe, it } from 'node:test';
import assert from 'node:assert';
import { buildInvoiceTotals } from './utils/invoiceFinancials.js';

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
