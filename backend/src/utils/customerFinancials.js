/**
 * Customer financial summaries shared by GET /customers and GET /customers/:id/financials.
 *
 * C4-B2 received (read-only):
 *   sum(invoice.totals.paid) + sum(applied amount of legitimate unlinked Collections)
 * Legitimate unlinked = no invoiceId. Orphan/invalid invoice refs are diagnostics only (B2.1).
 * Linked Collections are already inside invoice.totals.paid (C4-B1) and are not added again.
 * Previous balance / today's purchase use Asia/Kolkata calendar days (see businessTimezone.js).
 * Manual financial fields override display totals and are never written here.
 */
import Invoice from '../models/Invoice.js';
import Collection from '../models/Collection.js';
import { startEndOfBusinessDay } from './businessTimezone.js';

/** Amount credited after discount (amount − discount). Unchanged for collection writes. */
export function collectionAppliedAmount(col) {
  const amount = Number(col?.amount) || 0;
  const discount = Number(col?.discount) || 0;
  return Math.max(amount - discount, 0);
}

/** Paise rounding for calculated customer figures. Manual overrides are not passed through this. */
export function roundCustomerMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
}

export function isStrictObjectId(value) {
  if (value == null || value === '') return false;
  const s = value._id != null && value._id !== value ? String(value._id) : String(value);
  return /^[a-fA-F0-9]{24}$/.test(s);
}

/** Invoice reference string, or null when the collection has no link. */
export function collectionInvoiceRef(col) {
  const raw = col?.invoiceId;
  if (raw == null || raw === '') return null;
  const id = typeof raw === 'object' && raw._id != null ? raw._id : raw;
  const s = String(id).trim();
  if (!s || s === 'null' || s === 'undefined') return null;
  return s;
}

export const COLLECTION_INVOICE_LINK = {
  UNLINKED: 'unlinked',
  LINKED: 'linked',
  INVALID_REFERENCE: 'invalid_reference',
  ORPHAN_INVOICE: 'orphan_invoice'
};

/**
 * Classify how a collection references an invoice (read-only).
 * Only {@link COLLECTION_INVOICE_LINK.UNLINKED} counts toward customer received.
 */
export function classifyCollectionInvoiceLink(col, existingInvoiceIds) {
  const ref = collectionInvoiceRef(col);
  if (!ref) return COLLECTION_INVOICE_LINK.UNLINKED;
  if (!isStrictObjectId(ref)) return COLLECTION_INVOICE_LINK.INVALID_REFERENCE;
  if (existingInvoiceIds == null) return COLLECTION_INVOICE_LINK.LINKED;
  const set =
    existingInvoiceIds instanceof Set
      ? existingInvoiceIds
      : new Set([...existingInvoiceIds].map(String));
  return set.has(ref)
    ? COLLECTION_INVOICE_LINK.LINKED
    : COLLECTION_INVOICE_LINK.ORPHAN_INVOICE;
}

/** Legitimate customer-account receipt (no invoice link). */
export function isUnlinkedCollection(col, existingInvoiceIds) {
  return classifyCollectionInvoiceLink(col, existingInvoiceIds) === COLLECTION_INVOICE_LINK.UNLINKED;
}

export function isCollectionReceiptException(col, existingInvoiceIds) {
  const link = classifyCollectionInvoiceLink(col, existingInvoiceIds);
  return (
    link === COLLECTION_INVOICE_LINK.INVALID_REFERENCE ||
    link === COLLECTION_INVOICE_LINK.ORPHAN_INVOICE
  );
}

export function invoiceIdSetFromInvoices(invoices) {
  const ids = new Set();
  for (const inv of invoices || []) {
    if (inv?._id == null || inv._id === '') continue;
    ids.add(String(inv._id));
  }
  return ids;
}

export function customerReceivedFromParts(invoicePaidSum, unlinkedAppliedSum) {
  return roundCustomerMoney((Number(invoicePaidSum) || 0) + (Number(unlinkedAppliedSum) || 0));
}

export function customerOutstandingFromParts(total, receivedAmount) {
  return roundCustomerMoney((Number(total) || 0) - (Number(receivedAmount) || 0));
}

/** Approved CustomerReceived from invoice rows and collection rows. */
export function approvedCustomerReceived(invoices, collections, existingInvoiceIds) {
  const ids = existingInvoiceIds === undefined ? invoiceIdSetFromInvoices(invoices) : existingInvoiceIds;
  const paid = (invoices || []).reduce((sum, inv) => sum + (Number(inv?.totals?.paid) || 0), 0);
  const unlinked = (collections || []).reduce((sum, col) => {
    if (!isUnlinkedCollection(col, ids)) return sum;
    return sum + collectionAppliedAmount(col);
  }, 0);
  return customerReceivedFromParts(paid, unlinked);
}

/** Start of the current business calendar day (Asia/Kolkata) for `refDate`. */
export function getTodayMidnightMs(refDate = new Date()) {
  return startEndOfBusinessDay(refDate).start.getTime();
}

/** Classify an invoice issuedAt against the business day of `refDate`. */
export function classifyInvoiceBusinessDay(issuedAt, refDate = new Date()) {
  const invDate = new Date(issuedAt);
  if (Number.isNaN(invDate.getTime())) return 'invalid';
  const { start, end } = startEndOfBusinessDay(refDate);
  const t = invDate.getTime();
  if (t < start.getTime()) return 'previous';
  if (t <= end.getTime()) return 'today';
  return 'later';
}

export function indexInvoicesByCustomer(allInvoices) {
  const invoicesByCustomer = new Map();
  for (const inv of allInvoices || []) {
    const id = inv.customerId?.toString();
    if (!id) continue;
    if (!invoicesByCustomer.has(id)) invoicesByCustomer.set(id, []);
    invoicesByCustomer.get(id).push(inv);
  }
  return invoicesByCustomer;
}

/**
 * Sum applied amounts for unlinked collections only.
 * Only collections with no invoiceId are included; orphan/invalid refs are excluded (B2.1).
 */
export function indexCollectionAmountsByCustomer(allCollections, existingInvoiceIds) {
  const collectionsByCustomer = new Map();
  for (const col of allCollections || []) {
    if (!isUnlinkedCollection(col, existingInvoiceIds)) continue;
    const id = col.customerId?._id?.toString?.() || col.customerId?.toString?.();
    if (!id) continue;
    collectionsByCustomer.set(id, (collectionsByCustomer.get(id) || 0) + collectionAppliedAmount(col));
  }
  return collectionsByCustomer;
}

function sumInvoiceField(invoices, field, datePredicate) {
  return (invoices || []).reduce((sum, inv) => {
    if (datePredicate && !datePredicate(inv)) return sum;
    return sum + (Number(inv?.totals?.[field]) || 0);
  }, 0);
}

function hasManualNumber(value) {
  return value !== null && value !== undefined;
}

/** Stable values for B1 additive API (`receivedAmountSource`). */
export const RECEIVED_AMOUNT_SOURCE = {
  MANUAL_OVERRIDE: 'manual_override',
  CANONICAL: 'canonical'
};

export function resolveReceivedAmountSource(customer) {
  return hasManualNumber(customer?.manualReceivedAmount)
    ? RECEIVED_AMOUNT_SOURCE.MANUAL_OVERRIDE
    : RECEIVED_AMOUNT_SOURCE.CANONICAL;
}

export function buildCustomerFinancials(
  customers,
  invoicesByCustomer,
  collectionsByCustomer,
  financialRefDate = new Date()
) {
  return (customers || []).map((customer) => {
    const customerId = customer._id.toString();
    const invoices = invoicesByCustomer.get(customerId) || [];
    const collectionAmount = collectionsByCustomer.get(customerId) || 0;

    const calculatedPreviousBalance = roundCustomerMoney(
      sumInvoiceField(
        invoices,
        'balance',
        (inv) => classifyInvoiceBusinessDay(inv?.issuedAt, financialRefDate) === 'previous'
      )
    );

    const previousBalance = hasManualNumber(customer.manualPreviousBalance)
      ? customer.manualPreviousBalance
      : calculatedPreviousBalance;

    const calculatedTodaysPurchase = roundCustomerMoney(
      sumInvoiceField(
        invoices,
        'total',
        (inv) => classifyInvoiceBusinessDay(inv?.issuedAt, financialRefDate) === 'today'
      )
    );

    const todaysPurchase = hasManualNumber(customer.manualTodaysPurchase)
      ? customer.manualTodaysPurchase
      : calculatedTodaysPurchase;

    const calculatedTotal = roundCustomerMoney(previousBalance + todaysPurchase);
    const total = hasManualNumber(customer.manualTotal) ? customer.manualTotal : calculatedTotal;

    const invoicePaidAmount = sumInvoiceField(invoices, 'paid');
    const calculatedReceivedAmount = customerReceivedFromParts(invoicePaidAmount, collectionAmount);
    const receivedAmount = hasManualNumber(customer.manualReceivedAmount)
      ? customer.manualReceivedAmount
      : calculatedReceivedAmount;

    const balance = hasManualNumber(customer.manualBalance)
      ? customer.manualBalance
      : customerOutstandingFromParts(total, receivedAmount);

    const invoiceCount = invoices.length;
    const lastInvoiceDate =
      invoices.length > 0
        ? invoices.reduce((latest, inv) => {
            const invDate = new Date(inv.issuedAt);
            return invDate > latest ? invDate : latest;
          }, new Date(0))
        : null;

    const canonicalReceivedAmount = calculatedReceivedAmount;
    const receivedAmountSource = resolveReceivedAmountSource(customer);

    return {
      ...customer,
      previousBalance,
      todaysPurchase,
      total,
      receivedAmount,
      canonicalReceivedAmount,
      receivedAmountSource,
      balance,
      invoiceCount,
      lastInvoiceDate
    };
  });
}

export function buildSingleCustomerFinancials(
  customer,
  invoices,
  collections,
  financialRefDate = new Date(),
  existingInvoiceIds
) {
  const customerId = customer._id.toString();
  const ids = existingInvoiceIds === undefined ? invoiceIdSetFromInvoices(invoices) : existingInvoiceIds;
  const invoicesByCustomer = new Map([[customerId, invoices || []]]);
  const collectionsByCustomer = indexCollectionAmountsByCustomer(collections, ids);
  const row = buildCustomerFinancials(
    [customer],
    invoicesByCustomer,
    collectionsByCustomer,
    financialRefDate
  )[0];
  const canonicalReceivedAmount = approvedCustomerReceived(invoices, collections, ids);
  return {
    ...row,
    canonicalReceivedAmount,
    receivedAmountSource: resolveReceivedAmountSource(customer)
  };
}

function collectionCustomerFilter(customerIds) {
  if (customerIds == null) return {};
  if (Array.isArray(customerIds) && customerIds.length === 0) return null;
  return { customerId: { $in: customerIds } };
}

/**
 * Read-only legitimate unlinked receipt totals (invoiceId null only).
 */
export async function sumUnlinkedAppliedByCustomer(customerIds, _knownInvoices = []) {
  const base = collectionCustomerFilter(customerIds);
  if (base == null) return new Map();

  const directRows = await Collection.aggregate([
    { $match: { ...base, $or: [{ invoiceId: null }, { invoiceId: '' }] } },
    {
      $group: {
        _id: '$customerId',
        applied: {
          $sum: {
            $max: [
              {
                $subtract: [{ $ifNull: ['$amount', 0] }, { $ifNull: ['$discount', 0] }]
              },
              0
            ]
          }
        }
      }
    }
  ]);

  const map = new Map();
  for (const row of directRows) {
    if (row._id == null) continue;
    map.set(String(row._id), Number(row.applied) || 0);
  }
  return map;
}

/** Invoice ids referenced by these collections that still exist, plus ids already on `knownInvoices`. */
export async function resolveExistingInvoiceIds(collections, knownInvoices = []) {
  const ids = invoiceIdSetFromInvoices(knownInvoices);
  const unknown = [];
  for (const col of collections || []) {
    const ref = collectionInvoiceRef(col);
    if (ref && isStrictObjectId(ref) && !ids.has(ref)) unknown.push(ref);
  }
  if (unknown.length) {
    const found = await Invoice.find({ _id: { $in: unknown } }).select('_id').lean();
    for (const doc of found) ids.add(String(doc._id));
  }
  return ids;
}

export function parseCustomerListQuery(query = {}) {
  const limitParsed = query.limit ? parseInt(query.limit, 10) : null;
  const pageParsed = query.page ? parseInt(query.page, 10) : null;
  const paginated = pageParsed != null && !Number.isNaN(pageParsed) && pageParsed > 0;

  const limit = paginated
    ? Math.min(Math.max(limitParsed || 50, 1), 500)
    : limitParsed && limitParsed > 0
      ? limitParsed
      : null;

  const page = paginated ? pageParsed : null;
  const skip = paginated && limit ? (page - 1) * limit : 0;

  return {
    paginated,
    page,
    limit,
    skip,
    legacyLimit: !paginated ? limit : null
  };
}

export function buildCustomerPaginationMeta({ page, limit, total }) {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page * limit < total,
    hasPreviousPage: page > 1
  };
}

const CUSTOMER_FINANCIAL_FIELDS =
  'name contacts billingAddress notes manualPreviousBalance manualTodaysPurchase manualTotal manualReceivedAmount manualBalance createdAt updatedAt';

export const customerListProjections = {
  fullCustomer: CUSTOMER_FINANCIAL_FIELDS,
  invoice: 'customerId issuedAt totals',
  collection: 'customerId amount discount invoiceId paymentDate paymentMethod notes',
  lite: 'name contacts manualPreviousBalance'
};