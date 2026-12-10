import { normalizeReceiptReference, ReceiptReferenceInvalidError } from './receiptIdentity.js';

const VALID_SOURCE_TYPES = new Set(['payment', 'collection']);
const SAMPLE_LIMIT = 25;

export function classifyMongoUri(mongoUri) {
  if (!mongoUri || typeof mongoUri !== 'string') {
    return { databaseName: null, host: null, hostClassification: 'missing' };
  }

  let parsed;
  try {
    parsed = new URL(mongoUri.replace(/^mongodb(\+srv)?:\/\//, 'https://'));
  } catch {
    return { databaseName: null, host: 'unparseable', hostClassification: 'unknown' };
  }

  const pathDb = parsed.pathname?.replace(/^\//, '').split('/')[0] || null;
  const host = parsed.hostname || 'unknown';
  const isSrv = mongoUri.startsWith('mongodb+srv://');

  let hostClassification = 'remote';
  if (host === 'localhost' || host === '127.0.0.1') {
    hostClassification = 'localhost';
  } else if (host.includes('mongod') && host.endsWith('.internal')) {
    hostClassification = 'internal';
  } else if (isSrv || host.includes('mongodb.net')) {
    hostClassification = 'atlas';
  }

  return { databaseName: pathDb || null, host, hostClassification, isSrv };
}

function safeNormalizeStored(value) {
  if (value == null) return { normalized: null, invalid: false, invalidReason: null };
  try {
    const normalized = normalizeReceiptReference(value);
    return { normalized, invalid: false, invalidReason: null };
  } catch (err) {
    if (err instanceof ReceiptReferenceInvalidError) {
      return { normalized: null, invalid: true, invalidReason: err.message };
    }
    throw err;
  }
}

function hasExplicitReference(value) {
  const { normalized, invalid } = safeNormalizeStored(value);
  if (invalid) return true;
  return normalized != null;
}

function limitSamples(items, limit = SAMPLE_LIMIT) {
  return {
    count: items.length,
    sample: items.slice(0, limit),
    truncated: items.length > limit
  };
}

function duplicateNormalizedGroups(docs, getRef) {
  const buckets = new Map();
  for (const doc of docs) {
    const { normalized, invalid } = safeNormalizeStored(getRef(doc));
    if (!normalized || invalid) continue;
    if (!buckets.has(normalized)) buckets.set(normalized, []);
    buckets.get(normalized).push(String(doc._id));
  }
  const duplicates = [];
  for (const [reference, ids] of buckets) {
    if (ids.length > 1) duplicates.push({ reference, ids, count: ids.length });
  }
  duplicates.sort((a, b) => b.count - a.count);
  return duplicates;
}

function rowsNotNormalized(docs, getRef) {
  const rows = [];
  for (const doc of docs) {
    const raw = getRef(doc);
    if (raw == null || (typeof raw === 'string' && raw.trim() === '')) continue;
    const { normalized, invalid } = safeNormalizeStored(raw);
    if (invalid) {
      rows.push({ id: String(doc._id), stored: String(raw), issue: 'invalid_reference' });
      continue;
    }
    if (normalized && raw !== normalized) {
      rows.push({ id: String(doc._id), stored: raw, normalized, issue: 'stored_not_canonical' });
    }
  }
  return rows;
}

/**
 * Read-only ReceiptIdentity index preflight against an open MongoDB Db handle.
 */
export async function runReceiptIdentityIndexPreflight(db) {
  const paymentsCol = db.collection('payments');
  const collectionsCol = db.collection('collections');
  const identitiesCol = db.collection('receiptidentities');

  const [identities, payments, collections] = await Promise.all([
    identitiesCol.find({}).project({ reference: 1, sourceType: 1, sourceId: 1 }).toArray(),
    paymentsCol.find({}).project({ receiptReference: 1 }).toArray(),
    collectionsCol.find({}).project({ receiptReference: 1 }).toArray()
  ]);

  const receiptIdentityTotal = identities.length;
  const paymentsTotal = payments.length;
  const collectionsTotal = collections.length;

  const registryDuplicateReferences = [];
  const registryByReference = new Map();
  for (const row of identities) {
    const ref = row.reference;
    if (!registryByReference.has(ref)) registryByReference.set(ref, []);
    registryByReference.get(ref).push(row);
  }
  for (const [reference, rows] of registryByReference) {
    if (rows.length > 1) {
      registryDuplicateReferences.push({
        reference,
        count: rows.length,
        sourceTypes: rows.map((r) => r.sourceType),
        sourceIds: rows.map((r) => String(r.sourceId))
      });
    }
  }

  const registryInvalidReferences = [];
  for (const row of identities) {
    const ref = row.reference;
    if (ref == null || (typeof ref === 'string' && ref.trim() === '')) {
      registryInvalidReferences.push({
        id: String(row._id),
        issue: 'empty_reference',
        reference: ref ?? null
      });
      continue;
    }
    const { normalized, invalid, invalidReason } = safeNormalizeStored(ref);
    if (invalid) {
      registryInvalidReferences.push({
        id: String(row._id),
        issue: 'invalid_reference',
        reference: ref,
        reason: invalidReason
      });
      continue;
    }
    if (normalized !== ref) {
      registryInvalidReferences.push({
        id: String(row._id),
        issue: 'reference_not_normalized',
        reference: ref,
        expected: normalized
      });
    }
  }

  const registryInvalidSourceTypes = identities
    .filter((row) => !VALID_SOURCE_TYPES.has(row.sourceType))
    .map((row) => ({
      id: String(row._id),
      sourceType: row.sourceType ?? null,
      reference: row.reference ?? null,
      sourceId: String(row.sourceId)
    }));

  const registryDuplicateSourceIds = [];
  const bySourceId = new Map();
  for (const row of identities) {
    const key = String(row.sourceId);
    if (!bySourceId.has(key)) bySourceId.set(key, []);
    bySourceId.get(key).push(row);
  }
  for (const [sourceId, rows] of bySourceId) {
    if (rows.length > 1) {
      registryDuplicateSourceIds.push({
        sourceId,
        count: rows.length,
        references: rows.map((r) => r.reference),
        sourceTypes: rows.map((r) => r.sourceType)
      });
    }
  }

  const paymentsWithReference = payments.filter((p) => hasExplicitReference(p.receiptReference));
  const paymentsWithoutReference = paymentsTotal - paymentsWithReference.length;
  const paymentsDuplicateReferences = duplicateNormalizedGroups(payments, (p) => p.receiptReference);
  const paymentsNotNormalized = rowsNotNormalized(payments, (p) => p.receiptReference);

  const collectionsWithReference = collections.filter((c) => hasExplicitReference(c.receiptReference));
  const collectionsWithoutReference = collectionsTotal - collectionsWithReference.length;
  const collectionsDuplicateReferences = duplicateNormalizedGroups(collections, (c) => c.receiptReference);
  const collectionsNotNormalized = rowsNotNormalized(collections, (c) => c.receiptReference);

  const paymentRefs = new Map();
  for (const p of payments) {
    const { normalized } = safeNormalizeStored(p.receiptReference);
    if (!normalized) continue;
    if (!paymentRefs.has(normalized)) paymentRefs.set(normalized, []);
    paymentRefs.get(normalized).push({ id: String(p._id), stored: p.receiptReference });
  }

  const collectionRefs = new Map();
  for (const c of collections) {
    const { normalized } = safeNormalizeStored(c.receiptReference);
    if (!normalized) continue;
    if (!collectionRefs.has(normalized)) collectionRefs.set(normalized, []);
    collectionRefs.get(normalized).push({ id: String(c._id), stored: c.receiptReference });
  }

  const crossChannelExplicitReferences = [];
  for (const [reference, paymentHits] of paymentRefs) {
    const collectionHits = collectionRefs.get(reference);
    if (!collectionHits?.length) continue;
    crossChannelExplicitReferences.push({
      reference,
      paymentIds: paymentHits.map((h) => h.id),
      collectionIds: collectionHits.map((h) => h.id),
      note:
        'Historical matching explicit reference on both channels. Not a unique-index blocker unless duplicate registry keys exist.'
    });
  }

  const crossChannelInconsistentNormalization = [];
  for (const entry of crossChannelExplicitReferences) {
    const paymentStored = new Set(
      (paymentRefs.get(entry.reference) || []).map((h) => String(h.stored))
    );
    const collectionStored = new Set(
      (collectionRefs.get(entry.reference) || []).map((h) => String(h.stored))
    );
    const allStored = [...paymentStored, ...collectionStored];
    const canonical = entry.reference;
    const inconsistent = allStored.some((s) => safeNormalizeStored(s).normalized !== canonical);
    if (inconsistent || paymentStored.size > 1 || collectionStored.size > 1) {
      crossChannelInconsistentNormalization.push({
        reference: entry.reference,
        paymentStored: [...paymentStored],
        collectionStored: [...collectionStored],
        canonical
      });
    }
  }

  const paymentById = new Map(payments.map((p) => [String(p._id), p]));
  const collectionById = new Map(collections.map((c) => [String(c._id), c]));

  const registryMissingPaymentSource = [];
  const registryMissingCollectionSource = [];
  const registrySourceInconsistentWithRecord = [];
  const registryConflictingSourceTypes = [...registryDuplicateReferences];

  const registryHistoricalConflicts = [];

  for (const row of identities) {
    const sourceId = String(row.sourceId);
    const reference = row.reference;

    if (row.sourceType === 'payment') {
      const payment = paymentById.get(sourceId);
      if (!payment) {
        registryMissingPaymentSource.push({
          registryId: String(row._id),
          reference,
          sourceId
        });
        continue;
      }
      const { normalized } = safeNormalizeStored(payment.receiptReference);
      if (normalized !== reference) {
        registrySourceInconsistentWithRecord.push({
          registryId: String(row._id),
          sourceType: 'payment',
          sourceId,
          registryReference: reference,
          recordReference: payment.receiptReference ?? null,
          recordNormalized: normalized
        });
      }
      const collHits = collectionRefs.get(reference);
      if (collHits?.length) {
        registryHistoricalConflicts.push({
          reference,
          issue: 'registry_payment_but_collection_also_has_reference',
          registryId: String(row._id),
          collectionIds: collHits.map((h) => h.id)
        });
      }
    } else if (row.sourceType === 'collection') {
      const collection = collectionById.get(sourceId);
      if (!collection) {
        registryMissingCollectionSource.push({
          registryId: String(row._id),
          reference,
          sourceId
        });
        continue;
      }
      const { normalized } = safeNormalizeStored(collection.receiptReference);
      if (normalized !== reference) {
        registrySourceInconsistentWithRecord.push({
          registryId: String(row._id),
          sourceType: 'collection',
          sourceId,
          registryReference: reference,
          recordReference: collection.receiptReference ?? null,
          recordNormalized: normalized
        });
      }
      const payHits = paymentRefs.get(reference);
      if (payHits?.length) {
        registryHistoricalConflicts.push({
          reference,
          issue: 'registry_collection_but_payment_also_has_reference',
          registryId: String(row._id),
          paymentIds: payHits.map((h) => h.id)
        });
      }
    }
  }

  const integrityIssueCount =
    registryInvalidReferences.length +
    registryInvalidSourceTypes.length +
    registryMissingPaymentSource.length +
    registryMissingCollectionSource.length +
    registrySourceInconsistentWithRecord.length +
    registryHistoricalConflicts.length +
    registryDuplicateSourceIds.length;

  let indexReadiness;
  if (registryDuplicateReferences.length > 0) {
    indexReadiness = 'UNSAFE_FOR_INDEX';
  } else if (integrityIssueCount > 0) {
    indexReadiness = 'REVIEW_REQUIRED';
  } else {
    indexReadiness = 'SAFE_FOR_INDEX';
  }

  return {
    readOnly: true,
    performedWrites: false,
    generatedAt: new Date().toISOString(),
    indexReadiness,
    indexReadinessSummary: {
      SAFE_FOR_INDEX: 'No duplicate reference keys in ReceiptIdentity and no registry integrity conflicts.',
      UNSAFE_FOR_INDEX: 'Duplicate reference keys exist in ReceiptIdentity; do not create unique index until resolved.',
      REVIEW_REQUIRED:
        'No duplicate registry reference keys, but invalid or inconsistent registry rows require review before index creation.'
    }[indexReadiness],
    receiptIdentity: {
      totalCount: receiptIdentityTotal,
      duplicateReferenceGroups: limitSamples(registryDuplicateReferences),
      emptyOrInvalidReferences: limitSamples(registryInvalidReferences),
      invalidSourceTypes: limitSamples(registryInvalidSourceTypes),
      duplicateSourceIds: limitSamples(registryDuplicateSourceIds)
    },
    payments: {
      totalCount: paymentsTotal,
      withReceiptReference: paymentsWithReference.length,
      withoutReceiptReference: paymentsWithoutReference,
      referencesNotNormalized: limitSamples(paymentsNotNormalized),
      duplicateNormalizedReferenceGroups: limitSamples(paymentsDuplicateReferences)
    },
    collections: {
      totalCount: collectionsTotal,
      withReceiptReference: collectionsWithReference.length,
      withoutReceiptReference: collectionsWithoutReference,
      referencesNotNormalized: limitSamples(collectionsNotNormalized),
      duplicateNormalizedReferenceGroups: limitSamples(collectionsDuplicateReferences)
    },
    crossChannel: {
      explicitReferencesInBothChannels: limitSamples(crossChannelExplicitReferences),
      inconsistentStoredNormalization: limitSamples(crossChannelInconsistentNormalization),
      registryClaimsConflictingWithHistorical: limitSamples(registryHistoricalConflicts)
    },
    registryIntegrity: {
      missingPaymentSource: limitSamples(registryMissingPaymentSource),
      missingCollectionSource: limitSamples(registryMissingCollectionSource),
      sourceInconsistentWithRecord: limitSamples(registrySourceInconsistentWithRecord),
      conflictingSourceTypesForReference: limitSamples(registryConflictingSourceTypes)
    },
    historicalNotes: {
      crossChannelMatchingWithoutRegistryBlocker:
        'Payment/Collection rows sharing an explicit normalized reference are reported under crossChannel.explicitReferencesInBothChannels and do not by themselves block SAFE_FOR_INDEX.'
    }
  };
}

export function formatReceiptIdentityPreflightReport(report, connectionMeta) {
  const lines = [];
  lines.push('=== Receipt Identity Index Preflight (read-only) ===');
  lines.push(`Database: ${connectionMeta.databaseName ?? '(default from URI)'}`);
  lines.push(`Host: ${connectionMeta.host} (${connectionMeta.hostClassification})`);
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push(`Index readiness: ${report.indexReadiness}`);
  lines.push(report.indexReadinessSummary);
  lines.push('');
  lines.push('--- ReceiptIdentity ---');
  lines.push(`Total: ${report.receiptIdentity.totalCount}`);
  lines.push(`Duplicate reference groups: ${report.receiptIdentity.duplicateReferenceGroups.count}`);
  lines.push(`Empty/invalid references: ${report.receiptIdentity.emptyOrInvalidReferences.count}`);
  lines.push(`Invalid sourceType: ${report.receiptIdentity.invalidSourceTypes.count}`);
  lines.push(`Duplicate sourceId: ${report.receiptIdentity.duplicateSourceIds.count}`);
  lines.push('');
  lines.push('--- Payments ---');
  lines.push(`Total: ${report.payments.totalCount}`);
  lines.push(`With receiptReference: ${report.payments.withReceiptReference}`);
  lines.push(`Without receiptReference: ${report.payments.withoutReceiptReference}`);
  lines.push(`Not normalized: ${report.payments.referencesNotNormalized.count}`);
  lines.push(`Duplicate normalized groups: ${report.payments.duplicateNormalizedReferenceGroups.count}`);
  lines.push('');
  lines.push('--- Collections ---');
  lines.push(`Total: ${report.collections.totalCount}`);
  lines.push(`With receiptReference: ${report.collections.withReceiptReference}`);
  lines.push(`Without receiptReference: ${report.collections.withoutReceiptReference}`);
  lines.push(`Not normalized: ${report.collections.referencesNotNormalized.count}`);
  lines.push(`Duplicate normalized groups: ${report.collections.duplicateNormalizedReferenceGroups.count}`);
  lines.push('');
  lines.push('--- Cross-channel ---');
  lines.push(
    `Explicit refs on both channels: ${report.crossChannel.explicitReferencesInBothChannels.count}`
  );
  lines.push(
    `Inconsistent stored normalization: ${report.crossChannel.inconsistentStoredNormalization.count}`
  );
  lines.push(
    `Registry vs historical conflicts: ${report.crossChannel.registryClaimsConflictingWithHistorical.count}`
  );
  lines.push('');
  lines.push('--- Registry integrity ---');
  lines.push(`Missing payment source: ${report.registryIntegrity.missingPaymentSource.count}`);
  lines.push(`Missing collection source: ${report.registryIntegrity.missingCollectionSource.count}`);
  lines.push(
    `Source inconsistent with record: ${report.registryIntegrity.sourceInconsistentWithRecord.count}`
  );
  lines.push('');
  lines.push('This script performed no database writes.');
  return lines.join('\n');
}