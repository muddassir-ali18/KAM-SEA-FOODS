/**
 * Invoice deletion protection (replica set + HTTP).
 * An invoice with any Payment or linked Collection cannot be deleted.
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import Payment from '../../src/models/Payment.js';
import Product from '../../src/models/Product.js';
import Stock from '../../src/models/Stock.js';
import User from '../../src/models/User.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import { seedCustomerWithInvoice, seedRoleUsers } from './helpers/seedFixtures.js';

const RECEIPT_CONFLICT =
  'Invoice cannot be deleted because it has Payment or Collection receipts. Reverse or resolve those receipts through an approved process before deleting the invoice.';

describe('invoice deletion protection (HTTP + replica set)', () => {
  let replSet;
  let app;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await replSet.waitUntilRunning();
    await mongoose.connect(replSet.getUri());
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();
    await ensureCollectionTransactionsReady();
    app = createHttpTestApp();
  });

  after(async () => {
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      Product.deleteMany({}),
      Stock.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  async function ledgerSnapshot() {
    const [invoices, payments, collections, stocks, customers] = await Promise.all([
      Invoice.find().sort({ _id: 1 }).lean(),
      Payment.find().sort({ _id: 1 }).lean(),
      Collection.find().sort({ _id: 1 }).lean(),
      Stock.find().sort({ _id: 1 }).lean(),
      Customer.find().sort({ _id: 1 }).lean()
    ]);
    return { invoices, payments, collections, stocks, customers };
  }

  function deleteInvoice(user, invoiceId) {
    const req = request(app).delete(`/api/invoices/${invoiceId}`);
    if (user) req.set(authHeader(user));
    return req;
  }

  async function seedStockInvoice(qtyOnInvoice = 2, stockQty = 5) {
    const { customer, invoice } = await seedCustomerWithInvoice(100);
    const product = await Product.create({ name: 'Prawn', price: 100, measurementUnit: 'kg' });
    const stock = await Stock.create({
      productId: product._id,
      supplierName: 'Harbour',
      quantity: stockQty,
      unit: 'kg'
    });
    invoice.items = [{ productId: product._id, description: 'Prawn', qty: qtyOnInvoice, price: 100, stockId: stock._id }];
    await invoice.save();
    return { customer, invoice, stock };
  }

  async function seedPayment(invoiceId, amount) {
    return Payment.create({ invoiceId, amount, method: 'cash' });
  }

  async function seedCollection(customerId, invoiceId, amount, enteredBy) {
    return Collection.create({
      customerId,
      invoiceId,
      amount,
      discount: 0,
      paymentDate: new Date(),
      paymentMethod: 'cash',
      enteredBy
    });
  }

  it('deletes an invoice with no receipts and restores stock', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice, stock } = await seedStockInvoice(2, 5);
    const other = await seedCustomerWithInvoice(40);
    const otherPayment = await seedPayment(other.invoice._id, 15);

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true });

    assert.equal(await Invoice.countDocuments({ _id: invoice._id }), 0);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 0);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 0);
    const stockAfter = await Stock.findById(stock._id).lean();
    assert.equal(stockAfter.quantity, 7);
    assert.equal(await Invoice.countDocuments({ _id: other.invoice._id }), 1);
    assert.equal(await Payment.countDocuments({ _id: otherPayment._id }), 1);
  });

  it('blocks an invoice with one Payment and writes nothing', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice, stock } = await seedStockInvoice();
    await seedPayment(invoice._id, 25);
    const before = await ledgerSnapshot();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, RECEIPT_CONFLICT);
    assert.deepEqual(await ledgerSnapshot(), before);
    assert.equal((await Stock.findById(stock._id).lean()).quantity, 5);
  });

  it('blocks an invoice with multiple Payments', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(300);
    await seedPayment(invoice._id, 10);
    await seedPayment(invoice._id, 20);
    const before = await ledgerSnapshot();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, RECEIPT_CONFLICT);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 2);
    assert.deepEqual(await ledgerSnapshot(), before);
  });

  it('blocks an invoice with one linked Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice, stock } = await seedStockInvoice();
    await seedCollection(customer._id, invoice._id, 40, admin._id);
    const before = await ledgerSnapshot();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, RECEIPT_CONFLICT);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);
    assert.deepEqual(await ledgerSnapshot(), before);
    assert.equal((await Stock.findById(stock._id).lean()).quantity, 5);
  });

  it('blocks an invoice with multiple linked Collections', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);
    await seedCollection(customer._id, invoice._id, 10, admin._id);
    await seedCollection(customer._id, invoice._id, 15, admin._id);
    const before = await ledgerSnapshot();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 2);
    assert.deepEqual(await ledgerSnapshot(), before);
  });

  it('blocks an invoice with both a Payment and a Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);
    await seedPayment(invoice._id, 12);
    await seedCollection(customer._id, invoice._id, 18, admin._id);
    const before = await ledgerSnapshot();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, RECEIPT_CONFLICT);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 1);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);
    assert.deepEqual(await ledgerSnapshot(), before);
  });

  it('still deletes when the customer has only an unlinked Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(90);
    const unlinked = await Collection.create({
      customerId: customer._id,
      invoiceId: null,
      amount: 30,
      discount: 0,
      paymentDate: new Date(),
      paymentMethod: 'upi',
      enteredBy: admin._id
    });

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 200);
    assert.equal(await Invoice.countDocuments({ _id: invoice._id }), 0);
    const kept = await Collection.findById(unlinked._id).lean();
    assert.equal(String(kept.customerId), String(customer._id));
    assert.equal(kept.invoiceId, null);
    assert.equal(kept.amount, 30);
  });

  it('returns 404 for a missing invoice and writes nothing', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(50);
    await seedPayment(invoice._id, 5);
    const before = await ledgerSnapshot();
    const missingId = new mongoose.Types.ObjectId();

    const res = await deleteInvoice(admin, missingId);
    assert.equal(res.status, 404);
    assert.equal(res.body.message, 'Invoice not found');
    assert.deepEqual(await ledgerSnapshot(), before);
  });

  it('blocks deletion when paid is zero but a Payment record exists', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { 'totals.paid': 0, 'totals.balance': 200, 'totals.grandTotal': 200 } }
    );
    await seedPayment(invoice._id, 5);
    const before = await ledgerSnapshot();
    const invBefore = await Invoice.findById(invoice._id).lean();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, RECEIPT_CONFLICT);

    const invAfter = await Invoice.findById(invoice._id).lean();
    assert.equal(invAfter.__v, invBefore.__v);
    assert.equal(invAfter.totals.paid, 0);
    assert.deepEqual(await ledgerSnapshot(), before);
  });

  it('preserves customer manual fields when deletion is blocked', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(150);
    await Customer.updateOne(
      { _id: customer._id },
      { $set: { manualPreviousBalance: 9, manualReceivedAmount: 4, manualBalance: 2 } }
    );
    await seedPayment(invoice._id, 10);
    const custBefore = await Customer.findById(customer._id).lean();

    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);

    const custAfter = await Customer.findById(customer._id).lean();
    assert.equal(custAfter.__v, custBefore.__v);
    assert.equal(custAfter.manualPreviousBalance, 9);
    assert.equal(custAfter.manualReceivedAmount, 4);
    assert.equal(custAfter.manualBalance, 2);
  });

  it('keeps unauthorized callers blocked without writes', async () => {
    const { staff } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(80);
    const before = await ledgerSnapshot();

    const anonymous = await deleteInvoice(null, invoice._id);
    assert.equal(anonymous.status, 401);
    assert.deepEqual(await ledgerSnapshot(), before);

    const staffRes = await deleteInvoice(staff, invoice._id);
    assert.equal(staffRes.status, 403);
    assert.equal(staffRes.body.message, 'Forbidden');
    assert.equal(await Invoice.countDocuments({ _id: invoice._id }), 1);
    assert.deepEqual(await ledgerSnapshot(), before);
  });
});

describe('invoice deletion fail-closed without transactions', () => {
  let memory;
  let app;

  before(async () => {
    memory = await MongoMemoryServer.create();
    await mongoose.connect(memory.getUri());
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    app = createHttpTestApp();
  });

  after(async () => {
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await memory.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  it('returns 503 with zero writes when transaction path is disabled', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(60);
    const countBefore = await Invoice.countDocuments({});

    const res = await request(app)
      .delete(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin));

    assert.equal(res.status, 503);
    assert.equal(await Invoice.countDocuments({}), countBefore);
    assert.equal(await Payment.countDocuments({}), 0);
  });
});
