import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCollectionFinancialMutationsAllowed,
  isCollectionRequireTransactions,
  isCollectionTransactionsEnabled,
  resetCollectionTransactionCapabilityCacheForTests,
  setCollectionTransactionCapabilityCacheForTests,
  TransactionsNotAvailableError,
  useCollectionFinancialTransactionPath
} from './utils/collectionTransactionConfig.js';

describe('isCollectionTransactionsEnabled', () => {
  const prev = process.env.COLLECTION_USE_TRANSACTIONS;

  afterEach(() => {
    if (prev === undefined) {
      delete process.env.COLLECTION_USE_TRANSACTIONS;
    } else {
      process.env.COLLECTION_USE_TRANSACTIONS = prev;
    }
    resetCollectionTransactionCapabilityCacheForTests();
  });

  it('defaults to off', () => {
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    assert.equal(isCollectionTransactionsEnabled(), false);
  });

  it('enables on true or 1', () => {
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    assert.equal(isCollectionTransactionsEnabled(), true);
    process.env.COLLECTION_USE_TRANSACTIONS = '1';
    assert.equal(isCollectionTransactionsEnabled(), true);
  });
});

describe('isCollectionRequireTransactions', () => {
  const prevRequire = process.env.COLLECTION_REQUIRE_TRANSACTIONS;
  const prevUse = process.env.COLLECTION_USE_TRANSACTIONS;

  afterEach(() => {
    if (prevRequire === undefined) {
      delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    } else {
      process.env.COLLECTION_REQUIRE_TRANSACTIONS = prevRequire;
    }
    if (prevUse === undefined) {
      delete process.env.COLLECTION_USE_TRANSACTIONS;
    } else {
      process.env.COLLECTION_USE_TRANSACTIONS = prevUse;
    }
    resetCollectionTransactionCapabilityCacheForTests();
  });

  it('defaults to off', () => {
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    assert.equal(isCollectionRequireTransactions(), false);
  });

  it('useCollectionFinancialTransactionPath when require on even if use off', () => {
    process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    assert.equal(useCollectionFinancialTransactionPath(), true);
  });
});

describe('assertCollectionFinancialMutationsAllowed', () => {
  const prevRequire = process.env.COLLECTION_REQUIRE_TRANSACTIONS;
  const prevUse = process.env.COLLECTION_USE_TRANSACTIONS;

  afterEach(() => {
    if (prevRequire === undefined) delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    else process.env.COLLECTION_REQUIRE_TRANSACTIONS = prevRequire;
    if (prevUse === undefined) delete process.env.COLLECTION_USE_TRANSACTIONS;
    else process.env.COLLECTION_USE_TRANSACTIONS = prevUse;
    resetCollectionTransactionCapabilityCacheForTests();
  });

  it('fails closed with 503 when REQUIRE is on but USE is off', async () => {
    process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    await assert.rejects(
      () => assertCollectionFinancialMutationsAllowed(),
      (err) => err instanceof TransactionsNotAvailableError && err.statusCode === 503
    );
  });

  it('fails closed when USE is on but capability probe previously failed', async () => {
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    setCollectionTransactionCapabilityCacheForTests(false);
    await assert.rejects(
      () => assertCollectionFinancialMutationsAllowed(),
      (err) => err instanceof TransactionsNotAvailableError && err.statusCode === 503
    );
  });

  it('allows when neither REQUIRE nor USE is set', async () => {
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    await assertCollectionFinancialMutationsAllowed();
  });
});