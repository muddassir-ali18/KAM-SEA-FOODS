import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import Payment from '../models/Payment.js';
import Collection from '../models/Collection.js';
import { buildInvoiceTotals } from './invoiceFinancials.js';
import { roundCustomerMoney } from './customerFinancials.js';
import {
  InvoiceVersionConflictError,
  invoiceGrandTotalFieldExists
} from './invoicePaidDeltaAtomic.js';
import {
  HistoricalPaidReceiptMutationBlockedError,
  isCustomerStoredPaidFullyExplainedByReceipts
} from './invoiceReceiptMutationGuard.js';

function toObjectId(invoiceId) {
  if (invoiceId instanceof mongoose.Types.ObjectId) {
    return invoiceId;
  }
  return new mongoose.Types.ObjectId(String(invoiceId));
}

/**
 * Sum Payment.amount for an invoice (payments only; no collection double-count).
 */
export async function sumPaymentAmountForInvoice(invoiceId, session) {
  const oid = toObjectId(invoiceId);
  const pipeline = [
    { $match: { invoiceId: oid } },
    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }
  ];
  const agg = Payment.aggregate(pipeline);
  if (session) {
    agg.session(session);
  }
  const result = await agg;
  return {
    total: Number(result[0]?.total) || 0,
    count: Number(result[0]?.count) || 0
  };
}

/**
 * Sum applied linked collection amounts (amount - discount) for this invoice only.
 * Unlinked collections are excluded by the invoiceId match. The difference is not floored.
 */
export async function sumLinkedCollectionAppliedForInvoice(invoiceId, session) {
  const oid = toObjectId(invoiceId);
  const pipeline = [
    { $match: { invoiceId: oid } },
    {
      $group: {
        _id: null,
        total: {
          $sum: {
            $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$discount', 0] }]
          }
        },
        count: { $sum: 1 }
      }
    }
  ];
  const agg = Collection.aggregate(pipeline);
  if (session) {
    agg.session(session);
  }
  const result = await agg;
  return {
    total: Number(result[0]?.total) || 0,
    count: Number(result[0]?.count) || 0
  };
}

/**
 * Receipt paid only. Does not apply the legacy cash fallback.
 */
export async function computeInvoicePaidFromSources(invoiceId, session) {
  const [payments, collections] = await Promise.all([
    sumPaymentAmountForInvoice(invoiceId, session),
    sumLinkedCollectionAppliedForInvoice(invoiceId, session)
  ]);
  return roundCustomerMoney(payments.total + collections.total);
}

export function isCashInvoice(customerId) {
  return customerId == null || customerId === '';
}

export class HistoricalCashInvoicePaymentBlockedError extends Error {
  constructor() {
    super(
      'This historical cash invoice contains a legacy settled amount. An approved receipt conversion is required before recording another payment.'
    );
    this.name = 'HistoricalCashInvoicePaymentBlockedError';
    this.statusCode = 409;
  }
}

export class UnexplainedStoredInvoicePaidError extends Error {
  constructor() {
    super(
      'This invoice has a stored paid amount but no Payment or Collection receipts. Reconciliation is required before recalculating totals.'
    );
    this.name = 'UnexplainedStoredInvoicePaidError';
    this.statusCode = 409;
  }
}

/** Customer invoice with positive stored paid and zero receipt rows — do not zero out silently. */
export function hasUnexplainedStoredCustomerPaid(invoice, paymentCount, collectionCount, receiptPaidSum) {
  return Boolean(
    invoice?.customerId &&
    (Number(paymentCount) || 0) === 0 &&
    (Number(collectionCount) || 0) === 0 &&
    roundCustomerMoney(invoice.totals?.paid) > 0 &&
    roundCustomerMoney(receiptPaidSum) === 0
  );
}

/**
 * Legacy cash exception.
 * The 47 historical cash invoices settled money on the invoice itself. They have
 * no Payment and no Collection. Their stored totals.paid is the settled amount
 * until a real receipt exists. This is not the general accounting formula.
 * Customer invoices never use it. It does not create receipts or a manual override.
 * A cash invoice that has any Payment or linked Collection uses only those receipts.
 */
export function resolveCanonicalPaid({
  customerId,
  storedPaid = 0,
  paymentCount = 0,
  collectionCount = 0,
  paymentSum = 0,
  collectionSum = 0
} = {}) {
  const receiptCount = (Number(paymentCount) || 0) + (Number(collectionCount) || 0);
  if (isCashInvoice(customerId) && receiptCount === 0) {
    return roundCustomerMoney(storedPaid);
  }
  return roundCustomerMoney((Number(paymentSum) || 0) + (Number(collectionSum) || 0));
}

/** Balance is grand total minus paid. Overpayments are not floored at zero. */
export function canonicalInvoiceBalance(grandTotal, paid) {
  return roundCustomerMoney((Number(grandTotal) || 0) - (Number(paid) || 0));
}

/**
 * `status` mixes lifecycle (draft, sent, overdue) and payment state (paid, partial).
 * Draft stays draft so a receipt recompute cannot finalize a draft.
 * A caller-supplied "paid" status does not create a paid amount.
 */
export function derivePaymentStatus(currentStatus, grandTotal, paid) {
  if (currentStatus === 'draft') return 'draft';
  const balance = canonicalInvoiceBalance(grandTotal, paid);
  const roundedPaid = roundCustomerMoney(paid);
  if (roundedPaid > 0 && balance <= 0) return 'paid';
  if (roundedPaid > 0 && balance > 0) return 'partial';
  if (currentStatus === 'overdue') return 'overdue';
  return 'sent';
}

/**
 * Grand total for canonical balance (BSON field existence avoids Mongoose default grandTotal: 0).
 */
export async function resolveInvoiceGrandTotalForCanonical(invoice, invoiceId, session) {
  const grandTotalFieldExists = await invoiceGrandTotalFieldExists(invoiceId, session);
  if (grandTotalFieldExists) {
    return Number(invoice?.totals?.grandTotal) || 0;
  }
  return buildInvoiceTotals({
    items: invoice?.items || [],
    expense: invoice?.totals?.expense ?? invoice?.expense ?? 0,
    previousBalance: invoice?.totals?.previousBalance ?? 0,
    paid: 0
  }).grandTotal;
}

/**
 * Derive totals from stored grandTotal and ledger sums (legacy grand via BSON existence check).
 */
export async function computeCanonicalInvoiceFinancials(invoiceId, session) {
  const loadQuery = Invoice.findById(invoiceId);
  if (session) {
    loadQuery.session(session);
  }
  const invoice = await loadQuery;
  if (!invoice) {
    return null;
  }

  const [payments, collections] = await Promise.all([
    sumPaymentAmountForInvoice(invoiceId, session),
    sumLinkedCollectionAppliedForInvoice(invoiceId, session)
  ]);
  const paid = resolveCanonicalPaid({
    customerId: invoice.customerId,
    storedPaid: invoice.totals?.paid,
    paymentCount: payments.count,
    collectionCount: collections.count,
    paymentSum: payments.total,
    collectionSum: collections.total
  });
  const grandTotal = await resolveInvoiceGrandTotalForCanonical(invoice, invoiceId, session);
  const balance = canonicalInvoiceBalance(grandTotal, paid);
  const legacyCash = isCashInvoice(invoice.customerId) && payments.count === 0 && collections.count === 0;
  const status = legacyCash
    ? invoice.status
    : derivePaymentStatus(invoice.status, grandTotal, paid);

  return {
    grandTotal,
    paid,
    balance,
    totalBalance: balance,
    status,
    legacyCash
  };
}

/**
 * Persist canonical paid/balance on the invoice with optimistic __v concurrency.
 */
/**
 * @param {{ session?: object, receiptMutationAuthorized?: boolean }} options
 * receiptMutationAuthorized — set only after assertCustomerInvoiceReceiptMutationAllowed passed
 * in the same financial operation (allows syncing to receipts, including zero after delete).
 */
export async function applyCanonicalInvoiceTotals(
  invoiceId,
  { session, receiptMutationAuthorized = false } = {}
) {
  const mutationAuthorized = receiptMutationAuthorized;
  if (!invoiceId) {
    return null;
  }

  const loadQuery = Invoice.findById(invoiceId);
  if (session) {
    loadQuery.session(session);
  }
  const invoice = await loadQuery;
  if (!invoice) {
    return null;
  }

  const [payments, collections] = await Promise.all([
    sumPaymentAmountForInvoice(invoiceId, session),
    sumLinkedCollectionAppliedForInvoice(invoiceId, session)
  ]);
  if (
    !mutationAuthorized &&
    hasUnexplainedStoredCustomerPaid(
      invoice,
      payments.count,
      collections.count,
      payments.total + collections.total
    )
  ) {
    throw new UnexplainedStoredInvoicePaidError();
  }

  const financials = await computeCanonicalInvoiceFinancials(invoiceId, session);

  if (
    !mutationAuthorized &&
    invoice.customerId &&
    roundCustomerMoney(invoice.totals?.paid) > 0 &&
    !isCustomerStoredPaidFullyExplainedByReceipts(invoice, payments, collections)
  ) {
    throw new HistoricalPaidReceiptMutationBlockedError();
  }
  const version = invoice.__v;
  const unchanged =
    roundCustomerMoney(invoice.totals?.paid) === financials.paid &&
    roundCustomerMoney(invoice.totals?.balance) === financials.balance &&
    roundCustomerMoney(invoice.totals?.totalBalance) === financials.totalBalance &&
    (invoice.status || null) === (financials.status || null);
  if (unchanged) {
    return invoice;
  }

  const updateOptions = { new: true };
  if (session) {
    updateOptions.session = session;
  }

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, __v: version },
    {
      $set: {
        'totals.paid': financials.paid,
        'totals.balance': financials.balance,
        'totals.totalBalance': financials.totalBalance,
        status: financials.status
      },
      $inc: { __v: 1 }
    },
    updateOptions
  );

  if (!updated) {
    throw new InvoiceVersionConflictError(invoiceId);
  }
  return updated;
}

export async function recomputeInvoiceTotalsCanonical(invoiceId, options = {}) {
  return applyCanonicalInvoiceTotals(invoiceId, options);
}

export function uniqueInvoiceIdsFromDeltas(invoiceDeltas = []) {
  const ids = new Set();
  for (const { invoiceId } of invoiceDeltas) {
    if (invoiceId != null && invoiceId !== '') {
      ids.add(String(invoiceId));
    }
  }
  return [...ids];
}