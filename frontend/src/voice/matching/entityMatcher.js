/**
 * Match spoken names to existing records. Never auto-pick ambiguous matches.
 */

const SCORE_EXACT = 100;
const SCORE_STARTS = 80;
const SCORE_CONTAINS = 50;
const SCORE_TOKEN = 40;
const AMBIGUITY_GAP = 15;

function normalizeName(s) {
  return (s || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '')
    .replace(/\s+/g, ' ');
}

function scoreMatch(query, candidateName) {
  const q = normalizeName(query);
  const c = normalizeName(candidateName);
  if (!q || !c) return 0;
  if (q === c) return SCORE_EXACT;
  if (c.startsWith(q) || q.startsWith(c)) return SCORE_STARTS;
  if (c.includes(q) || q.includes(c)) return SCORE_CONTAINS;
  const qTokens = q.split(' ');
  const cTokens = c.split(' ');
  let tokenHits = 0;
  for (const qt of qTokens) {
    if (qt.length < 2) continue;
    if (cTokens.some((ct) => ct === qt || ct.startsWith(qt))) tokenHits += 1;
  }
  if (tokenHits > 0) return SCORE_TOKEN * tokenHits;
  return 0;
}

/**
 * @param {string} query
 * @param {Array<{ _id: string, name: string }>} list
 * @param {{ minScore?: number }} [opts]
 */
export function matchByName(query, list, opts = {}) {
  const minScore = opts.minScore ?? SCORE_TOKEN;
  if (!query || !list?.length) {
    return { status: 'missing', matches: [], query };
  }

  const scored = list
    .map((row) => ({
      ...row,
      score: scoreMatch(query, row.name || row.supplier || '')
    }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return { status: 'none', matches: [], query };
  }

  if (scored.length === 1) {
    return { status: 'unique', match: scored[0], matches: scored, query };
  }

  if (scored[0].score === SCORE_EXACT && scored[1].score < SCORE_EXACT) {
    return { status: 'unique', match: scored[0], matches: scored, query };
  }

  if (scored[0].score - scored[1].score >= AMBIGUITY_GAP && scored[0].score >= SCORE_STARTS) {
    return { status: 'unique', match: scored[0], matches: scored, query };
  }

  return { status: 'ambiguous', matches: scored.slice(0, 5), query };
}

/**
 * Match product by name; prefer exact product catalog over stock labels.
 */
export function matchProduct(query, products, stocks = []) {
  const productResult = matchByName(query, products.map((p) => ({ ...p, name: p.name })));
  if (productResult.status === 'unique') {
    return { ...productResult, kind: 'product' };
  }

  const stockOptions = (stocks || [])
    .filter((s) => s.productId?.name || s.productId)
    .map((s) => ({
      _id: s._id,
      name: typeof s.productId === 'object' ? s.productId.name : s.description || 'Stock',
      productId: typeof s.productId === 'object' ? s.productId._id : s.productId,
      stockId: s._id,
      supplierName: s.supplierName,
      quantity: s.quantity
    }));

  const stockResult = matchByName(query, stockOptions);
  if (stockResult.status === 'unique') {
    return { ...stockResult, kind: 'stock' };
  }

  if (productResult.status === 'ambiguous') return { ...productResult, kind: 'product' };
  if (stockResult.status === 'ambiguous') return { ...stockResult, kind: 'stock' };
  if (productResult.status === 'none' && stockResult.status === 'none') {
    return { status: 'none', matches: [], query, kind: 'product' };
  }
  return productResult.status !== 'none' ? { ...productResult, kind: 'product' } : { ...stockResult, kind: 'stock' };
}

export function matchSupplier(query, suppliers) {
  return matchByName(
    query,
    suppliers.map((s) => ({ ...s, name: s.name }))
  );
}