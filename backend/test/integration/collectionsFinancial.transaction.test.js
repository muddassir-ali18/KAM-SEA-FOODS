/**
 * Replica-set integration tests for collection financial transactions.
 * Run: RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import User from '../../src/models/User.js';
import { applyInvoicePaidDeltaAtomic } from '../../src/utils/invoicePaidDeltaAtomic.js';
import {
  deleteCollectionFinancialTransactional,
  postCollectionFinancialTransactional
} from '../../src/utils/collectionFinancialTransaction.js';
import {
  ensureCollectionTransactionsReady,
  resetCollectionTransactionCapabilityCacheForTests,
  runCollectionFinancialTransaction
} from '../../src/utils/collectionTransactionConfig.js';
import { putCollectionFinancialTransactional } from '../../src/utils/collectionFinancialTransaction.js';
import { planLinkedCollectionPutInvoiceDeltas } from '../../src/utils/invoiceFinancials.js';
import { collectionAppliedAmount } from '../../src/utils/customerFinancials.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

describe('collection financial transactions (replica set)', { skip: !runIntegration }, () => {
  let replSet;

  before(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await replSet.waitUntilRunning();
    await mongoose.connect(replSet.getUri());
    process.env.COLLECTION_USE_TRANSACTIONS = 'true';
    resetCollectionTransactionCapabilityCacheForTests();
    await ensureCollectionTransactionsReady();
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

  async function seedCustomerInvoice(grandTotal = 200, previousBalance = 0) {
    const customer = await Customer.create({ name: 'Test Customer' });
    const invoice = await Invoice.create({
      customerId: customer._id,
      items: [{ qty: 1, price: 200 }],
      totals: {
        grandTotal,
        previousBalance,
        paid: 0,
        balance: grandTotal,
        totalBalance: grandTotal,
        total: 200
      }
    });
    const user = await User.create({
      username: 'admin1',
      email: 'admin1@test.com',
      passwordHash: 'x',
      role: 'admin'
    });
    return { customer, invoice, user };
  }

  it('POST transaction success', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice(200);

    const doc = await runCollectionFinancialTransaction((session) =>
      postCollectionFinancialTransactional(
        {
          customerId: customer._id,
          amount: 50,
          discount: 0,
          paymentDate: new Date(),
          enteredBy: user._id,
          invoiceId: invoice._id
        },
        50,
        invoice._id.toString(),
        session
      )
    );

    const inv = await Invoice.findById(invoice._id);
    const colCount = await Collection.countDocuments();
    const cust = await Customer.findById(customer._id);

    assert.ok(doc._id);
    assert.equal(colCount, 1);
    assert.equal(inv.totals.paid, 50);
    assert.equal(inv.totals.balance, 150);
    assert.equal(cust.manualReceivedAmount, 50);
  });

  it('POST rolls back when transaction aborts', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice(200);

    await assert.rejects(
      () =>
        runCollectionFinancialTransaction(async (session) => {
          await postCollectionFinancialTransactional(
            {
              customerId: customer._id,
              amount: 50,
              discount: 0,
              paymentDate: new Date(),
              enteredBy: user._id,
              invoiceId: invoice._id
            },
            50,
            invoice._id.toString(),
            session
          );
          throw new Error('injected failure');
        }),
      /injected failure/
    );

    assert.equal(await Collection.countDocuments(), 0);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 0);
  });

  it('atomic paid increase and decrease with grandTotal', async () => {
    const { invoice } = await seedCustomerInvoice(320, 100);
    await applyInvoicePaidDeltaAtomic(invoice._id, 50, { session: null });
    let inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 50);
    assert.equal(inv.totals.balance, 270);

    await applyInvoicePaidDeltaAtomic(invoice._id, -20, { session: null });
    inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 30);
    assert.equal(inv.totals.balance, 290);
  });

  it('legacy missing grandTotal uses rebuild path', async () => {
    const customer = await Customer.create({ name: 'Legacy' });
    const invoice = await Invoice.create({
      customerId: customer._id,
      items: [{ qty: 1, price: 223 }],
      expense: 0,
      totals: { previousBalance: 100, paid: 0, total: 223 }
    });
    await Invoice.collection.updateOne(
      { _id: invoice._id },
      { $unset: { 'totals.grandTotal': '' } }
    );

    await applyInvoicePaidDeltaAtomic(invoice._id, 30, { session: null });
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 30);
    assert.equal(inv.totals.balance, 290);
    const raw = await Invoice.collection.findOne({ _id: invoice._id });
    assert.equal(raw.totals.grandTotal, undefined);
  });

  it('explicit grandTotal zero allows atomic branch', async () => {
    const customer = await Customer.create({ name: 'Zero Grand' });
    const invoice = await Invoice.create({
      customerId: customer._id,
      items: [],
      totals: { grandTotal: 0, paid: 0, balance: 0, totalBalance: 0 }
    });
    await applyInvoicePaidDeltaAtomic(invoice._id, 0, { session: null });
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 0);
    assert.equal(inv.totals.balance, 0);
  });

  it('PUT invoice reassignment A to B in one transaction', async () => {
    const customer = await Customer.create({ name: 'Move' });
    const invA = await Invoice.create({
      customerId: customer._id,
      items: [{ qty: 1, price: 200 }],
      totals: { grandTotal: 200, paid: 60, balance: 140, totalBalance: 140 }
    });
    const invB = await Invoice.create({
      customerId: customer._id,
      items: [{ qty: 1, price: 200 }],
      totals: { grandTotal: 200, paid: 0, balance: 200, totalBalance: 200 }
    });
    const user = await User.create({
      username: 'u',
      email: 'u@test.com',
      passwordHash: 'x',
      role: 'admin'
    });
    const col = await Collection.create({
      customerId: customer._id,
      amount: 60,
      enteredBy: user._id,
      invoiceId: invA._id
    });

    const oldApplied = collectionAppliedAmount(col);
    const newApplied = 60;
    const deltas = planLinkedCollectionPutInvoiceDeltas(
      invA._id.toString(),
      invB._id.toString(),
      oldApplied,
      newApplied
    );

    await runCollectionFinancialTransaction((session) =>
      putCollectionFinancialTransactional({
        collectionId: col._id,
        expectedVersion: col.__v,
        updates: { invoiceId: invB._id },
        amountDiff: 0,
        invoiceDeltas: deltas,
        session
      })
    );

    const a = await Invoice.findById(invA._id);
    const b = await Invoice.findById(invB._id);
    assert.equal(a.totals.paid, 0);
    assert.equal(b.totals.paid, 60);
  });

  it('DELETE transaction success', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice(200);
    const col = await Collection.create({
      customerId: customer._id,
      amount: 40,
      enteredBy: user._id,
      invoiceId: invoice._id
    });
    await Invoice.findByIdAndUpdate(invoice._id, {
      'totals.paid': 40,
      'totals.balance': 160,
      'totals.totalBalance': 160
    });
    await Customer.findByIdAndUpdate(customer._id, {
      manualReceivedAmount: 40,
      manualPreviousBalance: 0,
      manualBalance: 0
    });

    await runCollectionFinancialTransaction((session) =>
      deleteCollectionFinancialTransactional(col, 40, invoice._id.toString(), session)
    );

    assert.equal(await Collection.countDocuments(), 0);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 0);
    assert.equal(inv.totals.balance, 200);
  });

  it('concurrent POST against same invoice serializes paid via retries or version', async () => {
    const { customer, invoice, user } = await seedCustomerInvoice(500);

    const mk = (amount) =>
      runCollectionFinancialTransaction((session) =>
        postCollectionFinancialTransactional(
          {
            customerId: customer._id,
            amount,
            discount: 0,
            paymentDate: new Date(),
            enteredBy: user._id,
            invoiceId: invoice._id
          },
          amount,
          invoice._id.toString(),
          session
        )
      );

    await Promise.all([mk(100), mk(150)]);
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 250);
    assert.equal(await Collection.countDocuments(), 2);
  });

  it('sequential atomic updates accumulate invoice paid (parallel may 409)', async () => {
    const { invoice } = await seedCustomerInvoice(100);
    await applyInvoicePaidDeltaAtomic(invoice._id, 10, {});
    await applyInvoicePaidDeltaAtomic(invoice._id, 20, {});
    const inv = await Invoice.findById(invoice._id);
    assert.equal(inv.totals.paid, 30);
    assert.equal(inv.totals.balance, 70);
  });
});