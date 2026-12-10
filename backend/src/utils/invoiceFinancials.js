import Invoice from '../models/Invoice.js';

/**
 * Round bill total to nearest 0 or 5 in the ones place (e.g. 223→220, 226→225, 227→230).
 */
export function roundBillAmount(rawAmount) {
  const n = Math.round(Number(rawAmount) || 0);
  const ones = n % 10;
  const base = n - ones;
  let billAmount = n;
  if (ones <= 4) billAmount = base;
  else if (ones <= 6) billAmount = base + 5;
  else billAmount = base + 10;
  const roundOff = billAmount - (Number(rawAmount) || 0);
  return { billAmount, roundOff };
}

/**
 * Subtotal - expense (rounded) + previous balance = grand total; balance due = grand - paid.
 */
export function buildInvoiceTotals({
  items = [],
  expense = 0,
  previousBalance = 0,
  paid = 0
}) {
  const subtotal = items.reduce(
    (sum, i) => sum + (Number(i.qty) || 0) * (Number(i.price) || 0),
    0
  );
  const expenseAmount = Number(expense) || 0;
  const billRaw = Math.max(subtotal - expenseAmount, 0);
  const { billAmount, roundOff } = roundBillAmount(billRaw);
  const prev = Number(previousBalance) || 0;
  const grandTotal = billAmount + prev;
  const paidAmount = Number(paid) || 0;
  const balanceDue = Math.max(grandTotal - paidAmount, 0);

  return {
    subtotal,
    total: subtotal,
    expense: expenseAmount,
    billAmount,
    roundOff,
    previousBalance: prev,
    grandTotal,
    paid: paidAmount,
    balance: balanceDue,
    totalBalance: balanceDue
  };
}

export function outstandingFromStoredTotals(totals = {}) {
  if (totals.grandTotal != null && totals.grandTotal !== undefined) {
    return Math.max(Number(totals.grandTotal) - (Number(totals.paid) || 0), 0);
  }
  return Number(totals.balance) || 0;
}

/**
 * Bill amount due on a stored invoice row (same grand-total source as payment recomputeTotals).
 */
export function storedInvoiceGrandTotal(invoice) {
  const totals = invoice?.totals || {};
  if (totals.grandTotal != null && totals.grandTotal !== undefined) {
    return Number(totals.grandTotal) || 0;
  }
  return buildInvoiceTotals({
    items: invoice?.items || [],
    expense: totals.expense ?? invoice?.expense ?? 0,
    previousBalance: totals.previousBalance ?? 0,
    paid: 0
  }).grandTotal;
}

/**
 * Linked collection payment: set paid and balance from stored grand total minus paid.
 */
export function invoiceTotalsAfterLinkedCollectionPayment(invoice, paidAmount) {
  const grand = storedInvoiceGrandTotal(invoice);
  const paid = Number(paidAmount) || 0;
  const balance = Math.max(grand - paid, 0);
  return {
    paid,
    balance,
    totalBalance: balance
  };
}

/**
 * Adjust invoice paid by a linked collection delta (POST +, DELETE -, PUT diff).
 */
export function invoiceTotalsAfterLinkedCollectionDelta(invoice, paidDelta) {
  const currentPaid = invoice?.totals?.paid || 0;
  const newPaid = Math.max(currentPaid + (Number(paidDelta) || 0), 0);
  return invoiceTotalsAfterLinkedCollectionPayment(invoice, newPaid);
}

/**
 * PUT /collections: invoice paid deltas (old invoice first, then new; never double-count one collection).
 */
export function planLinkedCollectionPutInvoiceDeltas(
  oldInvoiceId,
  newInvoiceId,
  oldApplied,
  newApplied
) {
  const oldId = oldInvoiceId != null && oldInvoiceId !== '' ? String(oldInvoiceId) : null;
  const newId = newInvoiceId != null && newInvoiceId !== '' ? String(newInvoiceId) : null;
  const oldA = Number(oldApplied) || 0;
  const newA = Number(newApplied) || 0;
  const deltas = [];

  if (oldId && newId && oldId === newId) {
    const diff = newA - oldA;
    if (diff !== 0) {
      deltas.push({ invoiceId: oldId, paidDelta: diff });
    }
    return deltas;
  }

  if (oldId && oldA !== 0) {
    deltas.push({ invoiceId: oldId, paidDelta: -oldA });
  }
  if (newId && newA !== 0) {
    deltas.push({ invoiceId: newId, paidDelta: newA });
  }
  return deltas;
}

/**
 * Invoices strictly before issue date (midnight), optionally excluding one id.
 */
export function selectPreviousInvoicesBeforeIssue(
  allInvoices,
  issuedAt,
  excludeInvoiceId = null
) {
  const dayStart = new Date(issuedAt || Date.now());
  dayStart.setHours(0, 0, 0, 0);

  return (allInvoices || []).filter((inv) => {
    if (excludeInvoiceId && inv._id.toString() === excludeInvoiceId.toString()) return false;
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate < dayStart;
  });
}

/**
 * Detail/create previous balance from prior invoice rows and customer manual opening.
 */
export function computePreviousBalanceAtIssue(previousInvoices, customer) {
  const calculated = (previousInvoices || []).reduce(
    (sum, inv) => sum + outstandingFromStoredTotals(inv.totals),
    0
  );

  if (previousInvoices.length === 0) {
    if (
      customer &&
      customer.manualPreviousBalance !== null &&
      customer.manualPreviousBalance !== undefined
    ) {
      return Number(customer.manualPreviousBalance) || 0;
    }
    return calculated;
  }

  return calculated;
}

/**
 * Previous balance for a bill: opening manual balance if no prior invoices, else sum of
 * prior invoices' balance due before this bill's issue date.
 */
export async function getCustomerPreviousBalanceBeforeInvoice(
  customerId,
  issuedAt,
  excludeInvoiceId = null
) {
  const Customer = (await import('../models/Customer.js')).default;
  const customer = await Customer.findById(customerId).lean();
  if (!customer) return 0;

  const allInvoices = await Invoice.find({ customerId }).lean();
  const previousInvoices = selectPreviousInvoicesBeforeIssue(
    allInvoices,
    issuedAt,
    excludeInvoiceId
  );

  return computePreviousBalanceAtIssue(previousInvoices, customer);
}
