import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReceiptReference, ReceiptReferenceInvalidError } from './utils/receiptIdentity.js';

describe('normalizeReceiptReference', () => {
  it('treats blank values as no reference', () => {
    assert.equal(normalizeReceiptReference(undefined), null);
    assert.equal(normalizeReceiptReference(null), null);
    assert.equal(normalizeReceiptReference(''), null);
    assert.equal(normalizeReceiptReference('   '), null);
  });

  it('normalizes case and whitespace without inventing a value', () => {
    assert.equal(normalizeReceiptReference('  utr 12  '), 'UTR 12');
  });

  it('rejects an overlong reference', () => {
    assert.throws(() => normalizeReceiptReference('a'.repeat(129)), ReceiptReferenceInvalidError);
  });
});
