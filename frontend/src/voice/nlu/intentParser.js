import {
  INTENT_PHRASES,
  NAV_TARGETS,
  PAYMENT_CREDIT,
  normalizeTranscript,
  expandTamilNumberTokens
} from './lexicon.js';
import { parseCurrencyAmount, parseLineItems, parsePaymentType } from './currencyQty.js';

export const WRITE_INTENTS = new Set([
  'create_invoice',
  'create_cash_invoice',
  'create_collection',
  'create_customer',
  'create_purchase',
  'create_expense',
  'create_product',
  'create_supplier',
  'create_stock'
]);

export const READ_INTENTS = new Set(['search_customer', 'search_invoice', 'search_product', 'check_balance', 'navigate']);

/**
 * @param {string} rawTranscript
 * @returns {{ intent: string, confidence: 'high'|'low', raw: string, normalized: string }}
 */
export function parseIntent(rawTranscript) {
  const normalized = normalizeTranscript(rawTranscript);
  const tokens = expandTamilNumberTokens(normalized.split(/\s+/).filter(Boolean));
  const haystack = tokens.join(' ');

  if (!haystack) {
    return { intent: 'unknown', confidence: 'low', raw: rawTranscript, normalized };
  }

  for (const phrase of INTENT_PHRASES.create_cash_invoice) {
    if (haystack.includes(phrase)) {
      return { intent: 'create_cash_invoice', confidence: 'high', raw: rawTranscript, normalized };
    }
  }

  for (const [intent, phrases] of Object.entries(INTENT_PHRASES)) {
    if (intent === 'create_cash_invoice') continue;
    for (const phrase of phrases) {
      if (haystack.includes(phrase)) {
        return { intent, confidence: 'high', raw: rawTranscript, normalized };
      }
    }
  }

  if (/\b(customer|bill|invoice|collection|purchase|expense)\b/.test(haystack)) {
    if (/\b(invoice|bill)\b/.test(haystack) && /\b(for|customer|ku|kku)\b/.test(haystack)) {
      return { intent: 'create_invoice', confidence: 'low', raw: rawTranscript, normalized };
    }
    if (/\bcollection\b/.test(haystack) || (/\breceived\b/.test(haystack) && /\bfrom\b/.test(haystack))) {
      return { intent: 'create_collection', confidence: 'low', raw: rawTranscript, normalized };
    }
  }

  if (INTENT_PHRASES.navigate.some((p) => haystack.startsWith(p) || haystack.includes(p))) {
    return { intent: 'navigate', confidence: 'low', raw: rawTranscript, normalized };
  }

  return { intent: 'unknown', confidence: 'low', raw: rawTranscript, normalized };
}

/**
 * @param {string} normalized
 * @param {string} intent
 */
export function extractEntities(normalized, intent) {
  const entities = {
    customerName: null,
    supplierName: null,
    productName: null,
    items: [],
    amount: null,
    paymentType: parsePaymentType(normalized),
    paymentMethod: 'cash',
    category: null,
    vendor: null,
    expenseNotes: null,
    customerPhone: null,
    customerEmail: null,
    navTarget: null,
    searchQuery: null,
    productPrice: null,
    stockQuantity: null,
    measurementUnit: 'kg',
    discount: null,
    notes: null
  };

  entities.items = parseLineItems(normalized);

  const forCustomer =
    normalized.match(/(?:invoice|bill)\s+for\s+([a-z][\w\s.-]{1,30}?)(?:\s+(?:add|with|make|put|and|\d)|$)/i) ||
    normalized.match(/(?:for|to|customer|party)\s+([a-z][\w\s.-]{1,30}?)(?:\s+(?:add|at|with|make|put|and|\d)|$)/i) ||
    normalized.match(/(?:collection|received)\s+(?:of\s+)?(?:\d+\s+)?(?:rupees?\s+)?from\s+([a-z][\w\s.-]{1,30}?)(?:\s|$)/i) ||
    normalized.match(/(?:ku|kku)\s+([a-z][\w\s.-]{1,40}?)(?:\s|$)/i) ||
    normalized.match(/([a-z][\w\s.-]{2,30}?)\s+ku\s+(?:oru\s+)?(?:invoice|bill)/i);

  if (forCustomer) {
    let name = forCustomer[1].trim();
    name = name.replace(/\b(create|invoice|bill|collection|customer|add|the|a|new)\b/gi, '').trim();
    if (name.length >= 2) entities.customerName = name;
  }

  const supplierMatch = normalized.match(/(?:from supplier|supplier|purchase from)\s+([a-z0-9][\w\s.-]{1,40}?)(?:\s+for|\s+with|\s+\d|$)/i);
  if (supplierMatch) entities.supplierName = supplierMatch[1].trim();

  const expenseMatch = normalized.match(/expense\s+(?:of\s+)?(\d+(?:\.\d+)?)/i);
  if (expenseMatch) entities.amount = parseFloat(expenseMatch[1]);

  const collectionMatch = normalized.match(/collection\s+(?:of\s+)?(\d+(?:\.\d+)?)/i);
  if (collectionMatch) entities.amount = parseFloat(collectionMatch[1]);

  if (!entities.amount) {
    entities.amount = parseCurrencyAmount(normalized);
  }

  const categoryMatch = normalized.match(/expense\s+(?:of\s+\d+\s+)?(?:rupees?\s+)?(?:for\s+)?([a-z][\w\s-]{2,30}?)(?:\s+of|\s+\d|$)/i);
  if (categoryMatch && intent === 'create_expense') {
    entities.category = categoryMatch[1].replace(/\b(rupees|rs|inr)\b/gi, '').trim();
    entities.vendor = entities.category;
  }

  if (intent === 'create_expense') {
    const forTransport = normalized.match(/for\s+([a-z][\w\s-]{2,30})/i);
    if (forTransport) entities.vendor = forTransport[1].trim();
  }

  if (intent === 'create_customer' || intent === 'create_supplier' || intent === 'create_product') {
    const nameMatch =
      normalized.match(/(?:customer|supplier|product)\s+([a-z][\w\s.-]{2,40})/i) ||
      normalized.match(/(?:add|create|new)\s+([a-z][\w\s.-]{2,40}?)(?:\s|$)/i);
    if (nameMatch) {
      const field = intent === 'create_supplier' ? 'supplierName' : intent === 'create_product' ? 'productName' : 'customerName';
      entities[field] = nameMatch[1].replace(/\b(customer|supplier|product)\b/gi, '').trim();
    }
  }

  if (PAYMENT_CREDIT.some((p) => normalized.includes(p))) {
    entities.paymentType = 'credit';
  }

  if (intent === 'navigate' || intent === 'search_invoice') {
    for (const target of NAV_TARGETS) {
      if (target.keys.some((k) => normalized.includes(k))) {
        entities.navTarget = target.pathKey;
        break;
      }
    }
  }

  if (intent === 'search_customer' || intent === 'check_balance') {
    if (!entities.customerName) {
      const m = normalized.match(/(?:customer|find|search|balance|pending)\s+([a-z][\w\s.-]{2,30})/i);
      if (m) entities.customerName = m[1].trim();
    }
    entities.searchQuery = entities.customerName;
  }

  if (intent === 'search_product') {
    const m = normalized.match(/product\s+([a-z][\w\s.-]{2,30})/i);
    if (m) entities.productName = m[1].trim();
    entities.searchQuery = entities.productName;
  }

  if (entities.items.length === 1 && !entities.productName) {
    entities.productName = entities.items[0].description;
  }

  return entities;
}

export function parseVoiceCommand(rawTranscript) {
  const { intent, confidence, raw, normalized } = parseIntent(rawTranscript);
  const entities = extractEntities(normalized, intent);
  return { intent, confidence, raw, normalized, entities };
}