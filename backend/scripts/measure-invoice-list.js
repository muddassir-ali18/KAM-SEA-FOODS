/**
 * Optional local benchmark for GET /invoices list enrichment paths.
 * Usage: MONGODB_URI=... node scripts/measure-invoice-list.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Invoice from '../src/models/Invoice.js';
import Product from '../src/models/Product.js';
import Customer from '../src/models/Customer.js';
import { enrichInvoiceListDocuments } from '../src/utils/invoiceListEnrichment.js';

dotenv.config();

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

async function sampleInvoices(limit) {
  return Invoice.find()
    .populate('customerId', 'name')
    .populate('createdBy', 'username role')
    .sort({ createdAt: -1, issuedAt: -1 })
    .limit(limit)
    .lean();
}

async function timeFn(label, fn, runs = 5) {
  const samples = [];
  let lastResult;
  for (let i = 0; i < runs; i += 1) {
    const start = process.hrtime.bigint();
    lastResult = await fn();
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    samples.push(ms);
  }
  console.log(
    `${label}: p50=${percentile(samples, 50).toFixed(1)}ms p95=${percentile(samples, 95).toFixed(1)}ms (n=${runs})`
  );
  return lastResult;
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI to run this benchmark.');
    process.exit(1);
  }

  await mongoose.connect(uri);
  const count = await Invoice.countDocuments();
  console.log(`Invoice count: ${count}`);

  const invoices = await sampleInvoices(200);
  const payloadBefore = Buffer.byteLength(JSON.stringify(invoices), 'utf8');

  await timeFn('enrichInvoiceListDocuments (200 rows)', () =>
    enrichInvoiceListDocuments(structuredClone(invoices), { Product, Customer, Invoice })
  );

  const enriched = await enrichInvoiceListDocuments(structuredClone(invoices), {
    Product,
    Customer,
    Invoice
  });
  const payloadAfter = Buffer.byteLength(JSON.stringify(enriched), 'utf8');
  console.log(`Payload bytes (200 list docs, pre-enrichment): ${payloadBefore}`);
  console.log(`Payload bytes (200 list docs, post-enrichment):  ${payloadAfter}`);

  const explain = await Invoice.find({ customerId: { $exists: true, $ne: null } })
    .select('customerId issuedAt totals.balance')
    .limit(1)
    .explain('executionStats');
  const stats = explain?.executionStats;
  if (stats) {
    console.log(
      `Balance helper query (sample explain): examined=${stats.totalDocsExamined} returned=${stats.nReturned}`
    );
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});