import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinatedRefresh,
  invalidateAuthSession
} from './authRefreshCoordinator.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('logout race: invalidate during refresh rejects completion', async () => {
  const refresh = coordinatedRefresh(async () => {
    await delay(50);
    return { accessToken: 'stale', user: { id: 'u1', role: 'admin' } };
  });
  invalidateAuthSession();
  await assert.rejects(refresh, (e) => e.code === 'SESSION_INVALIDATED');
});

test('cross-user isolation: sequential refreshes do not share stale tokens', async () => {
  let userId = 'user-a';
  const first = await coordinatedRefresh(async () => ({
    accessToken: 'token-a',
    user: { id: userId, role: 'admin' }
  }));
  assert.equal(first.accessToken, 'token-a');

  userId = 'user-b';
  const second = await coordinatedRefresh(async () => ({
    accessToken: 'token-b',
    user: { id: userId, role: 'staff' }
  }));
  assert.equal(second.accessToken, 'token-b');
  assert.notEqual(second.user.id, first.user.id);
});

test('concurrent refresh single flight', async () => {
  let calls = 0;
  const [a, b] = await Promise.all([
    coordinatedRefresh(async () => {
      calls += 1;
      await delay(20);
      return { accessToken: 'only-one' };
    }),
    coordinatedRefresh(async () => {
      calls += 1;
      await delay(20);
      return { accessToken: 'only-one' };
    })
  ]);
  assert.equal(calls, 1);
  assert.equal(a.accessToken, b.accessToken);
});