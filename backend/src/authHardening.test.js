import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { isTokenRoleMismatch } from './middleware/auth.js';
import {
  clearAuthUserCache,
  getAuthUserById,
  getAuthUserCacheStats,
  resetAuthUserCacheStats
} from './middleware/authUserCache.js';

describe('role change vs access token', () => {
  it('rejects when JWT role differs from database role (forces refresh)', () => {
    assert.equal(isTokenRoleMismatch({ role: 'admin' }, { role: 'staff' }), true);
    assert.equal(isTokenRoleMismatch({ role: 'admin' }, { role: 'admin' }), false);
  });

  it('after cache clear, next load picks up new role', async () => {
    clearAuthUserCache();
    resetAuthUserCacheStats();
    let dbRole = 'admin';
    const findById = async () => ({
      _id: 'u1',
      role: dbRole,
      username: 'user1',
      email: ''
    });

    await getAuthUserById('u1', findById);
    dbRole = 'staff';
    clearAuthUserCache('u1');
    const fresh = await getAuthUserById('u1', findById);
    assert.equal(fresh.role, 'staff');
  });
});

describe('user deletion and cache', () => {
  it('returns null after delete when cache was populated', async () => {
    clearAuthUserCache();
    const findById = async () => ({
      _id: 'u-del',
      role: 'staff',
      username: 'gone',
      email: ''
    });
    await getAuthUserById('u-del', findById);
    clearAuthUserCache('u-del');
    const afterDelete = await getAuthUserById('u-del', async () => null);
    assert.equal(afterDelete, null);
  });
});

describe('cache invalidation on update', () => {
  it('email/username change visible after clearAuthUserCache', async () => {
    clearAuthUserCache();
    let snapshot = { _id: 'u2', role: 'admin', username: 'old', email: 'old@test.com' };
    const findById = async () => snapshot;

    await getAuthUserById('u2', findById);
    snapshot = { ...snapshot, username: 'new', email: 'new@test.com' };
    clearAuthUserCache('u2');
    const updated = await getAuthUserById('u2', findById);
    assert.equal(updated.username, 'new');
    assert.equal(updated.email, 'new@test.com');
  });
});

describe('auth cache hit rate (synthetic)', () => {
  it('records hits on repeated lookups within TTL', async () => {
    clearAuthUserCache();
    resetAuthUserCacheStats();
    let calls = 0;
    const findById = async () => {
      calls += 1;
      return { _id: 'u3', role: 'admin', username: 'a', email: '' };
    };

    for (let i = 0; i < 10; i += 1) {
      await getAuthUserById('u3', findById);
    }

    const stats = getAuthUserCacheStats();
    assert.equal(calls, 1);
    assert.equal(stats.misses, 1);
    assert.equal(stats.hits, 9);
    assert.equal(stats.hits / (stats.hits + stats.misses), 0.9);
  });
});

describe('refresh token validation (JWT layer)', () => {
  const secret = 'test-refresh-secret';

  it('rejects expired refresh token signature verify', () => {
    const token = jwt.sign({ sub: 'user-x' }, secret, { expiresIn: -10 });
    assert.throws(() => jwt.verify(token, secret), /expired/i);
  });

  it('rejects tampered refresh token', () => {
    const token = jwt.sign({ sub: 'user-x' }, secret, { expiresIn: '7d' });
    const bad = `${token}x`;
    assert.throws(() => jwt.verify(bad, secret));
  });

  it('no rotation — same refresh token can verify repeatedly until expiry', () => {
    const token = jwt.sign({ sub: 'user-x' }, secret, { expiresIn: '1h' });
    jwt.verify(token, secret);
    jwt.verify(token, secret);
    assert.ok(true);
  });
});