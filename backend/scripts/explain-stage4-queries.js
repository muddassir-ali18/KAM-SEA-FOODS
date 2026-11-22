/**
 * Read-only explain plan capture for Stage 4 index decisions.
 * Does NOT create or drop indexes.
 *
 * Usage (staging / Atlas with read access):
 *   cd backend && MONGO_URI='mongodb+srv://...' node scripts/explain-stage4-queries.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Customer from '../src/models/Customer.js';
import Invoice from '../src/models/Invoice.js';
import Collection from '../src/models/Collection.js';
import Purchase from '../src/models/Purchase.js';
import Stock from '../src/models/Stock.js';
import Supplier from '../src/models/Supplier.js';
import Product from '../src/models/Product.js';
import User from '../src/models/User.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

function summarize(stats, queryShape) {
  if (!stats) return { queryShape, error: 'No executionStats' };
  return {
    queryShape,
    winningPlan: stats.executionStages?.stage || stats.queryPlanner?.winningPlan?.stage,
    executionTimeMillis: stats.executionTimeMillis,
    totalDocsExamined: stats.totalDocsExamined,
    totalKeysExamined: stats.totalKeysExamined,
    nReturned: stats.nReturned,
    inMemorySort:
      stats.executionStages?.stage === 'SORT' ||
      JSON.stringify(stats).includes('SORT') ||
      false
  };
}

async function explain(model, op, label) {
  const cursor = model.find(op.filter);
  if (op.sort) cursor.sort(op.sort);
  if (op.select) cursor.select(op.select);
  if (op.limit) cursor.limit(op.limit);
  const explained = await cursor.explain('executionStats');
  const stats = explained?.executionStats;
  const row = summarize(stats, label);
  console.log(JSON.stringify(row, null, 2));
  return row;
}

async function explainAggregate(model, pipeline, label) {
  const explained = await model.aggregate(pipeline).explain('executionStats');
  const stats = explained?.stages?.[0]?.$cursor?.executionStats || explained?.executionStats;
  const row = summarize(stats, label);
  console.log(JSON.stringify(row, null, 2));
  return row;
}

async function listIndexes(modelName) {
  const indexes = await mongoose.connection.db.collection(modelName).indexes();
  console.log(`\n--- Indexes: ${modelName} ---`);
  console.log(JSON.stringify(indexes, null, 2));
}

async function main() {
  if (!MONGO_URI) {
    console.error('Set MONGO_URI or MONGODB_URI to run explain capture.');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);

  const sampleCustomer = await Customer.findOne().select('_id').lean();
  const sampleProduct = await Product.findOne().select('_id').lean();

  for (const name of [
    'invoices',
    'customers',
    'collections',
    'purchases',
    'stocks',
    'suppliers',
    'products',
    'users'
  ]) {
    await listIndexes(name);
  }

  console.log('\n--- Explain: hot queries ---\n');

  await explain(
    Invoice,
    {
      filter: {},
      sort: { createdAt: -1, issuedAt: -1 },
      limit: 50
    },
    'Invoice list (paginated sort)'
  );

  if (sampleCustomer?._id) {
    await explain(
      Invoice,
      {
        filter: { customerId: sampleCustomer._id },
        select: 'customerId issuedAt totals'
      },
      'Customer financials / per-customer invoices'
    );
  }

  await explain(
    Customer,
    {
      filter: {},
      sort: { name: 1 }
    },
    'Customer list sort by name'
  );

  await explain(
    Collection,
    {
      filter: sampleCustomer?._id ? { customerId: sampleCustomer._id } : {},
      sort: { paymentDate: -1, createdAt: -1 }
    },
    'Collections list (by customer if sample exists)'
  );

  await explain(
    Purchase,
    {
      filter: {},
      sort: { purchaseDate: -1, createdAt: -1 }
    },
    'Purchase list sort'
  );

  await explain(
    Stock,
    {
      filter: sampleProduct?._id ? { productId: sampleProduct._id } : {},
      limit: 1
    },
    'Stock lookup by productId'
  );

  await explain(
    Supplier,
    {
      filter: {},
      sort: { name: 1 }
    },
    'Supplier list sort by name'
  );

  await explain(
    User,
    {
      filter: { username: 'admin' },
      limit: 1
    },
    'Login findOne username'
  );

  const start = new Date();
  start.setDate(start.getDate() - 30);
  await explainAggregate(
    Invoice,
    [{ $match: { issuedAt: { $gte: start, $lte: new Date() } } }, { $limit: 1 }],
    'Reports: invoice issuedAt range'
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});