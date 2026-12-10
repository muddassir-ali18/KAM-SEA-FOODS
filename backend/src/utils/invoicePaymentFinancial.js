import Payment from '../models/Payment.js';
import {
  assertCollectionFinancialMutationsAllowed,
  runCollectionFinancialTransaction,
  useCollectionFinancialTransactionPath
} from './collectionTransactionConfig.js';
import {
  applyCanonicalInvoiceTotals,
  HistoricalCashInvoicePaymentBlockedError,
  isCashInvoice,
  sumLinkedCollectionAppliedForInvoice,
  sumPaymentAmountForInvoice
} from './invoiceCanonicalFinancials.js';
import { roundCustomerMoney } from './customerFinancials.js';
import { assertCustomerInvoiceReceiptMutationAllowed } from './invoiceReceiptMutationGuard.js';
import { InvoiceVersionConflictError } from './invoicePaidDeltaAtomic.js';
import {
  claimReceiptIdentity,
  normalizeReceiptReference,
  ReceiptReferenceConflictError
} from './receiptIdentity.js';

import {
  claimInvoiceFinancialSerialization,
  InvoiceNotFoundError
} from './invoiceReceiptCoordination.js';

export { InvoiceNotFoundError };

/**
 * Integration-test-only checkpoints inside payment financial writes.
 */
export async function invoicePaymentFinancialTestCheckpoint(step) {
  const hook = globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
  if (hook?.holdAt === step) {
    if (typeof hook.entered === 'function') hook.entered();
    if (hook.release) await hook.release;
  }
  if (!hook || hook.failAt !== step) {
    return;
  }
  const err = hook.error ?? new Error(`Invoice payment financial test checkpoint: ${step}`);
  throw err;
}

async function createPaymentAndRecompute(invoiceId, paymentData, session) {
  const invoice = await claimInvoiceFinancialSerialization(invoiceId, session);
  await invoicePaymentFinancialTestCheckpoint('payment_after_claim');

  const [payments, collections] = await Promise.all([
    sumPaymentAmountForInvoice(invoiceId, session),
    sumLinkedCollectionAppliedForInvoice(invoiceId, session)
  ]);
  if (
    isCashInvoice(invoice.customerId) &&
    payments.count === 0 &&
    collections.count === 0 &&
    roundCustomerMoney(invoice.totals?.paid) > 0
  ) {
    throw new HistoricalCashInvoicePaymentBlockedError();
  }

  await assertCustomerInvoiceReceiptMutationAllowed(invoiceId, session);

  const receiptReference = normalizeReceiptReference(paymentData.receiptReference);
  const created = await Payment.create(
    [
      {
        invoiceId,
        amount: paymentData.amount,
        method: paymentData.method,
        paidAt: paymentData.paidAt,
        receiptReference
      }
    ],
    session ? { session } : {}
  );
  const payment = created[0];
  try {
    await claimReceiptIdentity({
      receiptReference,
      sourceType: 'payment',
      sourceId: payment._id,
      invoiceId,
      customerId: invoice.customerId,
      session
    });
  } catch (err) {
    if (!session && err instanceof ReceiptReferenceConflictError) {
      await Payment.deleteOne({ _id: payment._id });
    }
    throw err;
  }
  await invoicePaymentFinancialTestCheckpoint('payment_after_create');

  await applyCanonicalInvoiceTotals(invoiceId, { session, receiptMutationAuthorized: true });
  await invoicePaymentFinancialTestCheckpoint('payment_after_recompute');

  return payment;
}

/**
 * POST /invoices/:id/payments — transactional when COLLECTION_USE_TRANSACTIONS is enabled.
 */
export async function postInvoicePaymentFinancial(invoiceId, paymentData) {
  await assertCollectionFinancialMutationsAllowed();

  if (useCollectionFinancialTransactionPath()) {
    return runCollectionFinancialTransaction(async (session) => {
      return createPaymentAndRecompute(invoiceId, paymentData, session);
    });
  }

  return createPaymentAndRecompute(invoiceId, paymentData, null);
}

export { HistoricalCashInvoicePaymentBlockedError, InvoiceVersionConflictError };