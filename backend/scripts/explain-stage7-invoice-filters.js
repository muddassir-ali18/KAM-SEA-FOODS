/**
 * Read-only explain helper for Stage 7 filtered invoice queries.
 * Run: node scripts/explain-stage7-invoice-filters.js (from backend/, with MONGO_URI in .env)
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import Invoice from '../src/models/Invoice.js';
import {
  buildCashSalesMongoFilter,
  buildCreditSalesMongoFilter,
  buildPendingSalesMongoFilter
} from '../src/utils/invoiceListQuery.js';

const filters = [
  { name: 'pending', filter: buildPendingSalesMongoFilter(), sort: { updatedAt: -1, createdAt: -1, _id: -1 } },
  { name: 'cash', filter: buildCashSalesMongoFilter(), sort: { createdAt: -1, issuedAt: -1, _id: -1 } },
  { name: 'credit', filter: buildCreditSalesMongoFilter(), sort: { createdAt: -1, issuedAt: -1, _id: -1 } }
];

async function explainOne({ name, filter, sort }) {
  const explain = await Invoice.find(filter).sort(sort).limit(50).explain('executionStats');
  const stats = explain.executionStats || {};
  const plan = explain.queryPlanner?.winningPlan;
  return {
    name,
    filter,
    examined: stats.totalDocsExamined,
    returned: stats.nReturned,
    stage: plan?.stage,
    indexName: plan?.inputStage?.indexName || plan?.indexName || null
  };
}

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI required');
    process.exit(1);
  }
  await mongoose.connect(uri);
  const results = [];
  for (const f of filters) {
    results.push(await explainOne(f));
  }
  console.log(JSON.stringify({ at: new Date().toISOString(), explains: results }, null, 2));
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});