import { collectionAppliedAmount } from './collectionAmount.js';

const currency = (amount = 0) =>
  Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(amount) || 0);

const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-IN') : '-');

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

function customerProfileBlock(customer) {
  return [
    `Customer: ${customer?.name || '-'}`,
    `Phone: ${customer?.contacts?.phone || '-'}`,
    `Email: ${customer?.contacts?.email || '-'}`,
    `Address: ${customer?.billingAddress || '-'}`,
    '',
    `Previous Balance: ${currency(customer?.previousBalance)}`,
    `Today's Purchase: ${currency(customer?.todaysPurchase)}`,
    `Total: ${currency(customer?.total)}`,
    `Received: ${currency(customer?.receivedAmount)}`,
    `Balance: ${currency(customer?.balance)}`
  ].join('\n');
}

export function buildMiniStatementText(customer, invoices = [], collections = []) {
  const tx = mergedTransactions(invoices, collections).slice(0, 10);
  const lines = [
    'KAM — Mini Statement',
    customerProfileBlock(customer),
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
  const lines = ['KAM — Account Statement', customerProfileBlock(customer), '', 'All transactions:'];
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
  const header = [
    {
      Section: 'Customer',
      Name: customer?.name,
      Phone: customer?.contacts?.phone,
      Email: customer?.contacts?.email,
      'Previous Balance': customer?.previousBalance,
      'Today Purchase': customer?.todaysPurchase,
      Total: customer?.total,
      Received: customer?.receivedAmount,
      Balance: customer?.balance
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
  const summary = {
    Section: 'Summary',
    Name: customer?.name,
    Balance: customer?.balance,
    Total: customer?.total,
    Received: customer?.receivedAmount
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