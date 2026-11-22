import { AAYIRAM, LAKH_WORD, THOUSAND_WORD, QTY_UNITS } from './lexicon.js';

const STOP_DESCRIPTIONS = new Set(['kg', 'kilo', 'kilos', 'kilogram', 'kilograms', 'rupees', 'rupee', 'rs', 'inr', 'of', 'at', 'per', 'and']);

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

  const atRate = s.match(/(?:at|@|per)\s*(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|₹)?/i);
  if (atRate) return parseFloat(atRate[1]);

  const rupeePatterns = [
    /(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr)/i,
    /(?:rupees?|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i,
    /(?:amount|collection|expense|paid)\s*(?:of)?\s*(\d+(?:\.\d+)?)/i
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

/**
 * Extract line items from natural speech.
 */
export function parseLineItems(text) {
  if (!text) return [];
  const items = [];
  const seen = new Set();

  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilos|kilograms|g|grams)\s+(?:of\s+)?([a-z][a-z\s-]{2,40}?)\s+(?:at|@|per)\s*(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|inr|₹)?/gi,
    /add\s+(\d+(?:\.\d+)?)\s*(?:kg|kilo|kilos|kilograms)?\s+(?:of\s+)?([a-z][a-z\s-]{2,40}?)\s+(?:at|@|per)\s*(\d+(?:\.\d+)?)/gi,
    /(\d+(?:\.\d+)?)\s+([a-z][a-z\s-]{2,40}?)\s+(?:at|@|per)\s*(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?)?/gi
  ];

  for (const re of patterns) {
    let match;
    while ((match = re.exec(text)) !== null) {
      const qty = parseFloat(match[1]);
      let description = cleanDescription(match[2]);
      const price = match[3] ? parseFloat(match[3]) : null;
      if (!description || STOP_DESCRIPTIONS.has(description)) continue;
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const key = `${qty}|${description}|${price}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        qty,
        description,
        price: price && price > 0 ? price : null,
        unit: inferUnit(match[0])
      });
    }
    if (items.length) break;
  }

  return items;
}

function cleanDescription(raw) {
  let d = (raw || '')
    .toLowerCase()
    .replace(/\b(credit|cash|rupees|rs|inr|and|make|it|a|an|the)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (d.length < 2) return '';
  return d.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^\w/, (c) => c.toUpperCase());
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
  if (/\b(credit la|on credit|credit invoice|credit bill|put on credit|credit pannu)\b/.test(s)) {
    return 'credit';
  }
  if (/\bcredit\b/.test(s) && !/\bcash\s+credit\b/.test(s)) {
    return 'credit';
  }
  if (/\b(partial)\b/.test(s)) return 'partial';
  if (/\b(cash sale|cash bill|walk in|pos)\b/.test(s)) return 'cash_sale';
  if (/\b(cash|fully paid|full paid|paid in full)\b/.test(s)) return 'paid';
  return null;
}