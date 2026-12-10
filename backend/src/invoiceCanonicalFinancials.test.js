import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalInvoiceBalance,
  derivePaymentStatus,
  hasUnexplainedStoredCustomerPaid,
  resolveCanonicalPaid,
  uniqueInvoiceIdsFromDeltas
} from './utils/invoiceCanonicalFinancials.js';

const cashFixtures = JSON.parse(
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../test/fixtures/c4c-cash-invoices.json'),
    'utf8'
  )
);

describe('invoiceCanonicalFinancials helpers', () => {
  it('uniqueInvoiceIdsFromDeltas deduplicates invoice ids', () => {
    const ids = uniqueInvoiceIdsFromDeltas([
      { invoiceId: 'a', paidDelta: 1 },
      { invoiceId: 'a', paidDelta: 2 },
      { invoiceId: 'b', paidDelta: 3 }
    ]);
    assert.equal(ids.length, 2);
    assert.ok(ids.includes('a'));
    assert.ok(ids.includes('b'));
  });

  it('uniqueInvoiceIdsFromDeltas skips empty invoice ids', () => {
    const ids = uniqueInvoiceIdsFromDeltas([
      { invoiceId: '', paidDelta: 1 },
      { invoiceId: null, paidDelta: 2 },
      { invoiceId: 'c', paidDelta: 3 }
    ]);
    assert.deepEqual(ids, ['c']);
  });
});

describe('canonical invoice paid', () => {
  it('adds payments and linked collection applied amounts without flooring an overpayment', () => {
    const paid = resolveCanonicalPaid({
      customerId: 'cust',
      storedPaid: 999,
      paymentCount: 2,
      collectionCount: 1,
      paymentSum: 70,
      collectionSum: 45.005
    });
    assert.equal(paid, 115.01);
    assert.equal(canonicalInvoiceBalance(100, paid), -15.01);
  });

  it('keeps stored paid only for a cash invoice with no receipts', () => {
    assert.equal(resolveCanonicalPaid({ customerId: null, storedPaid: 4500, paymentCount: 0, collectionCount: 0 }), 4500);
    assert.equal(resolveCanonicalPaid({ customerId: null, storedPaid: 0, paymentCount: 0, collectionCount: 0 }), 0);
    assert.equal(
      resolveCanonicalPaid({ customerId: null, storedPaid: 80, paymentCount: 1, collectionCount: 0, paymentSum: 50 }),
      50
    );
    assert.equal(
      resolveCanonicalPaid({ customerId: 'cust', storedPaid: 80, paymentCount: 0, collectionCount: 0 }),
      0
    );
  });

  it('preserves the 47 reconciled cash invoices without inventing receipts', () => {
    assert.equal(cashFixtures.length, 47);
    const paidSum = cashFixtures.reduce((sum, row) => sum + row.paid, 0);
    assert.equal(paidSum, 102045);
    for (const row of cashFixtures) {
      const paid = resolveCanonicalPaid({
        customerId: null,
        storedPaid: row.paid,
        paymentCount: 0,
        collectionCount: 0
      });
      assert.equal(paid, row.paid);
      assert.equal(canonicalInvoiceBalance(row.grandTotal, paid), row.balance);
    }
  });

  it('detects unexplained stored paid on customer invoices without receipts', () => {
    const invoice = { customerId: 'abc', totals: { paid: 50 } };
    assert.equal(hasUnexplainedStoredCustomerPaid(invoice, 0, 0, 0), true);
    assert.equal(hasUnexplainedStoredCustomerPaid(invoice, 1, 0, 40), false);
    assert.equal(hasUnexplainedStoredCustomerPaid({ customerId: null, totals: { paid: 50 } }, 0, 0, 0), false);
  });

  it('does not let a paid status invent a settled amount', () => {
    assert.equal(derivePaymentStatus('draft', 200, 0), 'draft');
    assert.equal(derivePaymentStatus('paid', 200, 0), 'sent');
    assert.equal(derivePaymentStatus('paid', 200, 50), 'partial');
    assert.equal(derivePaymentStatus('sent', 200, 250), 'paid');
    assert.equal(derivePaymentStatus('overdue', 200, 0), 'overdue');
  });
});