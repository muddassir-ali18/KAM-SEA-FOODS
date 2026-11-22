import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAuthUserCache,
  getAuthUserById,
  getAuthUserCacheTtlMs
} from './middleware/authUserCache.js';

test('getAuthUserById caches within TTL', async () => {
  clearAuthUserCache();
  let dbCalls = 0;
  const findById = async () => {
    dbCalls += 1;
    return { _id: 'u1', role: 'admin', username: 'admin', email: 'a@test.com' };
  };

  const first = await getAuthUserById('u1', findById);
  const second = await getAuthUserById('u1', findById);

  assert.equal(dbCalls, 1);
  assert.equal(first.username, 'admin');
  assert.equal(second.username, 'admin');
  assert.ok(getAuthUserCacheTtlMs() >= 1000);
});

test('clearAuthUserCache forces reload', async () => {
  clearAuthUserCache();
  let dbCalls = 0;
  const findById = async () => {
    dbCalls += 1;
    return { _id: 'u2', role: 'staff', username: 'staff', email: '' };
  };

  await getAuthUserById('u2', findById);
  clearAuthUserCache('u2');
  await getAuthUserById('u2', findById);
  assert.equal(dbCalls, 2);
});

test('missing user evicts cache entry', async () => {
  clearAuthUserCache();
  const findById = async () => null;
  const user = await getAuthUserById('missing', findById);
  assert.equal(user, null);
});