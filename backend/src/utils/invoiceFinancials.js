import Invoice from '../models/Invoice.js';

/** Round bill amount to nearest rupee (paise dropped). */
export function roundBillAmount(rawAmount) {
  const rounded = Math.round(Number(rawAmount) || 0);
  const roundOff = rounded - (Number(rawAmount) || 0);
  return { billAmount: rounded, roundOff };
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

  const dayStart = new Date(issuedAt || Date.now());
  dayStart.setHours(0, 0, 0, 0);

  const allInvoices = await Invoice.find({ customerId }).lean();
  const previousInvoices = allInvoices.filter((inv) => {
    if (excludeInvoiceId && inv._id.toString() === excludeInvoiceId.toString()) return false;
    const invDate = new Date(inv.issuedAt);
    invDate.setHours(0, 0, 0, 0);
    return invDate < dayStart;
  });

  const calculated = previousInvoices.reduce(
    (sum, inv) => sum + outstandingFromStoredTotals(inv.totals),
    0
  );

  if (previousInvoices.length === 0) {
    if (
      customer.manualPreviousBalance !== null &&
      customer.manualPreviousBalance !== undefined
    ) {
      return Number(customer.manualPreviousBalance) || 0;
    }
    return calculated;
  }

  return calculated;
}
