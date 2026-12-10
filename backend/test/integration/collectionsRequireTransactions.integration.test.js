/**
 * COLLECTION_REQUIRE_TRANSACTIONS safety gate tests.
 * RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import Payment from '../../src/models/Payment.js';
import User from '../../src/models/User.js';
import {
  resetCollectionTransactionCapabilityCacheForTests,
  setCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import {
  pickCustomerManuals,
  pickInvoiceTotals,
  snapshotFinancials
} from './helpers/financialSnapshots.js';
import {
  collectionBody,
  seedCustomerWithInvoice,
  seedRoleUsers
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

async function seedLinkedCollection(admin, customer, invoice, amount = 40) {
  return Collection.create({
    customerId: customer._id,
    amount,
    discount: 0,
    paymentMethod: 'cash',
    paymentDate: new Date(),
    enteredBy: admin._id,
    invoiceId: invoice._id
  });
}

function assertFinancialSnapshotUnchanged(before, after, invoiceId) {
  assert.equal(after.collectionCount, before.collectionCount);
  assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
  assert.deepEqual(
    pickInvoiceTotals(after.invoices[String(invoiceId)]),
    pickInvoiceTotals(before.invoices[String(invoiceId)])
  );
}

describe('COLLECTION_REQUIRE_TRANSACTIONS gate', { skip: !runIntegration }, () => {
  describe('require without use → 503, zero writes', () => {
    let memory;
    let app;

    before(async () => {
      memory = await MongoMemoryServer.create();
      await mongoose.connect(memory.getUri());
      process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
      delete process.env.COLLECTION_USE_TRANSACTIONS;
      resetCollectionTransactionCapabilityCacheForTests();
      app = createHttpTestApp();
    });

    after(async () => {
      delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
      resetCollectionTransactionCapabilityCacheForTests();
      await mongoose.disconnect();
      await memory.stop();
    });

    beforeEach(async () => {
      await Promise.all([
        Collection.deleteMany({}),
        Customer.deleteMany({}),
        Invoice.deleteMany({}),
        User.deleteMany({})
      ]);
    });

    it('POST is rejected before any financial write', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 40 }));

      assert.equal(res.status, 503);
      assert.match(res.body.message, /require/i);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(after.collectionCount, before.collectionCount);
      assert.deepEqual(
        pickCustomerManuals(after.customer),
        pickCustomerManuals(before.customer)
      );
      assert.deepEqual(
        pickInvoiceTotals(after.invoices[String(invoice._id)]),
        pickInvoiceTotals(before.invoices[String(invoice._id)])
      );
    });

    it('PUT and DELETE are rejected with zero writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(220);
      const collection = await seedLinkedCollection(admin, customer, invoice, 35);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      const collBefore = await Collection.findById(collection._id).lean();

      const putRes = await request(app)
        .put(`/api/collections/${collection._id}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 50 }));
      assert.equal(putRes.status, 503);

      const delRes = await request(app)
        .delete(`/api/collections/${collection._id}`)
        .set(authHeader(admin));
      assert.equal(delRes.status, 503);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assertFinancialSnapshotUnchanged(before, after, invoice._id);
      const collAfter = await Collection.findById(collection._id).lean();
      assert.equal(collAfter.amount, collBefore.amount);
      assert.equal(collAfter.__v, collBefore.__v);
    });

    it('POST /api/invoices/:id/payments is rejected with zero writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(180);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });

      const res = await request(app)
        .post(`/api/invoices/${invoice._id}/payments`)
        .set(authHeader(admin))
        .send({ amount: 20, method: 'cash' });
      assert.equal(res.status, 503);
      assert.equal(await Payment.countDocuments({}), 0);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assertFinancialSnapshotUnchanged(before, after, invoice._id);
    });
  });

  describe('require with use on unsupported standalone → 503', () => {
    let memory;
    let app;

    before(async () => {
      memory = await MongoMemoryServer.create();
      await mongoose.connect(memory.getUri());
      process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
      process.env.COLLECTION_USE_TRANSACTIONS = 'true';
      resetCollectionTransactionCapabilityCacheForTests();
      app = createHttpTestApp();
    });

    after(async () => {
      delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
      delete process.env.COLLECTION_USE_TRANSACTIONS;
      resetCollectionTransactionCapabilityCacheForTests();
      await mongoose.disconnect();
      await memory.stop();
    });

    beforeEach(async () => {
      await Promise.all([
        Collection.deleteMany({}),
        Customer.deleteMany({}),
        Invoice.deleteMany({}),
        User.deleteMany({})
      ]);
    });

    it('POST fails when capability cache is false (unsupported topology) with zero writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(150);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });

      setCollectionTransactionCapabilityCacheForTests(false);

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 25 }));

      assert.equal(res.status, 503);
      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(after.collectionCount, before.collectionCount);
    });

    it('PUT, DELETE, and payment POST fail closed with zero writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(260);
      const collection = await seedLinkedCollection(admin, customer, invoice, 30);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      setCollectionTransactionCapabilityCacheForTests(false);

      const putRes = await request(app)
        .put(`/api/collections/${collection._id}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 45 }));
      assert.equal(putRes.status, 503);

      const delRes = await request(app)
        .delete(`/api/collections/${collection._id}`)
        .set(authHeader(admin));
      assert.equal(delRes.status, 503);

      const payRes = await request(app)
        .post(`/api/invoices/${invoice._id}/payments`)
        .set(authHeader(admin))
        .send({ amount: 15, method: 'cash' });
      assert.equal(payRes.status, 503);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(after.collectionCount, before.collectionCount);
      assert.equal(await Payment.countDocuments({}), 0);
      assertFinancialSnapshotUnchanged(before, after, invoice._id);
      assert.ok(await Collection.findById(collection._id));
    });
  });

  describe('require with use on replica set → mutations succeed', () => {
    let replSet;
    let app;
    const envKeys = ['COLLECTION_REQUIRE_TRANSACTIONS', 'COLLECTION_USE_TRANSACTIONS'];

    before(async () => {
      replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
      await replSet.waitUntilRunning();
      await mongoose.connect(replSet.getUri());
      process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
      process.env.COLLECTION_USE_TRANSACTIONS = 'true';
      resetCollectionTransactionCapabilityCacheForTests();
      app = createHttpTestApp();
    });

    after(async () => {
      for (const k of envKeys) delete process.env[k];
      resetCollectionTransactionCapabilityCacheForTests();
      await mongoose.disconnect();
      await replSet.stop();
    });

    beforeEach(async () => {
      delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
      await Promise.all([
        Collection.deleteMany({}),
        Customer.deleteMany({}),
        Invoice.deleteMany({}),
        User.deleteMany({})
      ]);
    });

    afterEach(() => {
      delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
    });

    it('POST, PUT (invoice move), DELETE succeed', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice: invA } = await seedCustomerWithInvoice(300);
      const invB = await Invoice.create({
        customerId: customer._id,
        items: [{ qty: 1, price: 200 }],
        totals: {
          grandTotal: 200,
          paid: 0,
          balance: 200,
          totalBalance: 200,
          total: 200
        }
      });

      const post = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invA._id, { amount: 50 }));
      assert.equal(post.status, 201);

      const put = await request(app)
        .put(`/api/collections/${post.body._id}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invB._id, { amount: 50 }));
      assert.equal(put.status, 200);

      const del = await request(app)
        .delete(`/api/collections/${post.body._id}`)
        .set(authHeader(admin));
      assert.equal(del.status, 200);
      assert.equal(await Collection.countDocuments(), 0);
    });

    it('idempotency replay returns 200 without new writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const body = collectionBody(customer._id, invoice._id, { amount: 33 });
      const key = 'require-idem';

      const first = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', key)
        .send(body);
      assert.equal(first.status, 201);

      const countAfterFirst = await Collection.countDocuments();
      const replay = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', key)
        .send(body);
      assert.equal(replay.status, 200);
      assert.equal(await Collection.countDocuments(), countAfterFirst);
    });

    it('GET works when require mode is enabled', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(100);

      await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 10 }));

      const list = await request(app).get('/api/collections').set(authHeader(admin));
      assert.equal(list.status, 200);
      assert.ok(Array.isArray(list.body));
    });

    it('transaction abort does not fall back to sequential writes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });

      globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__ = { failAt: 'post_before_invoice' };

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 45 }));

      assert.equal(res.status, 500);
      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(after.collectionCount, before.collectionCount);
      assert.deepEqual(
        pickCustomerManuals(after.customer),
        pickCustomerManuals(before.customer)
      );
      assert.deepEqual(
        pickInvoiceTotals(after.invoices[String(invoice._id)]),
        pickInvoiceTotals(before.invoices[String(invoice._id)])
      );
    });
  });

  describe('compatibility: require off and use off → sequential path allowed', () => {
    let memory;
    let app;

    before(async () => {
      memory = await MongoMemoryServer.create();
      await mongoose.connect(memory.getUri());
      delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
      delete process.env.COLLECTION_USE_TRANSACTIONS;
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

    it('POST collection succeeds without transactions when neither flag is enabled', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(120);
      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 25 }));
      assert.equal(res.status, 201);
      assert.equal(await Collection.countDocuments(), 1);
    });
  });
});