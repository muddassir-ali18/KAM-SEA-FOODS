/**
 * Phase 1C-C2 — Inspect collections for idempotency index conflicts (read-only aggregate).
 * Does not delete or modify documents. Use before deploying unique partial index in production.
 *
 * Prefer explicit index creation after a clean inspection — do NOT run syncIndexes() blindly
 * on production. Example (adjust collection name if needed):
 *
 * db.collections.createIndex(
 *   { enteredBy: 1, idempotencyKey: 1 },
 *   {
 *     unique: true,
 *     partialFilterExpression: { idempotencyKey: { $type: 'string' } },
 *     name: 'enteredBy_1_idempotencyKey_1'
 *   }
 * )
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function main() {
  if (!MONGO_URI) {
    console.error('Set MONGO_URI or MONGODB_URI');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);
  const col = mongoose.connection.collection('collections');

  const withKey = await col.countDocuments({
    idempotencyKey: { $type: 'string' }
  });
  const withHash = await col.countDocuments({
    requestHash: { $type: 'string' }
  });

  const duplicates = await col
    .aggregate([
      { $match: { idempotencyKey: { $type: 'string' } } },
      {
        $group: {
          _id: { enteredBy: '$enteredBy', idempotencyKey: '$idempotencyKey' },
          count: { $sum: 1 },
          ids: { $push: '$_id' }
        }
      },
      { $match: { count: { $gt: 1 } } },
      { $limit: 50 }
    ])
    .toArray();

  const indexes = await col.indexes();
  const hasIdemIndex = indexes.some(
    (idx) =>
      idx.unique &&
      idx.key?.enteredBy === 1 &&
      idx.key?.idempotencyKey === 1
  );

  console.log(
    JSON.stringify(
      {
        documentsWithIdempotencyKey: withKey,
        documentsWithRequestHash: withHash,
        duplicateEnteredByKeyGroups: duplicates.length,
        sampleConflicts: duplicates.slice(0, 10),
        uniqueIdempotencyIndexPresent: hasIdemIndex,
        recommendation:
          duplicates.length > 0
            ? 'Resolve duplicate (enteredBy, idempotencyKey) groups manually before createIndex.'
            : 'Safe to sync indexes (mongoose syncIndexes or deploy schema).'
      },
      null,
      2
    )
  );

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});