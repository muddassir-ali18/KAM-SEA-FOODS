import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseCurrencyAmount, parseLineItems, parsePaymentType } from './currencyQty.js';

describe('parseCurrencyAmount', () => {
  it('parses rupees suffix', () => {
    assert.equal(parseCurrencyAmount('250 rupees'), 250);
  });

  it('parses lakh', () => {
    assert.equal(parseCurrencyAmount('2 lakh'), 200000);
  });

  it('parses thousand', () => {
    assert.equal(parseCurrencyAmount('3 thousand'), 3000);
  });
});

describe('parseLineItems', () => {
  it('parses qty product and rate', () => {
    const items = parseLineItems('add 3 kilos of chicken at 240 rupees');
    assert.ok(items.length >= 1);
    const line = items.find((i) => /chicken/i.test(i.description));
    assert.ok(line);
    assert.equal(line.qty, 3);
    assert.equal(line.price, 240);
  });
});

describe('parsePaymentType', () => {
  it('detects credit', () => {
    assert.equal(parsePaymentType('put this on credit'), 'credit');
    assert.equal(parsePaymentType('idha credit la podu'), 'credit');
  });

  it('detects cash sale phrase', () => {
    assert.equal(parsePaymentType('cash sale today'), 'cash_sale');
  });
});