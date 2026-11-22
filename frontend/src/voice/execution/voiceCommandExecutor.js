import { api } from '../../api/client.js';
import {
  customerFinancialsCacheKey,
  invalidateCache,
  invalidateInvoiceCaches
} from '../../api/resourceCache.js';
import { computeInvoiceTotals } from '../../utils/invoiceFinancials.js';

const recentCommandHashes = new Set();
const HASH_TTL_MS = 60_000;

function hashCommand(intent, draft) {
  return `${intent}:${JSON.stringify(draft)}`;
}

function registerCommandHash(hash) {
  recentCommandHashes.add(hash);
  setTimeout(() => recentCommandHashes.delete(hash), HASH_TTL_MS);
}

/** @internal tests */
export function isCommandHashRecentlyUsed(intent, draft) {
  return recentCommandHashes.has(hashCommand(intent, draft));
}

/**
 * @param {{ intent: string, draft: object }} plan
 * @param {{ customerFinancialsMap?: Record<string, object> }} context
 */
export async function executeVoiceCommand(plan, context = {}) {
  const hash = hashCommand(plan.intent, plan.draft);
  if (recentCommandHashes.has(hash)) {
    throw new Error('This command was already submitted. Wait a moment before confirming again.');
  }

  const { intent, draft } = plan;

  if (intent === 'create_invoice' || intent === 'create_cash_invoice') {
    const result = await createInvoice(draft, context);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_collection') {
    const result = await createCollection(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_customer') {
    const result = await createCustomer(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_expense') {
    const result = await createExpense(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_product') {
    const result = await createProduct(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_supplier') {
    const result = await createSupplier(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_purchase') {
    const result = await createPurchase(draft);
    registerCommandHash(hash);
    return result;
  }

  if (intent === 'create_stock') {
    const result = await createStock(draft);
    registerCommandHash(hash);
    return result;
  }

  throw new Error('This command cannot be executed.');
}

async function createInvoice(draft, context) {
  const isCash = draft.invoiceMode === 'cash_pos';
  const items = draft.items.map((i) => ({
    productId: i.productId || null,
    description: i.description,
    qty: Number(i.qty),
    price: Number(i.price),
    purchaseId: null,
    stockId: i.stockId || null
  }));

  let paid = Number(draft.paid) || 0;
  if (draft.status === 'paid') {
    const subtotal = items.reduce((s, i) => s + i.qty * i.price, 0);
    const prev =
      !isCash && draft.customerId && context.customerFinancialsMap?.[draft.customerId]
        ? context.customerFinancialsMap[draft.customerId].previousBalance ?? 0
        : 0;
    const totals = computeInvoiceTotals({
      subtotal,
      expense: Number(draft.expense) || 0,
      previousBalance: prev,
      paid: 0
    });
    paid = totals.grandTotal;
  }

  const payload = {
    items,
    status: draft.status,
    issuedAt: draft.issuedAt ? new Date(draft.issuedAt) : new Date(),
    dueAt: null,
    billNumber: draft.billNumber || '',
    box: draft.box || '',
    expense: Number(draft.expense) || 0,
    paid
  };

  if (!isCash) {
    payload.customerId = draft.customerId;
  }

  if (isCash) {
    const res = await api.post('/invoices', { ...payload, isFinalized: true });
    invalidateCache('stocks');
    invalidateInvoiceCaches();
    return { type: 'invoice', data: res.data, navigateKey: 'cashSales' };
  }

  const hasMissingQty = items.some((i) => !i.qty || i.qty === 0);
  if (hasMissingQty) {
    payload.status = 'draft';
    payload.paid = 0;
  }

  const res = await api.post('/invoices', payload);
  invalidateCache('stocks', 'customers', 'customers-lite');
  invalidateInvoiceCaches();
  if (draft.customerId) invalidateCache(customerFinancialsCacheKey(draft.customerId));
  return { type: 'invoice', data: res.data, navigateKey: 'sales' };
}

async function createCollection(draft) {
  const payload = {
    customerId: draft.customerId,
    amount: Number(draft.amount),
    discount: Number(draft.discount) || 0,
    paymentDate: draft.paymentDate ? new Date(draft.paymentDate) : new Date(),
    paymentMethod: draft.paymentMethod || 'cash',
    notes: draft.notes || '',
    invoiceId: draft.invoiceId || null
  };
  const res = await api.post('/collections', payload);
  invalidateCache('customers', 'customers-lite', customerFinancialsCacheKey(draft.customerId));
  return { type: 'collection', data: res.data, navigateKey: 'collections' };
}

async function createCustomer(draft) {
  const payload = {
    name: draft.name,
    contacts: { email: draft.email || '', phone: draft.phone || '' },
    billingAddress: draft.billingAddress || '',
    notes: draft.notes || ''
  };
  if (draft.manualPreviousBalance != null && draft.manualPreviousBalance !== '') {
    payload.manualPreviousBalance = Number(draft.manualPreviousBalance);
  }
  const res = await api.post('/customers', payload);
  invalidateCache('customers', 'customers-lite');
  return { type: 'customer', data: res.data, navigateKey: 'customers' };
}

async function createExpense(draft) {
  const payload = {
    category: draft.category,
    vendor: draft.vendor || '',
    amount: Number(draft.amount),
    notes: draft.notes || '',
    occurredAt: new Date().toISOString()
  };
  const res = await api.post('/expenses', payload);
  return { type: 'expense', data: res.data, navigateKey: 'expenses' };
}

async function createProduct(draft) {
  const payload = {
    name: draft.name,
    price: Number(draft.price),
    supplierName: draft.supplierName || '',
    measurementUnit: draft.measurementUnit || 'kg'
  };
  const res = await api.post('/products', payload);
  invalidateCache('products');
  return { type: 'product', data: res.data, navigateKey: 'products' };
}

async function createSupplier(draft) {
  const res = await api.post('/suppliers', draft);
  invalidateCache('suppliers', 'suppliers-lite');
  return { type: 'supplier', data: res.data, navigateKey: 'suppliers' };
}

async function createPurchase(draft) {
  const items = draft.items.map((i) => ({
    productId: i.productId || null,
    description: i.description,
    qty: Number(i.qty) || 0,
    price: Number(i.price)
  }));
  const subtotal = items.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const payload = {
    supplier: draft.supplier,
    items,
    expense: Number(draft.expense) || 0,
    invoiceNumber: '',
    box: '',
    purchaseDate: draft.purchaseDate ? new Date(draft.purchaseDate) : new Date(),
    paymentMethod: draft.paymentMethod || 'cash',
    paymentStatus: draft.paymentStatus || 'pending',
    notes: draft.notes || '',
    totals: {
      subtotal,
      expense: Number(draft.expense) || 0,
      total: subtotal + (Number(draft.expense) || 0),
      paid: 0,
      balance: subtotal + (Number(draft.expense) || 0)
    }
  };
  const res = await api.post('/purchases', payload);
  return { type: 'purchase', data: res.data, navigateKey: 'purchases' };
}

async function createStock(draft) {
  const payload = {
    productId: draft.productId,
    supplierName: draft.supplierName,
    quantity: Number(draft.quantity),
    unit: draft.unit || 'kg',
    notes: draft.notes || ''
  };
  const res = await api.post('/stocks', payload);
  invalidateCache('stocks', 'products');
  return { type: 'stock', data: res.data, navigateKey: 'stocks' };
}

export async function fetchCustomerBalanceReadonly(customerId) {
  const res = await api.get(`/customers/${customerId}/financials`);
  return res.data;
}