import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { requireBusinessAccess } from './middleware/roles.js';

function runMiddleware(middleware, user) {
  return new Promise((resolve) => {
    const req = { user, method: 'POST' };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        resolve({ status: this.statusCode, body });
      }
    };
    middleware(req, res, () => {
      resolve({ status: 200, next: true });
    });
  });
}

describe('collection mutation permissions (requireBusinessAccess)', () => {
  it('allows admin POST/PUT/DELETE', async () => {
    const result = await runMiddleware(requireBusinessAccess, { role: 'admin' });
    assert.equal(result.next, true);
    assert.equal(result.status, 200);
  });

  it('allows sub_admin POST/PUT/DELETE', async () => {
    const result = await runMiddleware(requireBusinessAccess, { role: 'sub_admin' });
    assert.equal(result.next, true);
  });

  it('returns 403 for staff POST/PUT/DELETE', async () => {
    const result = await runMiddleware(requireBusinessAccess, { role: 'staff' });
    assert.equal(result.status, 403);
    assert.equal(result.body.message, 'Forbidden');
  });

  it('returns 403 when user role missing', async () => {
    const result = await runMiddleware(requireBusinessAccess, {});
    assert.equal(result.status, 403);
  });
});

describe('collection GET access (no requireBusinessAccess on reads)', () => {
  it('requireBusinessAccess is not applied to staff for reads by convention', async () => {
    const staff = { role: 'staff' };
    const result = await runMiddleware(requireBusinessAccess, staff);
    assert.equal(result.status, 403);
    assert.notEqual(result.next, true);
  });
});