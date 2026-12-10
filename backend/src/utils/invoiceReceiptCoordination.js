import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Collection from '../models/Collection.js';
export class InvoiceNotFoundError extends Error {
  constructor() {
    super('Invoice not found');
    this.name = 'InvoiceNotFoundError';
    this.statusCode = 404;
  }
}

export const INVOICE_DELETION_RECEIPT_CONFLICT_MESSAGE =
  'Invoice cannot be deleted because it has Payment or Collection receipts. Reverse or resolve those receipts through an approved process before deleting the invoice.';

export class InvoiceDeletionReceiptConflictError extends Error {
  constructor() {
    super(INVOICE_DELETION_RECEIPT_CONFLICT_MESSAGE);
    this.name = 'InvoiceDeletionReceiptConflictError';
    this.statusCode = 409;
  }
}

function toObjectId(invoiceId) {
  if (invoiceId instanceof mongoose.Types.ObjectId) return invoiceId;
  return new mongoose.Types.ObjectId(String(invoiceId));
}

/**
 * Serialize all receipt and deletion writers on the invoice document (__v bump).
 * Competing MongoDB transactions block on this update until the other txn completes.
 */
export async function claimInvoiceFinancialSerialization(invoiceId, session) {
  const options = { new: true };
  if (session) {
    options.session = session;
  }
  const updated = await Invoice.findOneAndUpdate(
    { _id: toObjectId(invoiceId) },
    { $inc: { __v: 1 } },
    options
  );
  if (!updated) {
    throw new InvoiceNotFoundError();
  }
  return updated;
}

export async function countLinkedReceiptsForInvoice(invoiceId, session) {
  const oid = toObjectId(invoiceId);
  const payQ = Payment.countDocuments({ invoiceId: oid });
  const colQ = Collection.countDocuments({ invoiceId: oid });
  if (session) {
    payQ.session(session);
    colQ.session(session);
  }
  const [paymentCount, collectionCount] = await Promise.all([payQ, colQ]);
  return Number(paymentCount) + Number(collectionCount);
}

/** Stable order to avoid deadlocks when multiple invoices participate in one txn. */
export async function claimInvoicesForReceiptCoordination(invoiceIds, session) {
  const sorted = [...new Set((invoiceIds || []).filter(Boolean).map((id) => String(id)))].sort();
  for (const invoiceId of sorted) {
    await claimInvoiceFinancialSerialization(invoiceId, session);
  }
  return sorted;
}

/**
 * Integration-test-only checkpoints inside coordinated invoice delete.
 */
export async function invoiceDeleteFinancialTestCheckpoint(step) {
  const hook = globalThis.__INVOICE_DELETE_FINANCIAL_TEST_HOOK__;
  if (hook?.holdAt === step) {
    if (typeof hook.entered === 'function') hook.entered();
    if (hook.release) await hook.release;
  }
  if (!hook || hook.failAt !== step) {
    return;
  }
  const err = hook.error ?? new Error(`Invoice delete financial test checkpoint: ${step}`);
  throw err;
}