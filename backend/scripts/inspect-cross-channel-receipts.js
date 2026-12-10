/**
 * C4-B5 read-only diagnostic for possible cross-channel receipt duplicates.
 * Does not delete, merge, update, or create indexes.
 *
 * Usage: MONGO_URI=... node scripts/inspect-cross-channel-receipts.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { inspectCrossChannelReceipts } from '../src/utils/receiptDuplicateDiagnostic.js';

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

async function main() {
  if (!MONGO_URI) {
    console.error('Set MONGO_URI or MONGODB_URI');
    process.exit(1);
  }

  await mongoose.connect(MONGO_URI);
  const report = await inspectCrossChannelReceipts(mongoose.connection.db);
  console.log(JSON.stringify(report, null, 2));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
