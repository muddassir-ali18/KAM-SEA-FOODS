/**
 * C4-B2.1 — dangling / invalid collection invoice reference classification (HTTP).
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import { seedCustomerWithInvoice, seedRoleUsers } from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

describe('C4-B2.1 collection invoice link classification (HTTP)', { skip: !runIntegration }, () => {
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
      mongoose.model('User').deleteMany({})
    ]);
  });

  it('GET financials classifies and does not mutate records', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(100, 0);
    await Invoice.updateOne({ _id: invoice._id }, { $set: { 'totals.paid': 25, 'totals.balance': 75 } });

    await Collection.create({
      customerId: customer._id,
      amount: 10,
      discount: 0,
      paymentMethod: 'cash',
      enteredBy: admin._id,
      invoiceId: null
    });
    await Collection.create({
      customerId: customer._id,
      amount: 30,
      discount: 0,
      paymentMethod: 'cash',
      enteredBy: admin._id,
      invoiceId: invoice._id
    });
    await Collection.collection.insertOne({
      customerId: customer._id,
      amount: 8,
      discount: 0,
      paymentMethod: 'upi',
      enteredBy: admin._id,
      invoiceId: 'bad-ref',
      paymentDate: new Date(),
      createdAt: new Date(),
      updatedAt: new Date()
    });
    await Collection.create({
      customerId: customer._id,
      amount: 15,
      discount: 5,
      paymentMethod: 'bank',
      enteredBy: admin._id,
      invoiceId: new mongoose.Types.ObjectId()
    });

    const custBefore = await Customer.findById(customer._id).lean();
    const invBefore = await Invoice.findById(invoice._id).lean();
    const colCountBefore = await Collection.countDocuments({});

    const res = await request(app)
      .get(`/api/customers/${customer._id}/financials`)
      .set(authHeader(admin));
    assert.equal(res.status, 200);

    const custAfter = await Customer.findById(customer._id).lean();
    const invAfter = await Invoice.findById(invoice._id).lean();
    assert.equal(custAfter.__v, custBefore.__v);
    assert.equal(invAfter.totals.paid, invBefore.totals.paid);
    assert.equal(await Collection.countDocuments({}), colCountBefore);

    const byClass = Object.fromEntries(
      res.body.collections.map((col) => [String(col.amount), col.invoiceLinkClassification])
    );
    assert.equal(byClass['10'], 'unlinked');
    assert.equal(byClass['30'], 'linked');
    assert.equal(byClass['8'], 'invalid_reference');
    assert.equal(byClass['15'], 'orphan_invoice');
    assert.equal(res.body.receivedAmount, 35);
    assert.equal(res.body.collections.filter((c) => c.countsAsUnlinkedReceipt).length, 1);
  });
});