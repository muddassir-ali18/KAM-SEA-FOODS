import ReceiptIdentity from '../models/ReceiptIdentity.js';

const MAX_REFERENCE_LENGTH = 128;

export class ReceiptReferenceInvalidError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ReceiptReferenceInvalidError';
    this.statusCode = 400;
  }
}

export class ReceiptReferenceConflictError extends Error {
  constructor() {
    super(
      'This receipt reference is already recorded. The same receipt cannot be entered again as a Payment or a Collection.'
    );
    this.name = 'ReceiptReferenceConflictError';
    this.statusCode = 409;
  }
}

/**
 * Explicit client reference only. Blank means "no identity" — nothing is invented.
 * Comparison is trimmed, internal whitespace collapsed, and uppercased.
 */
export function normalizeReceiptReference(value) {
  if (value == null) return null;
  const trimmed = String(value).trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  if (trimmed.length > MAX_REFERENCE_LENGTH) {
    throw new ReceiptReferenceInvalidError('Receipt reference must be at most 128 characters');
  }
  return trimmed.toUpperCase();
}

function isDuplicateKeyError(err) {
  if (err?.code === 11000 || err?.codeName === 'DuplicateKey') return true;
  if (Array.isArray(err?.writeErrors) && err.writeErrors.some((entry) => entry.code === 11000)) {
    return true;
  }
  return false;
}

/**
 * Claim a client-supplied receipt reference inside the caller's transaction when a session is passed.
 * Returns null when the client did not supply a reference.
 */
export async function claimReceiptIdentity({
  receiptReference,
  sourceType,
  sourceId,
  invoiceId = null,
  customerId = null,
  session
} = {}) {
  const reference = normalizeReceiptReference(receiptReference);
  if (!reference || !sourceId) return null;

  const doc = {
    reference,
    sourceType,
    sourceId,
    invoiceId: invoiceId || null,
    customerId: customerId || null
  };

  try {
    const created = await ReceiptIdentity.create([doc], session ? { session } : {});
    return created[0];
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ReceiptReferenceConflictError();
    }
    throw err;
  }
}
