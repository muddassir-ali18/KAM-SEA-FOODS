import Collection from '../models/Collection.js';
import {
  applyCanonicalInvoiceTotals,
  uniqueInvoiceIdsFromDeltas
} from './invoiceCanonicalFinancials.js';
import {
  assertCustomerInvoiceReceiptMutationAllowed,
  assertCustomerInvoiceReceiptMutationsAllowed
} from './invoiceReceiptMutationGuard.js';
import {
  applyCustomerManualsForCollectionAmountDiff,
  applyCustomerManualsForCollectionCreate,
  applyCustomerManualsForCollectionDelete
} from './collectionCustomerManuals.js';
import { collectionFinancialTestCheckpoint } from './collectionFinancialTestHook.js';
import { CollectionVersionConflictError } from './collectionVersionConflict.js';
import { claimReceiptIdentity, ReceiptReferenceConflictError } from './receiptIdentity.js';
import {
  claimInvoiceFinancialSerialization,
  claimInvoicesForReceiptCoordination
} from './invoiceReceiptCoordination.js';

async function conditionalCollectionUpdate(collectionId, expectedVersion, updates, session) {
  const filter = { _id: collectionId, __v: expectedVersion };
  const update = { $set: updates, $inc: { __v: 1 } };
  const options = { new: true };
  if (session) options.session = session;

  const updated = await Collection.findOneAndUpdate(filter, update, options);
  if (!updated) {
    throw new CollectionVersionConflictError();
  }
  return updated;
}

export async function postCollectionFinancialTransactional(collectionData, appliedAmount, linkedInvoiceId, session) {
  const persistData = { ...collectionData };
  if (linkedInvoiceId) {
    await claimInvoiceFinancialSerialization(linkedInvoiceId, session);
    await collectionFinancialTestCheckpoint('post_after_invoice_claim');
    await assertCustomerInvoiceReceiptMutationAllowed(linkedInvoiceId, session);
  }

  const collection = await Collection.create([persistData], { session });
  const doc = collection[0];
  await claimReceiptIdentity({
    receiptReference: persistData.receiptReference,
    sourceType: 'collection',
    sourceId: doc._id,
    invoiceId: linkedInvoiceId || collectionData.invoiceId,
    customerId: collectionData.customerId,
    session
  });
  await collectionFinancialTestCheckpoint('post_after_collection_create');

  await applyCustomerManualsForCollectionCreate(persistData.customerId, appliedAmount, session);
  await collectionFinancialTestCheckpoint('post_after_customer');

  if (linkedInvoiceId) {
    await collectionFinancialTestCheckpoint('post_before_invoice');
    await applyCanonicalInvoiceTotals(linkedInvoiceId, {
      session,
      receiptMutationAuthorized: true
    });
  }

  return doc;
}

export async function putCollectionFinancialTransactional({
  collectionId,
  expectedVersion,
  updates,
  amountDiff,
  invoiceDeltas,
  session
}) {
  const invoiceIds = uniqueInvoiceIdsFromDeltas(invoiceDeltas);
  await claimInvoicesForReceiptCoordination(invoiceIds, session);
  await assertCustomerInvoiceReceiptMutationsAllowed(invoiceIds, session);

  const collectionDoc = await conditionalCollectionUpdate(
    collectionId,
    expectedVersion,
    updates,
    session
  );
  await collectionFinancialTestCheckpoint('put_after_collection_cas');

  if (amountDiff !== 0) {
    await applyCustomerManualsForCollectionAmountDiff(collectionDoc.customerId, amountDiff, session);
  }
  await collectionFinancialTestCheckpoint('put_after_customer');

  for (let i = 0; i < invoiceIds.length; i++) {
    const invoiceId = invoiceIds[i];
    await collectionFinancialTestCheckpoint('put_before_invoice');
    await applyCanonicalInvoiceTotals(invoiceId, {
      session,
      receiptMutationAuthorized: true
    });
    await collectionFinancialTestCheckpoint(`put_after_invoice_delta_${i}`);
  }

  return collectionDoc;
}

export async function deleteCollectionFinancialTransactional(collectionDoc, applied, linkedInvoiceId, session) {
  if (linkedInvoiceId) {
    await claimInvoiceFinancialSerialization(linkedInvoiceId, session);
    await assertCustomerInvoiceReceiptMutationAllowed(linkedInvoiceId, session);
  }

  await applyCustomerManualsForCollectionDelete(collectionDoc.customerId, applied, session);
  await collectionFinancialTestCheckpoint('delete_after_customer');

  await Collection.deleteOne({ _id: collectionDoc._id }, { session });

  if (linkedInvoiceId) {
    await collectionFinancialTestCheckpoint('delete_before_invoice');
    await applyCanonicalInvoiceTotals(linkedInvoiceId, {
      session,
      receiptMutationAuthorized: true
    });
  }
}

export async function postCollectionFinancialSequential(
  collectionData,
  appliedAmount,
  linkedInvoiceId
) {
  const persistData = { ...collectionData };
  if (linkedInvoiceId) {
    await assertCustomerInvoiceReceiptMutationAllowed(linkedInvoiceId, null);
  }

  const doc = await Collection.create(persistData);
  try {
    await claimReceiptIdentity({
      receiptReference: persistData.receiptReference,
      sourceType: 'collection',
      sourceId: doc._id,
      invoiceId: linkedInvoiceId || collectionData.invoiceId,
      customerId: collectionData.customerId
    });
  } catch (err) {
    if (err instanceof ReceiptReferenceConflictError) {
      await Collection.deleteOne({ _id: doc._id });
    }
    throw err;
  }
  await applyCustomerManualsForCollectionCreate(collectionData.customerId, appliedAmount);
  if (linkedInvoiceId) {
    await applyCanonicalInvoiceTotals(linkedInvoiceId, { receiptMutationAuthorized: true });
  }
  return doc;
}

export async function putCollectionFinancialSequential({
  collectionId,
  expectedVersion,
  updates,
  amountDiff,
  invoiceDeltas
}) {
  const invoiceIds = uniqueInvoiceIdsFromDeltas(invoiceDeltas);
  await assertCustomerInvoiceReceiptMutationsAllowed(invoiceIds, null);

  const collectionDoc = await conditionalCollectionUpdate(collectionId, expectedVersion, updates, null);
  await collectionFinancialTestCheckpoint('put_after_collection_cas');

  if (amountDiff !== 0) {
    await applyCustomerManualsForCollectionAmountDiff(collectionDoc.customerId, amountDiff);
  }

  if (invoiceDeltas.length > 0) {
    for (const invoiceId of invoiceIds) {
      await applyCanonicalInvoiceTotals(invoiceId, { receiptMutationAuthorized: true });
    }
  }

  return collectionDoc;
}

export async function deleteCollectionFinancialSequential(collectionDoc, applied, linkedInvoiceId) {
  if (linkedInvoiceId) {
    await assertCustomerInvoiceReceiptMutationAllowed(linkedInvoiceId, null);
  }

  await applyCustomerManualsForCollectionDelete(collectionDoc.customerId, applied);
  await Collection.deleteOne({ _id: collectionDoc._id });
  if (linkedInvoiceId) {
    await applyCanonicalInvoiceTotals(linkedInvoiceId, { receiptMutationAuthorized: true });
  }
}