/**
 * C4-C read-only historical receipt reconciliation.
 * This module only reads the arrays it is given. It does not touch a database.
 */
import { buildInvoiceTotals, computePreviousBalanceAtIssue, outstandingFromStoredTotals, selectPreviousInvoicesBeforeIssue } from './invoiceFinancials.js';
import {
  approvedCustomerReceived,
  collectionAppliedAmount,
  collectionInvoiceRef,
  getTodayMidnightMs,
  invoiceIdSetFromInvoices,
  classifyCollectionInvoiceLink,
  COLLECTION_INVOICE_LINK,
  roundCustomerMoney
} from './customerFinancials.js';

export const FORMULAS = {
  invoicePaid:
    'Computed paid = Σ Payment.amount + Σ (Collection.amount − Collection.discount) for rows whose invoiceId is this invoice. The collection term is not floored at zero. Linked collections are not added a second time elsewhere.',
  invoiceGrandTotal:
    'If the BSON field totals.grandTotal exists, it is the grand total, including when the stored value is 0. If the field is absent, grand total is rebuilt as billAmount + previousBalance, where billAmount is the rounded (subtotal − expense).',
  invoiceBalance:
    'Computed balance = max(grand total − computed paid, 0). Stored totals.balance and totals.totalBalance are compared with that value. A stored negative balance disagrees with the floor.',
  overpayment:
    'Overpayment means computed paid is greater than the resolved grand total. The canonical balance stays 0. Overpayment is a business-review item when the stored paid already matches the computed paid.',
  customerReceived:
    'Approved received = round-to-paise(Σ invoice.totals.paid + Σ max(Collection.amount − Collection.discount, 0) for collections with no invoiceId). Only null/absent invoice links count as legitimate unlinked receipts. Invalid invoiceId values and references to missing invoices are receipt exceptions and are excluded from customer received. Linked collections are already inside invoice.totals.paid. Manual received, when set, replaces the displayed figure and is not treated as a stored ledger total.',
  customerPreviousBalance:
    'Calculated previous balance = round-to-paise(Σ invoice.totals.balance for invoices whose issuedAt local midnight is before today). Today uses the timezone of the process running the report, matching the application helper, which uses server-local midnight. manualPreviousBalance replaces the displayed figure when it is set.',
  invoicePreviousBalance:
    'Expected previous balance at issue = the customer manual opening balance when the customer has no earlier invoice, otherwise Σ outstanding of invoices whose local issue day is strictly before this invoice. Outstanding is max(grandTotal − paid, 0) when grandTotal exists, otherwise the stored balance. This uses current balances, so later receipts change the recomputed figure. A mismatch is review, not proof the snapshot was wrong on the issue date. A later change to manualPreviousBalance also changes the expected value for a first invoice.',
  explicitDuplicate:
    'A receipt reference is trimmed, internal whitespace is collapsed, and the value is uppercased. The same normalized reference on two or more Payment or Collection documents is a suspected duplicate. Amount, date, and customer are not identity.',
  amountDateCandidate:
    'Same customer, same applied amount, and the same UTC calendar day on two or more receipts is a candidate only. Same invoice, same applied amount, and the same UTC day is also a candidate only. Neither match is a duplicate.',
  orphan:
    'A Payment is an orphan when its invoice does not exist. A Collection is an orphan when its customer does not exist, or when it has a valid ObjectId invoiceId whose invoice does not exist. Invalid invoiceId values are invalid_reference exceptions. Neither orphans nor invalid references are included in customer received totals.',
  cashInvoice:
    'A cash invoice has no customerId. A Payment on a cash invoice is allowed. A Collection linked to a cash invoice, or any receipt reference stored on a cash-invoice Payment or Collection, is unexpected.',
  legacyGrandTotal:
    'An invoice is legacy when totals.grandTotal is absent from the stored document. A stored 0 is present and is not legacy.',
  missingVersion:
    'A document is missing a persisted version when __v is absent or null. That blocks optimistic concurrency. It is a legacy shape issue, not a money difference.',
  bothChannels:
    'An invoice with at least one Payment and one Collection needs business review. Sharing an invoice is not proof those receipts are the same physical receipt.'
};

function num(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'object' && value._bsontype === 'Decimal128') {
    const n = Number(value.toString());
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function round2(value) {
  return roundCustomerMoney(value);
}

function differs(a, b) {
  return round2(a) !== round2(b);
}

function idOf(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'object' && value._id != null) return String(value._id);
  return String(value);
}

function hasOwn(obj, key) {
  return obj != null && Object.prototype.hasOwnProperty.call(obj, key);
}

function grandTotalFieldExists(invoice) {
  return hasOwn(invoice?.totals, 'grandTotal');
}

function versionMissing(doc) {
  return !hasOwn(doc, '__v') || doc.__v == null;
}

function explicitReference(value) {
  if (value == null) return null;
  const trimmed = String(value).trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  return trimmed.toUpperCase();
}

function utcDay(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function resolvedGrandTotal(invoice) {
  if (grandTotalFieldExists(invoice)) {
    return num(invoice.totals.grandTotal);
  }
  return buildInvoiceTotals({
    items: invoice?.items || [],
    expense: invoice?.totals?.expense ?? invoice?.expense ?? 0,
    previousBalance: invoice?.totals?.previousBalance ?? 0,
    paid: 0
  }).grandTotal;
}

function rawLinkedApplied(collection) {
  return num(collection?.amount) - num(collection?.discount);
}

function emptyBuckets() {
  return {
    confirmed_discrepancy: 0,
    suspected_duplicate: 0,
    requires_business_review: 0,
    legacy_limitation: 0
  };
}

function addFinding(buckets, finding) {
  buckets[finding.classification] += 1;
  return finding;
}

/**
 * @param {{ invoices?: object[], payments?: object[], collections?: object[], customers?: object[], identities?: object[], today?: Date }} input
 */
export function reconcileHistoricalReceipts(input = {}) {
  const invoices = input.invoices || [];
  const payments = input.payments || [];
  const collections = input.collections || [];
  const customers = input.customers || [];
  const identities = input.identities || [];
  const today = input.today instanceof Date ? input.today : new Date();
  const todayMs = getTodayMidnightMs(today);

  const invoiceById = new Map(invoices.map((invoice) => [String(invoice._id), invoice]));
  const customerById = new Map(customers.map((customer) => [String(customer._id), customer]));
  const existingInvoiceIds = invoiceIdSetFromInvoices(invoices);

  const paymentsByInvoice = new Map();
  for (const payment of payments) {
    const invoiceId = idOf(payment.invoiceId);
    if (!invoiceId) continue;
    if (!paymentsByInvoice.has(invoiceId)) paymentsByInvoice.set(invoiceId, []);
    paymentsByInvoice.get(invoiceId).push(payment);
  }

  const collectionsByInvoice = new Map();
  const collectionsByCustomer = new Map();
  for (const collection of collections) {
    const invoiceId = collectionInvoiceRef(collection);
    if (invoiceId) {
      if (!collectionsByInvoice.has(invoiceId)) collectionsByInvoice.set(invoiceId, []);
      collectionsByInvoice.get(invoiceId).push(collection);
    }
    const customerId = idOf(collection.customerId);
    if (!customerId) continue;
    if (!collectionsByCustomer.has(customerId)) collectionsByCustomer.set(customerId, []);
    collectionsByCustomer.get(customerId).push(collection);
  }

  const invoicesByCustomer = new Map();
  for (const invoice of invoices) {
    const customerId = idOf(invoice.customerId);
    if (!customerId) continue;
    if (!invoicesByCustomer.has(customerId)) invoicesByCustomer.set(customerId, []);
    invoicesByCustomer.get(customerId).push(invoice);
  }

  const counts = emptyBuckets();
  const byCode = {};
  const invoiceExceptions = [];
  const customerExceptions = [];
  const receiptCandidates = [];

  function finding(partial) {
    const row = addFinding(counts, partial);
    byCode[row.code] = (byCode[row.code] || 0) + 1;
    return row;
  }

  let orphanPayments = 0;
  let orphanCollectionsMissingInvoice = 0;
  let orphanCollectionsMissingCustomer = 0;
  let invoicesMissingCustomer = 0;
  let bothChannelInvoices = 0;
  let overpayments = 0;
  let negativeBalances = 0;
  let invoicesMissingGrandTotal = 0;
  const missingVersion = { invoices: 0, customers: 0, collections: 0, payments: 0 };

  for (const payment of payments) {
    if (versionMissing(payment)) {
      missingVersion.payments += 1;
      receiptCandidates.push(finding({
        classification: 'legacy_limitation',
        code: 'missing_version',
        level: 'receipt',
        entityType: 'payment',
        entityId: String(payment._id),
        message: 'Payment has no persisted __v.'
      }));
    }
    const invoiceId = idOf(payment.invoiceId);
    if (!invoiceId || !invoiceById.has(invoiceId)) {
      orphanPayments += 1;
      receiptCandidates.push(finding({
        classification: 'requires_business_review',
        code: 'orphan_payment',
        level: 'receipt',
        entityType: 'payment',
        entityId: String(payment._id),
        relatedId: invoiceId,
        message: 'Payment points at an invoice that does not exist.'
      }));
    }
  }

  for (const collection of collections) {
    if (versionMissing(collection)) {
      missingVersion.collections += 1;
      receiptCandidates.push(finding({
        classification: 'legacy_limitation',
        code: 'missing_version',
        level: 'receipt',
        entityType: 'collection',
        entityId: String(collection._id),
        message: 'Collection has no persisted __v.'
      }));
    }
    const customerId = idOf(collection.customerId);
    if (!customerId || !customerById.has(customerId)) {
      orphanCollectionsMissingCustomer += 1;
      receiptCandidates.push(finding({
        classification: 'requires_business_review',
        code: 'orphan_collection_customer',
        level: 'receipt',
        entityType: 'collection',
        entityId: String(collection._id),
        relatedId: customerId,
        message: 'Collection points at a customer that does not exist.'
      }));
    }
    const invoiceLink = classifyCollectionInvoiceLink(collection, existingInvoiceIds);
    if (invoiceLink === COLLECTION_INVOICE_LINK.ORPHAN_INVOICE) {
      orphanCollectionsMissingInvoice += 1;
      receiptCandidates.push(finding({
        classification: 'requires_business_review',
        code: 'orphan_collection_invoice',
        level: 'receipt',
        entityType: 'collection',
        entityId: String(collection._id),
        relatedId: collectionInvoiceRef(collection),
        customerId,
        message:
          'Collection references a missing invoice. It is excluded from customer received until reconciled.'
      }));
    }
    if (invoiceLink === COLLECTION_INVOICE_LINK.INVALID_REFERENCE) {
      receiptCandidates.push(finding({
        classification: 'requires_business_review',
        code: 'invalid_collection_invoice_reference',
        level: 'receipt',
        entityType: 'collection',
        entityId: String(collection._id),
        relatedId: collectionInvoiceRef(collection),
        customerId,
        message:
          'Collection invoiceId is not a valid ObjectId. It is excluded from customer received until reconciled.'
      }));
    }
  }

  for (const invoice of invoices) {
    const invoiceId = String(invoice._id);
    const customerId = idOf(invoice.customerId);
    const invoicePayments = paymentsByInvoice.get(invoiceId) || [];
    const invoiceCollections = collectionsByInvoice.get(invoiceId) || [];
    const paymentSum = invoicePayments.reduce((sum, payment) => sum + num(payment.amount), 0);
    const collectionSum = invoiceCollections.reduce((sum, collection) => sum + rawLinkedApplied(collection), 0);
    const computedPaid = paymentSum + collectionSum;
    const legacyGrand = !grandTotalFieldExists(invoice);
    const grandTotal = resolvedGrandTotal(invoice);
    const computedBalance = Math.max(grandTotal - computedPaid, 0);
    const storedPaid = num(invoice.totals?.paid);
    const storedBalance = num(invoice.totals?.balance);
    const storedTotalBalance = hasOwn(invoice.totals, 'totalBalance') ? num(invoice.totals.totalBalance) : null;
    const base = {
      level: 'invoice',
      entityType: 'invoice',
      entityId: invoiceId,
      billNumber: invoice.billNumber || '',
      customerId
    };

    if (versionMissing(invoice)) {
      missingVersion.invoices += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: 'legacy_limitation',
        code: 'missing_version',
        message: 'Invoice has no persisted __v.'
      }));
    }

    if (legacyGrand) {
      invoicesMissingGrandTotal += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: 'legacy_limitation',
        code: 'missing_grand_total',
        message: 'Invoice has no stored totals.grandTotal. Balance uses the rebuilt grand total.',
        computed: round2(grandTotal)
      }));
    }

    if (customerId && !customerById.has(customerId)) {
      invoicesMissingCustomer += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: 'requires_business_review',
        code: 'invoice_missing_customer',
        message: 'Invoice points at a customer that does not exist.'
      }));
    }

    if (invoicePayments.length > 0 && invoiceCollections.length > 0) {
      bothChannelInvoices += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: 'requires_business_review',
        code: 'both_payment_and_collection',
        message: 'Invoice has both Payment and Collection records. That is not proof of one physical receipt.',
        paymentCount: invoicePayments.length,
        collectionCount: invoiceCollections.length,
        paymentIds: invoicePayments.map((payment) => String(payment._id)),
        collectionIds: invoiceCollections.map((collection) => String(collection._id))
      }));
    }

    if (differs(storedPaid, computedPaid)) {
      invoiceExceptions.push(finding({
        ...base,
        classification: 'confirmed_discrepancy',
        code: 'stored_paid_mismatch',
        message: 'Stored invoice paid does not equal Payment amounts plus linked Collection applied amounts.',
        stored: round2(storedPaid),
        computed: round2(computedPaid),
        paymentSum: round2(paymentSum),
        collectionSum: round2(collectionSum)
      }));
    }

    if (differs(storedBalance, computedBalance)) {
      invoiceExceptions.push(finding({
        ...base,
        classification: 'confirmed_discrepancy',
        code: 'stored_balance_mismatch',
        message: 'Stored invoice balance does not equal max(grand total − computed paid, 0).',
        stored: round2(storedBalance),
        computed: round2(computedBalance),
        grandTotal: round2(grandTotal)
      }));
    }

    if (storedTotalBalance != null && differs(storedTotalBalance, computedBalance)) {
      invoiceExceptions.push(finding({
        ...base,
        classification: 'confirmed_discrepancy',
        code: 'stored_total_balance_mismatch',
        message: 'Stored totals.totalBalance does not equal max(grand total − computed paid, 0).',
        stored: round2(storedTotalBalance),
        computed: round2(computedBalance)
      }));
    }

    if (round2(computedPaid) > round2(grandTotal)) {
      overpayments += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: differs(storedPaid, computedPaid) ? 'confirmed_discrepancy' : 'requires_business_review',
        code: 'overpayment',
        message: 'Computed paid is greater than the invoice grand total.',
        stored: round2(storedPaid),
        computed: round2(computedPaid),
        grandTotal: round2(grandTotal)
      }));
    }

    if (round2(storedBalance) < 0 || (storedTotalBalance != null && round2(storedTotalBalance) < 0)) {
      negativeBalances += 1;
      invoiceExceptions.push(finding({
        ...base,
        classification: 'confirmed_discrepancy',
        code: 'negative_balance',
        message: 'Stored invoice balance is negative. The canonical balance is floored at zero.',
        stored: round2(storedBalance),
        computed: round2(computedBalance)
      }));
    }

    if (!customerId) {
      const referenced = [
        ...invoicePayments.map((payment) => ({ kind: 'payment', id: String(payment._id), reference: explicitReference(payment.receiptReference) })),
        ...invoiceCollections.map((collection) => ({ kind: 'collection', id: String(collection._id), reference: explicitReference(collection.receiptReference) }))
      ];
      if (invoiceCollections.length > 0) {
        invoiceExceptions.push(finding({
          ...base,
          classification: 'requires_business_review',
          code: 'cash_invoice_linked_collection',
          message: 'Cash invoice has a linked Collection. Cash invoices have no customer.',
          collectionIds: invoiceCollections.map((collection) => String(collection._id))
        }));
      }
      const withReference = referenced.filter((row) => row.reference);
      if (withReference.length > 0) {
        invoiceExceptions.push(finding({
          ...base,
          classification: 'requires_business_review',
          code: 'cash_invoice_receipt_reference',
          message: 'Cash invoice has a receipt reference on a Payment or Collection.',
          references: withReference
        }));
      }
    } else {
      const customer = customerById.get(customerId);
      const prior = selectPreviousInvoicesBeforeIssue(invoicesByCustomer.get(customerId) || [], invoice.issuedAt, invoice._id);
      const expectedPrevious = computePreviousBalanceAtIssue(prior, customer || null);
      const storedPrevious = num(invoice.totals?.previousBalance);
      if (differs(storedPrevious, expectedPrevious)) {
        invoiceExceptions.push(finding({
          ...base,
          classification: 'requires_business_review',
          code: 'previous_balance_snapshot',
          message: 'Stored previous balance differs from the current recomputation. Later receipts and manual edits change that recomputation.',
          stored: round2(storedPrevious),
          computed: round2(expectedPrevious),
          priorInvoiceCount: prior.length
        }));
      }
    }

    if (grandTotalFieldExists(invoice) && hasOwn(invoice.totals, 'billAmount')) {
      const componentGrand = num(invoice.totals.billAmount) + num(invoice.totals.previousBalance);
      if (differs(invoice.totals.grandTotal, componentGrand)) {
        invoiceExceptions.push(finding({
          ...base,
          classification: 'confirmed_discrepancy',
          code: 'grand_total_components',
          message: 'Stored grand total does not equal bill amount plus previous balance.',
          stored: round2(invoice.totals.grandTotal),
          computed: round2(componentGrand)
        }));
      }
    }
  }

  let customersWithManualReceived = 0;
  let customersManualReceivedDiffers = 0;
  let customersWithManualPrevious = 0;
  let customersManualPreviousDiffers = 0;

  for (const customer of customers) {
    const customerId = String(customer._id);
    if (versionMissing(customer)) {
      missingVersion.customers += 1;
      customerExceptions.push(finding({
        classification: 'legacy_limitation',
        code: 'missing_version',
        level: 'customer',
        entityType: 'customer',
        entityId: customerId,
        name: customer.name || '',
        message: 'Customer has no persisted __v.'
      }));
    }

    const customerInvoices = invoicesByCustomer.get(customerId) || [];
    const customerCollections = collectionsByCustomer.get(customerId) || [];
    const approvedReceived = approvedCustomerReceived(customerInvoices, customerCollections, existingInvoiceIds);
    const calculatedPrevious = round2(
      customerInvoices.reduce((sum, invoice) => {
        const issued = new Date(invoice.issuedAt);
        if (Number.isNaN(issued.getTime())) return sum;
        if (issued.getTime() >= todayMs) return sum;
        return sum + num(invoice.totals?.balance);
      }, 0)
    );

    if (customer.manualReceivedAmount != null) {
      customersWithManualReceived += 1;
      if (differs(customer.manualReceivedAmount, approvedReceived)) {
        customersManualReceivedDiffers += 1;
        customerExceptions.push(finding({
          classification: 'requires_business_review',
          code: 'manual_received_differs',
          level: 'customer',
          entityType: 'customer',
          entityId: customerId,
          name: customer.name || '',
          message: 'Manual received replaces the approved aggregation on screen. The two figures differ. Nothing was written.',
          stored: round2(customer.manualReceivedAmount),
          computed: approvedReceived
        }));
      }
    }

    if (customer.manualPreviousBalance != null) {
      customersWithManualPrevious += 1;
      if (differs(customer.manualPreviousBalance, calculatedPrevious)) {
        customersManualPreviousDiffers += 1;
        const openingOnly = round2(calculatedPrevious) === 0;
        customerExceptions.push(finding({
          classification: 'requires_business_review',
          code: openingOnly ? 'manual_previous_balance_opening' : 'manual_previous_balance_differs',
          level: 'customer',
          entityType: 'customer',
          entityId: customerId,
          name: customer.name || '',
          message: openingOnly
            ? 'Manual previous balance is set and there is no prior-day invoice balance. The screen uses the manual figure. This is the approved override, not a receipt mismatch.'
            : 'Manual previous balance and the sum of prior-day invoice balances are both set and they differ. The screen uses the manual figure. Nothing was written.',
          stored: round2(customer.manualPreviousBalance),
          computed: calculatedPrevious
        }));
      }
    }
  }

  const byReference = new Map();
  function addReference(reference, sourceType, sourceId, customerId, invoiceId) {
    if (!reference) return;
    if (!byReference.has(reference)) byReference.set(reference, []);
    byReference.get(reference).push({ sourceType, id: String(sourceId), customerId, invoiceId });
  }

  const events = [];
  for (const payment of payments) {
    const invoiceId = idOf(payment.invoiceId);
    const customerId = invoiceId ? idOf(invoiceById.get(invoiceId)?.customerId) : null;
    const reference = explicitReference(payment.receiptReference);
    addReference(reference, 'payment', payment._id, customerId, invoiceId);
    events.push({
      sourceType: 'payment',
      id: String(payment._id),
      customerId,
      invoiceId,
      amount: round2(payment.amount),
      day: utcDay(payment.paidAt),
      reference
    });
  }
  for (const collection of collections) {
    const invoiceId = collectionInvoiceRef(collection);
    const customerId = idOf(collection.customerId);
    const reference = explicitReference(collection.receiptReference);
    addReference(reference, 'collection', collection._id, customerId, invoiceId);
    events.push({
      sourceType: 'collection',
      id: String(collection._id),
      customerId,
      invoiceId,
      amount: round2(collectionAppliedAmount(collection)),
      day: utcDay(collection.paymentDate),
      reference
    });
  }

  let explicitReferenceGroups = 0;
  for (const [reference, sources] of byReference) {
    if (sources.length < 2) continue;
    explicitReferenceGroups += 1;
    receiptCandidates.push(finding({
      classification: 'suspected_duplicate',
      code: 'explicit_reference',
      level: 'receipt',
      entityType: 'receipt_reference',
      entityId: reference,
      candidateOnly: false,
      message: 'The same explicit receipt reference is stored on more than one Payment or Collection. Review before treating them as one receipt.',
      sources
    }));
  }

  function pushGroups(keyFn, code, message) {
    const groups = new Map();
    for (const event of events) {
      const key = keyFn(event);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(event);
    }
    let groupCount = 0;
    for (const [key, members] of groups) {
      if (members.length < 2) continue;
      groupCount += 1;
      receiptCandidates.push(finding({
        classification: 'suspected_duplicate',
        code,
        level: 'receipt',
        entityType: 'receipt_candidate',
        entityId: key,
        candidateOnly: true,
        message,
        sources: members.map((member) => ({
          sourceType: member.sourceType,
          id: member.id,
          invoiceId: member.invoiceId,
          customerId: member.customerId,
          amount: member.amount,
          day: member.day,
          reference: member.reference
        }))
      }));
    }
    return groupCount;
  }

  const amountDateCustomerGroups = pushGroups(
    (event) => (event.customerId && event.day ? `${event.customerId}|${event.amount}|${event.day}` : null),
    'amount_date_customer_candidate',
    'Same customer, amount, and UTC day. Candidate only. This is not proof of a duplicate.'
  );
  const amountDateInvoiceGroups = pushGroups(
    (event) => (event.invoiceId && event.day ? `${event.invoiceId}|${event.amount}|${event.day}` : null),
    'amount_date_invoice_candidate',
    'Same invoice, amount, and UTC day. Candidate only. This is not proof of a duplicate.'
  );

  const identityConflictReferences = [];
  const identityByReference = new Map();
  for (const identity of identities) {
    const reference = explicitReference(identity.reference);
    if (!reference) continue;
    if (!identityByReference.has(reference)) identityByReference.set(reference, []);
    identityByReference.get(reference).push(identity);
  }
  for (const [reference, rows] of identityByReference) {
    if (rows.length < 2) continue;
    identityConflictReferences.push(reference);
    receiptCandidates.push(finding({
      classification: 'suspected_duplicate',
      code: 'receipt_identity_conflict',
      level: 'receipt',
      entityType: 'receipt_identity',
      entityId: reference,
      message: 'More than one ReceiptIdentity row uses this reference.',
      count: rows.length
    }));
  }

  const duplicateCandidateCount = explicitReferenceGroups + amountDateCustomerGroups + amountDateInvoiceGroups + identityConflictReferences.length;
  const orphanReceiptCount = orphanPayments + orphanCollectionsMissingInvoice + orphanCollectionsMissingCustomer;

  return {
    readOnly: true,
    writesPerformed: 0,
    generatedAt: today.toISOString(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    formulas: FORMULAS,
    scanned: {
      invoices: invoices.length,
      customers: customers.length,
      payments: payments.length,
      collections: collections.length,
      receiptIdentities: identities.length
    },
    summary: {
      discrepancyCounts: counts,
      byCode,
      duplicateCandidateGroups: {
        explicitReference: explicitReferenceGroups,
        amountDateCustomer: amountDateCustomerGroups,
        amountDateInvoice: amountDateInvoiceGroups,
        receiptIdentityConflicts: identityConflictReferences.length,
        totalGroups: duplicateCandidateCount
      },
      orphans: {
        paymentsMissingInvoice: orphanPayments,
        collectionsMissingInvoice: orphanCollectionsMissingInvoice,
        collectionsMissingCustomer: orphanCollectionsMissingCustomer,
        invoicesMissingCustomer,
        total: orphanReceiptCount
      },
      legacy: {
        invoicesMissingGrandTotal,
        missingPersistedVersion: missingVersion
      },
      bothChannelInvoices,
      overpayments,
      negativeBalances,
      customersWithManualReceived,
      customersManualReceivedDiffers,
      customersWithManualPrevious,
      customersManualPreviousDiffers,
      customersWithoutStoredReceived: customers.length - customersWithManualReceived
    },
    invoiceExceptions,
    customerExceptions,
    receiptCandidates
  };
}

export function findingsToCsv(findings) {
  const headers = ['classification', 'code', 'level', 'entityType', 'entityId', 'relatedId', 'customerId', 'stored', 'computed', 'candidateOnly', 'message'];
  const lines = [headers.join(',')];
  for (const finding of findings) {
    const cells = headers.map((header) => {
      const value = finding[header];
      const text = value == null ? '' : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    });
    lines.push(cells.join(','));
  }
  return `${lines.join('\n')}\n`;
}
