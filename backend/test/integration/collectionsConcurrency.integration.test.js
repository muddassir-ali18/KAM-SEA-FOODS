/**
 * Concurrency hardening integration tests (Supertest + replica set).
 * RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import User from '../../src/models/User.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { putCollectionFinancialSequential } from '../../src/utils/collectionFinancialTransaction.js';
import { CollectionVersionConflictError } from '../../src/utils/collectionVersionConflict.js';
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

function clearHook() {
  delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
}

describe('collections concurrency hardening (HTTP)', { skip: !runIntegration }, () => {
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
    clearHook();
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    clearHook();
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  afterEach(() => {
    clearHook();
  });

  it('two simultaneous PUTs: statuses 200 and 409; invoice paid equals final collection applied', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(500);

    const createRes = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 40 }));
    assert.equal(createRes.status, 201);
    const colId = createRes.body._id;

    const [r1, r2] = await Promise.all([
      request(app)
        .put(`/api/collections/${colId}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 55 })),
      request(app)
        .put(`/api/collections/${colId}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 70 }))
    ]);

    assert.deepEqual([r1.status, r2.status].sort(), [200, 409]);

    const col = await Collection.findById(colId);
    const inv = await Invoice.findById(invoice._id);
    const applied = col.amount - (col.discount || 0);
    assert.equal(inv.totals.paid, applied);
  });

  it('stale collection version rejected by service-layer CAS', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const col = await Collection.create({
      customerId: customer._id,
      amount: 40,
      enteredBy: admin._id,
      invoiceId: invoice._id
    });

    await putCollectionFinancialSequential({
      collectionId: col._id,
      expectedVersion: col.__v,
      updates: { amount: 55 },
      amountDiff: 15,
      invoiceDeltas: [{ invoiceId: invoice._id.toString(), paidDelta: 15 }]
    });

    await assert.rejects(
      () =>
        putCollectionFinancialSequential({
          collectionId: col._id,
          expectedVersion: col.__v,
          updates: { amount: 70 },
          amountDiff: 30,
          invoiceDeltas: [{ invoiceId: invoice._id.toString(), paidDelta: 30 }]
        }),
      CollectionVersionConflictError
    );
  });

  it('invoice PUT racing collection POST does not lose collection payment', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    const before = pickInvoiceTotals((await Invoice.findById(invoice._id)).toObject());

    const [postRes, putRes] = await Promise.all([
      request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'race-inv-post')
        .send(collectionBody(customer._id, invoice._id, { amount: 60 })),
      request(app)
        .put(`/api/invoices/${invoice._id}`)
        .set(authHeader(admin))
        .send({
          customerId: String(customer._id),
          items: [{ qty: 1, price: 400 }],
          expense: 0,
          paid: 10
        })
    ]);

    const inv = await Invoice.findById(invoice._id);
    if (postRes.status === 201) {
      assert.equal(inv.totals.paid, 60);
    } else {
      assert.equal(putRes.status, 409);
      assert.deepEqual(pickInvoiceTotals(inv.toObject()), before);
    }
  });

  it('customer financial PUT racing collection POST: collection wins or PUT gets 409', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);

    const [postRes, putRes] = await Promise.all([
      request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'race-cust-post')
        .send(collectionBody(customer._id, invoice._id, { amount: 50 })),
      request(app)
        .put(`/api/customers/${customer._id}`)
        .set(authHeader(admin))
        .send({ name: customer.name, manualReceivedAmount: 888 })
    ]);

    assert.equal(postRes.status, 201);
    const final = await Customer.findById(customer._id);
    if (putRes.status === 409) {
      assert.equal(final.manualReceivedAmount, 50);
    } else {
      assert.equal(putRes.status, 200);
      assert.ok(final.manualReceivedAmount >= 50);
    }
  });

  it('rollback after collection CAS leaves collection, customer, and invoice unchanged', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(350);

    const createRes = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 40 }));
    assert.equal(createRes.status, 201);

    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });

    globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__ = { failAt: 'put_before_invoice' };

    const putRes = await request(app)
      .put(`/api/collections/${createRes.body._id}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 99 }));

    assert.equal(putRes.status, 500);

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
    const col = await Collection.findById(createRes.body._id);
    assert.equal(col.amount, 40);
  });

  it('regression: single POST, PUT, DELETE succeed under transactions', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);

    const post = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 25 }));
    assert.equal(post.status, 201);

    const put = await request(app)
      .put(`/api/collections/${post.body._id}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 30 }));
    assert.equal(put.status, 200);

    const del = await request(app)
      .delete(`/api/collections/${post.body._id}`)
      .set(authHeader(admin));
    assert.equal(del.status, 200);
    assert.equal(await Collection.countDocuments(), 0);
  });
});