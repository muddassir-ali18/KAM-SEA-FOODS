import { describe, it } from 'node:test';
import assert from 'node:assert';
import { isCommandHashRecentlyUsed } from './voiceCommandExecutor.js';

describe('duplicate command prevention', () => {
  it('tracks hash after successful path would register', async () => {
    const draft = { customerId: 'c1', amount: 100 };
    assert.equal(isCommandHashRecentlyUsed('create_collection', draft), false);
  });
});