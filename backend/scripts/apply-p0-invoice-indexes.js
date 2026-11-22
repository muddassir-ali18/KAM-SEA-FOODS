/**
 * Stage 4.2 — Create approved P0 invoice indexes only (read + createIndex).
 * Does not modify Mongoose schemas.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Invoice from '../src/models/Invoice.js';
import Customer from '../src/models/Customer.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASELINE_PATH = path.join(__dirname, '../reports/stage4-explain-baseline.json');
const REPORT_PATH = path.join(__dirname, '../reports/stage4-p0-index-implementation.json');

const INDEX_SPECS = [
  {
    name: 'customerId_1_issuedAt_-1',
    keys: { customerId: 1, issuedAt: -1 }
  },
  {
    name: 'createdAt_-1_issuedAt_-1',
    keys: { createdAt: -1, issuedAt: -1 }
  }
];

function sanitizeTarget(uri) {
  if (!uri) return { connected: false };
  const withoutProto = uri.replace(/^mongodb\+srv:\/\//, '').replace(/^mongodb:\/\//, '');
  const atIdx = withoutProto.indexOf('@');
  const hostAndRest = atIdx >= 0 ? withoutProto.slice(atIdx + 1) : withoutProto;
  const slash = hostAndRest.indexOf('/');
  const host = slash >= 0 ? hostAndRest.slice(0, slash).split(',')[0] : hostAndRest.split('?')[0];
  const db = slash >= 0 ? hostAndRest.slice(slash + 1).split('?')[0] : 'unknown';
  return { host, databaseName: db, atlasStyle: /\.mongodb\.net$/i.test(host) };
}

function indexUsedFromExplain(explainRoot) {
  const names = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.indexName) names.push(node.indexName);
    for (const k of ['inputStage', 'innerStage', 'executionStages']) {
      if (node[k]) walk(node[k]);
    }
  };
  walk(explainRoot);
  walk(explainRoot?.queryPlanner?.winningPlan);
  return [...new Set(names)];
}

async function explainInvoiceQueries(sampleCustomerId, label) {
  const results = {};

  let q = Invoice.find({}).sort({ createdAt: -1, issuedAt: -1 }).limit(50);
  let ex = await q.explain('executionStats');
  results.invoice_list = {
    label,
    executionTimeMillis: ex.executionStats?.executionTimeMillis,
    totalDocsExamined: ex.executionStats?.totalDocsExamined,
    totalKeysExamined: ex.executionStats?.totalKeysExamined,
    nReturned: ex.executionStats?.nReturned,
    winningPlanStage: ex.executionStats?.executionStages?.stage,
    indexesUsed: indexUsedFromExplain(ex)
  };

  if (sampleCustomerId) {
    q = Invoice.find({ customerId: sampleCustomerId }).select('customerId issuedAt totals');
    ex = await q.explain('executionStats');
    results.customer_invoices = {
      label,
      executionTimeMillis: ex.executionStats?.executionTimeMillis,
      totalDocsExamined: ex.executionStats?.totalDocsExamined,
      totalKeysExamined: ex.executionStats?.totalKeysExamined,
      nReturned: ex.executionStats?.nReturned,
      winningPlanStage: ex.executionStats?.executionStages?.stage,
      indexesUsed: indexUsedFromExplain(ex)
    };

    q = Invoice.find({ customerId: sampleCustomerId })
      .select('customerId issuedAt totals.balance')
      .sort({ createdAt: -1, issuedAt: -1 })
      .limit(50);
    ex = await q.explain('executionStats');
    results.customer_invoices_paginated = {
      label,
      executionTimeMillis: ex.executionStats?.executionTimeMillis,
      totalDocsExamined: ex.executionStats?.totalDocsExamined,
      totalKeysExamined: ex.executionStats?.totalKeysExamined,
      nReturned: ex.executionStats?.nReturned,
      winningPlanStage: ex.executionStats?.executionStages?.stage,
      indexesUsed: indexUsedFromExplain(ex)
    };
  }

  return results;
}

function loadBaselineSnippets() {
  if (!fs.existsSync(BASELINE_PATH)) return null;
  const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
  const byId = Object.fromEntries((baseline.explains || []).map((e) => [e.queryId, e]));
  return {
    capturedAt: baseline.capturedAt,
    Q1_invoice_listing: byId.Q1_invoice_listing,
    Q2_customer_specific_invoices: byId.Q2_customer_specific_invoices,
    Q12_customer_financial_batch_invoices: byId.Q12_customer_financial_batch_invoices
  };
}

async function main() {
  const report = {
    startedAt: new Date().toISOString(),
    target: sanitizeTarget(MONGO_URI),
    environmentNote:
      'Connected via local backend/.env MONGO_URI (same as Stage 4.1). Confirm in Atlas/Render whether this URI is production.',
    databaseNameConfirmed: null,
    indexesBefore: null,
    indexesAfter: null,
    indexBuilds: [],
    explainBefore: null,
    explainAfter: null,
    baselineReference: loadBaselineSnippets(),
    resultCountsVerification: {},
    testsNote: 'Run npm test separately in backend and frontend.',
    completedAt: null
  };

  if (!MONGO_URI) {
    console.error('MONGO_URI not set.');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI, { maxPoolSize: 5 });
  report.databaseNameConfirmed = mongoose.connection.name;
  report.target.databaseName = mongoose.connection.name;

  const coll = mongoose.connection.db.collection('invoices');
  report.indexesBefore = await coll.indexes();

  for (const spec of INDEX_SPECS) {
    const exists = report.indexesBefore.some((idx) => idx.name === spec.name);
    const equivalent = report.indexesBefore.some(
      (idx) => JSON.stringify(idx.key) === JSON.stringify(spec.keys)
    );
    if (exists || equivalent) {
      report.indexBuilds.push({
        name: spec.name,
        status: 'skipped_already_exists',
        equivalentFound: equivalent
      });
      continue;
    }

    const buildStart = Date.now();
    const buildResult = await coll.createIndex(spec.keys, { name: spec.name, background: true });
    const buildDurationMs = Date.now() - buildStart;

    const afterList = await coll.indexes();
    const present = afterList.some((idx) => idx.name === spec.name);

    report.indexBuilds.push({
      name: spec.name,
      keys: spec.keys,
      status: present ? 'created' : 'failed_not_listed',
      buildDurationMs,
      createIndexResult: buildResult
    });
    report.indexesBefore = afterList;
  }

  report.indexesAfter = await coll.indexes();

  const sampleCustomer = await Customer.findOne({
    _id: {
      $in: await Invoice.distinct('customerId', { customerId: { $ne: null } })
    }
  })
    .select('_id')
    .lean();

  const customerId = sampleCustomer?._id;
  report.sampleCustomerWithInvoices = customerId ? String(customerId) : null;

  if (customerId) {
    const docs = await Invoice.find({ customerId }).select('_id issuedAt totals').lean();
    report.resultCountsVerification.customerInvoiceCount = docs.length;
    report.resultCountsVerification.sampleIds = docs.slice(0, 3).map((d) => String(d._id));
  }

  report.explainAfter = await explainInvoiceQueries(customerId, 'after_p0');

  const totalInvoices = await Invoice.countDocuments();
  const listSample = await Invoice.find({})
    .sort({ createdAt: -1, issuedAt: -1 })
    .limit(50)
    .select('_id')
    .lean();
  report.resultCountsVerification.totalInvoices = totalInvoices;
  report.resultCountsVerification.listPageSize = listSample.length;

  report.completedAt = new Date().toISOString();
  fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
  fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2));

  console.log(
    JSON.stringify(
      {
        ok: true,
        reportPath: REPORT_PATH,
        databaseName: report.databaseNameConfirmed,
        host: report.target.host,
        indexBuilds: report.indexBuilds,
        explainAfter: report.explainAfter
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});