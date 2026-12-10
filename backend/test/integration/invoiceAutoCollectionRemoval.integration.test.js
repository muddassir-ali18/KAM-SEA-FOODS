/**
 * C4-B3 — invoice POST/PUT must not auto-create or mutate Collections.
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
import User from '../../src/models/User.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import {
  collectionBody,
  seedCustomerWithInvoice,
  seedRoleUsers
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

function pickInvoiceTotals(inv) {
  return {
    paid: inv.totals?.paid,
    balance: inv.totals?.balance,
    grandTotal: inv.totals?.grandTotal
  };
}

describe('C4-B3 invoice auto-collection removal (HTTP + txn)', { skip: !runIntegration }, () => {
  let replSet;
  let app;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await replSet.waitUntilRunning();
    await mongoose.connect(replSet.getUri());
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();
    await ensureCollectionTransactionsReady();
    await Collection.syncIndexes();
    app = createHttpTestApp();
  });

  after(async () => {
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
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

  it('POST with paid zero creates no Collection', async () => {
    const { admin } = await seedRoleUsers();
    const customer = await Customer.create({ name: 'No auto zero' });
    const res = await request(app)
      .post('/api/invoices')
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 200 }],
        status: 'sent',
        paid: 0,
        expense: 0
      });
    assert.equal(res.status, 201);
    assert.equal(await Collection.countDocuments({}), 0);
    assert.equal(pickInvoiceTotals(await Invoice.findById(res.body._id).lean()).paid, 0);
  });

  it('POST with paid greater than zero does not create a Collection', async () => {
    const { admin } = await seedRoleUsers();
    const customer = await Customer.create({ name: 'No auto partial' });
    const res = await request(app)
      .post('/api/invoices')
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 300 }],
        status: 'partial',
        paid: 90,
        expense: 0
      });
    assert.equal(res.status, 201);
    const invoiceId = res.body._id;
    assert.equal(await Collection.countDocuments({ invoiceId }), 0);
    const inv = await Invoice.findById(invoiceId).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 0);
    assert.equal(pickInvoiceTotals(inv).balance, 300);
    assert.equal(inv.status, 'sent');
  });

  it('PUT changing paid does not create a Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    const res = await request(app)
      .put(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 400 }],
        status: 'partial',
        paid: 150,
        expense: 0
      });
    assert.equal(res.status, 200);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 0);
    assert.equal(pickInvoiceTotals(await Invoice.findById(invoice._id).lean()).paid, 0);
  });

  it('PUT changing status does not create a Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(250);
    const res = await request(app)
      .put(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 250 }],
        status: 'paid',
        paid: 250,
        expense: 0
      });
    assert.equal(res.status, 200);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 0);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 0);
    assert.equal(inv.status, 'sent');
  });

  it('PUT changing grandTotal does not manufacture payment', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(100);
    const res = await request(app)
      .put(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 2, price: 100 }],
        status: 'sent',
        expense: 0
      });
    assert.equal(res.status, 200);
    assert.equal(await Collection.countDocuments(), 0);
    assert.equal(await Payment.countDocuments(), 0);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 0);
    assert.equal(pickInvoiceTotals(inv).grandTotal, 200);
  });

  it('existing linked Collection and Payment stay intact after invoice PUT', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(500);
    const payRes = await request(app)
      .post(`/api/invoices/${invoice._id}/payments`)
      .set(authHeader(admin))
      .send({ amount: 40, method: 'cash' });
    assert.equal(payRes.status, 201, payRes.body?.message);
    const collRes = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 30, discount: 5 }));
    assert.equal(collRes.status, 201, collRes.body?.message);

    const collBefore = await Collection.findOne({ invoiceId: invoice._id }).lean();
    const payBefore = await Payment.findOne({ invoiceId: invoice._id }).lean();

    const res = await request(app)
      .put(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 500 }],
        status: 'partial',
        paid: 10,
        expense: 0
      });
    assert.equal(res.status, 200);

    const collAfter = await Collection.findOne({ invoiceId: invoice._id }).lean();
    const payAfter = await Payment.findOne({ invoiceId: invoice._id }).lean();
    assert.equal(collAfter.amount, collBefore.amount);
    assert.equal(collAfter.discount, collBefore.discount);
    assert.equal(payAfter.amount, payBefore.amount);
    assert.equal(pickInvoiceTotals(await Invoice.findById(invoice._id).lean()).paid, 65);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);
  });

  it('draft invoice POST stays draft with no Collection', async () => {
    const { admin } = await seedRoleUsers();
    const customer = await Customer.create({ name: 'Draft only' });
    const res = await request(app)
      .post('/api/invoices')
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 0, price: 50 }],
        status: 'draft',
        paid: 0,
        expense: 0
      });
    assert.equal(res.status, 201);
    assert.equal(res.body.status, 'draft');
    assert.equal(await Collection.countDocuments({}), 0);
  });

  it('explicit Collection after invoice POST updates canonical paid only via receipt', async () => {
    const { admin } = await seedRoleUsers();
    const customer = await Customer.create({ name: 'Explicit receipt' });
    const create = await request(app)
      .post('/api/invoices')
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 300 }],
        status: 'partial',
        paid: 90,
        expense: 0
      });
    assert.equal(create.status, 201);
    const invoiceId = create.body._id;
    const coll = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoiceId, { amount: 90, discount: 0 }));
    assert.equal(coll.status, 201);
    const inv = await Invoice.findById(invoiceId).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 90);
    assert.equal(await Collection.countDocuments({ invoiceId }), 1);
  });
});