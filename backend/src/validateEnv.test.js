import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { validateProductionEnv } from './utils/validateEnv.js';

describe('validateProductionEnv', () => {
  const keys = [
    'NODE_ENV',
    'MONGO_URI',
    'CLIENT_ORIGIN',
    'ACCESS_TOKEN_SECRET',
    'REFRESH_TOKEN_SECRET',
    'COLLECTION_REQUIRE_TRANSACTIONS',
    'COLLECTION_USE_TRANSACTIONS'
  ];
  const saved = {};

  beforeEach(() => {
    for (const key of keys) {
      saved[key] = process.env[key];
    }
  });

  afterEach(() => {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  });

  it('rejects REQUIRE without USE in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.MONGO_URI = 'mongodb://localhost/billing';
    process.env.CLIENT_ORIGIN = 'https://example.com';
    process.env.ACCESS_TOKEN_SECRET = 'a'.repeat(32);
    process.env.REFRESH_TOKEN_SECRET = 'b'.repeat(32);
    process.env.COLLECTION_REQUIRE_TRANSACTIONS = 'true';
    delete process.env.COLLECTION_USE_TRANSACTIONS;

    assert.throws(() => validateProductionEnv(), /COLLECTION_USE_TRANSACTIONS=true/);
  });
});