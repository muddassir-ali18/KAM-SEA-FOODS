/**
 * Collection POST idempotency (sequential + transactional).
 * Run: RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import User from '../../src/models/User.js';
import {
  hashCollectionCreatePayload,
  IdempotencyPayloadConflictError,
  normalizeInvoiceIdForHash,
  postCollectionWithFinancials
} from '../../src/utils/collectionIdempotency.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests,
  runCollectionFinancialTransaction
} from '../../src/utils/collectionTransactionConfig.js';
import { postCollectionFinancialTransactional } from '../../src/utils/collectionFinancialTransaction.js';
import { collectionAppliedAmount } from '../../src/utils/customerFinancials.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

async function seedCustomerInvoice(grandTotal = 200) {
  const customer = await Customer.create({ name: 'Idem Customer' });
  const invoice = await Invoice.create({
    customerId: customer._id,
    items: [{ qty: 1, price: 200 }],
    totals: {
      grandTotal,
      previousBalance: 0,
      paid: 0,
      balance: grandTotal,
      totalBalance: grandTotal,
      total: 200
    }
  });
  const user = await User.create({
    username: 'admin-idem',
    email: 'admin-idem@test.com',
    passwordHash: 'x',
    role: 'admin'
  });
  const user2 = await User.create({
    username: 'admin2-idem',
    email: 'admin2-idem@test.com',
    passwordHash: 'x',
    role: 'admin'
  });
  return { customer, invoice, user, user2 };
}

function bodyFor(customerId, invoiceId, amount = 50) {
  return {
    amount,
    customerId: String(customerId),
    discount: 0,
    paymentDate: new Date('2024-01-15'),
    paymentMethod: 'cash',
    notes: 'note'
  };
}

describe('collection POST idempotency (sequential)', { skip: !runIntegration }, () => {
  let memory;

  before(async () => {
    memory = await MongoMemoryServer.create();
    await mongoose.connect(memory.getUri());
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    await Collection.syncIndexes();
  });

  after(async () => {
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

  it('first request creates collection', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const { collection, replay } = await postCollectionWithFinancials({
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'seq-first',
      requestHash
    });
    assert.equal(replay, false);
    assert.equal(await Collection.countDocuments(), 1);
    assert.ok(collection._id);
  });

  it('same key and payload replays without duplicate financials', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const params = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'seq-replay',
      requestHash
    };
    const first = await postCollectionWithFinancials(params);
    const second = await postCollectionWithFinancials(params);
    assert.equal(first.replay, false);
    assert.equal(second.replay, true);
    assert.equal(String(first.collection._id), String(second.collection._id));
    assert.equal(await Collection.countDocuments(), 1);
    const cust = await Customer.findById(customer._id);
    assert.equal(cust.manualReceivedAmount, 50);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 50);
  });

  it('same key different payload returns conflict', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const base = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'seq-conflict',
      requestHash
    };
    await postCollectionWithFinancials(base);
    const otherValue = bodyFor(customer._id, invoice._id, 60);
    const otherHash = hashCollectionCreatePayload(
      otherValue,
      normalizeInvoiceIdForHash(invoice._id)
    );
    await assert.rejects(
      () =>
        postCollectionWithFinancials({
          ...base,
          collectionData: { ...base.collectionData, amount: 60 },
          appliedAmount: 60,
          requestHash: otherHash
        }),
      IdempotencyPayloadConflictError
    );
    assert.equal(await Collection.countDocuments(), 1);
  });

  it('same key from different users creates two collections', async () => {
    const { customer, invoice, user, user2 } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const mk = (enteredBy) =>
      postCollectionWithFinancials({
        collectionData: {
          ...value,
          customerId: customer._id,
          enteredBy,
          invoiceId: invoice._id
        },
        appliedAmount: collectionAppliedAmount(value),
        linkedInvoiceId: invoice._id.toString(),
        idempotencyKey: 'shared-key',
        requestHash
      });
    const a = await mk(user._id);
    const b = await mk(user2._id);
    assert.notEqual(String(a.collection._id), String(b.collection._id));
    assert.equal(await Collection.countDocuments(), 2);
  });

  it('concurrent identical keys yield one collection', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const params = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'seq-race',
      requestHash
    };
    const results = await Promise.all([
      postCollectionWithFinancials(params),
      postCollectionWithFinancials(params)
    ]);
    const ids = new Set(results.map((r) => String(r.collection._id)));
    assert.equal(ids.size, 1);
    assert.equal(await Collection.countDocuments(), 1);
    const cust = await Customer.findById(customer._id);
    assert.equal(cust.manualReceivedAmount, 50);
  });

  it('without idempotency key allows multiple collections', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const data = {
      ...value,
      customerId: customer._id,
      enteredBy: user._id,
      invoiceId: invoice._id
    };
    const applied = collectionAppliedAmount(value);
    const link = invoice._id.toString();
    await postCollectionWithFinancials({
      collectionData: data,
      appliedAmount: applied,
      linkedInvoiceId: link,
      idempotencyKey: null,
      requestHash: null
    });
    await postCollectionWithFinancials({
      collectionData: data,
      appliedAmount: applied,
      linkedInvoiceId: link,
      idempotencyKey: null,
      requestHash: null
    });
    assert.equal(await Collection.countDocuments(), 2);
  });

  it('legacy documents without idempotency fields remain valid', async () => {
    const { customer, user } = await seedCustomerInvoice();
    const legacy = await Collection.create({
      customerId: customer._id,
      amount: 25,
      enteredBy: user._id
    });
    assert.ok(legacy._id);
    assert.equal(legacy.idempotencyKey, null);
  });
});

describe('collection POST idempotency (transactions)', { skip: !runIntegration }, () => {
  let replSet;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await replSet.waitUntilRunning();
    await mongoose.connect(replSet.getUri());
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();
    await ensureCollectionTransactionsReady();
    await Collection.syncIndexes();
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
      User.deleteMany({})
    ]);
  });

  it('transactional first create and replay', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const params = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'txn-replay',
      requestHash
    };
    const first = await postCollectionWithFinancials(params);
    const second = await postCollectionWithFinancials(params);
    assert.equal(first.replay, false);
    assert.equal(second.replay, true);
    assert.equal(await Collection.countDocuments(), 1);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 50);
  });

  it('failed transaction then retry does not leave duplicate', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const collectionData = {
      ...value,
      customerId: customer._id,
      enteredBy: user._id,
      invoiceId: invoice._id,
      idempotencyKey: 'txn-abort',
      requestHash
    };

    await assert.rejects(
      () =>
        runCollectionFinancialTransaction(async (session) => {
          await postCollectionFinancialTransactional(
            collectionData,
            collectionAppliedAmount(value),
            invoice._id.toString(),
            session
          );
          throw new Error('injected abort');
        }),
      /injected abort/
    );
    assert.equal(await Collection.countDocuments(), 0);

    const params = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'txn-abort',
      requestHash
    };
    const ok = await postCollectionWithFinancials(params);
    assert.equal(ok.replay, false);
    const replay = await postCollectionWithFinancials(params);
    assert.equal(replay.replay, true);
    assert.equal(await Collection.countDocuments(), 1);
  });

  it('concurrent identical keys under transactions', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice();
    const value = bodyFor(customer._id, invoice._id);
    const requestHash = hashCollectionCreatePayload(value, normalizeInvoiceIdForHash(invoice._id));
    const params = {
      collectionData: {
        ...value,
        customerId: customer._id,
        enteredBy: user._id,
        invoiceId: invoice._id
      },
      appliedAmount: collectionAppliedAmount(value),
      linkedInvoiceId: invoice._id.toString(),
      idempotencyKey: 'txn-race',
      requestHash
    };
    await Promise.all([postCollectionWithFinancials(params), postCollectionWithFinancials(params)]);
    assert.equal(await Collection.countDocuments(), 1);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 50);
  });
});