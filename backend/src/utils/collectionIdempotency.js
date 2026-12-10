import crypto from 'crypto';
import Collection from '../models/Collection.js';
import {
  assertCollectionFinancialMutationsAllowed,
  runCollectionFinancialTransaction,
  useCollectionFinancialTransactionPath
} from './collectionTransactionConfig.js';
import {
  postCollectionFinancialSequential,
  postCollectionFinancialTransactional
} from './collectionFinancialTransaction.js';
import { normalizeReceiptReference } from './receiptIdentity.js';

const MAX_KEY_LENGTH = 128;
const KEY_PATTERN = /^[A-Za-z0-9._-]+$/;

export class IdempotencyPayloadConflictError extends Error {
  constructor() {
    super('Idempotency-Key was already used with a different request payload');
    this.name = 'IdempotencyPayloadConflictError';
    this.statusCode = 409;
  }
}

export function normalizeInvoiceIdForHash(invoiceId) {
  if (invoiceId == null || invoiceId === '') return null;
  const s = String(invoiceId).trim();
  return s === '' ? null : s;
}

/**
 * Deterministic fingerprint of validated POST body (excludes header, tokens, server fields).
 */
export function hashCollectionCreatePayload(value, normalizedInvoiceId) {
  const paymentDate =
    value.paymentDate != null && value.paymentDate !== ''
      ? new Date(value.paymentDate).toISOString()
      : null;

  const receiptReference = normalizeReceiptReference(value.receiptReference);
  const canonical = {
    amount: Number(value.amount),
    customerId: String(value.customerId),
    discount: Number(value.discount ?? 0),
    invoiceId: normalizedInvoiceId,
    notes: value.notes ?? '',
    paymentDate,
    paymentMethod: value.paymentMethod || 'cash'
  };
  if (receiptReference) canonical.receiptReference = receiptReference;

  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

export function parseIdempotencyKeyHeader(headerValue) {
  if (headerValue == null || headerValue === '') {
    return { key: null };
  }
  const key = String(headerValue).trim();
  if (key.length === 0) {
    return { key: null };
  }
  if (key.length > MAX_KEY_LENGTH) {
    return { error: 'Idempotency-Key must be at most 128 characters' };
  }
  if (!KEY_PATTERN.test(key)) {
    return { error: 'Invalid Idempotency-Key format' };
  }
  return { key };
}

function assertMatchingHash(existing, requestHash) {
  if (!existing?.requestHash || existing.requestHash !== requestHash) {
    throw new IdempotencyPayloadConflictError();
  }
}

async function findIdempotentCollection(enteredBy, idempotencyKey, session) {
  const q = Collection.findOne({ enteredBy, idempotencyKey });
  if (session) q.session(session);
  return q;
}

function isDuplicateKeyError(err) {
  return err?.code === 11000 || err?.codeName === 'DuplicateKey';
}

async function loadReplayResult(enteredBy, idempotencyKey, requestHash, session) {
  const existing = await findIdempotentCollection(enteredBy, idempotencyKey, session);
  if (!existing) {
    throw new Error('Duplicate key race but record not found');
  }
  assertMatchingHash(existing, requestHash);
  return { collection: existing, replay: true };
}

async function createCollectionFinancials(collectionData, appliedAmount, linkedInvoiceId, session) {
  if (session) {
    const doc = await postCollectionFinancialTransactional(
      collectionData,
      appliedAmount,
      linkedInvoiceId,
      session
    );
    return { collection: doc, replay: false };
  }
  const doc = await postCollectionFinancialSequential(
    collectionData,
    appliedAmount,
    linkedInvoiceId
  );
  return { collection: doc, replay: false };
}

async function postWithIdempotencyInsideSession({
  collectionData,
  appliedAmount,
  linkedInvoiceId,
  idempotencyKey,
  requestHash,
  session
}) {
  const enteredBy = collectionData.enteredBy;

  const inTxn = await findIdempotentCollection(enteredBy, idempotencyKey, session);
  if (inTxn) {
    assertMatchingHash(inTxn, requestHash);
    return { collection: inTxn, replay: true };
  }

  const dataWithIdempotency = {
    ...collectionData,
    idempotencyKey,
    requestHash
  };

  try {
    return await createCollectionFinancials(
      dataWithIdempotency,
      appliedAmount,
      linkedInvoiceId,
      session
    );
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return loadReplayResult(enteredBy, idempotencyKey, requestHash, session);
    }
    throw err;
  }
}

/**
 * Create collection with optional idempotency (respects COLLECTION_REQUIRE_TRANSACTIONS).
 */
export async function postCollectionWithFinancials({
  collectionData,
  appliedAmount,
  linkedInvoiceId,
  idempotencyKey,
  requestHash
}) {
  if (idempotencyKey) {
    const enteredBy = collectionData.enteredBy;
    const existing = await findIdempotentCollection(enteredBy, idempotencyKey);
    if (existing) {
      assertMatchingHash(existing, requestHash);
      return { collection: existing, replay: true };
    }
  }

  await assertCollectionFinancialMutationsAllowed();

  if (!idempotencyKey) {
    if (useCollectionFinancialTransactionPath()) {
      const doc = await runCollectionFinancialTransaction((session) =>
        postCollectionFinancialTransactional(collectionData, appliedAmount, linkedInvoiceId, session)
      );
      return { collection: doc, replay: false };
    }
    const doc = await postCollectionFinancialSequential(
      collectionData,
      appliedAmount,
      linkedInvoiceId
    );
    return { collection: doc, replay: false };
  }

  if (useCollectionFinancialTransactionPath()) {
    return runCollectionFinancialTransaction((session) =>
      postWithIdempotencyInsideSession({
        collectionData,
        appliedAmount,
        linkedInvoiceId,
        idempotencyKey,
        requestHash,
        session
      })
    );
  }

  return postWithIdempotencyInsideSession({
    collectionData,
    appliedAmount,
    linkedInvoiceId,
    idempotencyKey,
    requestHash,
    session: null
  });
}