import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileHistoricalReceipts } from './utils/historicalReceiptReconciliation.js';

const today = new Date('2026-12-05T10:00:00+05:30');

function invoice(partial) {
  return {
    _id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    customerId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
    issuedAt: new Date('2026-12-01T10:00:00+05:30'),
    billNumber: 'B1',
    __v: 1,
    items: [{ qty: 2, price: 100 }],
    totals: {
      subtotal: 200,
      total: 200,
      expense: 0,
      billAmount: 200,
      previousBalance: 0,
      grandTotal: 200,
      paid: 0,
      balance: 200,
      totalBalance: 200
    },
    ...partial
  };
}

describe('historical receipt reconciliation', () => {
  it('does not flag a linked collection that is already inside invoice paid', () => {
    const report = reconcileHistoricalReceipts({
      today,
      customers: [{ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'A', __v: 1 }],
      invoices: [invoice({ totals: { ...invoice().totals, paid: 40, balance: 160, totalBalance: 160 } })],
      payments: [{ _id: 'p1', invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa', amount: 25, paidAt: new Date('2026-12-02'), __v: 1 }],
      collections: [{
        _id: 'c1',
        customerId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        amount: 20,
        discount: 5,
        paymentDate: new Date('2026-12-03'),
        __v: 1
      }]
    });
    assert.equal(report.summary.byCode.stored_paid_mismatch, undefined);
    assert.equal(report.summary.byCode.stored_balance_mismatch, undefined);
    assert.equal(report.summary.bothChannelInvoices, 1);
    assert.equal(report.summary.customersManualReceivedDiffers, 0);
  });

  it('confirms stored paid and balance mismatches and floors a negative stored balance', () => {
    const report = reconcileHistoricalReceipts({
      today,
      customers: [{ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'A', __v: 1 }],
      invoices: [invoice({
        totals: {
          ...invoice().totals,
          paid: 10,
          balance: -5,
          totalBalance: -5
        }
      })],
      payments: [{ _id: 'p1', invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa', amount: 40, paidAt: new Date('2026-12-02'), __v: 1 }],
      collections: []
    });
    const codes = report.invoiceExceptions.map((row) => row.code);
    assert.ok(codes.includes('stored_paid_mismatch'));
    assert.ok(codes.includes('stored_balance_mismatch'));
    assert.ok(codes.includes('negative_balance'));
    const paid = report.invoiceExceptions.find((row) => row.code === 'stored_paid_mismatch');
    assert.equal(paid.classification, 'confirmed_discrepancy');
    assert.equal(paid.stored, 10);
    assert.equal(paid.computed, 40);
  });

  it('treats the same explicit reference as a suspected duplicate and leaves amount matches as candidates', () => {
    const report = reconcileHistoricalReceipts({
      today,
      customers: [{ _id: 'bbbbbbbbbbbbbbbbbbbbbbbb', name: 'A', __v: 1 }],
      invoices: [invoice({})],
      payments: [{
        _id: 'p1',
        invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        amount: 15,
        paidAt: new Date('2026-12-02T00:00:00Z'),
        receiptReference: 'rcpt-1',
        __v: 1
      }],
      collections: [{
        _id: 'c1',
        customerId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        invoiceId: null,
        amount: 15,
        discount: 0,
        paymentDate: new Date('2026-12-02T00:00:00Z'),
        receiptReference: 'RCPT-1',
        __v: 1
      }, {
        _id: 'c2',
        customerId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        invoiceId: null,
        amount: 15,
        discount: 0,
        paymentDate: new Date('2026-12-04T00:00:00Z'),
        receiptReference: 'other',
        __v: 1
      }]
    });
    const explicit = report.receiptCandidates.find((row) => row.code === 'explicit_reference');
    assert.equal(explicit.classification, 'suspected_duplicate');
    assert.equal(explicit.candidateOnly, false);
    assert.equal(explicit.sources.length, 2);
    const candidate = report.receiptCandidates.find((row) => row.code === 'amount_date_customer_candidate');
    assert.equal(candidate.candidateOnly, true);
    assert.equal(candidate.classification, 'suspected_duplicate');
  });

  it('reports orphans, cash-invoice references, legacy grand total, and missing versions', () => {
    const legacy = invoice({
      _id: 'cccccccccccccccccccccccc',
      customerId: null,
      __v: undefined,
      totals: { paid: 0, balance: 0, previousBalance: 0, total: 200 }
    });
    delete legacy.totals.grandTotal;
    delete legacy.__v;
    const report = reconcileHistoricalReceipts({
      today,
      customers: [],
      invoices: [legacy],
      payments: [{
        _id: 'p1',
        invoiceId: 'cccccccccccccccccccccccc',
        amount: 5,
        paidAt: new Date('2026-12-02'),
        receiptReference: 'CASH-1'
      }],
      collections: [{
        _id: 'c1',
        customerId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        invoiceId: 'dddddddddddddddddddddddd',
        amount: 8,
        discount: 0,
        paymentDate: new Date('2026-12-02')
      }]
    });
    const codes = [...report.invoiceExceptions, ...report.receiptCandidates].map((row) => row.code);
    assert.ok(codes.includes('missing_grand_total'));
    assert.ok(codes.includes('missing_version'));
    assert.ok(codes.includes('cash_invoice_receipt_reference'));
    assert.ok(codes.includes('orphan_collection_invoice'));
    assert.ok(codes.includes('orphan_collection_customer'));
    assert.equal(report.writesPerformed, 0);
  });

  it('flags manual received against the approved aggregation and an overpayment that matches the ledger', () => {
    const report = reconcileHistoricalReceipts({
      today,
      customers: [{
        _id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
        name: 'A',
        __v: 1,
        manualReceivedAmount: 999,
        manualPreviousBalance: 50
      }],
      invoices: [invoice({
        totals: { ...invoice().totals, paid: 250, balance: 0, totalBalance: 0 }
      })],
      payments: [{ _id: 'p1', invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa', amount: 250, paidAt: new Date('2026-12-02'), __v: 1 }],
      collections: []
    });
    assert.equal(report.customerExceptions.find((row) => row.code === 'manual_received_differs').computed, 250);
    assert.equal(report.summary.overpayments, 1);
    const over = report.invoiceExceptions.find((row) => row.code === 'overpayment');
    assert.equal(over.classification, 'requires_business_review');
  });
});
