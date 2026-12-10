import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  assertCollectionCustomerIdUnchanged,
  validateLinkedCollectionInvoice
} from './utils/collectionOwnership.js';

const customerA = new mongoose.Types.ObjectId().toString();
const customerB = new mongoose.Types.ObjectId().toString();
const invoiceA = new mongoose.Types.ObjectId().toString();
const invoiceB = new mongoose.Types.ObjectId().toString();

describe('validateLinkedCollectionInvoice', () => {
  it('allows no invoice link', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, null, async () => null);
    assert.equal(result.ok, true);
  });

  it('allows customer A collection linked to customer A invoice', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, invoiceA, async () => ({
      customerId: customerA
    }));
    assert.equal(result.ok, true);
  });

  it('rejects customer A collection linked to customer B invoice with 400', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, invoiceB, async () => ({
      customerId: customerB
    }));
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.match(result.message, /does not belong/);
  });

  it('rejects cash invoice without customerId with 400', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, invoiceA, async () => ({
      customerId: null
    }));
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.match(result.message, /cash invoice/i);
  });

  it('returns 404 when invoice does not exist', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, invoiceA, async () => null);
    assert.equal(result.ok, false);
    assert.equal(result.status, 404);
  });

  it('returns 400 for invalid invoice ID', async () => {
    let calls = 0;
    const result = await validateLinkedCollectionInvoice(customerA, 'not-an-id', async () => {
      calls += 1;
      return null;
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(calls, 0);
  });

  it('returns 400 for non-24-char object id strings', async () => {
    let calls = 0;
    const result = await validateLinkedCollectionInvoice(customerA, '507f1f77bcf86cd79943901', async () => {
      calls += 1;
      return { customerId: customerA };
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(calls, 0);
  });
});

describe('assertCollectionCustomerIdUnchanged', () => {
  it('allows same customerId on PUT', () => {
    const result = assertCollectionCustomerIdUnchanged(customerA, customerA);
    assert.equal(result.ok, true);
  });

  it('rejects PUT changing customerId with 400', () => {
    const result = assertCollectionCustomerIdUnchanged(customerA, customerB);
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.match(result.message, /cannot be changed/i);
  });
});

describe('PUT invoice reassignment validation', () => {
  it('rejects PUT changing invoice to another customer invoice with 400', async () => {
    const result = await validateLinkedCollectionInvoice(customerA, invoiceB, async () => ({
      customerId: customerB
    }));
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
  });
});