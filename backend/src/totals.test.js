import { describe, it } from 'node:test';
import assert from 'node:assert';
import { calcTotals } from './utils/totals.js';

describe('calcTotals', () => {
  it('calculates subtotal, tax, total, balance', () => {
    const items = [
      { qty: 2, price: 50, tax: 5 },
      { qty: 1, price: 100, tax: 10 }
    ];
    const totals = calcTotals(items);
    assert.equal(totals.subtotal, 200);
    assert.equal(totals.tax, 20);
    assert.equal(totals.total, 220);
    assert.equal(totals.balance, 220);
  });
});

