import Collection from '../../../src/models/Collection.js';
import Customer from '../../../src/models/Customer.js';
import Invoice from '../../../src/models/Invoice.js';

export async function snapshotFinancials({ customerId, invoiceIds = [] }) {
  const ids = [...new Set(invoiceIds.filter(Boolean))];
  const invoices = await Promise.all(ids.map((id) => Invoice.findById(id).lean()));
  return {
    collectionCount: await Collection.countDocuments(),
    customer: customerId ? await Customer.findById(customerId).lean() : null,
    invoices: Object.fromEntries(
      ids.map((id, i) => [String(id), invoices[i]])
    )
  };
}

export function pickCustomerManuals(customer) {
  if (!customer) return null;
  return {
    manualReceivedAmount: customer.manualReceivedAmount ?? 0,
    manualPreviousBalance: customer.manualPreviousBalance ?? 0,
    manualBalance: customer.manualBalance ?? 0
  };
}

export function pickInvoiceTotals(invoice) {
  if (!invoice?.totals) return null;
  return {
    paid: invoice.totals.paid ?? 0,
    balance: invoice.totals.balance ?? 0,
    grandTotal: invoice.totals.grandTotal ?? null
  };
}