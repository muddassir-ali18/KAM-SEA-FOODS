import { INTENT_PHRASES } from './lexicon.js';

/**
 * Keyword weights for tolerant, human-style speech.
 * Higher score wins; ties broken by priority order.
 */
const INTENT_PRIORITY = [
  'create_cash_invoice',
  'create_collection',
  'create_invoice',
  'create_purchase',
  'create_expense',
  'create_customer',
  'create_product',
  'create_supplier',
  'create_stock',
  'check_balance',
  'search_customer',
  'search_invoice',
  'search_product',
  'navigate'
];

export const INTENT_KEYWORDS = {
  create_invoice: {
    strong: ['invoice', 'bill', 'sales entry', 'vilai', 'pattiyal'],
    action: ['create', 'new', 'add', 'make', 'generate', 'entry'],
    tamil: ['pannu', 'pannunga', 'oru', 'ku', 'kku']
  },
  create_cash_invoice: {
    strong: ['cash sale', 'pos', 'walk in', 'counter sale'],
    tokens: ['cash bill', 'cash invoice', 'without customer']
  },
  create_collection: {
    strong: ['collection', 'vasool', 'vangi', 'received', 'receipt'],
    tokens: ['payment from', 'collect', 'amount received', 'money from']
  },
  create_customer: {
    strong: ['customer', 'kollikkarar', 'party'],
    action: ['add', 'new', 'create', 'register']
  },
  create_purchase: {
    strong: ['purchase', 'buying', 'procurement'],
    tokens: ['from supplier', 'purchase from']
  },
  create_expense: {
    strong: ['expense', 'selavu', 'spend', 'cost']
  },
  create_product: {
    strong: ['product', 'item master'],
    action: ['add', 'new', 'create']
  },
  create_supplier: {
    strong: ['supplier', 'vendor'],
    action: ['add', 'new', 'create']
  },
  create_stock: {
    strong: ['stock', 'inventory', 'warehouse'],
    tokens: ['stock entry', 'add to stock']
  },
  search_customer: {
    strong: ['find customer', 'search customer', 'lookup customer', 'customer find', 'customer search']
  },
  search_invoice: {
    strong: ['find invoice', 'search invoice', 'find bill', 'search bill']
  },
  search_product: {
    strong: ['find product', 'search product', 'product search']
  },
  check_balance: {
    strong: ['balance', 'outstanding', 'pending balance', 'balance due', 'how much', 'kadan']
  },
  navigate: {
    strong: ['open', 'go to', 'show', 'navigate', 'take me to', 'display']
  }
};

function countHits(haystack, terms = []) {
  let n = 0;
  for (const t of terms) {
    if (haystack.includes(t)) n += 1;
  }
  return n;
}

/**
 * @param {string} haystack prepared transcript
 */
export function scoreIntents(haystack) {
  if (!haystack) return { intent: 'unknown', confidence: 'low', score: 0 };

  const scores = {};

  for (const intent of INTENT_PRIORITY) {
    let score = 0;
    const phrases = INTENT_PHRASES[intent] || [];
    for (const ph of phrases) {
      if (haystack.includes(ph)) score += 12;
    }

    const cfg = INTENT_KEYWORDS[intent];
    if (cfg) {
      score += countHits(haystack, cfg.strong) * 8;
      score += countHits(haystack, cfg.action) * 4;
      score += countHits(haystack, cfg.tamil) * 3;
      score += countHits(haystack, cfg.tokens) * 6;
    }

    scores[intent] = score;
  }

  // Human phrasing: invoice + customer cue without exact phrase
  const hasBillWord = /\b(invoice|bill|pattiyal|vilai)\b/.test(haystack);
  const hasCustomerCue = /\b(for|customer|ku|kku|party|kollikkarar)\b/.test(haystack);
  const hasItemCue = /\b(\d+\s*kg|kilo|chicken|mutton|fish|add\s+\d|at\s+\d+|rupees|rs)\b/.test(haystack);
  const hasCollectionCue = /\b(collection|vasool|received|from)\b/.test(haystack) && /\d/.test(haystack);

  if (hasBillWord && (hasCustomerCue || hasItemCue)) {
    scores.create_invoice = (scores.create_invoice || 0) + 10;
  }
  if (hasCollectionCue) {
    scores.create_collection = (scores.create_collection || 0) + 8;
  }

  let best = 'unknown';
  let bestScore = 0;
  for (const intent of INTENT_PRIORITY) {
    const s = scores[intent] || 0;
    if (s > bestScore) {
      bestScore = s;
      best = intent;
    } else if (s === bestScore && s > 0 && INTENT_PRIORITY.indexOf(intent) < INTENT_PRIORITY.indexOf(best)) {
      best = intent;
    }
  }

  const minScore = best === 'navigate' ? 4 : 6;
  if (bestScore < minScore) {
    return { intent: 'unknown', confidence: 'low', score: bestScore, scores };
  }

  return {
    intent: best,
    confidence: bestScore >= 12 ? 'high' : 'low',
    score: bestScore,
    scores
  };
}