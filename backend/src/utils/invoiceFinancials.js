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
