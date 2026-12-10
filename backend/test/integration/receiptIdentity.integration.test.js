/**
 * Cross-channel receipt identity (replica set + HTTP).
 * A reference is claimed only when the client sends one.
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
import ReceiptIdentity from '../../src/models/ReceiptIdentity.js';
import User from '../../src/models/User.js';
import { inspectCrossChannelReceipts } from '../../src/utils/receiptDuplicateDiagnostic.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests
} from '../../src/utils/collectionTransactionConfig.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import { collectionBody, seedCustomerWithInvoice, seedRoleUsers } from './helpers/seedFixtures.js';

const CONFLICT =
  'This receipt reference is already recorded. The same receipt cannot be entered again as a Payment or a Collection.';

describe('cross-channel receipt identity (HTTP + replica set)', () => {
  let replSet;
  let app;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await replSet.waitUntilRunning();
    await mongoose.connect(replSet.getUri());
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();
    await ensureCollectionTransactionsReady();
    await ReceiptIdentity.syncIndexes();
    await Collection.syncIndexes();
    app = createHttpTestApp();
  });

  after(async () => {
    delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
    delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
    delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      ReceiptIdentity.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  afterEach(() => {
    delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
    delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
  });

  async function postPayment(admin, invoiceId, body) {
    return request(app)
      .post(`/api/invoices/${invoiceId}/payments`)
      .set(authHeader(admin))
      .send(body);
  }

  async function postCollection(admin, body, idempotencyKey) {
    const req = request(app).post('/api/collections').set(authHeader(admin)).send(body);
    if (idempotencyKey) req.set('Idempotency-Key', idempotencyKey);
    return req;
  }

  it('rejects a second Payment with the same reference', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);
    const first = await postPayment(admin, invoice._id, { amount: 40, method: 'cash', receiptReference: 'rcpt-1' });
    assert.equal(first.status, 201);
    const second = await postPayment(admin, invoice._id, { amount: 40, method: 'cash', receiptReference: 'RCPT-1' });
    assert.equal(second.status, 409);
    assert.equal(second.body.message, CONFLICT);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 1);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'RCPT-1' }), 1);
    const identity = await ReceiptIdentity.findOne({ reference: 'RCPT-1' }).lean();
    assert.equal(identity.sourceType, 'payment');
  });

  it('rejects a second Collection with the same reference', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const body = collectionBody(customer._id, invoice._id, { amount: 25, receiptReference: 'COL-9' });
    const first = await postCollection(admin, body);
    assert.equal(first.status, 201, first.body?.message);
    const second = await postCollection(admin, { ...body, amount: 30 });
    assert.equal(second.status, 409);
    assert.equal(second.body.message, CONFLICT);
    assert.equal(await Collection.countDocuments({ customerId: customer._id }), 1);
    assert.equal(await ReceiptIdentity.countDocuments(), 1);
  });

  it('rejects the same reference across Payment and Collection', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const payment = await postPayment(admin, invoice._id, { amount: 15, receiptReference: 'SHARED-1' });
    assert.equal(payment.status, 201);
    const collection = await postCollection(
      admin,
      collectionBody(customer._id, null, { amount: 15, receiptReference: 'shared-1', invoiceId: null })
    );
    assert.equal(collection.status, 409);
    assert.equal(collection.body.message, CONFLICT);
    assert.equal(await Payment.countDocuments(), 1);
    assert.equal(await Collection.countDocuments(), 0);
    assert.equal(await ReceiptIdentity.countDocuments(), 1);
    const identity = await ReceiptIdentity.findOne().lean();
    assert.equal(identity.sourceType, 'payment');
  });

  it('rejects the same reference when Collection is recorded first', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const collection = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 15, receiptReference: 'SHARED-2' })
    );
    assert.equal(collection.status, 201, collection.body?.message);
    const payment = await postPayment(admin, invoice._id, { amount: 15, receiptReference: 'shared-2' });
    assert.equal(payment.status, 409);
    assert.equal(payment.body.message, CONFLICT);
    assert.equal(await Payment.countDocuments(), 0);
    assert.equal(await Collection.countDocuments(), 1);
    assert.equal(await ReceiptIdentity.countDocuments(), 1);
    const identity = await ReceiptIdentity.findOne({ reference: 'SHARED-2' }).lean();
    assert.equal(identity.sourceType, 'collection');
  });

  it('does not change receiptReference through Collection PUT', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const created = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 20, receiptReference: 'PUT-IMMU' })
    );
    assert.equal(created.status, 201, created.body?.message);

    const updated = await request(app)
      .put(`/api/collections/${created.body._id}`)
      .set(authHeader(admin))
      .send(
        collectionBody(customer._id, invoice._id, {
          amount: 22,
          receiptReference: 'PUT-OTHER'
        })
      );
    assert.equal(updated.status, 200);
    assert.equal(updated.body.receiptReference, 'PUT-IMMU');
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'PUT-IMMU' }), 1);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'PUT-OTHER' }), 0);
  });

  it('lets different references through when amount and date match', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const paidAt = new Date().toISOString();
    const payment = await postPayment(admin, invoice._id, {
      amount: 20,
      paidAt,
      receiptReference: 'PAY-A'
    });
    const collection = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, {
        amount: 20,
        paymentDate: paidAt,
        receiptReference: 'COL-B'
      })
    );
    assert.equal(payment.status, 201);
    assert.equal(collection.status, 201, collection.body?.message);
    assert.equal(await Payment.countDocuments(), 1);
    assert.equal(await Collection.countDocuments(), 1);
    assert.equal(await ReceiptIdentity.countDocuments(), 2);
  });

  it('allows missing references and does not invent an identity', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const paidAt = new Date().toISOString();
    const payment = await postPayment(admin, invoice._id, { amount: 20, paidAt });
    const collection = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 20, paymentDate: paidAt })
    );
    assert.equal(payment.status, 201);
    assert.equal(collection.status, 201, collection.body?.message);
    assert.equal(await ReceiptIdentity.countDocuments(), 0);
    assert.equal(payment.body.receiptReference ?? null, null);
    assert.equal(collection.body.receiptReference ?? null, null);
  });

  it('rolls back the identity when the payment transaction aborts', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);
    globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__ = {
      failAt: 'payment_after_create',
      error: new Error('payment checkpoint')
    };
    const failed = await postPayment(admin, invoice._id, { amount: 10, receiptReference: 'ROLL-1' });
    assert.notEqual(failed.status, 201);
    assert.equal(await Payment.countDocuments(), 0);
    assert.equal(await ReceiptIdentity.countDocuments(), 0);

    delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
    const retry = await postPayment(admin, invoice._id, { amount: 10, receiptReference: 'ROLL-1' });
    assert.equal(retry.status, 201);
    assert.equal(await Payment.countDocuments(), 1);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'ROLL-1' }), 1);
  });

  it('rolls back the identity when the collection transaction aborts', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__ = {
      failAt: 'post_after_collection_create',
      error: new Error('collection checkpoint')
    };
    const failed = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 11, receiptReference: 'ROLL-COL' })
    );
    assert.notEqual(failed.status, 201);
    assert.equal(await Collection.countDocuments(), 0);
    assert.equal(await ReceiptIdentity.countDocuments(), 0);

    delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
    const retry = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 11, receiptReference: 'ROLL-COL' })
    );
    assert.equal(retry.status, 201, retry.body?.message);
    assert.equal(await Collection.countDocuments(), 1);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'ROLL-COL' }), 1);
  });

  it('replays collection idempotency without a second receipt or identity', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const body = collectionBody(customer._id, invoice._id, { amount: 12, receiptReference: 'IDEMP-1' });
    const first = await postCollection(admin, body, 'c4b5-replay');
    assert.equal(first.status, 201, first.body?.message);
    const replay = await postCollection(admin, body, 'c4b5-replay');
    assert.equal(replay.status, 200);
    assert.equal(String(replay.body._id), String(first.body._id));
    assert.equal(await Collection.countDocuments(), 1);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'IDEMP-1' }), 1);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(inv.totals.paid, 12);
  });

  it('resolves concurrent cross-channel claims to one receipt', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    const [paymentRes, collectionRes] = await Promise.all([
      postPayment(admin, invoice._id, { amount: 33, receiptReference: 'RACE-1' }),
      postCollection(
        admin,
        collectionBody(customer._id, invoice._id, { amount: 44, receiptReference: 'race-1' })
      )
    ]);
    const statuses = [paymentRes.status, collectionRes.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(await ReceiptIdentity.countDocuments({ reference: 'RACE-1' }), 1);
    const receipts = (await Payment.countDocuments()) + (await Collection.countDocuments());
    assert.equal(receipts, 1);
    const failed = paymentRes.status === 409 ? paymentRes : collectionRes;
    assert.equal(failed.body.message, CONFLICT);
  });

  it('keeps registry identity reserved after Collection DELETE and blocks reuse', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const created = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 18, receiptReference: 'DEL-KEEP' })
    );
    assert.equal(created.status, 201, created.body?.message);
    const identityBefore = await ReceiptIdentity.findOne({ reference: 'DEL-KEEP' }).lean();
    assert.ok(identityBefore);
    assert.equal(String(identityBefore.sourceId), String(created.body._id));

    const del = await request(app)
      .delete(`/api/collections/${created.body._id}`)
      .set(authHeader(admin));
    assert.equal(del.status, 200);
    assert.equal(await Collection.countDocuments(), 0);

    const identityAfter = await ReceiptIdentity.findOne({ reference: 'DEL-KEEP' }).lean();
    assert.ok(identityAfter);
    assert.equal(String(identityAfter.sourceId), String(created.body._id));
    assert.equal(identityAfter.sourceType, 'collection');

    const reuse = await postCollection(
      admin,
      collectionBody(customer._id, invoice._id, { amount: 5, receiptReference: 'del-keep' })
    );
    assert.equal(reuse.status, 409);
    assert.equal(reuse.body.message, CONFLICT);
    assert.equal(await Collection.countDocuments(), 0);
  });

  it('reports candidate matches without changing them', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(100);
    const when = new Date();
    await Payment.create({
      invoiceId: invoice._id,
      amount: 18,
      method: 'cash',
      paidAt: when,
      receiptReference: 'HIST-1'
    });
    await Collection.collection.insertOne({
      customerId: customer._id,
      invoiceId: invoice._id,
      amount: 18,
      discount: 0,
      paymentDate: when,
      paymentMethod: 'cash',
      notes: '',
      enteredBy: admin._id,
      receiptReference: 'hist-1',
      createdAt: when,
      updatedAt: when
    });

    const before = {
      payments: await Payment.countDocuments(),
      collections: await Collection.countDocuments(),
      identities: await ReceiptIdentity.countDocuments()
    };
    const report = await inspectCrossChannelReceipts(mongoose.connection.db);
    assert.equal(report.readOnly, true);
    assert.equal(report.invoicesWithPaymentAndCollection.length, 1);
    assert.equal(report.invoicesWithPaymentAndCollection[0].invoiceId, String(invoice._id));
    assert.equal(report.amountDateCandidates.length, 1);
    assert.equal(report.amountDateCandidates[0].note.includes('Not treated as a duplicate'), true);
    assert.equal(report.identicalExplicitReferences.length, 1);
    assert.equal(report.identicalExplicitReferences[0].reference, 'HIST-1');
    assert.equal(report.identicalExplicitReferences[0].sources.length, 2);
    assert.deepEqual(
      {
        payments: await Payment.countDocuments(),
        collections: await Collection.countDocuments(),
        identities: await ReceiptIdentity.countDocuments()
      },
      before
    );
  });
});
