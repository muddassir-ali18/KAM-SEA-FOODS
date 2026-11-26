/**
 * Customer list financial summaries — shared between GET /customers and GET /customers/:id/financials.
 * Logic must stay identical to pre-Stage-3 behavior.
 */

/** Amount credited to customer balance after discount (amount − discount). */
export function collectionAppliedAmount(col) {
  const amount = Number(col?.amount) || 0;
  const discount = Number(col?.discount) || 0;
  return Math.max(amount - discount, 0);
}

export function getTodayMidnightMs(refDate = new Date()) {
  const today = new Date(refDate);
  today.setHours(0, 0, 0, 0);
  return today.getTime();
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

export function indexCollectionAmountsByCustomer(allCollections) {
  const collectionsByCustomer = new Map();
  for (const col of allCollections || []) {
    const id = col.customerId?.toString();
    if (!id) continue;
    collectionsByCustomer.set(
      id,
      (collectionsByCustomer.get(id) || 0) + collectionAppliedAmount(col)
    );
  }
  return collectionsByCustomer;
}

export function buildCustomerFinancials(
  customers,
  invoicesByCustomer,
  collectionsByCustomer,
  todayMs
) {
  return (customers || []).map((customer) => {
    const customerId = customer._id.toString();
    const invoices = invoicesByCustomer.get(customerId) || [];
    const collectionAmount = collectionsByCustomer.get(customerId) || 0;

    const previousInvoices = invoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate.getTime() < todayMs;
    });
    const calculatedPreviousBalance = previousInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.balance || 0),
      0
    );

    const previousBalance =
      customer.manualPreviousBalance !== null && customer.manualPreviousBalance !== undefined
        ? customer.manualPreviousBalance
        : calculatedPreviousBalance;

    const todayInvoices = invoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate.getTime() === todayMs;
    });
    const todaysPurchase = todayInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.total || 0),
      0
    );

    const total = previousBalance + todaysPurchase;
    const invoicePaidAmount = invoices.reduce((sum, inv) => sum + (inv.totals?.paid || 0), 0);
    const receivedAmount = invoicePaidAmount + collectionAmount;
    const balance = total - receivedAmount;

    const invoiceCount = invoices.length;
    const lastInvoiceDate =
      invoices.length > 0
        ? invoices.reduce((latest, inv) => {
            const invDate = new Date(inv.issuedAt);
            return invDate > latest ? invDate : latest;
          }, new Date(0))
        : null;

    return {
      ...customer,
      previousBalance,
      todaysPurchase:
        customer.manualTodaysPurchase !== null && customer.manualTodaysPurchase !== undefined
          ? customer.manualTodaysPurchase
          : todaysPurchase,
      total:
        customer.manualTotal !== null && customer.manualTotal !== undefined
          ? customer.manualTotal
          : total,
      receivedAmount:
        customer.manualReceivedAmount !== null && customer.manualReceivedAmount !== undefined
          ? customer.manualReceivedAmount
          : receivedAmount,
      balance:
        customer.manualBalance !== null && customer.manualBalance !== undefined
          ? customer.manualBalance
          : balance,
      invoiceCount,
      lastInvoiceDate
    };
  });
}

export function buildSingleCustomerFinancials(
  customer,
  invoices,
  collections,
  todayMs
) {
  const customerId = customer._id.toString();
  const collectionAmount = (collections || []).reduce(
    (sum, col) => sum + collectionAppliedAmount(col),
    0
  );
  const invoicesByCustomer = new Map([[customerId, invoices || []]]);
  const collectionsByCustomer = new Map([[customerId, collectionAmount]]);
  return buildCustomerFinancials([customer], invoicesByCustomer, collectionsByCustomer, todayMs)[0];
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
  collection: 'customerId amount discount paymentDate paymentMethod notes',
  lite: 'name contacts manualPreviousBalance'
};