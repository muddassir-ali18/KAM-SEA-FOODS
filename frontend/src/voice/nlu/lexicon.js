/** Normalization and multilingual keyword lexicon (English, Tamil script hints, Tanglish). */

export const TANGLISH_VERBS = [
  'pannu',
  'pannunga',
  'podu',
  'add pannu',
  'create pannu',
  'ku',
  'kku',
  'la',
  'oru',
  'rendu',
  'moonu',
  'naalu',
  'naan',
  'nal',
  'idha',
  'itha'
];

export const TANGLISH_NUMBERS = {
  oru: 1,
  one: 1,
  rendu: 2,
  two: 2,
  moonu: 3,
  three: 3,
  naalu: 4,
  naan: 4,
  nal: 4,
  four: 4,
  anju: 5,
  five: 5
};

export const INTENT_PHRASES = {
  create_invoice: [
    'create invoice',
    'create bill',
    'new invoice',
    'new bill',
    'sales entry',
    'invoice create',
    'bill create',
    'invoice pannu',
    'bill pannu',
    'oru invoice',
    'bill podu',
    'invoice podu',
    'ku invoice',
    'kku invoice'
  ],
  create_cash_invoice: [
    'cash sale',
    'cash bill',
    'cash invoice',
    'pos sale',
    'walk in'
  ],
  create_collection: [
    'record collection',
    'collection',
    'received from',
    'payment from',
    'collect',
    'collection pannu',
    'amount received',
    'vasool',
    'vangi pannu',
    'money from'
  ],
  create_customer: [
    'add customer',
    'new customer',
    'create customer',
    'customer add'
  ],
  create_purchase: [
    'add purchase',
    'create purchase',
    'new purchase',
    'purchase from'
  ],
  create_expense: [
    'add expense',
    'new expense',
    'expense for',
    'expense add'
  ],
  create_product: [
    'add product',
    'new product',
    'create product'
  ],
  create_supplier: [
    'add supplier',
    'new supplier',
    'create supplier'
  ],
  create_stock: [
    'add stock',
    'stock entry',
    'add to stock'
  ],
  search_customer: ['find customer', 'search customer', 'look up customer', 'customer find'],
  search_invoice: ['find invoice', 'search invoice', 'search bill', 'find bill'],
  search_product: ['find product', 'search product', 'look up product'],
  check_balance: [
    'pending balance',
    'check balance',
    'balance due',
    'outstanding',
    'how much does',
    'owe'
  ],
  navigate: ['open', 'go to', 'show', 'navigate']
};

export const NAV_TARGETS = [
  { keys: ['pending sales', 'pending bills', 'pending invoice'], pathKey: 'pendingSales' },
  { keys: ['cash sales', 'cash bill page'], pathKey: 'cashSales' },
  { keys: ['sales', 'invoices'], pathKey: 'sales' },
  { keys: ['collections', 'collection'], pathKey: 'collections' },
  { keys: ['customers', 'customer list'], pathKey: 'customers' },
  { keys: ['purchases', 'purchase list'], pathKey: 'purchases' },
  { keys: ['pending purchases'], pathKey: 'pendingPurchases' },
  { keys: ['expenses', 'expense list'], pathKey: 'expenses' },
  { keys: ['products', 'product list'], pathKey: 'products' },
  { keys: ['suppliers'], pathKey: 'suppliers' },
  { keys: ['stocks', 'stock'], pathKey: 'stocks' },
  { keys: ['dashboard', 'home'], pathKey: 'dashboard' },
  { keys: ['settings'], pathKey: 'settings' },
  { keys: ['reports'], pathKey: 'reports' }
];

export const PAYMENT_CREDIT = [
  'credit',
  'on credit',
  'credit invoice',
  'credit bill',
  'credit la',
  'credit la podu',
  'put on credit',
  'credit pannu'
];

export const PAYMENT_CASH = [
  'cash',
  'cash bill',
  'cash invoice',
  'fully paid',
  'full paid',
  'paid in full',
  'cash la',
  'cash pannu'
];

export const PAYMENT_PARTIAL = ['partial', 'partial payment', 'part paid'];

export const CURRENCY_WORDS = /\b(rupees?|rs\.?|inr|₹|rupee)\b/i;
export const LAKH_WORD = /\b(lakh|lakhs)\b/i;
export const THOUSAND_WORD = /\b(thousand|k)\b/i;
export const AAYIRAM = /\b(aayiram|ayiram)\b/i;

export const QTY_UNITS = ['kg', 'kilo', 'kilos', 'kilogram', 'kilograms', 'g', 'gram', 'grams', 'l', 'liter', 'litre', 'ml', 'pcs', 'piece', 'pieces', 'box', 'pack'];

export function normalizeTranscript(text) {
  if (!text || typeof text !== 'string') return '';
  let s = text.toLowerCase().trim();
  s = s.replace(/₹/g, ' rupees ');
  s = s.replace(/,/g, '');
  s = s.replace(/\s+/g, ' ');
  return s;
}

export function expandTamilNumberTokens(tokens) {
  return tokens.map((t) => {
    if (TANGLISH_NUMBERS[t] != null) return String(TANGLISH_NUMBERS[t]);
    return t;
  });
}