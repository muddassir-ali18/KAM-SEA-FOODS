import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  coordinatedRefresh,
  invalidateAuthSession,
  subscribeSessionRefresh
} from './authRefreshCoordinator.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('coordinatedRefresh coalesces concurrent calls', async () => {
  let calls = 0;
  const perform = async () => {
    calls += 1;
    await delay(30);
    return { accessToken: 'tok-a' };
  };

  const [a, b, c] = await Promise.all([
    coordinatedRefresh(perform),
    coordinatedRefresh(perform),
    coordinatedRefresh(perform)
  ]);

  assert.equal(calls, 1);
  assert.equal(a.accessToken, 'tok-a');
  assert.deepEqual(b, a);
});

test('invalidateAuthSession rejects stale in-flight completion', async () => {
  let calls = 0;
  const perform = async () => {
    calls += 1;
    await delay(40);
    return { accessToken: 'tok-b' };
  };

  const pending = coordinatedRefresh(perform);
  invalidateAuthSession();

  await assert.rejects(pending, (err) => err.code === 'SESSION_INVALIDATED');
});

test('subscribeSessionRefresh fires once per successful refresh', async () => {
  let notifications = 0;
  const unsub = subscribeSessionRefresh(() => {
    notifications += 1;
  });

  await coordinatedRefresh(async () => ({ accessToken: 'x', user: { id: '1' } }));
  assert.equal(notifications, 1);
  unsub();
});