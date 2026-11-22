/**
 * Read-only Stage 4.1 baseline: indexes + explain executionStats.
 * Writes sanitized JSON — no credentials.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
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
import Payment from '../src/models/Payment.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.join(__dirname, '../reports/stage4-explain-baseline.json');

function sanitizeConnectionTarget(uri) {
  if (!uri) return { connected: false };
  const isSrv = uri.startsWith('mongodb+srv://');
  const withoutProto = uri.replace(/^mongodb\+srv:\/\//, '').replace(/^mongodb:\/\//, '');
  const atIdx = withoutProto.indexOf('@');
  const hostAndRest = atIdx >= 0 ? withoutProto.slice(atIdx + 1) : withoutProto;
  const slash = hostAndRest.indexOf('/');
  const hostPart = slash >= 0 ? hostAndRest.slice(0, slash) : hostAndRest.split('?')[0];
  const dbPart = slash >= 0 ? hostAndRest.slice(slash + 1).split('?')[0] : 'unknown';
  const hosts = hostPart.split(',')[0];
  const regionHint =
    /\.mongodb\.net$/i.test(hosts) && hosts.includes('-')
      ? hosts.split('.')[0].replace(/^cluster/i, '')
      : null;
  return {
    connected: true,
    protocol: isSrv ? 'mongodb+srv' : 'mongodb',
    host: hosts,
    databaseName: dbPart || 'unknown',
    atlasStyle: /\.mongodb\.net$/i.test(hosts),
    regionHintFromHost: regionHint
  };
}

function detectInMemorySort(explainRoot) {
  const text = JSON.stringify(explainRoot);
  return /"stage"\s*:\s*"SORT"/.test(text) || text.includes('SORT_KEY_GENERATOR');
}

function indexUsedFromExplain(explainRoot) {
  const walk = (node) => {
    if (!node || typeof node !== 'object') return [];
    const found = [];
    if (node.indexName) found.push(node.indexName);
    if (node.inputStage) found.push(...walk(node.inputStage));
    if (node.innerStage) found.push(...walk(node.innerStage));
    if (node.shards) {
      for (const s of node.shards) {
        found.push(...walk(s));
      }
    }
    if (node.executionStages) found.push(...walk(node.executionStages));
    if (node.queryPlanner?.winningPlan) found.push(...walk(node.queryPlanner.winningPlan));
    return found;
  };
  return [...new Set(walk(explainRoot))].filter(Boolean);
}

function summarizeExplain(explainRoot, queryId) {
  const stats = explainRoot?.executionStats;
  if (!stats) {
    return { queryId, error: 'No executionStats', indexesUsed: indexUsedFromExplain(explainRoot) };
  }
  return {
    queryId,
    executionTimeMillis: stats.executionTimeMillis,
    totalDocsExamined: stats.totalDocsExamined,
    totalKeysExamined: stats.totalKeysExamined,
    nReturned: stats.nReturned,
    winningPlanStage: stats.executionStages?.stage ?? explainRoot?.queryPlanner?.winningPlan?.stage,
    indexesUsed: indexUsedFromExplain(explainRoot),
    inMemorySort: detectInMemorySort(explainRoot)
  };
}

async function explainFind(Model, op, queryId, options = {}) {
  let q = Model.find(op.filter);
  if (op.select) q = q.select(op.select);
  if (op.sort) q = q.sort(op.sort);
  if (op.limit) q = q.limit(op.limit);
  if (options.collation) q = q.collation(options.collation);
  const explained = await q.explain('executionStats');
  return summarizeExplain(explained, queryId);
}

async function main() {
  const report = {
    capturedAt: new Date().toISOString(),
    target: sanitizeConnectionTarget(MONGO_URI),
    environment: {
      nodeEnv: process.env.NODE_ENV || 'unset',
      renderService: process.env.RENDER_SERVICE_NAME || null,
      renderEnv: process.env.RENDER || null
    },
    collectionCounts: {},
    indexes: {},
    explains: [],
    notes: []
  };

  if (!MONGO_URI) {
    report.notes.push('MONGO_URI not set — baseline not captured from live database.');
    fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
    fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
    console.error('MONGO_URI missing. Wrote stub report.');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 20000 });

  const dbName = mongoose.connection.name;
  report.target.databaseName = dbName;

  const collections = [
    'invoices',
    'customers',
    'collections',
    'purchases',
    'stocks',
    'suppliers',
    'products',
    'users',
    'payments'
  ];

  for (const name of collections) {
    try {
      report.indexes[name] = await mongoose.connection.db.collection(name).indexes();
      report.collectionCounts[name] = await mongoose.connection.db.collection(name).countDocuments();
    } catch (err) {
      report.indexes[name] = { error: err.message };
      report.collectionCounts[name] = null;
    }
  }

  const sampleCustomer = await Customer.findOne().select('_id name').lean();
  const sampleProduct = await Product.findOne().select('_id').lean();
  const sampleInvoice = await Invoice.findOne({ customerId: { $ne: null } }).select('_id customerId').lean();

  const nameCollation = { locale: 'en', strength: 2 };

  const explains = [];

  explains.push(
    await explainFind(
      Invoice,
      { filter: {}, sort: { createdAt: -1, issuedAt: -1 }, limit: 50 },
      'Q1_invoice_listing'
    )
  );

  if (sampleCustomer?._id) {
    explains.push(
      await explainFind(
        Invoice,
        {
          filter: { customerId: sampleCustomer._id },
          select: 'customerId issuedAt totals'
        },
        'Q2_customer_specific_invoices'
      )
    );

    explains.push(
      await explainFind(
        Collection,
        {
          filter: { customerId: sampleCustomer._id },
          select: 'customerId amount paymentDate',
          sort: { paymentDate: -1, createdAt: -1 }
        },
        'Q3_customer_collections_financial'
      )
    );
  } else {
    report.notes.push('No sample customer — skipped Q2/Q3.');
  }

  explains.push(
    await explainFind(
      Collection,
      { filter: {}, sort: { paymentDate: -1, createdAt: -1 }, limit: 50 },
      'Q4_collections_list_global'
    )
  );

  explains.push(
    await explainFind(
      Purchase,
      { filter: {}, sort: { purchaseDate: -1, createdAt: -1 }, limit: 50 },
      'Q5_purchase_listing'
    )
  );

  explains.push(
    await explainFind(
      Stock,
      {
        filter: sampleProduct?._id ? { productId: sampleProduct._id } : {},
        limit: 5
      },
      'Q6_stock_by_productId'
    )
  );

  explains.push(
    await explainFind(
      Customer,
      { filter: {}, sort: { name: 1 } },
      'Q7_customer_name_sort_plain',
      {}
    )
  );

  explains.push(
    await explainFind(
      Customer,
      { filter: {}, sort: { name: 1 } },
      'Q8_customer_name_sort_collation',
      { collation: nameCollation }
    )
  );

  explains.push(
    await explainFind(
      Supplier,
      { filter: {}, sort: { name: 1 } },
      'Q9_supplier_name_sort_plain'
    )
  );

  explains.push(
    await explainFind(
      Supplier,
      { filter: {}, sort: { name: 1 } },
      'Q10_supplier_name_sort_collation',
      { collation: nameCollation }
    )
  );

  if (sampleInvoice?._id) {
    explains.push(
      await explainFind(Payment, { filter: { invoiceId: sampleInvoice._id } }, 'Q11_payments_by_invoiceId')
    );
    explains.push(
      await explainFind(
        Collection,
        { filter: { invoiceId: sampleInvoice._id } },
        'Q11b_collection_by_invoiceId'
      )
    );
  }

  if (sampleCustomer?._id) {
    const customerIds = [sampleCustomer._id];
    explains.push(
      await explainFind(
        Invoice,
        {
          filter: { customerId: { $in: customerIds } },
          select: 'customerId issuedAt totals.balance'
        },
        'Q12_customer_financial_batch_invoices'
      )
    );
  }

  report.explains = explains;

  if (report.environment.renderService) {
    report.environment.inferredTarget = 'render-attached-runtime';
  } else if (report.target.atlasStyle) {
    report.environment.inferredTarget = 'atlas-remote';
  } else if (/localhost|127\.0\.0\.1/.test(report.target.host || '')) {
    report.environment.inferredTarget = 'local-mongodb';
  } else {
    report.environment.inferredTarget = 'unknown-host';
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));

  console.log(JSON.stringify({ ok: true, out: OUT_PATH, target: report.target }, null, 2));
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Baseline capture failed:', err.message);
  process.exit(1);
});