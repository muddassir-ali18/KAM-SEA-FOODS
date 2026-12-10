import {
  applyCanonicalInvoiceTotals,
  uniqueInvoiceIdsFromDeltas
} from './invoiceCanonicalFinancials.js';

/**
 * Non-transactional canonical invoice recompute after linked collection changes.
 */
export async function applyInvoiceLinkedCollectionDeltasSequential(deltas) {
  const invoiceIds = uniqueInvoiceIdsFromDeltas(deltas);
  for (const invoiceId of invoiceIds) {
    await applyCanonicalInvoiceTotals(invoiceId, { receiptMutationAuthorized: true });
  }
}