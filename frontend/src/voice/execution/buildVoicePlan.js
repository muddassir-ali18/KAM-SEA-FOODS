import { parseVoiceCommand } from '../nlu/intentParser.js';
import { matchByName, matchProduct, matchSupplier } from '../matching/entityMatcher.js';
import { canRoleUseIntent, resolveNavPath } from './rolePermissions.js';
import { computeInvoiceTotals } from '../../utils/invoiceFinancials.js';

/**
 * @typedef {Object} VoicePlan
 * @property {string} intent
 * @property {string} status - 'clarify'|'review'|'readonly'|'navigate'|'denied'|'unknown'
 * @property {string[]} questions
 * @property {object} draft - editable fields for review UI
 * @property {object|null} preview
 * @property {string|null} message
 * @property {Array} ambiguityChoices
 */

export function buildVoicePlan(transcript, context) {
  const { role, customers, products, stocks, suppliers } = context;
  const parsed = parseVoiceCommand(transcript);

  if (!canRoleUseIntent(role, parsed.intent)) {
    return {
      intent: parsed.intent,
      status: 'denied',
      questions: [],
      draft: {},
      preview: null,
      message: 'You do not have permission to perform this action with your account role.',
      ambiguityChoices: [],
      parsed
    };
  }

  if (parsed.intent === 'unknown') {
    return {
      intent: parsed.intent,
      status: 'unknown',
      questions: [],
      draft: { transcript },
      preview: null,
      message: 'I could not understand that command. Try: "Create invoice for Rahman, add 2 kg chicken at 250, credit."',
      ambiguityChoices: [],
      parsed
    };
  }

  if (parsed.intent === 'navigate') {
    const path = resolveNavPath(parsed.entities.navTarget, role);
    if (!path) {
      return {
        intent: parsed.intent,
        status: 'clarify',
        questions: ['Which page should I open? (e.g. pending sales, collections, customers)'],
        draft: { navTarget: parsed.entities.navTarget },
        preview: null,
        message: null,
        ambiguityChoices: [],
        parsed
      };
    }
    return {
      intent: parsed.intent,
      status: 'navigate',
      questions: [],
      draft: { path },
      preview: { label: `Open ${parsed.entities.navTarget || 'page'}` },
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }

  if (parsed.intent === 'search_customer' || parsed.intent === 'check_balance') {
    return buildCustomerReadPlan(parsed, customers);
  }

  if (parsed.intent === 'search_product') {
    return buildProductSearchPlan(parsed, products);
  }

  if (parsed.intent === 'search_invoice') {
    return {
      intent: parsed.intent,
      status: 'navigate',
      questions: [],
      draft: {
        path: resolveNavPath('sales', role),
        search: parsed.entities.searchQuery || ''
      },
      preview: { label: 'Search invoices', search: parsed.entities.searchQuery },
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }

  if (parsed.intent === 'create_invoice' || parsed.intent === 'create_cash_invoice') {
    return buildInvoicePlan(parsed, context);
  }

  if (parsed.intent === 'create_collection') {
    return buildCollectionPlan(parsed, customers);
  }

  if (parsed.intent === 'create_customer') {
    return buildCustomerCreatePlan(parsed);
  }

  if (parsed.intent === 'create_expense') {
    return buildExpensePlan(parsed);
  }

  if (parsed.intent === 'create_product') {
    return buildProductPlan(parsed);
  }

  if (parsed.intent === 'create_supplier') {
    return buildSupplierCreatePlan(parsed);
  }

  if (parsed.intent === 'create_purchase') {
    return buildPurchasePlan(parsed, context);
  }

  if (parsed.intent === 'create_stock') {
    return buildStockPlan(parsed, context);
  }

  return {
    intent: parsed.intent,
    status: 'unknown',
    questions: [],
    draft: {},
    preview: null,
    message: 'Command not supported yet.',
    ambiguityChoices: [],
    parsed
  };
}

function buildCustomerReadPlan(parsed, customers) {
  const questions = [];
  const ambiguityChoices = [];

  if (!parsed.entities.customerName) {
    questions.push('Which customer name should I look up?');
    return { intent: parsed.intent, status: 'clarify', questions, draft: {}, preview: null, message: null, ambiguityChoices, parsed };
  }

  const match = matchByName(parsed.entities.customerName, customers);
  if (match.status === 'none') {
    questions.push(`No customer found matching "${parsed.entities.customerName}". Check the spelling or add the customer first.`);
    return { intent: parsed.intent, status: 'clarify', questions, draft: { customerName: parsed.entities.customerName }, preview: null, message: null, ambiguityChoices, parsed };
  }
  if (match.status === 'ambiguous') {
    ambiguityChoices.push(...match.matches.map((m) => ({ type: 'customer', id: m._id, label: m.name })));
    questions.push(`Multiple customers match "${parsed.entities.customerName}". Please choose one.`);
    return { intent: parsed.intent, status: 'clarify', questions, draft: { customerName: parsed.entities.customerName }, preview: null, message: null, ambiguityChoices, parsed };
  }

  return {
    intent: parsed.intent,
    status: 'readonly',
    questions: [],
    draft: { customerId: match.match._id, customerName: match.match.name },
    preview: { type: 'customer_balance', customerId: match.match._id, customerName: match.match.name },
    message: null,
    ambiguityChoices,
    parsed
  };
}

function buildProductSearchPlan(parsed, products) {
  if (!parsed.entities.productName) {
    return {
      intent: parsed.intent,
      status: 'clarify',
      questions: ['Which product should I search for?'],
      draft: {},
      preview: null,
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }
  const match = matchByName(parsed.entities.productName, products);
  if (match.status === 'unique') {
    return {
      intent: parsed.intent,
      status: 'readonly',
      questions: [],
      draft: {},
      preview: {
        type: 'product',
        name: match.match.name,
        price: match.match.price,
        unit: match.match.measurementUnit
      },
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }
  if (match.status === 'ambiguous') {
    return {
      intent: parsed.intent,
      status: 'clarify',
      questions: ['Multiple products match. Pick one:'],
      draft: {},
      preview: null,
      message: null,
      ambiguityChoices: match.matches.map((m) => ({ type: 'product', id: m._id, label: `${m.name} (₹${m.price})` })),
      parsed
    };
  }
  return {
    intent: parsed.intent,
    status: 'clarify',
    questions: [`No product found for "${parsed.entities.productName}".`],
    draft: {},
    preview: null,
    message: null,
    ambiguityChoices: [],
    parsed
  };
}

function buildInvoicePlan(parsed, context) {
  const { customers, products, stocks, customerFinancials } = context;
  const questions = [];
  const ambiguityChoices = [];
  const isCashPos = parsed.intent === 'create_cash_invoice' || parsed.entities.paymentType === 'cash_sale';

  let customerId = null;
  let customerName = null;

  if (!isCashPos) {
    if (!parsed.entities.customerName) {
      questions.push('Which customer is this invoice for?');
    } else {
      const match = matchByName(parsed.entities.customerName, customers);
      if (match.status === 'unique') {
        customerId = match.match._id;
        customerName = match.match.name;
      } else if (match.status === 'ambiguous') {
        ambiguityChoices.push(...match.matches.map((m) => ({ type: 'customer', id: m._id, label: m.name })));
        questions.push(`Multiple customers match "${parsed.entities.customerName}". Please choose one.`);
      } else {
        questions.push(`Customer "${parsed.entities.customerName}" was not found. Add the customer first or check the name.`);
      }
    }

    if (parsed.entities.customerName && parsed.entities.paymentType === 'cash_sale') {
      questions.push(
        'You named a customer and asked for cash. Do you mean: (A) Credit customer invoice marked fully paid, or (B) Cash sale with no customer (POS)?'
      );
    }
  }

  const lineItems = [];
  for (const item of parsed.entities.items) {
    const prodMatch = matchProduct(item.description, products, stocks);
    let productId = null;
    let stockId = null;
    let description = item.description;
    let price = item.price;
    let priceSource = item.price ? 'spoken' : null;

    if (prodMatch.status === 'unique') {
      if (prodMatch.kind === 'stock') {
        stockId = prodMatch.match.stockId || prodMatch.match._id;
        productId = prodMatch.match.productId;
        description = prodMatch.match.name;
      } else {
        productId = prodMatch.match._id;
        description = prodMatch.match.name;
        if (!price && prodMatch.match.price) {
          price = prodMatch.match.price;
          priceSource = 'catalog';
        }
      }
    } else if (prodMatch.status === 'ambiguous') {
      ambiguityChoices.push(
        ...prodMatch.matches.map((m) => ({
          type: 'product_pick',
          lineIndex: lineItems.length,
          id: m._id,
          label: m.name
        }))
      );
      questions.push(`Which product did you mean for "${item.description}"?`);
    }

    if (!price) {
      questions.push(`What is the rate per unit for ${description || item.description}?`);
    }

    lineItems.push({
      productId,
      stockId,
      description: description || item.description,
      qty: item.qty,
      price: price || null,
      priceSource,
      unit: item.unit || 'kg'
    });
  }

  if (lineItems.length === 0) {
    questions.push('Add at least one line item with quantity and product (e.g. "2 kilograms chicken at 250 rupees").');
  }

  let paymentType = parsed.entities.paymentType;
  if (!paymentType) paymentType = isCashPos ? 'cash_sale' : 'credit';
  if (paymentType === 'credit') paymentType = 'sent';

  let status = 'draft';
  let paid = 0;
  if (isCashPos) {
    status = 'paid';
  } else if (paymentType === 'paid') {
    status = 'paid';
  } else if (paymentType === 'partial') {
    status = 'partial';
    if (!parsed.entities.amount) questions.push('How much was paid for this partial invoice?');
    else paid = parsed.entities.amount;
  } else if (paymentType === 'sent' || paymentType === 'credit') {
    status = 'sent';
    paid = 0;
  }

  const invoiceMode = isCashPos ? 'cash_pos' : customerId ? 'credit' : 'credit';

  const draft = {
    invoiceMode,
    customerId,
    customerName,
    items: lineItems,
    status,
    paid,
    expense: 0,
    issuedAt: new Date().toISOString().split('T')[0],
    paymentTypeLabel:
      invoiceMode === 'cash_pos' ? 'Cash sale (no customer)' : paymentType === 'paid' ? 'Fully paid' : status === 'partial' ? 'Partial' : 'Credit'
  };

  if (questions.length > 0 || ambiguityChoices.length > 0) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices, parsed };
  }

  const subtotal = lineItems.reduce((s, i) => s + (Number(i.qty) || 0) * (Number(i.price) || 0), 0);
  const prevBal = customerFinancials?.previousBalance ?? customerFinancials?.balance ?? 0;
  const totalsPreview = computeInvoiceTotals({
    subtotal,
    expense: 0,
    previousBalance: invoiceMode === 'cash_pos' ? 0 : prevBal,
    paid: status === 'paid' ? undefined : paid
  });
  if (status === 'paid') {
    totalsPreview.paid = totalsPreview.grandTotal;
    totalsPreview.totalBalance = 0;
  }

  const preview = {
    type: 'invoice',
  invoiceMode,
    customerName: customerName || '— Cash sale —',
    items: lineItems.map((i) => ({
      description: i.description,
      qty: i.qty,
      price: i.price,
      priceSource: i.priceSource,
      lineTotal: (Number(i.qty) || 0) * (Number(i.price) || 0)
    })),
    paymentTypeLabel: draft.paymentTypeLabel,
    totals: totalsPreview
  };

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview,
    message: 'Please review this invoice preview and confirm before creating.',
    ambiguityChoices: [],
    parsed
  };
}

function buildCollectionPlan(parsed, customers) {
  const questions = [];
  const ambiguityChoices = [];

  if (!parsed.entities.customerName) {
    questions.push('Which customer is this collection from?');
  }
  if (!parsed.entities.amount) {
    questions.push('What amount was collected (in rupees)?');
  }

  let customerId = null;
  let customerName = null;
  if (parsed.entities.customerName) {
    const match = matchByName(parsed.entities.customerName, customers);
    if (match.status === 'unique') {
      customerId = match.match._id;
      customerName = match.match.name;
    } else if (match.status === 'ambiguous') {
      ambiguityChoices.push(...match.matches.map((m) => ({ type: 'customer', id: m._id, label: m.name })));
      questions.push(`Multiple customers match "${parsed.entities.customerName}".`);
    } else {
      questions.push(`Customer "${parsed.entities.customerName}" not found.`);
    }
  }

  const draft = {
    customerId,
    customerName,
    amount: parsed.entities.amount,
    discount: 0,
    paymentDate: new Date().toISOString().split('T')[0],
    paymentMethod: 'cash',
    notes: '',
    invoiceId: null
  };

  if (questions.length) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices, parsed };
  }

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: {
      type: 'collection',
      customerName,
      amount: draft.amount,
      discount: 0,
      paymentMethod: 'cash'
    },
    message: 'Please confirm this collection before saving.',
    ambiguityChoices: [],
    parsed
  };
}

function buildCustomerCreatePlan(parsed) {
  const name = parsed.entities.customerName;
  if (!name || name.length < 2) {
    return {
      intent: parsed.intent,
      status: 'clarify',
      questions: ['What is the customer name? (at least 2 characters)'],
      draft: {},
      preview: null,
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }
  const draft = { name, email: '', phone: '', billingAddress: '', notes: '', manualPreviousBalance: null };
  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'customer', name },
    message: 'Confirm to add this customer.',
    ambiguityChoices: [],
    parsed
  };
}

function buildExpensePlan(parsed) {
  const questions = [];
  if (!parsed.entities.amount) questions.push('What is the expense amount in rupees?');
  const category = parsed.entities.category || parsed.entities.vendor || 'General';
  const vendor = parsed.entities.vendor || category;
  if (!category) questions.push('What category or vendor is this expense for?');

  const draft = {
    category,
    vendor,
    amount: parsed.entities.amount,
    notes: parsed.entities.expenseNotes || ''
  };

  if (questions.length) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices: [], parsed };
  }

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'expense', category, vendor, amount: draft.amount },
    message: 'Confirm to record this expense.',
    ambiguityChoices: [],
    parsed
  };
}

function buildProductPlan(parsed) {
  const questions = [];
  if (!parsed.entities.productName) questions.push('What is the product name?');
  const price = parsed.entities.items[0]?.price || parsed.entities.productPrice || parseAmountFromParsed(parsed);
  if (!price) questions.push('What is the product price per unit?');

  const draft = {
    name: parsed.entities.productName,
    price,
    supplierName: '',
    measurementUnit: 'kg'
  };

  if (questions.length) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices: [], parsed };
  }

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'product', name: draft.name, price: draft.price, unit: draft.measurementUnit },
    message: 'Confirm to add this product.',
    ambiguityChoices: [],
    parsed
  };
}

function parseAmountFromParsed(parsed) {
  return parsed.entities.amount;
}

function buildSupplierCreatePlan(parsed) {
  if (!parsed.entities.supplierName || parsed.entities.supplierName.length < 2) {
    return {
      intent: parsed.intent,
      status: 'clarify',
      questions: ['What is the supplier name?'],
      draft: {},
      preview: null,
      message: null,
      ambiguityChoices: [],
      parsed
    };
  }
  const draft = {
    name: parsed.entities.supplierName,
    contacts: { email: '', phone: '' },
    address: '',
    notes: '',
    previousBalance: 0
  };
  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'supplier', name: draft.name },
    message: 'Confirm to add this supplier.',
    ambiguityChoices: [],
    parsed
  };
}

function buildPurchasePlan(parsed, context) {
  const { suppliers, products } = context;
  const questions = [];
  const ambiguityChoices = [];

  let supplierName = parsed.entities.supplierName;
  if (supplierName) {
    const match = matchSupplier(supplierName, suppliers);
    if (match.status === 'unique') supplierName = match.match.name;
    else if (match.status === 'ambiguous') {
      ambiguityChoices.push(...match.matches.map((m) => ({ type: 'supplier', id: m._id, label: m.name })));
      questions.push('Which supplier did you mean?');
    }
  } else {
    questions.push('Which supplier is this purchase from?');
  }

  const items = [];
  for (const item of parsed.entities.items) {
    const prodMatch = matchByName(item.description, products);
    items.push({
      productId: prodMatch.status === 'unique' ? prodMatch.match._id : null,
      description: prodMatch.status === 'unique' ? prodMatch.match.name : item.description,
      qty: item.qty,
      price: item.price || (prodMatch.status === 'unique' ? prodMatch.match.price : null),
      priceSource: item.price ? 'spoken' : prodMatch.status === 'unique' ? 'catalog' : null
    });
    if (!item.price && prodMatch.status !== 'unique') {
      questions.push(`Rate for ${item.description}?`);
    }
  }

  if (items.length === 0) questions.push('Add purchase items with quantity and product.');

  const draft = {
    supplier: supplierName,
    items,
    paymentMethod: 'cash',
    paymentStatus: 'pending',
    expense: 0,
    purchaseDate: new Date().toISOString().split('T')[0]
  };

  if (questions.length) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices, parsed };
  }

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'purchase', supplier: supplierName, items },
    message: 'Confirm to create this purchase.',
    ambiguityChoices: [],
    parsed
  };
}

function buildStockPlan(parsed, context) {
  const { products, suppliers } = context;
  const questions = [];
  const item = parsed.entities.items[0];
  const qty = item?.qty || parsed.entities.stockQuantity;
  const productName = parsed.entities.productName || item?.description;

  if (!productName) questions.push('Which product is this stock for?');
  if (!qty) questions.push('What quantity to add?');

  let productId = null;
  let supplierName = parsed.entities.supplierName || '';
  if (productName) {
    const match = matchByName(productName, products);
    if (match.status === 'unique') {
      productId = match.match._id;
      if (!supplierName) supplierName = match.match.supplierName || '';
    } else if (match.status === 'none') {
      questions.push(`Product "${productName}" not found. Add product first.`);
    } else {
      questions.push(`Multiple products match "${productName}".`);
    }
  }

  const draft = {
    productId,
    productName,
    supplierName,
    quantity: qty,
    unit: 'kg',
    notes: ''
  };

  if (questions.length) {
    return { intent: parsed.intent, status: 'clarify', questions, draft, preview: null, message: null, ambiguityChoices: [], parsed };
  }

  return {
    intent: parsed.intent,
    status: 'review',
    questions: [],
    draft,
    preview: { type: 'stock', productName, quantity: qty, supplierName },
    message: 'Confirm to add stock entry.',
    ambiguityChoices: [],
    parsed
  };
}

/**
 * Re-validate draft after manual edits in review UI.
 */
export function finalizePlanForReview(plan, context) {
  if (plan.status !== 'review' && plan.intent !== 'create_invoice' && plan.intent !== 'create_cash_invoice') {
    return plan;
  }
  const draft = plan.draft;
  const missing = [];
  if (draft.invoiceMode !== 'cash_pos' && !draft.customerId) missing.push('Customer is required for credit invoices.');
  if (!draft.items?.length) missing.push('At least one item is required.');
  draft.items?.forEach((i, idx) => {
    if (!i.description) missing.push(`Item ${idx + 1}: description required.`);
    if (!i.qty || Number(i.qty) <= 0) missing.push(`Item ${idx + 1}: quantity required.`);
    if (!i.price || Number(i.price) <= 0) missing.push(`Item ${idx + 1}: price required.`);
  });
  if (missing.length) {
    return { ...plan, status: 'clarify', questions: missing };
  }
  let prevBal = 0;
  if (draft.customerId && context.customerFinancialsMap?.[draft.customerId]) {
    prevBal = context.customerFinancialsMap[draft.customerId].previousBalance ?? 0;
  }
  const subtotal = draft.items.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0);
  let totalsPreview = computeInvoiceTotals({
    subtotal,
    expense: Number(draft.expense) || 0,
    previousBalance: draft.invoiceMode === 'cash_pos' ? 0 : prevBal,
    paid: draft.status === 'paid' ? 0 : Number(draft.paid) || 0
  });
  if (draft.status === 'paid') {
    totalsPreview = { ...totalsPreview, paid: totalsPreview.grandTotal, totalBalance: 0 };
  }
  return {
    ...plan,
    preview: {
      ...plan.preview,
      totals: totalsPreview
    }
  };
}