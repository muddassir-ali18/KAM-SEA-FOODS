/**
 * Optional benchmark: full list vs single-customer financials.
 * Usage: MONGODB_URI=... node scripts/measure-customer-api.js [customerId]
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Customer from '../src/models/Customer.js';
import Invoice from '../src/models/Invoice.js';
import Collection from '../src/models/Collection.js';
import {
  buildSingleCustomerFinancials,
  customerListProjections,
  getTodayMidnightMs
} from '../src/utils/customerFinancials.js';

dotenv.config();

async function time(label, fn) {
  const start = process.hrtime.bigint();
  const result = await fn();
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  console.log(`${label}: ${ms.toFixed(2)}ms`);
  return { result, ms };
}

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('Set MONGODB_URI to run this benchmark.');
    process.exit(1);
  }
  await mongoose.connect(uri);

  const customerCount = await Customer.countDocuments();
  const invoiceCount = await Invoice.countDocuments();
  const collectionCount = await Collection.countDocuments();
  console.log(`Customers: ${customerCount}, Invoices: ${invoiceCount}, Collections: ${collectionCount}`);

  const customers = await Customer.find().select(customerListProjections.fullCustomer).lean();
  const { ms: fullMs } = await time('Full list financial build (in-process)', async () => {
    const todayMs = getTodayMidnightMs();
    const [allInvoices, allCollections] = await Promise.all([
      Invoice.find().select(customerListProjections.invoice).lean(),
      Collection.find().select(customerListProjections.collection).lean()
    ]);
    const { indexInvoicesByCustomer, indexCollectionAmountsByCustomer, buildCustomerFinancials } =
      await import('../src/utils/customerFinancials.js');
    return buildCustomerFinancials(
      customers,
      indexInvoicesByCustomer(allInvoices),
      indexCollectionAmountsByCustomer(allCollections),
      todayMs
    );
  });

  const sampleId = process.argv[2] || customers[0]?._id?.toString();
  if (sampleId) {
    const { ms: singleMs } = await time(`Single financials (${sampleId})`, async () => {
      const customer = await Customer.findById(sampleId)
        .select(customerListProjections.fullCustomer)
        .lean();
      const [invoices, collections] = await Promise.all([
        Invoice.find({ customerId: sampleId }).select(customerListProjections.invoice).lean(),
        Collection.find({ customerId: sampleId }).select(customerListProjections.collection).lean()
      ]);
      return buildSingleCustomerFinancials(customer, invoices, collections, getTodayMidnightMs());
    });
    console.log(`Ratio full/single (ms): ${(fullMs / singleMs).toFixed(1)}x`);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});