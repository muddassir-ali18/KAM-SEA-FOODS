/**
 * C4-B4.1 — invoice DELETE vs receipt creation concurrency (replica set + HTTP).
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
import Payment from '../../src/models/Payment.js';
import User from '../../src/models/User.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { INVOICE_DELETION_RECEIPT_CONFLICT_MESSAGE } from '../../src/utils/invoiceReceiptCoordination.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import {
  collectionBody,
  seedCustomerWithInvoice,
  seedRoleUsers,
  seedSecondInvoice
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

function clearHooks() {
  delete globalThis.__INVOICE_DELETE_FINANCIAL_TEST_HOOK__;
  delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
  delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
}

async function ledgerCounts(invoiceId) {
  return {
    invoice: await Invoice.countDocuments({ _id: invoiceId }),
    payments: await Payment.countDocuments({ invoiceId }),
    collections: await Collection.countDocuments({ invoiceId })
  };
}

function assertNoOrphanReceipts(invoiceId, counts) {
  if (counts.invoice === 0) {
    assert.equal(counts.payments, 0, 'orphan Payment rows after invoice deleted');
    assert.equal(counts.collections, 0, 'orphan linked Collection rows after invoice deleted');
  }
}

describe('C4-B4.1 invoice deletion concurrency (HTTP)', { skip: !runIntegration }, () => {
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
    clearHooks();
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    clearHooks();
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  afterEach(() => {
    clearHooks();
  });

  function deleteInvoice(admin, invoiceId) {
    return request(app).delete(`/api/invoices/${invoiceId}`).set(authHeader(admin));
  }

  function postPayment(admin, invoiceId, amount = 25) {
    return request(app)
      .post(`/api/invoices/${invoiceId}/payments`)
      .set(authHeader(admin))
      .send({ amount, method: 'cash' });
  }

  it('1: Payment POST racing DELETE — no orphan, exclusive outcome', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);
    const [delRes, payRes] = await Promise.all([
      deleteInvoice(admin, invoice._id),
      postPayment(admin, invoice._id, 30)
    ]);
    const counts = await ledgerCounts(invoice._id);
    assertNoOrphanReceipts(invoice._id, counts);
    assert.ok(
      (delRes.status === 200 && counts.invoice === 0 && payRes.status === 404) ||
        (delRes.status === 409 && payRes.status === 201 && counts.payments === 1)
    );
  });

  it('2: Collection POST racing DELETE — no orphan linked collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);
    const [delRes, collRes] = await Promise.all([
      deleteInvoice(admin, invoice._id),
      request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 40 }))
    ]);
    const counts = await ledgerCounts(invoice._id);
    assertNoOrphanReceipts(invoice._id, counts);
    assert.ok(
      (delRes.status === 200 && counts.collections === 0 && counts.invoice === 0) ||
        (delRes.status === 409 && collRes.status === 201 && counts.collections === 1)
    );
  });

  it('3: Collection PUT link racing DELETE — no link to deleted invoice', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(250);
    const unlinked = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, null, { amount: 30 }));
    assert.equal(unlinked.status, 201);
    const colId = unlinked.body._id;

    const [delRes, putRes] = await Promise.all([
      deleteInvoice(admin, invoice._id),
      request(app)
        .put(`/api/collections/${colId}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 30 }))
    ]);
    const counts = await ledgerCounts(invoice._id);
    assertNoOrphanReceipts(invoice._id, counts);
    if (counts.invoice === 0) {
      assert.equal(counts.collections, 0);
      assert.equal(putRes.status, 404);
    } else {
      assert.equal(delRes.status, 409);
    }
  });

  it('4: Collection move into invoice racing DELETE — target not linked if deleted', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(220);
    const other = await seedSecondInvoice(customer._id, 100);
    const created = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, other._id, { amount: 20 }));
    assert.equal(created.status, 201);
    const colId = created.body._id;

    const [delRes, putRes] = await Promise.all([
      deleteInvoice(admin, invoice._id),
      request(app)
        .put(`/api/collections/${colId}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 20 }))
    ]);
    const counts = await ledgerCounts(invoice._id);
    assertNoOrphanReceipts(invoice._id, counts);
    if (counts.invoice === 0) {
      assert.equal(putRes.status, 404);
      assert.equal(counts.collections, 0);
    }
    const col = await Collection.findById(colId).lean();
    assert.ok(col);
    if (counts.invoice === 0) {
      assert.ok(col.invoiceId == null || String(col.invoiceId) !== String(invoice._id));
    }
  });

  it('5: two concurrent DELETE requests — one 200, one 404, single removal', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(90);
    const [a, b] = await Promise.all([
      deleteInvoice(admin, invoice._id),
      deleteInvoice(admin, invoice._id)
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 404]);
    assert.equal(await Invoice.countDocuments({ _id: invoice._id }), 0);
  });

  it('6: Payment POST after successful DELETE returns 404', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(80);
    assert.equal((await deleteInvoice(admin, invoice._id)).status, 200);
    const pay = await postPayment(admin, invoice._id, 10);
    assert.equal(pay.status, 404);
    assert.equal(await Payment.countDocuments({}), 0);
  });

  it('7: normal DELETE without receipts succeeds', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(50);
    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 200);
    const counts = await ledgerCounts(invoice._id);
    assert.equal(counts.invoice, 0);
    assert.equal(counts.payments, 0);
    assert.equal(counts.collections, 0);
  });

  it('8: DELETE blocked when Payment exists (409, zero writes)', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(120);
    assert.equal((await postPayment(admin, invoice._id, 15)).status, 201);
    const before = await ledgerCounts(invoice._id);
    const res = await deleteInvoice(admin, invoice._id);
    assert.equal(res.status, 409);
    assert.equal(res.body.message, INVOICE_DELETION_RECEIPT_CONFLICT_MESSAGE);
    assert.deepEqual(await ledgerCounts(invoice._id), before);
  });

  it('payment vs DELETE parallel — receipt blocks delete or delete blocks receipt', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(400);
    const [payRes, delRes] = await Promise.all([
      postPayment(admin, invoice._id, 50),
      deleteInvoice(admin, invoice._id)
    ]);
    const counts = await ledgerCounts(invoice._id);
    assertNoOrphanReceipts(invoice._id, counts);
    assert.ok(
      (payRes.status === 201 && delRes.status === 409 && counts.payments === 1) ||
        (delRes.status === 200 && payRes.status === 404 && counts.payments === 0)
    );
  });
});