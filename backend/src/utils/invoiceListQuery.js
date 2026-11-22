import mongoose from 'mongoose';
import { startEndOfBusinessDay } from './businessTimezone.js';

const VALID_STATUS = new Set(['draft', 'sent', 'paid', 'partial', 'overdue']);
const VALID_CUSTOMER_TYPE = new Set(['cash', 'credit']);
const VALID_SORT = new Set(['default', 'recent']);

export function escapeRegexLiteral(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** @deprecated Use startEndOfBusinessDay */
export function startEndOfLocalDay(ref) {
  return startEndOfBusinessDay(ref);
}

export { startEndOfBusinessDay };

/**
 * Pending sales list — must match frontend filterPendingSalesInvoices.
 */
export function buildPendingSalesMongoFilter() {
  return {
    isFinalized: { $ne: true },
    $or: [
      { status: 'draft' },
      { status: { $ne: 'draft' }, 'totals.balance': { $gt: 0 } }
    ]
  };
}

export function buildCashSalesMongoFilter() {
  return {
    $or: [{ customerId: null }, { customerId: { $exists: false } }]
  };
}

export function buildCreditSalesMongoFilter() {
  return {
    customerId: { $exists: true, $ne: null }
  };
}

/**
 * @param {Record<string, string|undefined>} query
 * @returns {{ ok: true, value: ParsedInvoiceListRequest } | { ok: false, errors: string[] }}
 */
export function parseInvoiceListRequest(query = {}) {
  const errors = [];
  const pageRaw = query.page;
  const limitRaw = query.limit;

  const pageParsed = pageRaw != null && pageRaw !== '' ? parseInt(String(pageRaw), 10) : null;
  const paginated = pageParsed != null && !Number.isNaN(pageParsed) && pageParsed > 0;
  if (pageRaw != null && pageRaw !== '' && !paginated) {
    errors.push('page must be a positive integer');
  }

  let limit = null;
  const limitParsed = limitRaw != null && limitRaw !== '' ? parseInt(String(limitRaw), 10) : null;
  if (paginated) {
    limit = Math.min(Math.max(limitParsed || 50, 1), 500);
    if (limitParsed != null && Number.isNaN(limitParsed)) {
      errors.push('limit must be an integer');
    }
  } else if (limitParsed != null && limitParsed > 0 && !Number.isNaN(limitParsed)) {
    limit = limitParsed;
  }

  const status = query.status ? String(query.status).trim() : null;
  if (status && !VALID_STATUS.has(status)) {
    errors.push(`status must be one of: ${[...VALID_STATUS].join(', ')}`);
  }

  const customerType = query.customerType ? String(query.customerType).trim().toLowerCase() : null;
  if (customerType && !VALID_CUSTOMER_TYPE.has(customerType)) {
    errors.push('customerType must be cash or credit');
  }

  const pendingOnly = query.pending === '1' || query.pending === 'true';

  const sort = query.sort ? String(query.sort).trim().toLowerCase() : 'default';
  if (!VALID_SORT.has(sort)) {
    errors.push('sort must be default or recent');
  }

  const search = query.search ? String(query.search).trim() : '';

  let startDate = null;
  let endDate = null;
  if (query.startDate) {
    const raw = String(query.startDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      errors.push('startDate must be YYYY-MM-DD');
    } else {
      startDate = raw.slice(0, 10);
    }
  }
  if (query.endDate) {
    const raw = String(query.endDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(raw)) {
      errors.push('endDate must be YYYY-MM-DD');
    } else {
      endDate = raw.slice(0, 10);
    }
  }

  const includeTotals =
    query.includeTotals === '1' || query.includeTotals === 'true';
  const includeTodayTotals =
    query.includeTodayTotals === '1' || query.includeTodayTotals === 'true';

  if (errors.length) {
    return { ok: false, errors };
  }

  const page = paginated ? pageParsed : null;
  const skip = paginated && limit ? (page - 1) * limit : 0;

  return {
    ok: true,
    value: {
      paginated,
      page,
      limit,
      skip,
      legacyLimit: !paginated && limit ? limit : null,
      status,
      customerType,
      pendingOnly,
      sort,
      search,
      startDate,
      endDate,
      includeTotals,
      includeTodayTotals
    }
  };
}

/**
 * Build Mongo filter from parsed request (excludes search — search needs async customer lookup).
 */
export function buildInvoiceListMongoFilter(parsed, { customerIdsForSearch = null } = {}) {
  const parts = [];

  if (parsed.pendingOnly) {
    parts.push(buildPendingSalesMongoFilter());
  }

  if (parsed.customerType === 'cash') {
    parts.push(buildCashSalesMongoFilter());
  } else if (parsed.customerType === 'credit') {
    parts.push(buildCreditSalesMongoFilter());
  }

  if (parsed.status) {
    parts.push({ status: parsed.status });
  }

  if (parsed.startDate || parsed.endDate) {
    const issuedAt = {};
    if (parsed.startDate) {
      const { start } = startEndOfBusinessDay(parsed.startDate);
      issuedAt.$gte = start;
    }
    if (parsed.endDate) {
      const { end } = startEndOfBusinessDay(parsed.endDate);
      issuedAt.$lte = end;
    }
    parts.push({ issuedAt });
  }

  if (parsed.search) {
    const term = escapeRegexLiteral(parsed.search);
    const or = [{ billNumber: { $regex: term, $options: 'i' } }];
    if (mongoose.Types.ObjectId.isValid(parsed.search)) {
      or.push({ _id: new mongoose.Types.ObjectId(parsed.search) });
    }
    if (customerIdsForSearch?.length) {
      or.push({ customerId: { $in: customerIdsForSearch } });
    }
    parts.push({ $or: or });
  }

  if (!parts.length) {
    return {};
  }
  if (parts.length === 1) {
    return parts[0];
  }
  return { $and: parts };
}

/** Mongoose sort for non-aggregate paths (recent uses aggregation for bill # order). */
export function buildInvoiceListSort(parsed) {
  if (parsed.sort === 'recent') {
    return { updatedAt: -1, createdAt: -1, _id: -1 };
  }
  return { createdAt: -1, issuedAt: -1, _id: -1 };
}

/** Matches legacy client parseInt(billNumber || '0', 10) with NaN → 0 */
export function billNumberSortKey(billNumber) {
  const n = parseInt(String(billNumber ?? '').trim() || '0', 10);
  return Number.isFinite(n) ? n : 0;
}

export function billNumberSortAddFieldsStage() {
  return {
    $addFields: {
      billNumberSort: {
        $convert: {
          input: { $trim: { input: { $ifNull: ['$billNumber', ''] } } },
          to: 'int',
          onError: 0,
          onNull: 0
        }
      }
    }
  };
}

export function recentSortAggregationStages() {
  return [billNumberSortAddFieldsStage(), { $sort: { updatedAt: -1, billNumberSort: -1, _id: -1 } }];
}

export function usesRecentAggregateSort(parsed) {
  return parsed?.sort === 'recent';
}

/**
 * Single list context — filter + sort metadata shared by list, count, and aggregations.
 */
export function buildInvoiceListContext(parsed, { customerIdsForSearch = null } = {}) {
  const filter = buildInvoiceListMongoFilter(parsed, { customerIdsForSearch });
  const sort = buildInvoiceListSort(parsed);
  const recentAggregate = usesRecentAggregateSort(parsed);
  return { filter, sort, recentAggregate };
}

export async function fetchInvoiceListPage(Invoice, { filter, sort, skip, limit, recentAggregate }) {
  if (!recentAggregate) {
    return Invoice.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('customerId', 'name')
      .populate('createdBy', 'username role')
      .lean();
  }

  const idRows = await Invoice.aggregate([
    { $match: filter },
    ...recentSortAggregationStages(),
    { $skip: skip },
    { $limit: limit },
    { $project: { _id: 1 } }
  ]);
  if (!idRows.length) return [];

  const order = idRows.map((r) => r._id.toString());
  const docs = await Invoice.find({ _id: { $in: idRows.map((r) => r._id) } })
    .populate('customerId', 'name')
    .populate('createdBy', 'username role')
    .lean();
  const byId = new Map(docs.map((d) => [d._id.toString(), d]));
  return order.map((id) => byId.get(id)).filter(Boolean);
}

export async function resolveCustomerIdsForSearch(search, Customer) {
  if (!search || !Customer) return [];
  const term = escapeRegexLiteral(search);
  const rows = await Customer.find({ name: { $regex: term, $options: 'i' } })
    .select('_id')
    .limit(50)
    .lean();
  return rows.map((c) => c._id);
}

export function emptyTotalsBlock() {
  return { count: 0, revenue: 0, paid: 0, balance: 0 };
}

export async function aggregateInvoiceTotals(Invoice, filter) {
  const [row] = await Invoice.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        count: { $sum: 1 },
        revenue: { $sum: { $ifNull: ['$totals.total', 0] } },
        paid: { $sum: { $ifNull: ['$totals.paid', 0] } },
        balance: { $sum: { $ifNull: ['$totals.balance', 0] } }
      }
    }
  ]);
  if (!row) return emptyTotalsBlock();
  return {
    count: row.count,
    revenue: row.revenue,
    paid: row.paid,
    balance: row.balance
  };
}

export async function aggregateInvoiceTotalsWithToday(Invoice, filter, todayRef = new Date()) {
  const { start, end } = startEndOfBusinessDay(todayRef);
  const [facet] = await Invoice.aggregate([
    { $match: filter },
    {
      $facet: {
        all: [
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              revenue: { $sum: { $ifNull: ['$totals.total', 0] } },
              paid: { $sum: { $ifNull: ['$totals.paid', 0] } },
              balance: { $sum: { $ifNull: ['$totals.balance', 0] } }
            }
          }
        ],
        today: [
          { $match: { issuedAt: { $gte: start, $lte: end } } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              revenue: { $sum: { $ifNull: ['$totals.total', 0] } },
              paid: { $sum: { $ifNull: ['$totals.paid', 0] } },
              balance: { $sum: { $ifNull: ['$totals.balance', 0] } }
            }
          }
        ]
      }
    }
  ]);
  const all = facet?.all?.[0]
    ? {
        count: facet.all[0].count,
        revenue: facet.all[0].revenue,
        paid: facet.all[0].paid,
        balance: facet.all[0].balance
      }
    : emptyTotalsBlock();
  const today = facet?.today?.[0]
    ? {
        count: facet.today[0].count,
        revenue: facet.today[0].revenue,
        paid: facet.today[0].paid,
        balance: facet.today[0].balance
      }
    : emptyTotalsBlock();
  return { all, today };
}