import {
  isCollectionRequireTransactions,
  isCollectionTransactionsEnabled
} from './collectionTransactionConfig.js';

const WEAK_SECRETS = new Set([
  'dev-access-secret',
  'dev-refresh-secret',
  'dev-file-secret'
]);

export function validateProductionEnv() {
  if (process.env.NODE_ENV !== 'production') return;

  const required = ['MONGO_URI', 'ACCESS_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET', 'CLIENT_ORIGIN'];
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing required production env vars: ${missing.join(', ')}`);
  }

  for (const key of ['ACCESS_TOKEN_SECRET', 'REFRESH_TOKEN_SECRET']) {
    const value = process.env[key];
    if (WEAK_SECRETS.has(value) || value.length < 32) {
      throw new Error(`${key} must be a random string of at least 32 characters`);
    }
  }

  if (isCollectionRequireTransactions() && !isCollectionTransactionsEnabled()) {
    throw new Error(
      'COLLECTION_REQUIRE_TRANSACTIONS=true requires COLLECTION_USE_TRANSACTIONS=true (fail-closed financial mutations)'
    );
  }
}
