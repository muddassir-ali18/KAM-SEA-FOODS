import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFullStatementRows,
  buildFullStatementText,
  countsAsUnlinkedReceipt,
  manualDisplayOverrideFootnote,
  statementCreditTotal,
  statementHeaderReceivedAmount
} from './customerStatement.js';

const customer = {
  name: 'Harbour',
  contacts: { phone: '999', email: 'a@b.c' },
  previousBalance: 0,
  todaysPurchase: 100,
  total: 100,
  receivedAmount: 90,
  balance: 10
};

describe('customer statement credits', () => {
  it('counts invoice paid once and only unlinked collections', () => {
    const invoices = [
      { _id: 'inv1', issuedAt: '2026-03-01', totals: { total: 100, paid: 80, balance: 20 } }
    ];
    const collections = [
      {
        invoiceId: 'inv1',
        amount: 50,
        discount: 0,
        paymentDate: '2026-03-02',
        countsAsUnlinkedReceipt: false
      },
      {
        amount: 15,
        discount: 5,
        paymentDate: '2026-03-03',
        paymentMethod: 'upi',
        countsAsUnlinkedReceipt: true
      }
    ];

    assert.equal(statementCreditTotal(invoices, collections), 90);
    const rows = buildFullStatementRows(customer, invoices, collections);
    const lines = rows.filter((row) => row.Type);
    assert.equal(lines.filter((row) => row.Type === 'Collection').length, 1);
    const credits = lines.reduce((sum, row) => sum + row.Credit, 0);
    assert.equal(credits, statementCreditTotal(invoices, collections));
    assert.equal(rows[0].Received, statementCreditTotal(invoices, collections));
    assert.equal(rows[0].Balance, customer.balance);
    assert.equal(rows[0].Footnote, undefined);
  });

  it('C4-Y regression: statement header uses canonical received with override footnote', () => {
    const invoices = [
      { _id: 'invPay', issuedAt: '2026-03-01', totals: { total: 100, paid: 80, balance: 20 } }
    ];
    const collections = [
      { amount: 30, discount: 0, paymentDate: '2026-03-02', countsAsUnlinkedReceipt: true },
      { amount: 15, discount: 0, paymentDate: '2026-03-03', countsAsUnlinkedReceipt: true }
    ];
    const smokeCustomer = {
      ...customer,
      receivedAmount: 45,
      canonicalReceivedAmount: 125,
      receivedAmountSource: 'manual_override',
      balance: 10
    };
    assert.equal(statementHeaderReceivedAmount(smokeCustomer, invoices, collections), 125);
    const footnote = manualDisplayOverrideFootnote(smokeCustomer, invoices, collections);
    assert.match(footnote, /manual display/i);
    const rows = buildFullStatementRows(smokeCustomer, invoices, collections);
    assert.equal(rows[0].Received, 125);
    assert.ok(rows[0].Footnote);
    const text = buildFullStatementText(smokeCustomer, invoices, collections);
    assert.match(text, /Received:.*125/);
    assert.match(text, /manual display/i);
    const lines = rows.filter((row) => row.Type);
    const credits = lines.reduce((sum, row) => sum + row.Credit, 0);
    assert.equal(credits, 125);
  });

  it('does not show footnote when canonical matches legacy display', () => {
    const invoices = [];
    const collections = [];
    const aligned = {
      ...customer,
      receivedAmount: 90,
      canonicalReceivedAmount: 90,
      receivedAmountSource: 'canonical'
    };
    assert.equal(manualDisplayOverrideFootnote(aligned, invoices, collections), '');
    const rows = buildFullStatementRows(aligned, invoices, collections);
    assert.equal(rows[0].Footnote, undefined);
  });

  it('excludes dangling and invalid refs from statement credits', () => {
    const invoices = [
      { _id: 'inv1', issuedAt: '2026-03-01', totals: { total: 40, paid: 0, balance: 40 } }
    ];
    const collections = [
      {
        invoiceId: 'deleted-invoice',
        amount: 12,
        discount: 2,
        paymentDate: '2026-03-04',
        invoiceLinkClassification: 'invalid_reference'
      },
      {
        invoiceId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        amount: 5,
        discount: 0,
        paymentDate: '2026-03-05',
        invoiceLinkClassification: 'orphan_invoice'
      }
    ];
    assert.equal(countsAsUnlinkedReceipt(collections[0], invoices), false);
    assert.equal(statementCreditTotal(invoices, collections), 0);
  });

  it('honours the financials flag over a missing invoice row', () => {
    const collections = [{ invoiceId: 'somewhere', amount: 20, countsAsUnlinkedReceipt: false }];
    assert.equal(countsAsUnlinkedReceipt(collections[0], []), false);
    assert.equal(statementCreditTotal([], collections), 0);
  });
});
