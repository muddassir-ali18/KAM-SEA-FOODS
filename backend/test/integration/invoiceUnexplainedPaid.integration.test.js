/**
 * C4-B1.2 — unexplained historical paid blocks receipt mutations (HTTP + replica set).
 * RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Invoice from '../../src/models/Invoice.js';
import Payment from '../../src/models/Payment.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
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
  seedCashInvoice,
  seedCustomerWithInvoice,
  seedRoleUsers,
  seedSecondInvoice
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

async function seedUnexplainedCustomerInvoice(grandTotal, storedPaid) {
  const { customer, invoice } = await seedCustomerWithInvoice(grandTotal);
  await Invoice.updateOne(
    { _id: invoice._id },
    {
      $set: {
        'totals.paid': storedPaid,
        'totals.balance': grandTotal - storedPaid,
        'totals.totalBalance': grandTotal - storedPaid
      }
    }
  );
  const refreshed = await Invoice.findById(invoice._id).lean();
  return { customer, invoice: refreshed };
}

/** Stored paid exceeds linked collection — not fully explained by receipts. */
async function seedUnderExplainedLinked(admin, grandTotal, storedPaid, collectionAmount) {
  const { customer, invoice } = await seedUnexplainedCustomerInvoice(grandTotal, storedPaid);
  const collection = await Collection.create({
    customerId: customer._id,
    amount: collectionAmount,
    discount: 0,
    paymentMethod: 'cash',
    enteredBy: admin._id,
    invoiceId: invoice._id
  });
  return { customer, invoice, collection };
}

function assertInvoiceVersionUnchanged(before, after) {
  assert.deepEqual(pickInvoiceTotals(after), pickInvoiceTotals(before));
  assert.equal(after.__v, before.__v);
}

describe('C4-B1.2 unexplained historical paid (HTTP)', { skip: !runIntegration }, () => {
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
    await replSet.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      Collection.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      mongoose.model('Customer').deleteMany({}),
      mongoose.model('User').deleteMany({})
    ]);
  });

  it('1: POST collection against invoice with unexplained stored paid — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedUnexplainedCustomerInvoice(300, 80);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();

    const res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 50 }));

    assert.equal(res.status, 409);
    assert.match(res.body.message, /not fully explained/i);

    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    assert.equal(await Payment.countDocuments({}), 0);
  });

  it('2: PUT linked collection on under-explained invoice — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice, collection } = await seedUnderExplainedLinked(admin, 400, 120, 50);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();
    const collBefore = await Collection.findById(collection._id).lean();

    const res = await request(app)
      .put(`/api/collections/${collection._id}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 60 }));

    assert.equal(res.status, 409);
    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    const collAfter = await Collection.findById(collection._id).lean();
    assert.equal(collAfter.amount, collBefore.amount);
    assert.equal(collAfter.__v, collBefore.__v);
  });

  it('3: DELETE linked collection on under-explained invoice — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice, collection } = await seedUnderExplainedLinked(admin, 350, 100, 40);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();

    const res = await request(app)
      .delete(`/api/collections/${collection._id}`)
      .set(authHeader(admin));

    assert.equal(res.status, 409);
    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    assert.ok(await Collection.findById(collection._id));
  });

  it('4: move collection from under-explained invoice — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice, collection } = await seedUnderExplainedLinked(admin, 500, 150, 60);
    const target = await seedSecondInvoice(customer._id, 200);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id, target._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();
    const collBefore = await Collection.findById(collection._id).lean();

    const res = await request(app)
      .put(`/api/collections/${collection._id}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, target._id, { amount: collBefore.amount }));

    assert.equal(res.status, 409);
    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id, target._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    const collAfter = await Collection.findById(collection._id).lean();
    assert.equal(String(collAfter.invoiceId), String(invoice._id));
  });

  it('5: unlink collection from under-explained invoice — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice, collection } = await seedUnderExplainedLinked(admin, 280, 90, 35);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();
    const collBefore = await Collection.findById(collection._id).lean();

    const res = await request(app)
      .put(`/api/collections/${collection._id}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, null, { amount: collBefore.amount, invoiceId: null }));

    assert.equal(res.status, 409);
    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    assert.equal(String((await Collection.findById(collection._id)).invoiceId), String(invoice._id));
  });

  it('6: POST payment against invoice with unexplained stored paid — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedUnexplainedCustomerInvoice(320, 75);
    const other = await seedSecondInvoice(customer._id, 150);
    const before = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id, other._id]
    });
    const invBefore = await Invoice.findById(invoice._id).lean();
    const otherBefore = await Invoice.findById(other._id).lean();

    const res = await request(app)
      .post(`/api/invoices/${invoice._id}/payments`)
      .set(authHeader(admin))
      .send({ amount: 25, method: 'cash' });

    assert.equal(res.status, 409);
    assert.match(res.body.message, /not fully explained/i);

    const after = await snapshotFinancials({
      customerId: customer._id,
      invoiceIds: [invoice._id, other._id]
    });
    assert.equal(after.collectionCount, before.collectionCount);
    assert.equal(await Payment.countDocuments({}), 0);
    assert.deepEqual(pickCustomerManuals(after.customer), pickCustomerManuals(before.customer));
    assertInvoiceVersionUnchanged(invBefore, await Invoice.findById(invoice._id).lean());
    assertInvoiceVersionUnchanged(otherBefore, await Invoice.findById(other._id).lean());
  });

  it('7: historical cash invoice PUT cannot change unexplained paid — 409, zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await Invoice.create({
      customerId: null,
      status: 'paid',
      isFinalized: true,
      items: [{ qty: 1, price: 200 }],
      totals: { grandTotal: 200, paid: 150, balance: 50, totalBalance: 50 }
    });
    const before = await Invoice.findById(cash._id).lean();
    assert.equal(await Payment.countDocuments({}), 0);
    assert.equal(await Collection.countDocuments({}), 0);

    const res = await request(app)
      .put(`/api/invoices/${cash._id}`)
      .set(authHeader(admin))
      .send({
        items: [{ qty: 1, price: 200 }],
        expense: 0,
        status: 'paid',
        paid: 100
      });

    assert.equal(res.status, 409);
    assert.match(res.body.message, /legacy settled amount/i);
    const after = await Invoice.findById(cash._id).lean();
    assertInvoiceVersionUnchanged(before, after);
    assert.equal(await Payment.countDocuments({}), 0);
    assert.equal(await Collection.countDocuments({}), 0);
  });

  it('8: explained paid allows new collection and updates canonical totals', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);
    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 80 }));
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { 'totals.paid': 80, 'totals.balance': 220, 'totals.totalBalance': 220 } }
    );
    const explainedBefore = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(explainedBefore).paid, 80);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);

    const res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 20 }));

    assert.equal(res.status, 201, res.body?.message);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 2);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 100);
    assert.equal(pickInvoiceTotals(inv).balance, 200);
    assert.ok(inv.__v >= explainedBefore.__v);
  });

  it('9: PUT and DELETE receipt-backed collection updates canonical totals', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    const createRes = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 100, discount: 10 }));
    assert.equal(createRes.status, 201);
    const collectionId = createRes.body._id;
    let inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 90);

    const putRes = await request(app)
      .put(`/api/collections/${collectionId}`)
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 120, discount: 10 }));
    assert.equal(putRes.status, 200);
    inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 110);

    const delRes = await request(app)
      .delete(`/api/collections/${collectionId}`)
      .set(authHeader(admin));
    assert.equal(delRes.status, 200);
    inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 0);
    assert.equal(pickInvoiceTotals(inv).balance, 400);
  });

  it('10: rejected collection POST leaves unrelated invoice totals unchanged', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedUnexplainedCustomerInvoice(250, 60);
    const sibling = await seedSecondInvoice(customer._id, 180);
    const siblingBefore = await Invoice.findById(sibling._id).lean();

    const res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 40 }));
    assert.equal(res.status, 409);

    assertInvoiceVersionUnchanged(siblingBefore, await Invoice.findById(sibling._id).lean());
    assert.equal(await Collection.countDocuments({ invoiceId: sibling._id }), 0);
  });

  it('new cash invoice with zero historical paid still accepts PUT paid change', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await seedCashInvoice(100);
    const res = await request(app)
      .put(`/api/invoices/${cash._id}`)
      .set(authHeader(admin))
      .send({
        items: [{ qty: 1, price: 100 }],
        expense: 0,
        status: 'paid',
        paid: 100
      });
    assert.equal(res.status, 200);
    const after = await Invoice.findById(cash._id).lean();
    assert.equal(pickInvoiceTotals(after).paid, 100);
  });
});