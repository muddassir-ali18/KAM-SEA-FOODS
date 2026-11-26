import { AAYIRAM, LAKH_WORD, THOUSAND_WORD, QTY_UNITS, TANGLISH_NUMBERS } from './lexicon.js';
import { UNICODE_WORD } from './transcriptNormalize.js';

const STOP_DESCRIPTIONS = new Set([
  'kg',
  'kilo',
  'kilos',
  'kilogram',
  'kilograms',
  'rupees',
  'rupee',
  'rs',
  'inr',
  'of',
  'at',
  'per',
  'and',
  'credit',
  'cash',
  'la',
  'podu',
  'pannu',
  'make',
  'it',
  'add',
  'invoice',
  'bill',
  'create',
  'customer',
  'collection'
]);

/** Product name only — excludes units, prices, filler verbs (human speech tolerance). */
const PRODUCT_FRAGMENT = `(?:${UNICODE_WORD}\\s+){0,1}${UNICODE_WORD}(?:\\s+(?!at|per|rate|rupees|rs|credit|cash|la|podu|pannu)${UNICODE_WORD}){0,2}`;

/**
 * Parse Indian currency expressions from text.
 * @returns {number | null}
 */
export function parseCurrencyAmount(text) {
  if (!text) return null;
  let s = text.toLowerCase().replace(/,/g, ' ');

  const lakhMatch = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${LAKH_WORD.source}`, 'i'));
  if (lakhMatch) return Math.round(parseFloat(lakhMatch[1]) * 100000);

  const thousandMatch = s.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${THOUSAND_WORD.source}`, 'i'));
  if (thousandMatch) return Math.round(parseFloat(thousandMatch[1]) * 1000);

  if (AAYIRAM.test(s)) {
    const n = s.match(/(\d+)\s*(?:aayiram|ayiram)/i);
    if (n) return parseInt(n[1], 10) * 1000;
  }

  const atRate = s.match(/(?:at|@|per|rate)\s*(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|₹|rooba|ruba)?/i);
  if (atRate) return parseFloat(atRate[1]);

  const rupeePatterns = [
    /(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|rooba|ruba)/i,
    /(?:rupees?|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i,
    /(?:amount|collection|expense|paid|vasool)\s*(?:of)?\s*(\d+(?:\.\d+)?)/i
  ];

  for (const re of rupeePatterns) {
    const m = s.match(re);
    if (m) {
      const v = parseFloat(m[1]);
      if (Number.isFinite(v) && v > 0) return v;
    }
  }
  return null;
}

function spokenQtyToNumber(token) {
  const t = (token || '').toLowerCase();
  if (TANGLISH_NUMBERS[t] != null) return TANGLISH_NUMBERS[t];
  const n = parseFloat(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Extract line items from natural speech (multiple items, Tamil names, flexible order).
 */
export function parseLineItems(text) {
  if (!text) return [];
  const items = [];
  const seen = new Set();

  const qty = '(\\d+(?:\\.\\d+)?|oru|rendu|moonu|naalu|naan|nal|anju)';

  const patterns = [
    new RegExp(
      `${qty}\\s*(?:kg|kilo|kilos|kilograms|கிலோ)\\s+(?:of\\s+)?(${UNICODE_WORD}(?:\\s+${UNICODE_WORD}){0,2})\\s+(?:at|@|per|rate|-|–)\\s*(\\d+(?:\\.\\d+)?)\\s*(?:rupees?|rs\\.?|inr|rooba|ruba)?`,
      'giu'
    ),
    new RegExp(
      `(?:add|podu|podunga)\\s+${qty}\\s*(?:kg|kilo|kilos|kilograms)?\\s*(?:of\\s+)?(${PRODUCT_FRAGMENT})\\s+(?:at|@|per)?\\s*(\\d+(?:\\.\\d+)?)`,
      'giu'
    ),
    new RegExp(
      `${qty}\\s+(${PRODUCT_FRAGMENT})\\s+(\\d+(?:\\.\\d+)?)\\s*(?:rupees?|rs\\.?)?`,
      'giu'
    )
  ];

  const segments = splitItemClauses(text);

  const productFirst = new RegExp(
    `(${PRODUCT_FRAGMENT})\\s+${qty}\\s*(?:kg|kilo|kilograms)?\\s*(?:at|@|per|rate)?\\s*(\\d+(?:\\.\\d+)?)`,
    'giu'
  );

  for (const segment of segments) {
    for (const re of patterns) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(segment)) !== null) {
        pushItem(match[1], match[2], match[3], match[0]);
      }
    }
    productFirst.lastIndex = 0;
    let match;
    while ((match = productFirst.exec(segment)) !== null) {
      pushItem(match[2], match[1], match[3], match[0]);
    }
  }

  function pushItem(qtyRaw, description, priceRaw, fragment) {
    const qtyNum = spokenQtyToNumber(qtyRaw);
    const descriptionClean = cleanDescription(description);
    const price = priceRaw ? parseFloat(priceRaw) : null;
    if (!descriptionClean || STOP_DESCRIPTIONS.has(descriptionClean.toLowerCase())) return;
    const descLower = descriptionClean.toLowerCase();
    if (/\b(invoice|bill|credit|customer|collection|pannu)\b/.test(descLower)) return;
    if (!qtyNum || qtyNum <= 0) return;
    const hasUnit = /(kg|kilo|kilograms?|g|gram|pcs|piece)/i.test(fragment);
    if (!price && !hasUnit) return;
    const key = `${qtyNum}|${descriptionClean.toLowerCase()}|${price}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({
      qty: qtyNum,
      description: descriptionClean,
      price: price && price > 0 ? price : null,
      unit: inferUnit(fragment)
    });
  }

  return items;
}

function splitItemClauses(text) {
  return text
    .split(/\s+and\s+|\s+matum\s+|\s+mattum\s+|\s+plus\s+|,\s*(?=add|podu|\d|oru|rendu)/giu)
    .map((s) => s.trim())
    .filter(Boolean);
}

function cleanDescription(raw) {
  let d = (raw || '')
    .replace(/\b(kg|kilo|kilos|kilograms|at|per|rate|credit|cash|rupees|rs|inr|rooba|and|make|it|a|an|the|la|podu|credit la)\b/giu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (d.length < 2) return '';
  return d
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

function inferUnit(fragment) {
  const f = fragment.toLowerCase();
  for (const u of QTY_UNITS) {
    if (f.includes(u)) return u === 'kilo' || u === 'kilos' || u === 'kilograms' ? 'kg' : u;
  }
  return 'kg';
}

export function parsePaymentType(text) {
  const s = (text || '').toLowerCase();
  if (/\b(credit la|on credit|credit invoice|credit bill|put on credit|credit pannu|kadan|kadana)\b/u.test(s)) {
    return 'credit';
  }
  if (/\bcredit\b/.test(s) && !/\bcash\s+credit\b/.test(s)) {
    return 'credit';
  }
  if (/\b(partial|konjam)\b/.test(s)) return 'partial';
  if (/\b(cash sale|cash bill|walk in|pos|counter)\b/.test(s)) return 'cash_sale';
  if (/\b(cash|fully paid|full paid|paid in full|kasu|kasula)\b/.test(s)) return 'paid';
  return null;
}