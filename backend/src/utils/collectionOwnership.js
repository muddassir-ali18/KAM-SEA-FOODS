import mongoose from 'mongoose';
import Invoice from '../models/Invoice.js';

export function normalizeCollectionInvoiceId(invoiceId) {
  if (invoiceId == null || invoiceId === '') return null;
  const s = String(invoiceId).trim();
  return s === '' ? null : s;
}

function isValidObjectIdString(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return false;
  return new mongoose.Types.ObjectId(id).toString() === id;
}

/**
 * Validates linking a collection to an invoice (same customer, not cash sale).
 * @returns {{ ok: true } | { ok: false, status: 400|404, message: string }}
 */
export async function validateLinkedCollectionInvoice(
  customerId,
  invoiceId,
  findInvoiceById = (id) => Invoice.findById(id).select('customerId').lean()
) {
  const linkedId = normalizeCollectionInvoiceId(invoiceId);
  if (!linkedId) {
    return { ok: true };
  }

  if (!isValidObjectIdString(linkedId)) {
    return { ok: false, status: 400, message: 'Invalid invoice ID' };
  }

  const invoice = await findInvoiceById(linkedId);
  if (!invoice) {
    return { ok: false, status: 404, message: 'Invoice not found' };
  }

  if (invoice.customerId == null || invoice.customerId === undefined) {
    return {
      ok: false,
      status: 400,
      message: 'Cannot link collection to a cash invoice without a customer'
    };
  }

  if (String(invoice.customerId) !== String(customerId)) {
    return { ok: false, status: 400, message: 'Invoice does not belong to this customer' };
  }

  return { ok: true };
}

/**
 * Phase 1C-A: collection customerId is immutable on PUT.
 */
export function assertCollectionCustomerIdUnchanged(existingCustomerId, requestedCustomerId) {
  if (String(existingCustomerId) !== String(requestedCustomerId)) {
    return {
      ok: false,
      status: 400,
      message: 'Collection customer cannot be changed'
    };
  }
  return { ok: true };
}

export function ownershipValidationFailureResponse(res, result) {
  return res.status(result.status).json({ message: result.message });
}