import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';
import { invoiceTotalsAfterLinkedCollectionDelta } from './invoiceFinancials.js';

export class InvoiceVersionConflictError extends Error {
  constructor(invoiceId) {
    super('Invoice was modified concurrently');
    this.name = 'InvoiceVersionConflictError';
    this.statusCode = 409;
    this.invoiceId = invoiceId;
  }
}

export function invoiceHasStoredGrandTotal(totals = {}) {
  return totals.grandTotal != null && totals.grandTotal !== undefined;
}

/** BSON-level check (avoids Mongoose default grandTotal: 0 on absent fields). */
export async function invoiceGrandTotalFieldExists(invoiceId, session) {
  const oid =
    invoiceId instanceof mongoose.Types.ObjectId
      ? invoiceId
      : new mongoose.Types.ObjectId(String(invoiceId));
  const findOptions = { projection: { 'totals.grandTotal': 1 } };
  if (session) {
    findOptions.session = session;
  }
  const raw = await Invoice.collection.findOne({ _id: oid }, findOptions);
  if (!raw?.totals) {
    return false;
  }
  return Object.prototype.hasOwnProperty.call(raw.totals, 'grandTotal');
}

/**
 * Apply linked-collection paid delta atomically (optionally within a transaction session).
 *
 * Production invoice paid must be derived only via applyCanonicalInvoiceTotals
 * (Payment + linked Collection sums). This delta helper is not used by HTTP routes;
 * integration tests in collectionsFinancial.transaction.test.js still exercise it.
 */
export async function applyInvoicePaidDeltaAtomic(invoiceId, paidDelta, { session } = {}) {
  const delta = Number(paidDelta) || 0;
  if (!invoiceId || delta === 0) {
    return null;
  }

  const loadQuery = Invoice.findById(invoiceId);
  if (session) loadQuery.session(session);
  const invoice = await loadQuery;
  if (!invoice) {
    return null;
  }

  const version = invoice.__v;
  const grandTotalFieldExists = await invoiceGrandTotalFieldExists(invoiceId, session);

  if (grandTotalFieldExists) {
    const updateOptions = { new: true };
    if (session) updateOptions.session = session;

    const updated = await Invoice.findOneAndUpdate(
      { _id: invoiceId, __v: version },
      [
        {
          $set: {
            'totals.paid': {
              $max: [0, { $add: [{ $ifNull: ['$totals.paid', 0] }, delta] }]
            }
          }
        },
        {
          $set: {
            'totals.balance': {
              $max: [
                0,
                {
                  $subtract: [{ $ifNull: ['$totals.grandTotal', 0] }, '$totals.paid']
                }
              ]
            },
            'totals.totalBalance': {
              $max: [
                0,
                {
                  $subtract: [{ $ifNull: ['$totals.grandTotal', 0] }, '$totals.paid']
                }
              ]
            },
            __v: { $add: [{ $ifNull: ['$__v', 0] }, 1] }
          }
        }
      ],
      updateOptions
    );

    if (!updated) {
      throw new InvoiceVersionConflictError(invoiceId);
    }
    return updated;
  }

  const invoiceObj = invoice.toObject();
  if (invoiceObj.totals) {
    delete invoiceObj.totals.grandTotal;
  }
  const paymentTotals = invoiceTotalsAfterLinkedCollectionDelta(invoiceObj, delta);

  const updateOptions = { new: true };
  if (session) updateOptions.session = session;

  const updated = await Invoice.findOneAndUpdate(
    { _id: invoiceId, __v: version },
    {
      $set: {
        'totals.paid': paymentTotals.paid,
        'totals.balance': paymentTotals.balance,
        'totals.totalBalance': paymentTotals.totalBalance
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