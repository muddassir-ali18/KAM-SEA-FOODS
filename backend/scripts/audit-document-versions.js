/**
 * Read-only: count documents where BSON has no persisted __v field.
 * Does not modify data, migrate, or create indexes.
 *
 * Usage: MONGO_URI=... node scripts/audit-document-versions.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function countMissingVersion(collectionName) {
  const col = mongoose.connection.collection(collectionName);
  const total = await col.countDocuments({});
  const missing = await col.countDocuments({ __v: { $exists: false } });
  const nullish = await col.countDocuments({ __v: null });
  return { collectionName, total, missingPersistedVersion: missing, versionNull: nullish };
}

async function main() {
  if (!MONGO_URI) {
    console.error('Set MONGO_URI or MONGODB_URI');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);

  const reports = await Promise.all([
    countMissingVersion('collections'),
    countMissingVersion('invoices'),
    countMissingVersion('customers')
  ]);

  console.log(
    JSON.stringify(
      {
        auditedAt: new Date().toISOString(),
        note: 'missingPersistedVersion counts documents where __v is absent in BSON',
        collections: reports[0],
        invoices: reports[1],
        customers: reports[2]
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