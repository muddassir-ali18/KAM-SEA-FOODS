import Customer from '../models/Customer.js';
import Invoice from '../models/Invoice.js';
import { CustomerVersionConflictError } from './customerFinancialConcurrency.js';

async function loadCustomerWithSession(customerId, session) {
  const q = Customer.findById(customerId);
  if (session) q.session(session);
  return q;
}

async function loadCustomerInvoices(customerId, session) {
  const q = Invoice.find({ customerId }).select('issuedAt totals').lean();
  if (session) q.session(session);
  return q;
}

function calculatedPreviousBalanceFromInvoices(invoices) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const previousInvoices = invoices.filter((inv) => new Date(inv.issuedAt) < today);
  return previousInvoices.reduce((sum, inv) => sum + (inv.totals?.balance || 0), 0);
}

async function persistCustomerManualsCAS(customer, fields, session) {
  const expectedVersion = customer.__v;
  const filter = { _id: customer._id, __v: expectedVersion };
  const update = {
    $set: {
      manualPreviousBalance: fields.manualPreviousBalance,
      manualReceivedAmount: fields.manualReceivedAmount,
      manualBalance: fields.manualBalance
    },
    $inc: { __v: 1 }
  };
  const options = { new: true };
  if (session) options.session = session;

  const updated = await Customer.findOneAndUpdate(filter, update, options);
  if (!updated) {
    throw new CustomerVersionConflictError();
  }
  return updated;
}

function computeManualFields(customer, invoices, receivedDelta, previousBalanceDelta) {
  const calculatedPreviousBalance = calculatedPreviousBalanceFromInvoices(invoices);

  const currentPreviousBalance =
    customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
      ? customer.manualPreviousBalance
      : calculatedPreviousBalance;

  const manualPreviousBalance = Math.max(
    currentPreviousBalance + (Number(previousBalanceDelta) || 0),
    0
  );

  const currentReceived =
    customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
      ? customer.manualReceivedAmount
      : customer.receivedAmount || 0;
  const manualReceivedAmount = Math.max(
    currentReceived + (Number(receivedDelta) || 0),
    0
  );

  const currentTotal =
    customer.manualTotal !== null && customer.manualTotal !== undefined
      ? customer.manualTotal
      : customer.total || 0;
  const manualBalance = Math.max(currentTotal - manualReceivedAmount, 0);

  return { manualPreviousBalance, manualReceivedAmount, manualBalance };
}

/**
 * POST /collections: deduct applied amount from customer manuals (existing formulas).
 */
export async function applyCustomerManualsForCollectionCreate(customerId, appliedAmount, session) {
  const applied = Number(appliedAmount) || 0;
  if (applied <= 0) return;

  const customer = await loadCustomerWithSession(customerId, session);
  if (!customer) return;

  const invoices = await loadCustomerInvoices(customerId, session);
  const fields = computeManualFields(customer, invoices, applied, -applied);
  await persistCustomerManualsCAS(customer, fields, session);
}

/**
 * PUT /collections: adjust manuals by amount difference (existing formulas).
 */
export async function applyCustomerManualsForCollectionAmountDiff(customerId, amountDiff, session) {
  const diff = Number(amountDiff) || 0;
  if (diff === 0) return;

  const customer = await loadCustomerWithSession(customerId, session);
  if (!customer) return;

  const invoices = await loadCustomerInvoices(customerId, session);
  const fields = computeManualFields(customer, invoices, diff, -diff);
  await persistCustomerManualsCAS(customer, fields, session);
}

/**
 * DELETE /collections: restore customer manuals (existing formulas).
 */
export async function applyCustomerManualsForCollectionDelete(customerId, appliedAmount, session) {
  const applied = Number(appliedAmount) || 0;
  if (applied <= 0) return;

  const customer = await loadCustomerWithSession(customerId, session);
  if (!customer) return;

  const invoices = await loadCustomerInvoices(customerId, session);
  const fields = computeManualFields(customer, invoices, -applied, applied);
  await persistCustomerManualsCAS(customer, fields, session);
}