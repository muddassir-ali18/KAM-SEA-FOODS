/**
 * C4-B2 customer received / outstanding aggregation (HTTP).
 * Compares GET /customers and GET /customers/:id/financials to:
 *   sum(invoice.totals.paid) + sum(applied amount of collections whose invoice does not exist)
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Collection from '../../src/models/Collection.js';
import Customer from '../../src/models/Customer.js';
import Invoice from '../../src/models/Invoice.js';
import Payment from '../../src/models/Payment.js';
import User from '../../src/models/User.js';
import { resetCollectionTransactionCapabilityCacheForTests } from '../../src/utils/collectionTransactionConfig.js';
import { applyCanonicalInvoiceTotals } from '../../src/utils/invoiceCanonicalFinancials.js';
import { createHttpTestApp } from './helpers/httpTestApp.js';
import { authHeader } from './helpers/authFixtures.js';
import {
  collectionBody,
  seedCashInvoice,
  seedCustomerWithInvoice,
  seedRoleUsers,
  seedSecondInvoice
} from './helpers/seedFixtures.js';
import {
  isIssuedBeforeBusinessDay,
  isIssuedOnBusinessDay,
  startEndOfBusinessDay
} from '../../src/utils/businessTimezone.js';

function round2(value) {
  const n = Number(value) || 0;
  const sign = n < 0 ? -1 : 1;
  return (sign * Math.round((Math.abs(n) + Number.EPSILON) * 100)) / 100;
}

function appliedAmount(col) {
  return Math.max((Number(col?.amount) || 0) - (Number(col?.discount) || 0), 0);
}

/**
 * Independent copy of the approved formula. Does not call customerFinancials helpers.
 */
function approvedReceived(invoices, collections, existingInvoiceIds) {
  const paid = (invoices || []).reduce((sum, inv) => sum + (Number(inv?.totals?.paid) || 0), 0);
  const unlinked = (collections || []).reduce((sum, col) => {
    const raw = col?.invoiceId;
    if (raw == null || raw === '') return sum + appliedAmount(col);
    const ref = String(raw._id || raw);
    if (/^[a-fA-F0-9]{24}$/.test(ref) && existingInvoiceIds.has(ref)) return sum;
    return sum;
  }, 0);
  return round2(paid + unlinked);
}

function expectedPreviousBalance(invoices, today = new Date()) {
  const sum = (invoices || []).reduce((total, inv) => {
    if (isIssuedBeforeBusinessDay(inv.issuedAt, today)) {
      return total + (Number(inv.totals?.balance) || 0);
    }
    return total;
  }, 0);
  return round2(sum);
}

function expectedTodaysPurchase(invoices, today = new Date()) {
  const sum = (invoices || []).reduce((total, inv) => {
    if (isIssuedOnBusinessDay(inv.issuedAt, today)) {
      return total + (Number(inv.totals?.total) || 0);
    }
    return total;
  }, 0);
  return round2(sum);
}

async function existingInvoiceIds(collections) {
  const refs = [];
  for (const col of collections || []) {
    if (!col.invoiceId) continue;
    const ref = String(col.invoiceId);
    if (/^[a-fA-F0-9]{24}$/.test(ref)) refs.push(col.invoiceId);
  }
  if (!refs.length) return new Set();
  const found = await Invoice.find({ _id: { $in: refs } }).select('_id').lean();
  return new Set(found.map((doc) => String(doc._id)));
}

async function formulaFromDb(customerId) {
  const [invoices, collections] = await Promise.all([
    Invoice.find({ customerId }).lean(),
    Collection.find({ customerId }).lean()
  ]);
  const existing = await existingInvoiceIds(collections);
  return {
    invoices,
    collections,
    existing,
    received: approvedReceived(invoices, collections, existing),
    previousBalance: expectedPreviousBalance(invoices),
    todaysPurchase: expectedTodaysPurchase(invoices)
  };
}

describe('C4-B2 customer financial aggregation (HTTP)', () => {
  let memory;
  let app;

  before(async () => {
    delete process.env.COLLECTION_USE_TRANSACTIONS;
    delete process.env.COLLECTION_REQUIRE_TRANSACTIONS;
    resetCollectionTransactionCapabilityCacheForTests();
    memory = await MongoMemoryServer.create();
    await mongoose.connect(memory.getUri());
    app = createHttpTestApp();
  });

  after(async () => {
    await mongoose.disconnect();
    if (memory) await memory.stop();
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

  async function postPayment(admin, invoiceId, amount, method = 'cash') {
    const res = await request(app)
      .post(`/api/invoices/${invoiceId}/payments`)
      .set(authHeader(admin))
      .send({ amount, method });
    assert.equal(res.status, 201, res.body?.message || 'payment failed');
    return res;
  }

  async function postCollection(admin, body) {
    const res = await request(app)
      .post('/api/collections')
      .set(authHeader(admin))
      .send(body);
    assert.equal(res.status, 201, res.body?.message || 'collection failed');
    return res;
  }

  async function clearManuals(customerId) {
    await Customer.updateOne(
      { _id: customerId },
      {
        $set: {
          manualPreviousBalance: null,
          manualTodaysPurchase: null,
          manualTotal: null,
          manualReceivedAmount: null,
          manualBalance: null
        }
      }
    );
  }

  async function getDetail(admin, customerId) {
    const res = await request(app)
      .get(`/api/customers/${customerId}/financials`)
      .set(authHeader(admin));
    assert.equal(res.status, 200, res.body?.message || 'financials failed');
    return res.body;
  }

  async function getListRow(admin, customerId) {
    const res = await request(app).get('/api/customers').set(authHeader(admin));
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body));
    const row = res.body.find((customer) => String(customer._id) === String(customerId));
    assert.ok(row, 'customer missing from list');
    return row;
  }

  function assertStatementMatchesFormula(detail, formula) {
    assert.equal(detail.receivedAmount, formula.received);
    const invoicePaid = detail.invoices.reduce((sum, inv) => sum + (Number(inv.totals?.paid) || 0), 0);
    const unlinked = detail.collections.reduce((sum, col) => {
      if (!col.countsAsUnlinkedReceipt) return sum;
      return sum + appliedAmount(col);
    }, 0);
    assert.equal(round2(invoicePaid + unlinked), formula.received);
    const linkedApplied = detail.collections.reduce((sum, col) => {
      if (col.countsAsUnlinkedReceipt) return sum;
      return sum + appliedAmount(col);
    }, 0);
    if (linkedApplied > 0) {
      assert.notEqual(detail.receivedAmount, round2(invoicePaid + unlinked + linkedApplied));
    }
  }

  async function assertReadMatchesFormula(admin, customerId) {
    const before = await Customer.findById(customerId).lean();
    const paidBefore = await Invoice.find({ customerId }).select('totals.paid').lean();
    const detail = await getDetail(admin, customerId);
    const listRow = await getListRow(admin, customerId);
    const page = await request(app)
      .get('/api/customers?page=1&limit=50')
      .set(authHeader(admin));
    assert.equal(page.status, 200);
    const paged = page.body.data.find((customer) => String(customer._id) === String(customerId));
    const formula = await formulaFromDb(customerId);

    assertStatementMatchesFormula(detail, formula);
    assert.equal(listRow.receivedAmount, formula.received);
    assert.equal(listRow.balance, detail.balance);
    assert.equal(listRow.previousBalance, detail.previousBalance);
    assert.equal(paged.receivedAmount, detail.receivedAmount);
    assert.equal(paged.balance, detail.balance);
    assert.equal(detail.canonicalReceivedAmount, formula.received);
    assert.equal(listRow.canonicalReceivedAmount, formula.received);
    assert.equal(paged.canonicalReceivedAmount, formula.received);
    const hasManual =
      before.manualReceivedAmount !== null && before.manualReceivedAmount !== undefined;
    const expectedSource = hasManual ? 'manual_override' : 'canonical';
    assert.equal(detail.receivedAmountSource, expectedSource);
    assert.equal(listRow.receivedAmountSource, expectedSource);
    assert.equal(paged.receivedAmountSource, expectedSource);

    const after = await Customer.findById(customerId).lean();
    assert.equal(after.manualReceivedAmount ?? null, before.manualReceivedAmount ?? null);
    assert.equal(after.manualBalance ?? null, before.manualBalance ?? null);
    assert.equal(after.manualPreviousBalance ?? null, before.manualPreviousBalance ?? null);
    assert.equal(after.__v, before.__v);
    const paidAfter = await Invoice.find({ customerId }).select('totals.paid').lean();
    assert.deepEqual(
      paidAfter.map((inv) => inv.totals.paid),
      paidBefore.map((inv) => inv.totals.paid)
    );
    return { detail, formula };
  }

  it('payment only is invoice paid once', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);
    await postPayment(admin, invoice._id, 100);
    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.received, 100);
    assert.equal(detail.collections.length, 0);
    assert.equal(detail.balance, round2(detail.total - detail.receivedAmount));
  });

  it('linked collection only is not counted twice', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);
    await postCollection(admin, collectionBody(customer._id, invoice._id, { amount: 80, discount: 0 }));
    await clearManuals(customer._id);
    const { detail } = await assertReadMatchesFormula(admin, customer._id);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(inv.totals.paid, 80);
    assert.equal(detail.receivedAmount, 80);
    assert.equal(detail.collections.filter((col) => col.countsAsUnlinkedReceipt).length, 0);
  });

  it('payment plus linked collection counts the stored paid once', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);
    await postPayment(admin, invoice._id, 100, 'cash');
    await postCollection(admin, collectionBody(customer._id, invoice._id, { amount: 50, discount: 10 }));
    await clearManuals(customer._id);
    const { detail } = await assertReadMatchesFormula(admin, customer._id);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(inv.totals.paid, 140);
    assert.equal(detail.receivedAmount, 140);
  });

  it('linked and unlinked collections on one customer', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);
    await postPayment(admin, invoice._id, 40);
    await postCollection(admin, collectionBody(customer._id, invoice._id, { amount: 30, discount: 0 }));
    await postCollection(
      admin,
      collectionBody(customer._id, null, { amount: 25, discount: 5, invoiceId: null })
    );
    await clearManuals(customer._id);
    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.received, 90);
    assert.equal(detail.receivedAmount, 90);
    const inv = await Invoice.findById(invoice._id).lean();
    assert.equal(inv.totals.paid, 70);
  });

  it('sums several invoices and keeps previous-balance bucketing', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(100, 0);
    const second = await seedSecondInvoice(customer._id, 80);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(12, 0, 0, 0);
    await Invoice.updateOne(
      { _id: invoice._id },
      {
        $set: {
          issuedAt: yesterday,
          'totals.balance': 40,
          'totals.total': 100,
          'totals.paid': 60,
          'totals.grandTotal': 100
        }
      }
    );
    await postPayment(admin, second._id, 15);
    await postCollection(admin, collectionBody(customer._id, null, { amount: 5, invoiceId: null }));
    await clearManuals(customer._id);

    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.previousBalance, 40);
    assert.equal(detail.previousBalance, 40);
    assert.equal(detail.todaysPurchase, 80);
    assert.equal(formula.received, 60 + 15 + 5);
    assert.equal(detail.receivedAmount, 80);
    assert.equal(detail.balance, round2(detail.previousBalance + detail.todaysPurchase - detail.receivedAmount));
    assert.equal(detail.invoiceCount, 2);
  });

  it('manual previous balance still wins and unlinked receipts do not change it', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(200);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(12, 0, 0, 0);
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { issuedAt: yesterday, 'totals.balance': 80, 'totals.total': 200, 'totals.paid': 0 } }
    );
    await Customer.updateOne({ _id: customer._id }, { $set: { manualPreviousBalance: 7 } });
    await postCollection(admin, collectionBody(customer._id, null, { amount: 30, invoiceId: null }));
    const storedManualReceived = (await Customer.findById(customer._id).lean()).manualReceivedAmount;
    assert.equal(storedManualReceived, 30);
    await Customer.updateOne(
      { _id: customer._id },
      { $set: { manualPreviousBalance: 7, manualReceivedAmount: null, manualBalance: null } }
    );

    const detail = await getDetail(admin, customer._id);
    assert.equal(detail.previousBalance, 7);
    assert.notEqual(detail.previousBalance, 80);
    assert.equal(detail.receivedAmount, 30);
    assert.ok(storedManualReceived === 30 || storedManualReceived === 0 || storedManualReceived == null);
    const again = await Customer.findById(customer._id).lean();
    assert.equal(again.manualPreviousBalance, 7);
  });

  it('orphan and invalid collection references are excluded from received', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(300);
    await Invoice.updateOne({ _id: invoice._id }, { $set: { 'totals.paid': 10, 'totals.balance': 290 } });
    const doomed = await seedSecondInvoice(customer._id, 50);
    await Collection.create({
      customerId: customer._id,
      amount: 22,
      discount: 2,
      paymentDate: new Date(),
      paymentMethod: 'cash',
      enteredBy: admin._id,
      invoiceId: doomed._id
    });
    await Invoice.deleteOne({ _id: doomed._id });
    await Collection.create({
      customerId: customer._id,
      amount: 8,
      discount: 0,
      paymentDate: new Date(),
      paymentMethod: 'upi',
      enteredBy: admin._id,
      invoiceId: new mongoose.Types.ObjectId()
    });

    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.received, 10);
    assert.equal(detail.receivedAmount, 10);
    assert.equal(detail.collections.filter((col) => col.countsAsUnlinkedReceipt).length, 0);
    const byClass = Object.fromEntries(
      detail.collections.map((col) => [String(col._id), col.invoiceLinkClassification])
    );
    assert.equal(Object.values(byClass).includes('orphan_invoice'), true);
  });

  it('cash invoice paid does not land on a customer', async () => {
    const { admin } = await seedRoleUsers();
    const cash = await seedCashInvoice(80);
    await postPayment(admin, cash._id, 80, 'cash');
    const { customer, invoice } = await seedCustomerWithInvoice(50);
    await postPayment(admin, invoice._id, 20, 'cash');

    const { detail } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(detail.receivedAmount, 20);
    assert.equal(detail.invoices.length, 1);
    assert.equal(String(detail.invoices[0]._id), String(invoice._id));
    const cashAfter = await Invoice.findById(cash._id).lean();
    assert.equal(cashAfter.totals.paid, 80);
    assert.equal(cashAfter.customerId, null);
  });

  it('rounds invoice paid plus unlinked receipts to paise', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(10);
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { 'totals.paid': 0.1, 'totals.balance': 9.9, 'totals.total': 10 } }
    );
    await Collection.create({
      customerId: customer._id,
      amount: 0.2,
      discount: 0,
      paymentDate: new Date(),
      paymentMethod: 'cash',
      enteredBy: admin._id,
      invoiceId: null
    });
    const { detail } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(detail.receivedAmount, 0.3);
  });

  it('legacy collection without invoiceId or discount', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(40);
    await Invoice.updateOne(
      { _id: invoice._id },
      { $set: { 'totals.paid': 7.5, 'totals.balance': 32.5, 'totals.total': 40 } }
    );
    await Collection.collection.insertOne({
      customerId: customer._id,
      amount: 12.5,
      paymentDate: new Date(),
      paymentMethod: 'cash',
      enteredBy: admin._id,
      notes: 'legacy',
      createdAt: new Date(),
      updatedAt: new Date()
    });
    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.received, 20);
    assert.equal(detail.receivedAmount, 20);
    assert.equal(detail.collections[0].countsAsUnlinkedReceipt, true);
  });

  it('manual received and balance override the formula and stay unchanged', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(600);
    await postPayment(admin, invoice._id, 100);
    await Customer.updateOne(
      { _id: customer._id },
      { $set: { manualReceivedAmount: 321, manualBalance: 9 } }
    );
    const before = await Customer.findById(customer._id).lean();
    const detail = await getDetail(admin, customer._id);
    const listRow = await getListRow(admin, customer._id);
    assert.equal(detail.receivedAmount, 321);
    assert.equal(detail.balance, 9);
    assert.equal(listRow.receivedAmount, 321);
    assert.equal(listRow.balance, 9);
    const formula = await formulaFromDb(customer._id);
    assert.equal(formula.received, 100);
    assert.notEqual(detail.receivedAmount, formula.received);
    assert.equal(detail.canonicalReceivedAmount, 100);
    assert.equal(detail.receivedAmountSource, 'manual_override');
    assert.equal(listRow.canonicalReceivedAmount, 100);
    assert.equal(listRow.receivedAmountSource, 'manual_override');
    const after = await Customer.findById(customer._id).lean();
    assert.equal(after.manualReceivedAmount, before.manualReceivedAmount);
    assert.equal(after.manualBalance, before.manualBalance);
    assert.equal(after.__v, before.__v);
  });

  it('list and detail agree on Asia/Kolkata previous vs today buckets', async () => {
    const { admin } = await seedRoleUsers();
    const { customer, invoice } = await seedCustomerWithInvoice(100, 0);
    const second = await seedSecondInvoice(customer._id, 50);
    const { start: todayStart } = startEndOfBusinessDay(new Date());
    const priorIssued = new Date(todayStart.getTime() - 1);
    const todayIssued = new Date(todayStart.getTime() + 60_000);

    await Invoice.updateOne(
      { _id: invoice._id },
      {
        $set: {
          issuedAt: priorIssued,
          'totals.balance': 25,
          'totals.total': 100,
          'totals.paid': 75,
          'totals.grandTotal': 100
        }
      }
    );
    await Invoice.updateOne(
      { _id: second._id },
      { $set: { issuedAt: todayIssued, 'totals.total': 50, 'totals.grandTotal': 50 } }
    );
    await clearManuals(customer._id);

    const { detail, formula } = await assertReadMatchesFormula(admin, customer._id);
    assert.equal(formula.previousBalance, 25);
    assert.equal(formula.todaysPurchase, 50);
    assert.equal(detail.previousBalance, 25);
    assert.equal(detail.todaysPurchase, 50);
    assert.equal(detail.total, 75);
  });

  it('keeps customers separate when one has a link into the other invoice', async () => {
    const { admin } = await seedRoleUsers();
    const first = await seedCustomerWithInvoice(100);
    const second = await seedCustomerWithInvoice(200);
    await Collection.create({
      customerId: first.customer._id,
      amount: 40,
      discount: 0,
      paymentDate: new Date(),
      paymentMethod: 'bank',
      enteredBy: admin._id,
      invoiceId: second.invoice._id
    });
    await applyCanonicalInvoiceTotals(second.invoice._id);
    await postCollection(
      admin,
      collectionBody(first.customer._id, null, { amount: 6, invoiceId: null })
    );
    await clearManuals(first.customer._id);

    const firstResult = await assertReadMatchesFormula(admin, first.customer._id);
    const secondResult = await assertReadMatchesFormula(admin, second.customer._id);
    assert.equal(firstResult.formula.received, 6);
    assert.equal(secondResult.detail.receivedAmount, 40);
    const secondInvoice = await Invoice.findById(second.invoice._id).lean();
    assert.equal(secondInvoice.totals.paid, 40);
  });
});
