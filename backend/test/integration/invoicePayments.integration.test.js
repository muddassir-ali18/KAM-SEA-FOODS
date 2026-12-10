/**
 * Invoice payment + collection canonical paid integration (replica set + HTTP).
 * RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import { InvoiceVersionConflictError } from '../../src/utils/invoicePaidDeltaAtomic.js';
import { buildInvoiceTotals } from '../../src/utils/invoiceFinancials.js';
import {
  applyCanonicalInvoiceTotals,
  computeInvoicePaidFromSources,
  UnexplainedStoredInvoicePaidError
} from '../../src/utils/invoiceCanonicalFinancials.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import { pickInvoiceTotals } from './helpers/financialSnapshots.js';
import {
  collectionBody,
  seedCashInvoice,
  seedCustomerWithInvoice,
  seedRoleUsers
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

function clearPaymentHook() {
  delete globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__;
}

function clearCollectionHook() {
  delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
}

function holdBarrier(parties) {
  let entered = 0;
  let open;
  const release = new Promise((resolve, reject) => {
    open = resolve;
    setTimeout(() => reject(new Error('receipt barrier timed out')), 15000);
  });
  return {
    entered() {
      entered += 1;
      if (entered >= parties) open();
    },
    release
  };
}

describe('invoice canonical paid (HTTP + txn)', { skip: !runIntegration }, () => {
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
    clearPaymentHook();
    clearCollectionHook();
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    clearPaymentHook();
    clearCollectionHook();
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      Payment.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  afterEach(() => {
    clearPaymentHook();
    clearCollectionHook();
  });

  async function postPayment(admin, invoiceId, amount) {
    return request(app)
      .post(`/api/invoices/${invoiceId}/payments`)
      .set(authHeader(admin))
      .send({ amount, method: 'cash' });
  }

  it('1–4: payment-only, collection-only, combined, and multiple rows', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);

    let res = await postPayment(admin, invoice._id, 100);
    assert.equal(res.status, 201);
    let inv = await Invoice.findById(invoice._id).lean();
    assert.deepEqual(pickInvoiceTotals(inv), { paid: 100, balance: 500, grandTotal: 600 });

    await Payment.deleteMany({ invoiceId: invoice._id });
    await Invoice.findByIdAndUpdate(invoice._id, {
      $set: { 'totals.paid': 0, 'totals.balance': 600, 'totals.totalBalance': 600 }
    });

    res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 90, discount: 10 }));
    assert.equal(res.status, 201);
    inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 80);

    await Collection.deleteMany({});
    await Payment.deleteMany({});
    await Invoice.findByIdAndUpdate(invoice._id, {
      $set: { 'totals.paid': 0, 'totals.balance': 600, 'totals.totalBalance': 600 }
    });

    await postPayment(admin, invoice._id, 70);
    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 50, discount: 5 }));
    inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 70 + 45);
    assert.equal(pickInvoiceTotals(inv).balance, 600 - (70 + 45));

    res = await postPayment(admin, invoice._id, 30);
    assert.equal(res.status, 201);
    res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 20, discount: 0 }));
    assert.equal(res.status, 201, res.body?.message);
    inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 70 + 45 + 30 + 20);
  });

  it('5–6: partial payments and previous balance in grandTotal', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400, 100);

    await postPayment(admin, invoice._id, 150);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 150);
    assert.equal(pickInvoiceTotals(inv).balance, 250);
    assert.equal(pickInvoiceTotals(inv).grandTotal, 400);
    assert.ok(customer._id);
  });

  it('7–8: collection then payment and payment then collection preserve composed paid', async () => {
    const { admin } = await seedRoleUsers();

    const a = await seedCustomerWithInvoice(300);
    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(a.customer._id, a.invoice._id, { amount: 60, discount: 0 }));
    await postPayment(admin, a.invoice._id, 40);
    let invA = await Invoice.findById(a.invoice._id).lean();
    assert.equal(pickInvoiceTotals(invA).paid, 100);

    const b = await seedCustomerWithInvoice(300);
    await postPayment(admin, b.invoice._id, 40);
    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(b.customer._id, b.invoice._id, { amount: 60, discount: 0 }));
    const invB = await Invoice.findById(b.invoice._id).lean();
    assert.equal(pickInvoiceTotals(invB).paid, 100);
  });

  it('9: concurrent collection POST and payment POST compose after conflict retry', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(500);

    let collRes;
    let payRes;
    await Promise.all([
      (async () => {
        collRes = await request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .send(collectionBody(customer._id, invoice._id, { amount: 80, discount: 0 }));
      })(),
      (async () => {
        payRes = await postPayment(admin, invoice._id, 120);
      })()
    ]);

    if (collRes.status === 409) {
      collRes = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 80, discount: 0 }));
    }
    if (payRes.status === 409) {
      payRes = await postPayment(admin, invoice._id, 120);
    }

    assert.equal(collRes.status, 201, collRes.body?.message);
    assert.equal(payRes.status, 201, payRes.body?.message);

    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 200);
    assert.equal(pickInvoiceTotals(inv).balance, 300);
  });

  it('10: payment transaction rolls back payment row when recompute fails', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);

    globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__ = {
      failAt: 'payment_after_create',
      error: new InvoiceVersionConflictError(invoice._id)
    };

    const res = await postPayment(admin, invoice._id, 50);
    assert.equal(res.status, 409);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 0);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 0);
  });

  it('11: payment POST returns 409 when invoice version is stale', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(200);

    globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__ = {
      failAt: 'payment_after_recompute',
      error: new InvoiceVersionConflictError(invoice._id)
    };

    const res = await postPayment(admin, invoice._id, 25);
    assert.equal(res.status, 409);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 0);
  });

  it('12: unlinked collection does not affect invoice paid via payment POST', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);

    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, null, { amount: 500, discount: 0 }));
    await postPayment(admin, invoice._id, 75);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 75);
  });

  it('13: cash invoice accepts payment; collection link still blocked', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await seedCashInvoice(150);

    const payRes = await postPayment(admin, cash._id, 50);
    assert.equal(payRes.status, 201);
    const inv = await Invoice.findById(cash._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 50);

    const customer = await Customer.create({ name: 'Cash link attempt' });
    const collRes = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, cash._id, { amount: 10 }));
    assert.equal(collRes.status, 400);
  });

  it('14: payment returns 503 when transactions required but unavailable', async () => {
    const prevUse = process.env.COLLECTION_USE_TRANSACTIONS;
    const prevReq = process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    process.env.COLLECTION_USE_TRANSACTIONS = 'false';
    process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();

    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(100);
    const invBefore = await Invoice.findById(invoice._id).lean();
    const payBefore = await Payment.countDocuments({});
    const res = await postPayment(admin, invoice._id, 10);
    assert.equal(res.status, 503);
    assert.equal(await Payment.countDocuments({}), payBefore);
    const invAfter = await Invoice.findById(invoice._id).lean();
    assert.equal(invAfter.totals.paid, invBefore.totals.paid);
    assert.equal(invAfter.__v, invBefore.__v);

    process.env.COLLECTION_USE_TRANSACTIONS = prevUse;
    process.env.COLLECTION_REQUIRE_TRANSACTIONS = prevReq;
    resetCollectionTransactionCapabilityCacheForTests();
  });

  it('canonical unit scenarios via service layer (sums, legacy, stale)', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    await Payment.create([
      { invoiceId: invoice._id, amount: 100 },
      { invoiceId: invoice._id, amount: 50 }
    ]);
    assert.equal(await computeInvoicePaidFromSources(invoice._id), 150);

    await Payment.deleteMany({ invoiceId: invoice._id });
    await Collection.create({
      customerId: customer._id,
      amount: 120,
      discount: 20,
      enteredBy: admin._id,
      invoiceId: invoice._id
    });
    assert.equal(await computeInvoicePaidFromSources(invoice._id), 100);

    const legacy = await Invoice.create({
      customerId: customer._id,
      items: [{ qty: 1, price: 223 }],
      totals: {
        previousBalance: 50,
        paid: 0,
        balance: 270,
        totalBalance: 270,
        grandTotal: 270
      }
    });
    await Invoice.updateOne({ _id: legacy._id }, { $unset: { 'totals.grandTotal': '' } });
    const expectedGrand = buildInvoiceTotals({
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      previousBalance: 50,
      paid: 0
    }).grandTotal;
    assert.equal(expectedGrand, 270);
    await Payment.create({ invoiceId: legacy._id, amount: 30 });
    const legacyUpdated = await applyCanonicalInvoiceTotals(legacy._id, {
      receiptMutationAuthorized: true
    });
    assert.equal(legacyUpdated.totals.paid, 30);
    assert.equal(legacyUpdated.totals.balance, expectedGrand - 30);
    assert.equal(legacyUpdated.totals.totalBalance, expectedGrand - 30);
  });

  it('cash invoice with stored paid and no receipts is left unchanged', async () => {
    const cash = await Invoice.create({
      customerId: null,
      status: 'paid',
      isFinalized: true,
      items: [{ qty: 1, price: 150 }],
      totals: { grandTotal: 150, paid: 80, balance: 70, totalBalance: 70 }
    });
    const beforeVersion = cash.__v;
    const updated = await applyCanonicalInvoiceTotals(cash._id);
    assert.equal(updated.totals.paid, 80);
    assert.equal(updated.totals.balance, 70);
    assert.equal(updated.__v, beforeVersion);
    assert.equal(await Payment.countDocuments({}), 0);
    assert.equal(await Collection.countDocuments({}), 0);

    const { admin } = await seedRoleUsers();
    const payRes = await postPayment(admin, cash._id, 50);
    assert.equal(payRes.status, 409);
    assert.match(payRes.body.message, /legacy settled amount/i);
    const after = await Invoice.findById(cash._id).lean();
    assert.equal(after.totals.paid, 80);
    assert.equal(after.totals.balance, 70);
    assert.equal(await Payment.countDocuments({ invoiceId: cash._id }), 0);
    assert.equal(await Collection.countDocuments({}), 0);
  });

  it('historical cash invoice rejects first Payment with 409 and zero writes', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await Invoice.create({
      customerId: null,
      status: 'paid',
      totals: { grandTotal: 200, paid: 150, balance: 50, totalBalance: 50 }
    });
    const before = await Invoice.findById(cash._id).lean();
    const res = await postPayment(admin, cash._id, 25);
    assert.equal(res.status, 409);
    assert.equal(await Payment.countDocuments({}), 0);
    const after = await Invoice.findById(cash._id).lean();
    assert.deepEqual(pickInvoiceTotals(after), pickInvoiceTotals(before));
    assert.equal(after.__v, before.__v);
  });

  it('new cash invoice with paid zero accepts Payment', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await seedCashInvoice(120);
    const res = await postPayment(admin, cash._id, 40);
    assert.equal(res.status, 201);
    const inv = await Invoice.findById(cash._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 40);
  });

  it('customer invoice with unexplained stored paid rejects recompute without changing totals', async () => {
    const { invoice } = await seedCustomerWithInvoice(200);
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { 'totals.paid': 80, 'totals.balance': 120, 'totals.totalBalance': 120 } }
    );
    const before = await Invoice.findById(invoice._id).lean();
    await assert.rejects(() => applyCanonicalInvoiceTotals(invoice._id), UnexplainedStoredInvoicePaidError);
    const after = await Invoice.findById(invoice._id).lean();
    assert.equal(after.totals.paid, before.totals.paid);
    assert.equal(after.totals.balance, before.totals.balance);
    assert.equal(after.__v, before.__v);
    assert.equal(await Payment.countDocuments({}), 0);
    assert.equal(await Collection.countDocuments({}), 0);
  });

  it('invoice PUT does not overwrite canonical paid when receipts exist', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(400);
    await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 60, discount: 0 }));
    const putRes = await request(app)
      .put(`/api/invoices/${invoice._id}`)
      .set(authHeader(admin))
      .send({
        customerId: String(customer._id),
        items: [{ qty: 1, price: 400 }],
        expense: 0,
        paid: 10
      });
    assert.equal(putRes.status, 200);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 60);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);
  });

  it('invoice POST partial paid does not auto-create a collection (C4-B3)', async () => {
    const { admin } = await seedRoleUsers();
    const customer = await Customer.create({ name: 'No auto coll' });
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
  });

  it('keeps all 47 reconciled cash invoices unchanged and creates no receipts', async () => {
    const fixtures = JSON.parse(
      fs.readFileSync(
        path.join(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/c4c-cash-invoices.json'),
        'utf8'
      )
    );
    assert.equal(fixtures.length, 47);
    const ids = [];
    for (const row of fixtures) {
      const doc = await Invoice.create({
        customerId: null,
        status: 'paid',
        billNumber: String(row.billNumber),
        items: [{ qty: 1, price: row.grandTotal }],
        totals: {
          grandTotal: row.grandTotal,
          paid: row.paid,
          balance: row.balance,
          totalBalance: row.balance
        }
      });
      ids.push(doc._id);
    }
    for (const id of ids) {
      const before = await Invoice.findById(id).lean();
      await applyCanonicalInvoiceTotals(id);
      const after = await Invoice.findById(id).lean();
      assert.equal(after.totals.paid, before.totals.paid);
      assert.equal(after.totals.balance, before.totals.balance);
      assert.equal(after.totals.totalBalance, before.totals.totalBalance);
      assert.equal(after.__v, before.__v);
    }
    assert.equal(await Payment.countDocuments({}), 0);
    assert.equal(await Collection.countDocuments({}), 0);
    assert.equal(
      (await Invoice.find({ _id: { $in: ids } }).lean()).reduce((sum, invoice) => sum + invoice.totals.paid, 0),
      102045
    );
  });

  it('does not cap an overpayment', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(100);
    const res = await postPayment(admin, invoice._id, 140);
    assert.equal(res.status, 201);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 140);
    assert.equal(pickInvoiceTotals(inv).balance, -40);
  });

  it('rounds a linked collection discount to paise', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(50);
    const res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 10.1, discount: 0.2 }));
    assert.equal(res.status, 201, res.body?.message);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 9.9);
    assert.equal(pickInvoiceTotals(inv).balance, 40.1);
  });

  it('overlaps payment and collection creates before either recompute commits', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(500);
    let openHeld;
    const held = new Promise((resolve, reject) => {
      openHeld = resolve;
      setTimeout(() => reject(new Error('release timed out')), 20000);
    });
    globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__ = {
      holdAt: 'payment_after_claim',
      release: held
    };

    const payP = postPayment(admin, invoice._id, 120);
    const collP = request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(collectionBody(customer._id, invoice._id, { amount: 80, discount: 0 }));
    await new Promise((r) => setTimeout(r, 80));
    openHeld();
    let payRes;
    let collRes;
    [payRes, collRes] = await Promise.all([payP, collP]);
    clearPaymentHook();
    clearCollectionHook();
    if (payRes.status === 409) payRes = await postPayment(admin, invoice._id, 120);
    if (collRes.status === 409) {
      collRes = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 80, discount: 0 }));
    }
    assert.equal(payRes.status, 201, payRes.body?.message);
    assert.equal(collRes.status, 201, collRes.body?.message);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 200);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 1);
    assert.equal(await Collection.countDocuments({ invoiceId: invoice._id }), 1);
  });

  it('overlaps two payment creates before either recompute commits', async () => {
    const { admin } = await seedRoleUsers();
    const { invoice } = await seedCustomerWithInvoice(300);
    let openHeld;
    const held = new Promise((resolve, reject) => {
      openHeld = resolve;
      setTimeout(() => reject(new Error('release timed out')), 20000);
    });
    globalThis.__INVOICE_PAYMENT_FINANCIAL_TEST_HOOK__ = {
      holdAt: 'payment_after_claim',
      release: held
    };
    const firstP = postPayment(admin, invoice._id, 40);
    const secondP = postPayment(admin, invoice._id, 60);
    await new Promise((r) => setTimeout(r, 80));
    openHeld();
    let first;
    let second;
    [first, second] = await Promise.all([firstP, secondP]);
    clearPaymentHook();
    if (first.status === 409) first = await postPayment(admin, invoice._id, 40);
    if (second.status === 409) second = await postPayment(admin, invoice._id, 60);
    assert.equal(first.status, 201, first.body?.message);
    assert.equal(second.status, 201, second.body?.message);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(pickInvoiceTotals(inv).paid, 100);
    assert.equal(await Payment.countDocuments({ invoiceId: invoice._id }), 2);
  });

  it('payment on missing invoice returns 404', async () => {
    const { admin } = await seedRoleUsers();
    const missing = new mongoose.Types.ObjectId();
    const res = await postPayment(admin, missing, 10);
    assert.equal(res.status, 404);
  });
});

describe('invoice payment require-txn with capability cache (unit gate)', () => {
  it('documents no Payment idempotency key on schema', async () => {
    const paths = Payment.schema.paths;
    assert.equal(paths.idempotencyKey, undefined);
  });
});