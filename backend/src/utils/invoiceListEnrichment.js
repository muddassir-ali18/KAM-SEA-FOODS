/**
 * List-route previous balance: sum of invoice totals.balance for invoices
 * issued before today (local midnight), unless customer.manualPreviousBalance is set.
 * Must match legacy GET /invoices behavior exactly.
 */

import { parseInvoiceListRequest } from './invoiceListQuery.js';

export function normalizeCustomerIdFromInvoice(inv) {
  if (!inv?.customerId) return null;
  if (inv.customerId._id) return inv.customerId._id.toString();
  if (typeof inv.customerId === 'string') return inv.customerId;
  return inv.customerId.toString?.() || null;
}

export function collectCustomerIdsFromInvoices(invoices) {
  const ids = new Set();
  for (const inv of invoices || []) {
    const id = normalizeCustomerIdFromInvoice(inv);
    if (id) ids.add(id);
  }
  return [...ids];
}

export function collectProductIdsFromInvoices(invoices) {
  const productIds = new Set();
  for (const invoice of invoices || []) {
    if (!invoice.items?.length) continue;
    for (const item of invoice.items) {
      if (item.productId && typeof item.productId === 'string') {
        productIds.add(item.productId);
      }
    }
  }
  return productIds;
}

export function attachProductsToInvoiceItems(invoices, productMap) {
  for (const invoice of invoices || []) {
    if (!invoice.items?.length) continue;
    for (const item of invoice.items) {
      if (item.productId && typeof item.productId === 'string') {
        const product = productMap.get(item.productId);
        if (product) {
          item.productId = product;
        }
      }
    }
  }
  return invoices;
}

/**
 * @param {Array<{ customerId: unknown, issuedAt: Date|string, totals?: { balance?: number } }>} balanceRows
 * @param {Array<{ _id: unknown, manualPreviousBalance?: number|null }>} customers
 * @param {Date} [todayRef]
 */
export function computeCustomerPreviousBalancesForList(
  customerIds,
  balanceRows,
  customers,
  todayRef = new Date()
) {
  const today = new Date(todayRef);
  today.setHours(0, 0, 0, 0);

  const customerMap = new Map(
    (customers || []).map((c) => [c._id.toString(), c])
  );

  const invoicesByCustomer = new Map();
  for (const customerId of customerIds) {
    invoicesByCustomer.set(customerId, []);
  }

  for (const inv of balanceRows || []) {
    const rawId =
      inv.customerId?._id?.toString?.() ||
      inv.customerId?.toString?.() ||
      inv.customerId;
    if (!rawId) continue;
    const customerId = rawId.toString();
    if (!invoicesByCustomer.has(customerId)) continue;
    invoicesByCustomer.get(customerId).push(inv);
  }

  const customerPreviousBalances = new Map();

  for (const customerId of customerIds) {
    const customer = customerMap.get(customerId);
    const customerInvoices = invoicesByCustomer.get(customerId) || [];

    const previousInvoices = customerInvoices.filter((inv) => {
      const invDate = new Date(inv.issuedAt);
      invDate.setHours(0, 0, 0, 0);
      return invDate < today;
    });

    const calculatedPreviousBalance = previousInvoices.reduce(
      (sum, inv) => sum + (inv.totals?.balance || 0),
      0
    );

    const previousBalance =
      customer &&
      customer.manualPreviousBalance !== null &&
      customer.manualPreviousBalance !== undefined
        ? customer.manualPreviousBalance
        : calculatedPreviousBalance;

    customerPreviousBalances.set(customerId, previousBalance);
  }

  return customerPreviousBalances;
}

export function attachListPreviousBalanceToInvoices(invoices, customerPreviousBalances) {
  for (const invoice of invoices || []) {
    if (!invoice.customerId) continue;
    const customerId =
      invoice.customerId._id?.toString() ||
      invoice.customerId.toString() ||
      invoice.customerId;
    const previousBalance = customerPreviousBalances.get(customerId) || 0;
    if (invoice.customerId._id) {
      invoice.customerId.previousBalance = previousBalance;
    } else if (typeof invoice.customerId === 'object') {
      invoice.customerId = { ...invoice.customerId, previousBalance };
    }
  }
  return invoices;
}

/** @deprecated Prefer parseInvoiceListRequest — kept for legacy callers */
export function parseInvoiceListQuery(query = {}) {
  const parsed = parseInvoiceListRequest(query);
  if (!parsed.ok) {
    const limitParsed = query.limit ? parseInt(query.limit, 10) : null;
    const pageParsed = query.page ? parseInt(query.page, 10) : null;
    const paginated = pageParsed != null && !Number.isNaN(pageParsed) && pageParsed > 0;
    const limit = paginated
      ? Math.min(Math.max(limitParsed || 50, 1), 500)
      : limitParsed && limitParsed > 0
        ? limitParsed
        : null;
    return {
      paginated,
      page: paginated ? pageParsed : null,
      limit,
      skip: paginated && limit ? (pageParsed - 1) * limit : 0,
      limitOnly:
        query.limit != null && query.limit !== '' && (query.page == null || query.page === ''),
      legacyLimit: !paginated ? limit : null
    };
  }
  const v = parsed.value;
  return {
    paginated: v.paginated,
    page: v.page,
    limit: v.limit,
    skip: v.skip,
    limitOnly: query.limit != null && query.limit !== '' && !v.paginated,
    legacyLimit: v.legacyLimit,
    request: v
  };
}

export async function enrichInvoiceListDocuments(invoices, models) {
  const { Product, Customer, Invoice } = models;
  const productIds = collectProductIdsFromInvoices(invoices);
  if (productIds.size > 0) {
    const products = await Product.find({ _id: { $in: Array.from(productIds) } }).lean();
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));
    attachProductsToInvoiceItems(invoices, productMap);
  }

  const customerIds = collectCustomerIdsFromInvoices(invoices);
  if (customerIds.length === 0) {
    return invoices;
  }

  const [balanceRows, customers] = await Promise.all([
    Invoice.find({ customerId: { $in: customerIds } })
      .select('customerId issuedAt totals.balance')
      .lean(),
    Customer.find({ _id: { $in: customerIds } })
      .select('manualPreviousBalance')
      .lean()
  ]);

  const customerPreviousBalances = computeCustomerPreviousBalancesForList(
    customerIds,
    balanceRows,
    customers
  );
  attachListPreviousBalanceToInvoices(invoices, customerPreviousBalances);
  return invoices;
}

export function buildPaginationMeta({ page, limit, total }) {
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