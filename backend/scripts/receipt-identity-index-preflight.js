/**
 * C4-B5.2 read-only ReceiptIdentity index preflight.
 *
 * Usage:
 *   MONGO_URI='mongodb://...' node scripts/receipt-identity-index-preflight.js
 *   MONGO_URI='...' node scripts/receipt-identity-index-preflight.js --json-out ./preflight.json
 *
 * Requires explicit MONGO_URI. No writes, indexes, or syncIndexes.
 *
 * Exit codes: 0 SAFE_FOR_INDEX, 2 UNSAFE_FOR_INDEX, 3 REVIEW_REQUIRED, 1 error.
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import {
  classifyMongoUri,
  formatReceiptIdentityPreflightReport,
  runReceiptIdentityIndexPreflight
} from '../src/utils/receiptIdentityIndexPreflight.js';

function parseArgs(argv) {
  const jsonOut = [];
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--json-out' && argv[i + 1]) {
      jsonOut.push(argv[++i]);
    }
  }
  return { jsonOut };
}

export function resolveMongoUri(env = process.env) {
  const uri = env.MONGO_URI;
  if (!uri || String(uri).trim() === '') {
    return { error: 'MONGO_URI is required. Pass an explicit staging connection string; no default is used.' };
  }
  if (env.MONGODB_URI && !env.MONGO_URI) {
    return {
      error:
        'MONGO_URI is required. MONGODB_URI alone is not accepted for this preflight script.'
    };
  }
  return { uri: String(uri).trim() };
}

export async function main(argv = process.argv, env = process.env) {
  const resolved = resolveMongoUri(env);
  if (resolved.error) {
    console.error(resolved.error);
    return { exitCode: 1, error: resolved.error };
  }

  const { jsonOut } = parseArgs(argv);
  const connectionMeta = classifyMongoUri(resolved.uri);

  await mongoose.connect(resolved.uri, {
    autoIndex: false,
    autoCreate: false
  });

  try {
    const dbName = mongoose.connection.db?.databaseName ?? connectionMeta.databaseName;
    const report = await runReceiptIdentityIndexPreflight(mongoose.connection.db);
    const meta = { ...connectionMeta, databaseName: dbName ?? connectionMeta.databaseName };

    console.log(formatReceiptIdentityPreflightReport(report, meta));
    console.log('');
    console.log(JSON.stringify({ connection: meta, ...report }, null, 2));

    for (const outPath of jsonOut) {
      const absolute = path.resolve(outPath);
      fs.writeFileSync(absolute, `${JSON.stringify({ connection: meta, ...report }, null, 2)}\n`, {
        encoding: 'utf8'
      });
      console.error(`Wrote JSON report to ${absolute}`);
    }

    const exitCode =
      report.indexReadiness === 'UNSAFE_FOR_INDEX'
        ? 2
        : report.indexReadiness === 'REVIEW_REQUIRED'
          ? 3
          : 0;
    return { exitCode, report };
  } finally {
    await mongoose.disconnect();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main().then(
    ({ exitCode }) => process.exit(exitCode ?? 0),
    (err) => {
      console.error(err);
      process.exit(1);
    }
  );
}