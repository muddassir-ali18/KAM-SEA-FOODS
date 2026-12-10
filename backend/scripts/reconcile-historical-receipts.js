/**
 * C4-C read-only historical receipt reconciliation.
 * Reads invoices, customers, payments, and collections. Does not write.
 *
 * Usage: node scripts/reconcile-historical-receipts.js
 * Reads MONGO_URI or MONGODB_URI from the environment or backend/.env.
 */
import dotenv from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoClient } from 'mongodb';
import { findingsToCsv, reconcileHistoricalReceipts } from '../src/utils/historicalReceiptReconciliation.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;
const here = path.dirname(fileURLToPath(import.meta.url));
const reportDir = path.join(here, '..', 'reports');

const FORBIDDEN = new Set([
  'insertOne',
  'insertMany',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'bulkWrite',
  'findOneAndUpdate',
  'findOneAndReplace',
  'findOneAndDelete',
  'drop',
  'createIndex',
  'createIndexes',
  'dropIndex',
  'dropIndexes',
  'rename'
]);

function readOnlyCollection(collection) {
  return new Proxy(collection, {
    get(target, prop) {
      if (FORBIDDEN.has(prop)) {
        return () => {
          throw new Error(`Refusing ${String(prop)} during read-only reconciliation`);
        };
      }
      const value = target[prop];
      return typeof value === 'function' ? value.bind(target) : value;
    }
  });
}

async function loadAll(collection, projection) {
  return readOnlyCollection(collection).find({}, { projection }).toArray();
}

async function main() {
  if (!MONGO_URI) {
    console.error('Set MONGO_URI or MONGODB_URI');
    process.exit(1);
  }

  const client = new MongoClient(MONGO_URI, {
    readPreference: 'secondaryPreferred',
    serverSelectionTimeoutMS: 20000,
    maxPoolSize: 5
  });

  await client.connect();
  try {
    const db = client.db();
    const [invoices, payments, collections, customers, identities] = await Promise.all([
      loadAll(db.collection('invoices'), {
        customerId: 1,
        issuedAt: 1,
        billNumber: 1,
        items: 1,
        totals: 1,
        expense: 1,
        __v: 1
      }),
      loadAll(db.collection('payments'), {
        invoiceId: 1,
        amount: 1,
        paidAt: 1,
        receiptReference: 1,
        method: 1,
        __v: 1
      }),
      loadAll(db.collection('collections'), {
        customerId: 1,
        invoiceId: 1,
        amount: 1,
        discount: 1,
        paymentDate: 1,
        receiptReference: 1,
        __v: 1
      }),
      loadAll(db.collection('customers'), {
        name: 1,
        manualPreviousBalance: 1,
        manualTodaysPurchase: 1,
        manualTotal: 1,
        manualReceivedAmount: 1,
        manualBalance: 1,
        __v: 1
      }),
      loadAll(db.collection('receiptidentities'), {
        reference: 1,
        sourceType: 1,
        sourceId: 1
      })
    ]);

    const report = reconcileHistoricalReceipts({
      invoices,
      payments,
      collections,
      customers,
      identities,
      today: new Date()
    });

    fs.mkdirSync(reportDir, { recursive: true });
    const jsonPath = path.join(reportDir, 'c4c-historical-reconciliation.json');
    fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(reportDir, 'c4c-invoice-exceptions.csv'), findingsToCsv(report.invoiceExceptions));
    fs.writeFileSync(path.join(reportDir, 'c4c-customer-exceptions.csv'), findingsToCsv(report.customerExceptions));
    fs.writeFileSync(path.join(reportDir, 'c4c-receipt-candidates.csv'), findingsToCsv(report.receiptCandidates));

    const summary = {
      readOnly: report.readOnly,
      writesPerformed: report.writesPerformed,
      generatedAt: report.generatedAt,
      timezone: report.timezone,
      scanned: report.scanned,
      summary: report.summary,
      output: jsonPath
    };
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
