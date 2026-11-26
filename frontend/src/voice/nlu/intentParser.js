import {
  NAV_TARGETS,
  PAYMENT_CREDIT,
  normalizeTranscript
} from './lexicon.js';
import { parseCurrencyAmount, parseLineItems, parsePaymentType } from './currencyQty.js';
import { prepareTranscriptForNlu, UNICODE_NAME } from './transcriptNormalize.js';
import { scoreIntents } from './intentScorer.js';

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
 */
export function parseIntent(rawTranscript) {
  const prepared = prepareTranscriptForNlu(rawTranscript);
  const scored = scoreIntents(prepared);
  return {
    intent: scored.intent,
    confidence: scored.confidence,
    raw: rawTranscript,
    normalized: prepared,
    score: scored.score
  };
}

/**
 * @param {string} prepared normalized haystack
 * @param {string} intent
 */
export function extractEntities(prepared, intent) {
  const entities = {
    customerName: null,
    supplierName: null,
    productName: null,
    items: [],
    amount: null,
    paymentType: parsePaymentType(prepared),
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

  entities.items = parseLineItems(prepared);

  const namePattern = UNICODE_NAME;

  const customerPatterns = [
    new RegExp(`(?:invoice|bill)\\s+for\\s+(${namePattern})(?=\\s+(?:add|with|and|make|put|\\d|,)|[,.$]|$)`, 'iu'),
    new RegExp(`(?:for|to)\\s+(${namePattern})(?=\\s+(?:add|and|make|put|\\d)|[,.$]|$)`, 'iu'),
    new RegExp(`(?:customer|party|kollikkarar)\\s+(${namePattern})(?=\\s|,|$)`, 'iu'),
    new RegExp(`(?:collection|received|vasool)\\s+(?:of\\s+)?(?:\\d+\\s+)?(?:rupees?\\s+)?from\\s+(${namePattern})(?=\\s|,|$)`, 'iu'),
    new RegExp(`(${namePattern})\\s+(?:ku|kku)\\s+(?:oru\\s+)?(?:invoice|bill)`, 'iu'),
    new RegExp(`(?:ku|kku)\\s+(${namePattern})(?=\\s|$)`, 'iu'),
    new RegExp(`from\\s+(${namePattern})(?=\\s+(?:for|add|collection)|\\s*\\d|$|,|\\.)`, 'iu')
  ];

  for (const re of customerPatterns) {
    const m = prepared.match(re);
    if (m) {
      let name = sanitizeEntityName(m[1]);
      if (name.length >= 2) {
        entities.customerName = name;
        break;
      }
    }
  }

  const supplierMatch = prepared.match(
    new RegExp(`(?:from supplier|supplier|purchase from)\\s+(${namePattern})(?=\\s+for|\\s+with|\\s+\\d|$)`, 'iu')
  );
  if (supplierMatch) entities.supplierName = sanitizeEntityName(supplierMatch[1]);

  const expenseMatch = prepared.match(/expense\s+(?:of\s+)?(\d+(?:\.\d+)?)/i);
  if (expenseMatch) entities.amount = parseFloat(expenseMatch[1]);

  const collectionMatch = prepared.match(/(?:collection|vasool)\s+(?:of\s+)?(\d+(?:\.\d+)?)/i);
  if (collectionMatch) entities.amount = parseFloat(collectionMatch[1]);

  if (!entities.amount) {
    entities.amount = parseCurrencyAmount(prepared);
  }

  if (intent === 'create_expense') {
    const categoryMatch = prepared.match(
      new RegExp(`expense\\s+(?:of\\s+\\d+\\s+)?(?:rupees?\\s+)?(?:for\\s+)?(${namePattern})(?=\\s+of|\\s+\\d|$)`, 'iu')
    );
    if (categoryMatch) {
      entities.category = sanitizeEntityName(categoryMatch[1]);
      entities.vendor = entities.category;
    }
    const forTransport = prepared.match(new RegExp(`for\\s+(${namePattern})(?=\\s|$)`, 'iu'));
    if (forTransport) entities.vendor = sanitizeEntityName(forTransport[1]);
  }

  if (intent === 'create_customer' || intent === 'create_supplier' || intent === 'create_product') {
    const nameMatch =
      prepared.match(new RegExp(`(?:customer|supplier|product)\\s+(${namePattern})`, 'iu')) ||
      prepared.match(new RegExp(`(?:add|create|new)\\s+(${namePattern})(?=\\s|$)`, 'iu'));
    if (nameMatch) {
      const field =
        intent === 'create_supplier' ? 'supplierName' : intent === 'create_product' ? 'productName' : 'customerName';
      entities[field] = sanitizeEntityName(nameMatch[1]);
    }
  }

  if (PAYMENT_CREDIT.some((p) => prepared.includes(p.replace(/\s+/g, ' ')))) {
    entities.paymentType = 'credit';
  }

  if (intent === 'navigate' || intent === 'search_invoice') {
    for (const target of NAV_TARGETS) {
      if (target.keys.some((k) => prepared.includes(k))) {
        entities.navTarget = target.pathKey;
        break;
      }
    }
  }

  if (intent === 'search_customer' || intent === 'check_balance') {
    if (!entities.customerName) {
      const m = prepared.match(new RegExp(`(?:customer|find|search|balance|pending)\\s+(${namePattern})`, 'iu'));
      if (m) entities.customerName = sanitizeEntityName(m[1]);
    }
    entities.searchQuery = entities.customerName;
  }

  if (intent === 'search_product') {
    const m = prepared.match(new RegExp(`product\\s+(${namePattern})`, 'iu'));
    if (m) entities.productName = sanitizeEntityName(m[1]);
    entities.searchQuery = entities.productName;
  }

  if (entities.items.length === 1 && !entities.productName) {
    entities.productName = entities.items[0].description;
  }

  return entities;
}

function sanitizeEntityName(raw) {
  return (raw || '')
    .trim()
    .replace(/\b(create|invoice|bill|collection|customer|add|the|a|new|oru|pannu|pannunga|please)\b/giu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseVoiceCommand(rawTranscript) {
  const { intent, confidence, raw, normalized } = parseIntent(rawTranscript);
  const entities = extractEntities(normalized, intent);
  return { intent, confidence, raw, normalized, entities };
}