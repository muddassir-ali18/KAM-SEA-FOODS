import Invoice from '../models/Invoice.js';
import {
  assertCollectionFinancialMutationsAllowed,
  runCollectionFinancialTransaction,
  TransactionsNotAvailableError,
  useCollectionFinancialTransactionPath
} from './collectionTransactionConfig.js';
import { InvoiceNotFoundError } from './invoiceReceiptCoordination.js';
import {
  claimInvoiceFinancialSerialization,
  countLinkedReceiptsForInvoice,
  InvoiceDeletionReceiptConflictError,
  invoiceDeleteFinancialTestCheckpoint
} from './invoiceReceiptCoordination.js';
import { InvoiceVersionConflictError } from './invoicePaidDeltaAtomic.js';

async function deleteInvoiceInTransaction(invoiceId, session) {
  const invoice = await claimInvoiceFinancialSerialization(invoiceId, session);
  await invoiceDeleteFinancialTestCheckpoint('delete_after_claim');

  const receiptCount = await countLinkedReceiptsForInvoice(invoiceId, session);
  if (receiptCount > 0) {
    throw new InvoiceDeletionReceiptConflictError();
  }

  await invoiceDeleteFinancialTestCheckpoint('delete_before_remove');

  const removed = await Invoice.findOneAndDelete(
    { _id: invoice._id, __v: invoice.__v },
    { session }
  );
  if (!removed) {
    throw new InvoiceVersionConflictError(invoiceId);
  }
  return removed;
}

/**
 * DELETE /invoices/:id — transactional; no sequential fallback (fail closed without replica-set txn).
 */
export async function deleteInvoiceFinancial(invoiceId) {
  await assertCollectionFinancialMutationsAllowed();
  if (!useCollectionFinancialTransactionPath()) {
    throw new TransactionsNotAvailableError(
      'Invoice deletion requires MongoDB transactions (enable COLLECTION_USE_TRANSACTIONS on a replica set)'
    );
  }

  try {
    return await runCollectionFinancialTransaction((session) =>
      deleteInvoiceInTransaction(invoiceId, session)
    );
  } catch (err) {
    if (err instanceof InvoiceNotFoundError) {
      throw err;
    }
    throw err;
  }
}

export { InvoiceDeletionReceiptConflictError, InvoiceNotFoundError, InvoiceVersionConflictError };