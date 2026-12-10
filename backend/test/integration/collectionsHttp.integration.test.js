/**
 * HTTP-level collection financial integration tests (Supertest + replica set).
 * Run: RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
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
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import {
  pickCustomerManuals,
  pickInvoiceTotals,
  snapshotFinancials
} from './helpers/financialSnapshots.js';
import {
  collectionBody,
  missingInvoiceId,
  seedCashInvoice,
  seedCustomerWithInvoice,
  seedForeignInvoice,
  seedRoleUsers,
  seedSecondInvoice
} from './helpers/seedFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

function clearTestHook() {
  delete globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__;
}

function setTestHook(failAt, error) {
  globalThis.__COLLECTION_FINANCIAL_TEST_HOOK__ = { failAt, error };
}

describe('collections HTTP financial integration', { skip: !runIntegration }, () => {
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
    clearTestHook();
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await mongoose.disconnect();
    await replSet.stop();
  });

  beforeEach(async () => {
    clearTestHook();
    await Promise.all([
      Collection.deleteMany({}),
      Customer.deleteMany({}),
      Invoice.deleteMany({}),
      User.deleteMany({})
    ]);
  });

  afterEach(() => {
    clearTestHook();
  });

  async function assertUnchanged(before, after) {
    assert.equal(after.collectionCount, before.collectionCount);
    assert.deepEqual(
      pickCustomerManuals(after.customer),
      pickCustomerManuals(before.customer)
    );
    for (const id of Object.keys(before.invoices)) {
      assert.deepEqual(
        pickInvoiceTotals(after.invoices[id]),
        pickInvoiceTotals(before.invoices[id])
      );
    }
  }

  describe('transaction rollback via HTTP', () => {
    it('POST rolls back collection and customer when invoice update fails', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(400);
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });

      setTestHook('post_before_invoice');

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 80 }));

      assert.equal(res.status, 500);
      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      await assertUnchanged(before, after);
    });

    it('PUT rolls back when second invoice delta fails', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice: invA } = await seedCustomerWithInvoice(400);
      const invB = await seedSecondInvoice(customer._id, 250);

      const createRes = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invA._id, { amount: 60 }));
      assert.equal(createRes.status, 201);
      const colId = createRes.body._id;

      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invA._id, invB._id]
      });

      setTestHook('put_after_invoice_delta_0');

      const putRes = await request(app)
        .put(`/api/collections/${colId}`)
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invB._id, { amount: 60 }));

      assert.equal(putRes.status, 500);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invA._id, invB._id]
      });
      await assertUnchanged(before, after);
    });

    it('DELETE rolls back when invoice reversal fails', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(300);

      const createRes = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 45 }));
      assert.equal(createRes.status, 201);

      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(before.collectionCount, 1);

      setTestHook('delete_before_invoice');

      const delRes = await request(app)
        .delete(`/api/collections/${createRes.body._id}`)
        .set(authHeader(admin));

      assert.equal(delRes.status, 500);

      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [invoice._id]
      });
      assert.equal(after.collectionCount, 1);
      await assertUnchanged(before, after);
    });
  });

  describe('customer concurrency', () => {
    it('concurrent POSTs accumulate manualReceivedAmount for all successes', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(1000);
      const amounts = [20, 30, 40, 25, 35];

      await Promise.all(
        amounts.map((amount, i) =>
          request(app)
            .post('/api/collections')
            .set(authHeader(admin))
            .set('Idempotency-Key', `conc-${i}`)
            .send(collectionBody(customer._id, invoice._id, { amount }))
        )
      );

      const cust = await Customer.findById(customer._id);
      assert.equal(cust.manualReceivedAmount, amounts.reduce((a, b) => a + b, 0));
      assert.equal(await Collection.countDocuments(), amounts.length);
      const inv = await Invoice.findById(invoice._id);
      assert.equal(inv.totals.paid, amounts.reduce((a, b) => a + b, 0));
    });

    it('collection POST concurrent with customer financial PUT — stale customer PUT gets 409 or collection value wins', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(500);

      const [custPut, postRes] = await Promise.all([
        request(app)
          .put(`/api/customers/${customer._id}`)
          .set(authHeader(admin))
          .send({ name: customer.name, manualReceivedAmount: 999 }),
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'cust-parallel')
          .send(collectionBody(customer._id, invoice._id, { amount: 50 }))
      ]);

      assert.equal(postRes.status, 201);
      const finalCustomer = await Customer.findById(customer._id);
      if (custPut.status === 409) {
        assert.equal(finalCustomer.manualReceivedAmount, 50);
      } else {
        assert.equal(custPut.status, 200);
        assert.ok(finalCustomer.manualReceivedAmount >= 50);
      }
    });
  });

  describe('invoice concurrency', () => {
    it('concurrent linked POSTs against one invoice sum paid correctly', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(800);

      await Promise.all([
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'inv-a')
          .send(collectionBody(customer._id, invoice._id, { amount: 100 })),
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'inv-b')
          .send(collectionBody(customer._id, invoice._id, { amount: 150 })),
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'inv-c')
          .send(collectionBody(customer._id, invoice._id, { amount: 75 }))
      ]);

      const inv = await Invoice.findById(invoice._id);
      assert.equal(inv.totals.paid, 325);
      assert.equal(inv.totals.balance, 475);
    });

    it('invoice PUT concurrent with collection POST does not produce negative paid', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(400);

      const invoicePut = request(app)
        .put(`/api/invoices/${invoice._id}`)
        .set(authHeader(admin))
        .send({
          customerId: String(customer._id),
          items: [{ qty: 1, price: 400 }],
          expense: 0,
          paid: 10
        });

      const collectionPost = request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 50 }));

      const [putRes, postRes] = await Promise.all([invoicePut, collectionPost]);
      assert.ok([200, 409, 500].includes(putRes.status));
      assert.ok([201, 409, 500].includes(postRes.status));

      const inv = await Invoice.findById(invoice._id);
      assert.ok(inv.totals.paid >= 0);
      assert.ok(inv.totals.balance >= 0);
    });

    it('concurrent PUT on same collection — one 200 and one 409; invoice paid matches collection', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(500);

      const createRes = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 40 }));
      assert.equal(createRes.status, 201);
      const colId = createRes.body._id;

      const results = await Promise.all([
        request(app)
          .put(`/api/collections/${colId}`)
          .set(authHeader(admin))
          .send(collectionBody(customer._id, invoice._id, { amount: 55 })),
        request(app)
          .put(`/api/collections/${colId}`)
          .set(authHeader(admin))
          .send(collectionBody(customer._id, invoice._id, { amount: 70 }))
      ]);

      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 409]);

      const col = await Collection.findById(colId);
      const inv = await Invoice.findById(invoice._id);
      const applied = col.amount - (col.discount || 0);
      assert.equal(inv.totals.paid, applied);
    });
  });

  describe('ownership and permissions (HTTP)', () => {
    it('admin valid same-customer link creates 201', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice();
      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id));
      assert.equal(res.status, 201);
      assert.ok(res.body.customerId);
    });

    it('sub_admin POST is authorized', async () => {
      const { subAdmin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice();
      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(subAdmin))
        .send(collectionBody(customer._id, invoice._id));
      assert.equal(res.status, 201);
    });

    it('rejects different-customer link without mutation', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice: ownInvoice } = await seedCustomerWithInvoice();
      const foreign = await seedForeignInvoice();
      const before = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [ownInvoice._id, foreign._id]
      });

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, foreign._id));

      assert.equal(res.status, 400);
      const after = await snapshotFinancials({
        customerId: customer._id,
        invoiceIds: [ownInvoice._id, foreign._id]
      });
      await assertUnchanged(before, after);
    });

    it('rejects cash invoice without customer', async () => {
      const { admin } = await seedRoleUsers();
      const { customer } = await seedCustomerWithInvoice();
      const cash = await seedCashInvoice();
      const before = await snapshotFinancials({ customerId: customer._id, invoiceIds: [cash._id] });

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, cash._id));

      assert.equal(res.status, 400);
      const after = await snapshotFinancials({ customerId: customer._id, invoiceIds: [cash._id] });
      await assertUnchanged(before, after);
    });

    it('404 missing invoice leaves financials unchanged', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice();
      const before = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, missingInvoiceId()));

      assert.equal(res.status, 404);
      const after = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });
      await assertUnchanged(before, after);
    });

    it('400 invalid invoice id leaves financials unchanged', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice();
      const before = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });

      const res = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, 'not-an-object-id'));

      assert.equal(res.status, 400);
      const after = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });
      await assertUnchanged(before, after);
    });

    it('staff POST/PUT/DELETE return 403 without mutations', async () => {
      const { admin, staff } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice();

      const created = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .send(collectionBody(customer._id, invoice._id, { amount: 30 }));
      assert.equal(created.status, 201);

      const before = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });

      const postRes = await request(app)
        .post('/api/collections')
        .set(authHeader(staff))
        .send(collectionBody(customer._id, invoice._id, { amount: 10 }));
      assert.equal(postRes.status, 403);

      const putRes = await request(app)
        .put(`/api/collections/${created.body._id}`)
        .set(authHeader(staff))
        .send(collectionBody(customer._id, invoice._id, { amount: 99 }));
      assert.equal(putRes.status, 403);

      const delRes = await request(app)
        .delete(`/api/collections/${created.body._id}`)
        .set(authHeader(staff));
      assert.equal(delRes.status, 403);

      const after = await snapshotFinancials({ customerId: customer._id, invoiceIds: [invoice._id] });
      await assertUnchanged(before, after);
    });
  });

  describe('idempotency (HTTP)', () => {
    const idemKey = 'http-idem-1';

    it('same key and payload returns 200 on replay with same body shape', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const body = collectionBody(customer._id, invoice._id, { amount: 33, notes: 'idem' });

      const first = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', idemKey)
        .send(body);
      assert.equal(first.status, 201);

      const second = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', idemKey)
        .send(body);
      assert.equal(second.status, 200);
      assert.equal(String(first.body._id), String(second.body._id));
      assert.equal(first.body.amount, second.body.amount);
      assert.ok(second.body.customerId?.name ?? second.body.customerId);
      assert.equal(await Collection.countDocuments(), 1);
    });

    it('same key different payload returns 409', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);

      await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'conflict-key')
        .send(collectionBody(customer._id, invoice._id, { amount: 40 }));

      const conflict = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'conflict-key')
        .send(collectionBody(customer._id, invoice._id, { amount: 41 }));

      assert.equal(conflict.status, 409);
      assert.equal(await Collection.countDocuments(), 1);
    });

    it('concurrent duplicate idempotency submissions create one receipt', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(300);
      const body = collectionBody(customer._id, invoice._id, { amount: 25 });

      await Promise.all([
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'race-http')
          .send(body),
        request(app)
          .post('/api/collections')
          .set(authHeader(admin))
          .set('Idempotency-Key', 'race-http')
          .send(body)
      ]);

      assert.equal(await Collection.countDocuments(), 1);
      const cust = await Customer.findById(customer._id);
      assert.equal(cust.manualReceivedAmount, 25);
    });

    it('abort then retry succeeds once', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const body = collectionBody(customer._id, invoice._id, { amount: 22 });

      setTestHook('post_before_invoice');
      const fail = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'abort-retry')
        .send(body);
      assert.equal(fail.status, 500);
      clearTestHook();

      const ok = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'abort-retry')
        .send(body);
      assert.equal(ok.status, 201);

      const replay = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'abort-retry')
        .send(body);
      assert.equal(replay.status, 200);
      assert.equal(await Collection.countDocuments(), 1);
    });

    it('different users may reuse the same idempotency key', async () => {
      const { admin, subAdmin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(400);
      const body = collectionBody(customer._id, invoice._id, { amount: 15 });

      const a = await request(app)
        .post('/api/collections')
        .set(authHeader(admin))
        .set('Idempotency-Key', 'shared-user-key')
        .send(body);
      const b = await request(app)
        .post('/api/collections')
        .set(authHeader(subAdmin))
        .set('Idempotency-Key', 'shared-user-key')
        .send(body);

      assert.equal(a.status, 201);
      assert.equal(b.status, 201);
      assert.notEqual(String(a.body._id), String(b.body._id));
      assert.equal(await Collection.countDocuments(), 2);
    });

    it('missing key preserves duplicate POST behavior', async () => {
      const { admin } = await seedRoleUsers();
      const { customer, invoice } = await seedCustomerWithInvoice(200);
      const body = collectionBody(customer._id, invoice._id, { amount: 10 });

      const r1 = await request(app).post('/api/collections').set(authHeader(admin)).send(body);
      const r2 = await request(app).post('/api/collections').set(authHeader(admin)).send(body);
      assert.equal(r1.status, 201);
      assert.equal(r2.status, 201);
      assert.equal(await Collection.countDocuments(), 2);
    });
  });
});