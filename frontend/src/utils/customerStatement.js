import { collectionAppliedAmount } from './collectionAmount.js';

const currency = (amount = 0) =>
  Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(amount) || 0);

const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '-');

function collectionInvoiceKey(col) {
  const raw = col?.invoiceId;
  if (raw == null || raw === '') return null;
  const id = typeof raw === 'object' && raw._id != null ? raw._id : raw;
  const s = String(id).trim();
  if (!s || s === 'null' || s === 'undefined') return null;
  return s;
}

function isStrictObjectId(value) {
  return /^[a-fA-F0-9]{24}$/.test(String(value));
}

/** Mirrors backend classifyCollectionInvoiceLink for statement fallbacks. */
export function classifyCollectionInvoiceLink(col, invoices = []) {
  if (col?.invoiceLinkClassification) return col.invoiceLinkClassification;
  const key = collectionInvoiceKey(col);
  if (!key) return 'unlinked';
  if (!isStrictObjectId(key)) return 'invalid_reference';
  if ((invoices || []).some((inv) => inv?._id != null && String(inv._id) === key)) return 'linked';
  return 'orphan_invoice';
}

/**
 * Only collections with no invoice link count toward customer received (B2.1).
 * API sets `countsAsUnlinkedReceipt` and `invoiceLinkClassification` on financials GET.
 */
export function countsAsUnlinkedReceipt(col, invoices = []) {
  if (typeof col?.countsAsUnlinkedReceipt === 'boolean') return col.countsAsUnlinkedReceipt;
  return classifyCollectionInvoiceLink(col, invoices) === 'unlinked';
}

export function statementCreditTotal(invoices = [], collections = []) {
  const invoicePaid = (invoices || []).reduce((sum, inv) => sum + (Number(inv?.totals?.paid) || 0), 0);
  const unlinked = (collections || []).reduce((sum, col) => {
    if (!countsAsUnlinkedReceipt(col, invoices)) return sum;
    return sum + collectionAppliedAmount(col);
  }, 0);
  return Math.round((invoicePaid + unlinked + Number.EPSILON) * 100) / 100;
}

function roundMoney(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

/** Printed statement header received — canonical B2 (API field when present). */
export function statementHeaderReceivedAmount(customer, invoices = [], collections = []) {
  const fromApi = customer?.canonicalReceivedAmount;
  if (fromApi !== null && fromApi !== undefined && !Number.isNaN(Number(fromApi))) {
    return roundMoney(fromApi);
  }
  return statementCreditTotal(invoices, collections);
}

/** Footnote when legacy display received differs from canonical statement total. */
export function manualDisplayOverrideFootnote(customer, invoices = [], collections = []) {
  const canonical = statementHeaderReceivedAmount(customer, invoices, collections);
  const legacy = roundMoney(customer?.receivedAmount);
  if (Math.abs(canonical - legacy) < 0.005) return '';
  return `Note: On-screen records may show ${currency(legacy)} received (manual display). This statement received total (${currency(canonical)}) follows invoice payments and unlinked collections.`;
}

function mergedTransactions(invoices = [], collections = []) {
  const rows = [];
  for (const inv of invoices) {
    rows.push({
      date: inv.issuedAt,
      type: 'Invoice',
      reference: inv._id ? `#${String(inv._id).slice(-8)}` : '-',
      debit: inv.totals?.total ?? 0,
      credit: inv.totals?.paid ?? 0,
      balanceHint: inv.totals?.balance ?? 0
    });
  }
  for (const col of collections) {
    if (!countsAsUnlinkedReceipt(col, invoices)) continue;
    const applied = collectionAppliedAmount(col);
    rows.push({
      date: col.paymentDate || col.createdAt,
      type: 'Collection',
      reference: col.paymentMethod || 'payment',
      debit: 0,
      credit: applied,
      balanceHint: 0,
      notes: col.notes || ''
    });
  }
  rows.sort((a, b) => new Date(b.date) - new Date(a.date));
  return rows;
}

function customerProfileBlock(customer, invoices = [], collections = []) {
  const lines = [
    `Customer: ${customer?.name || '-'}`,
    `Phone: ${customer?.contacts?.phone || '-'}`,
    `Email: ${customer?.contacts?.email || '-'}`,
    `Address: ${customer?.billingAddress || '-'}`,
    '',
    `Previous Balance: ${currency(customer?.previousBalance)}`,
    `Today's Purchase: ${currency(customer?.todaysPurchase)}`,
    `Total: ${currency(customer?.total)}`,
    `Received: ${currency(statementHeaderReceivedAmount(customer, invoices, collections))}`,
    `Balance: ${currency(customer?.balance)}`
  ];
  const footnote = manualDisplayOverrideFootnote(customer, invoices, collections);
  if (footnote) {
    lines.push('', footnote);
  }
  return lines.join('\n');
}

export function buildMiniStatementText(customer, invoices = [], collections = []) {
  const tx = mergedTransactions(invoices, collections).slice(0, 10);
  const lines = [
    'KAM — Mini Statement',
    customerProfileBlock(customer, invoices, collections),
    '',
    'Recent transactions (last 10):'
  ];
  for (const t of tx) {
    lines.push(
      `${formatDate(t.date)} | ${t.type} | ${t.reference} | Dr ${currency(t.debit)} | Cr ${currency(t.credit)}`
    );
  }
  lines.push('', `As of ${formatDate(new Date())}`);
  return lines.join('\n');
}

export function buildFullStatementText(customer, invoices = [], collections = []) {
  const tx = mergedTransactions(invoices, collections);
  const lines = [
    'KAM — Account Statement',
    customerProfileBlock(customer, invoices, collections),
    '',
    'All transactions:'
  ];
  for (const t of tx) {
    const extra = t.notes ? ` (${t.notes})` : '';
    lines.push(
      `${formatDate(t.date)} | ${t.type} | ${t.reference} | Dr ${currency(t.debit)} | Cr ${currency(t.credit)}${extra}`
    );
  }
  lines.push('', `Closing balance: ${currency(customer?.balance)}`, `Generated: ${formatDate(new Date())}`);
  return lines.join('\n');
}

export function buildFullStatementRows(customer, invoices = [], collections = []) {
  const tx = mergedTransactions(invoices, collections);
  const footnote = manualDisplayOverrideFootnote(customer, invoices, collections);
  const header = [
    {
      Section: 'Customer',
      Name: customer?.name,
      Phone: customer?.contacts?.phone,
      Email: customer?.contacts?.email,
      'Previous Balance': customer?.previousBalance,
      'Today Purchase': customer?.todaysPurchase,
      Total: customer?.total,
      Received: statementHeaderReceivedAmount(customer, invoices, collections),
      Balance: customer?.balance,
      ...(footnote ? { Footnote: footnote } : {})
    }
  ];
  const body = tx.map((t) => ({
    Date: formatDate(t.date),
    Type: t.type,
    Reference: t.reference,
    Debit: t.debit,
    Credit: t.credit,
    Notes: t.notes || ''
  }));
  return [...header, ...body];
}

export function buildMiniStatementRows(customer, invoices = [], collections = []) {
  const tx = mergedTransactions(invoices, collections).slice(0, 10);
  const footnote = manualDisplayOverrideFootnote(customer, invoices, collections);
  const summary = {
    Section: 'Summary',
    Name: customer?.name,
    Balance: customer?.balance,
    Total: customer?.total,
    Received: statementHeaderReceivedAmount(customer, invoices, collections),
    ...(footnote ? { Footnote: footnote } : {})
  };
  const body = tx.map((t) => ({
    Date: formatDate(t.date),
    Type: t.type,
    Reference: t.reference,
    Debit: t.debit,
    Credit: t.credit
  }));
  return [summary, ...body];
}