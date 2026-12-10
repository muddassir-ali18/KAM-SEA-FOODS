/**
 * Read-only cross-channel receipt diagnostic.
 * Similarity hits are candidates, not confirmed duplicates.
 * This module never updates or deletes documents.
 */

function dayKey(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function explicitReference(value) {
  if (value == null) return null;
  const trimmed = String(value).trim().replace(/\s+/g, ' ');
  if (!trimmed) return null;
  return trimmed.toUpperCase();
}

function appliedCollectionAmount(doc) {
  return Math.max((Number(doc.amount) || 0) - (Number(doc.discount) || 0), 0);
}

export async function inspectCrossChannelReceipts(db) {
  const paymentsCol = db.collection('payments');
  const collectionsCol = db.collection('collections');
  const identitiesCol = db.collection('receiptidentities');

  const [payments, collections, identityConflicts] = await Promise.all([
    paymentsCol
      .find(
        {},
        { projection: { invoiceId: 1, amount: 1, paidAt: 1, receiptReference: 1, createdAt: 1 } }
      )
      .toArray(),
    collectionsCol
      .find(
        {},
        {
          projection: {
            invoiceId: 1,
            customerId: 1,
            amount: 1,
            discount: 1,
            paymentDate: 1,
            receiptReference: 1,
            createdAt: 1
          }
        }
      )
      .toArray(),
    identitiesCol
      .aggregate([
        { $group: { _id: '$reference', count: { $sum: 1 }, sourceTypes: { $addToSet: '$sourceType' } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 50 }
      ])
      .toArray()
  ]);

  const paymentsByInvoice = new Map();
  for (const payment of payments) {
    if (!payment.invoiceId) continue;
    const key = String(payment.invoiceId);
    if (!paymentsByInvoice.has(key)) paymentsByInvoice.set(key, []);
    paymentsByInvoice.get(key).push(payment);
  }

  const invoicesWithBoth = [];
  const amountDateCandidates = [];

  for (const collection of collections) {
    if (!collection.invoiceId) continue;
    const key = String(collection.invoiceId);
    const invoicePayments = paymentsByInvoice.get(key);
    if (!invoicePayments?.length) continue;

    let row = invoicesWithBoth.find((entry) => entry.invoiceId === key);
    if (!row) {
      row = {
        invoiceId: key,
        paymentCount: invoicePayments.length,
        collectionCount: 0
      };
      invoicesWithBoth.push(row);
    }
    row.collectionCount += 1;

    const applied = appliedCollectionAmount(collection);
    const collectionDay = dayKey(collection.paymentDate);
    for (const payment of invoicePayments) {
      if ((Number(payment.amount) || 0) !== applied) continue;
      if (dayKey(payment.paidAt) !== collectionDay) continue;
      if (amountDateCandidates.length < 50) {
        amountDateCandidates.push({
          invoiceId: key,
          customerId: collection.customerId ? String(collection.customerId) : null,
          amount: applied,
          day: collectionDay,
          paymentId: String(payment._id),
          collectionId: String(collection._id),
          note: 'Same invoice, amount, and calendar day. Not treated as a duplicate without an explicit receipt reference.'
        });
      }
    }
  }

  const byReference = new Map();
  function addRef(reference, sourceType, id) {
    if (!reference) return;
    if (!byReference.has(reference)) byReference.set(reference, []);
    byReference.get(reference).push({ sourceType, id: String(id) });
  }
  for (const payment of payments) addRef(explicitReference(payment.receiptReference), 'payment', payment._id);
  for (const collection of collections) {
    addRef(explicitReference(collection.receiptReference), 'collection', collection._id);
  }

  const identicalExplicitReferences = [];
  for (const [reference, sources] of byReference) {
    if (sources.length < 2) continue;
    identicalExplicitReferences.push({ reference, sources });
    if (identicalExplicitReferences.length >= 50) break;
  }

  return {
    readOnly: true,
    invoicesWithPaymentAndCollection: invoicesWithBoth,
    amountDateCandidates,
    identicalExplicitReferences,
    receiptIdentityConflicts: identityConflicts.map((row) => ({
      reference: row._id,
      count: row.count,
      sourceTypes: row.sourceTypes
    }))
  };
}
