import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { CollectionVersionConflictError } from './utils/collectionVersionConflict.js';
import {
  customerPayloadTouchesManualFinancials,
  CUSTOMER_MANUAL_FINANCIAL_FIELDS
} from './utils/customerFinancialConcurrency.js';

describe('CollectionVersionConflictError', () => {
  it('maps to HTTP 409', () => {
    const err = new CollectionVersionConflictError();
    assert.equal(err.statusCode, 409);
  });
});

describe('customerPayloadTouchesManualFinancials', () => {
  it('detects manual financial keys only', () => {
    assert.equal(customerPayloadTouchesManualFinancials({ name: 'A' }), false);
    assert.equal(
      customerPayloadTouchesManualFinancials({ name: 'A', manualReceivedAmount: 10 }),
      true
    );
    for (const field of CUSTOMER_MANUAL_FINANCIAL_FIELDS) {
      assert.equal(customerPayloadTouchesManualFinancials({ [field]: 1 }), true);
    }
  });
});