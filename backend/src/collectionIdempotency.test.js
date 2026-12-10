import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hashCollectionCreatePayload,
  normalizeInvoiceIdForHash,
  parseIdempotencyKeyHeader
} from './utils/collectionIdempotency.js';

describe('parseIdempotencyKeyHeader', () => {
  it('treats missing header as no key', () => {
    assert.deepEqual(parseIdempotencyKeyHeader(undefined), { key: null });
    assert.deepEqual(parseIdempotencyKeyHeader(''), { key: null });
    assert.deepEqual(parseIdempotencyKeyHeader('   '), { key: null });
  });

  it('accepts valid keys', () => {
    const r = parseIdempotencyKeyHeader(' pay-2024_01.v2 ');
    assert.equal(r.key, 'pay-2024_01.v2');
  });

  it('rejects keys over 128 characters', () => {
    const r = parseIdempotencyKeyHeader('a'.repeat(129));
    assert.ok(r.error);
  });

  it('rejects invalid characters', () => {
    const r = parseIdempotencyKeyHeader('key with spaces');
    assert.ok(r.error);
  });
});

describe('hashCollectionCreatePayload', () => {
  const customerId = '507f1f77bcf86cd799439011';

  it('is stable for equivalent payloads', () => {
    const invoiceId = '507f1f77bcf86cd799439012';
    const a = hashCollectionCreatePayload(
      {
        amount: 100,
        customerId,
        discount: 0,
        invoiceId,
        notes: '',
        paymentDate: '2024-06-01T00:00:00.000Z',
        paymentMethod: 'cash'
      },
      normalizeInvoiceIdForHash(invoiceId)
    );
    const b = hashCollectionCreatePayload(
      {
        amount: 100,
        customerId,
        invoiceId,
        paymentDate: new Date('2024-06-01'),
        paymentMethod: 'cash'
      },
      normalizeInvoiceIdForHash(invoiceId)
    );
    assert.equal(a, b);
  });

  it('keeps the same hash when receipt reference is absent and changes when it is set', () => {
    const base = { amount: 50, customerId, discount: 0, paymentMethod: 'cash' };
    const without = hashCollectionCreatePayload(base, null);
    const blank = hashCollectionCreatePayload({ ...base, receiptReference: '   ' }, null);
    const withRef = hashCollectionCreatePayload({ ...base, receiptReference: ' utr-9 ' }, null);
    assert.equal(without, blank);
    assert.notEqual(without, withRef);
  });

  it('differs when amount changes', () => {
    const base = { amount: 50, customerId, discount: 0, paymentMethod: 'cash' };
    const h1 = hashCollectionCreatePayload(base, null);
    const h2 = hashCollectionCreatePayload({ ...base, amount: 51 }, null);
    assert.notEqual(h1, h2);
  });

  it('normalizes empty invoiceId to null', () => {
    const h1 = hashCollectionCreatePayload(
      { amount: 10, customerId, paymentMethod: 'cash' },
      normalizeInvoiceIdForHash(null)
    );
    const h2 = hashCollectionCreatePayload(
      { amount: 10, customerId, invoiceId: '', paymentMethod: 'cash' },
      normalizeInvoiceIdForHash('')
    );
    assert.equal(h1, h2);
  });
});

describe('normalizeInvoiceIdForHash', () => {
  it('returns null for blank values', () => {
    assert.equal(normalizeInvoiceIdForHash(null), null);
    assert.equal(normalizeInvoiceIdForHash(''), null);
    assert.equal(normalizeInvoiceIdForHash('  '), null);
  });
});

describe('hashCollectionCreatePayload field coverage (C2 safety)', () => {
  const customerId = '507f1f77bcf86cd799439011';
  const invoiceId = '507f1f77bcf86cd799439012';
  const base = {
    amount: 100,
    customerId,
    discount: 5,
    invoiceId,
    notes: 'n',
    paymentDate: '2024-01-01T00:00:00.000Z',
    paymentMethod: 'bank'
  };
  const normInv = normalizeInvoiceIdForHash(invoiceId);
  const baseHash = hashCollectionCreatePayload(base, normInv);

  const fields = [
    ['amount', { ...base, amount: 101 }],
    ['customerId', { ...base, customerId: '507f1f77bcf86cd799439099' }],
    ['discount', { ...base, discount: 6 }],
    ['invoiceId', { ...base, invoiceId: null }, null],
    ['notes', { ...base, notes: 'other' }],
    ['paymentDate', { ...base, paymentDate: '2024-02-01T00:00:00.000Z' }],
    ['paymentMethod', { ...base, paymentMethod: 'upi' }]
  ];

  for (const [field, payload, invOverride] of fields) {
    it(`changes hash when ${field} changes`, () => {
      const inv =
        invOverride !== undefined
          ? normalizeInvoiceIdForHash(invOverride)
          : normInv;
      const h = hashCollectionCreatePayload(payload, inv);
      assert.notEqual(h, baseHash, `expected ${field} to affect fingerprint`);
    });
  }
});