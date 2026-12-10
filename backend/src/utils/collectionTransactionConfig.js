import mongoose from 'mongoose';

export function isCollectionTransactionsEnabled() {
  const v = process.env.COLLECTION_USE_TRANSACTIONS;
  return v === 'true' || v === '1';
}

/** When ON, collection POST/PUT/DELETE must use MongoDB transactions (fail closed, no sequential fallback). */
export function isCollectionRequireTransactions() {
  const v = process.env.COLLECTION_REQUIRE_TRANSACTIONS;
  return v === 'true' || v === '1';
}

export function useCollectionFinancialTransactionPath() {
  return isCollectionRequireTransactions() || isCollectionTransactionsEnabled();
}

/**
 * One-time startup warning when production runs without txn-backed financial mutations.
 * Does not change behavior — operators must set env vars on the host.
 */
export function logProductionFinancialTransactionConfiguration() {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }
  if (isCollectionRequireTransactions() && !isCollectionTransactionsEnabled()) {
    console.error(
      '[collection-txn] MISCONFIGURED: COLLECTION_REQUIRE_TRANSACTIONS is set but COLLECTION_USE_TRANSACTIONS is not'
    );
    return;
  }
  if (!useCollectionFinancialTransactionPath()) {
    console.warn(
      '[collection-txn] Production financial mutations are using the non-transactional path. Set COLLECTION_USE_TRANSACTIONS=true on a replica set (and COLLECTION_REQUIRE_TRANSACTIONS=true for fail-closed).'
    );
  }
}

export class TransactionsNotAvailableError extends Error {
  constructor(message = 'MongoDB transactions are not available for collection operations') {
    super(message);
    this.name = 'TransactionsNotAvailableError';
    this.statusCode = 503;
  }
}

let capabilityCache = null;

function isTransientTransactionError(err) {
  if (!err) return false;
  const labels = err.errorLabels || err.errorLabelSet;
  if (labels && (labels.has?.('TransientTransactionError') || labels.has?.('UnknownTransactionCommitResult'))) {
    return true;
  }
  if (err.code === 112 || err.codeName === 'WriteConflict') {
    return true;
  }
  return false;
}

export { isTransientTransactionError };

/**
 * When COLLECTION_USE_TRANSACTIONS is enabled, verify replica-set transactions once per process.
 */
/**
 * Call before collection financial mutations. When COLLECTION_REQUIRE_TRANSACTIONS is ON,
 * rejects with 503 if COLLECTION_USE_TRANSACTIONS is OFF or replica-set transactions are unavailable.
 */
export async function assertCollectionFinancialMutationsAllowed() {
  if (isCollectionRequireTransactions() && !isCollectionTransactionsEnabled()) {
    const message =
      'Collection financial mutations require MongoDB transactions (COLLECTION_REQUIRE_TRANSACTIONS is enabled but COLLECTION_USE_TRANSACTIONS is not)';
    console.warn('[collection-txn] blocked mutation: require-without-use');
    throw new TransactionsNotAvailableError(message);
  }
  if (useCollectionFinancialTransactionPath()) {
    await ensureCollectionTransactionsReady();
  }
}

export async function ensureCollectionTransactionsReady() {
  if (!useCollectionFinancialTransactionPath()) {
    return;
  }
  if (capabilityCache === true) {
    return;
  }
  if (capabilityCache === false) {
    throw new TransactionsNotAvailableError();
  }

  if (mongoose.connection.readyState !== 1) {
    throw new TransactionsNotAvailableError('Database is not connected');
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await mongoose.connection.db.admin().command({ ping: 1 });
    });
    capabilityCache = true;
  } catch (_err) {
    capabilityCache = false;
    console.warn('[collection-txn] capability probe failed');
    throw new TransactionsNotAvailableError();
  } finally {
    await session.endSession();
  }
}

export function resetCollectionTransactionCapabilityCacheForTests() {
  capabilityCache = null;
}

/** Test-only: simulate a prior failed capability probe. */
export function setCollectionTransactionCapabilityCacheForTests(value) {
  capabilityCache = value;
}

const MAX_TRANSACTION_ATTEMPTS = 3;

/**
 * Run financial work in a MongoDB transaction with bounded retries for transient conflicts.
 */
export async function runCollectionFinancialTransaction(work) {
  let lastError;

  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt++) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } catch (err) {
      lastError = err;
      if (err?.statusCode === 409 || err?.statusCode === 400 || err?.statusCode === 404) {
        throw err;
      }
      if (!isTransientTransactionError(err) || attempt >= MAX_TRANSACTION_ATTEMPTS) {
        throw err;
      }
    } finally {
      await session.endSession();
    }
  }

  throw lastError;
}

/** Shared gate for Payment and Collection invoice financial mutations. */
export const assertInvoiceFinancialMutationsAllowed = assertCollectionFinancialMutationsAllowed;

/** Shared transactional runner for Payment and Collection financial writes. */
export const runInvoiceFinancialTransaction = runCollectionFinancialTransaction;