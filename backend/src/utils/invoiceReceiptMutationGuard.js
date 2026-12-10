import Invoice from '../models/Invoice.js';
import { roundCustomerMoney } from './customerFinancials.js';
import {
  sumLinkedCollectionAppliedForInvoice,
  sumPaymentAmountForInvoice
} from './invoiceCanonicalFinancials.js';

export class HistoricalPaidReceiptMutationBlockedError extends Error {
  constructor() {
    super(
      'This invoice has a historical paid amount that is not fully explained by Payment or Collection receipts. Reconciliation is required before changing receipts.'
    );
    this.name = 'HistoricalPaidReceiptMutationBlockedError';
    this.statusCode = 409;
  }
}

/**
 * Stored paid is fully backed by current Payment + linked Collection rows (paise-equal).
 */
export function isCustomerStoredPaidFullyExplainedByReceipts(invoice, payments, collections) {
  const stored = roundCustomerMoney(invoice?.totals?.paid);
  if (stored <= 0) return true;
  if (!invoice?.customerId) return true;

  const paymentCount = Number(payments?.count) || 0;
  const collectionCount = Number(collections?.count) || 0;
  const receiptPaid = roundCustomerMoney((Number(payments?.total) || 0) + (Number(collections?.total) || 0));

  if (paymentCount === 0 && collectionCount === 0) return false;
  return receiptPaid === stored;
}

async function loadInvoiceFinancialSlices(invoiceId, session) {
  const loadQuery = Invoice.findById(invoiceId);
  if (session) loadQuery.session(session);
  const invoice = await loadQuery;
  if (!invoice) return null;

  const [payments, collections] = await Promise.all([
    sumPaymentAmountForInvoice(invoiceId, session),
    sumLinkedCollectionAppliedForInvoice(invoiceId, session)
  ]);
  return { invoice, payments, collections };
}

/** Block receipt mutations that would overwrite unexplained historical customer paid. */
export async function assertCustomerInvoiceReceiptMutationAllowed(invoiceId, session) {
  if (!invoiceId) return;

  const slices = await loadInvoiceFinancialSlices(invoiceId, session);
  if (!slices?.invoice?.customerId) return;

  const { invoice, payments, collections } = slices;
  if (isCustomerStoredPaidFullyExplainedByReceipts(invoice, payments, collections)) {
    return;
  }

  throw new HistoricalPaidReceiptMutationBlockedError();
}

export async function assertCustomerInvoiceReceiptMutationsAllowed(invoiceIds, session) {
  const ids = [...new Set((invoiceIds || []).filter(Boolean).map(String))];
  for (const invoiceId of ids) {
    await assertCustomerInvoiceReceiptMutationAllowed(invoiceId, session);
  }
}