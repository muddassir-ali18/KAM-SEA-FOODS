import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_USER_FORM,
  getApiErrorMessage,
  submitCreateUser,
  validateCreateUserForm
} from './createUser.js';

const validForm = () => ({
  username: '  new_user ',
  email: ' new@example.com ',
  password: 'S3cure-pass!',
  role: 'sub_admin'
});

function apiError(status, message) {
  const err = new Error('Request failed');
  err.response = { status, data: message === undefined ? {} : { message } };
  return err;
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('validateCreateUserForm', () => {
  test('default form is the admin-panel starting state and is invalid until filled', () => {
    assert.equal(EMPTY_USER_FORM.role, 'sub_admin');
    assert.equal(validateCreateUserForm(EMPTY_USER_FORM).valid, false);
  });

  test('accepts a valid form and trims username/email', () => {
    const result = validateCreateUserForm(validForm());
    assert.equal(result.valid, true);
    assert.deepEqual(result.values, {
      username: 'new_user',
      email: 'new@example.com',
      password: 'S3cure-pass!',
      role: 'sub_admin'
    });
  });

  test('email is optional', () => {
    assert.equal(validateCreateUserForm({ ...validForm(), email: '' }).valid, true);
  });

  const cases = [
    ['missing username', { username: '' }, /username is required/i],
    ['whitespace-only username', { username: '   ' }, /username is required/i],
    ['short username', { username: 'ab' }, /at least 3/i],
    ['invalid email', { email: 'nope' }, /valid email/i],
    ['missing password', { password: '' }, /password is required/i],
    ['short password', { password: 'short' }, /at least 8/i],
    ['invalid role', { role: 'superuser' }, /valid role/i],
    ['staff role not offered by the admin form', { role: 'staff' }, /valid role/i]
  ];
  for (const [label, patch, pattern] of cases) {
    test(`rejects ${label} with a clear message`, () => {
      const result = validateCreateUserForm({ ...validForm(), ...patch });
      assert.equal(result.valid, false);
      assert.match(result.message, pattern);
    });
  }
});

describe('getApiErrorMessage', () => {
  test('prefers the backend message (e.g. duplicate username)', () => {
    assert.equal(getApiErrorMessage(apiError(409, 'Username already exists')), 'Username already exists');
  });
  test('explains 403 without a body message', () => {
    assert.match(getApiErrorMessage(apiError(403)), /permission/i);
  });
  test('explains network failures', () => {
    assert.match(getApiErrorMessage(new Error('Network Error')), /cannot reach the server/i);
  });
  test('falls back for unknown errors', () => {
    assert.equal(getApiErrorMessage(apiError(500), 'Failed to create user'), 'Failed to create user');
  });
});

describe('submitCreateUser', () => {
  test('success: POSTs the trimmed payload to /users once, then refreshes the list', async () => {
    const calls = [];
    const busy = [];
    const result = await submitCreateUser({
      form: validForm(),
      post: async (url, body) => {
        calls.push(['post', url, body]);
        return { status: 201 };
      },
      refresh: async () => calls.push(['refresh']),
      guard: { current: false },
      onBusyChange: (v) => busy.push(v)
    });

    assert.equal(result.status, 'success');
    assert.equal(result.listRefreshed, true);
    assert.match(result.message, /new_user.*created successfully/);
    assert.deepEqual(calls, [
      ['post', '/users', { username: 'new_user', email: 'new@example.com', password: 'S3cure-pass!', role: 'sub_admin' }],
      ['refresh']
    ]);
    assert.deepEqual(busy, [true, false]);
  });

  test('invalid form: no API call and no loading state', async () => {
    let posted = false;
    const busy = [];
    const result = await submitCreateUser({
      form: { ...validForm(), password: 'short' },
      post: async () => {
        posted = true;
      },
      refresh: async () => {},
      guard: { current: false },
      onBusyChange: (v) => busy.push(v)
    });
    assert.equal(result.status, 'invalid');
    assert.match(result.message, /at least 8/i);
    assert.equal(posted, false);
    assert.deepEqual(busy, []);
  });

  test('API error: surfaces the backend message, resets loading, does not refresh, allows retry', async () => {
    let refreshed = false;
    const busy = [];
    const guard = { current: false };
    const result = await submitCreateUser({
      form: validForm(),
      post: async () => {
        throw apiError(409, 'Username already exists');
      },
      refresh: async () => {
        refreshed = true;
      },
      guard,
      onBusyChange: (v) => busy.push(v)
    });
    assert.equal(result.status, 'error');
    assert.equal(result.message, 'Username already exists');
    assert.equal(refreshed, false);
    assert.deepEqual(busy, [true, false]);
    assert.equal(guard.current, false);

    const retry = await submitCreateUser({
      form: validForm(),
      post: async () => ({ status: 201 }),
      refresh: async () => {},
      guard,
      onBusyChange: () => {}
    });
    assert.equal(retry.status, 'success');
  });

  test('loading state is on while the request is pending and blocks duplicate submissions', async () => {
    const pending = deferred();
    let postCalls = 0;
    const busy = [];
    const guard = { current: false };
    const args = {
      form: validForm(),
      post: () => {
        postCalls += 1;
        return pending.promise;
      },
      refresh: async () => {},
      guard,
      onBusyChange: (v) => busy.push(v)
    };

    const first = submitCreateUser(args);
    const second = await submitCreateUser(args);
    const third = await submitCreateUser(args);

    assert.equal(second.status, 'busy');
    assert.equal(third.status, 'busy');
    assert.equal(postCalls, 1);
    assert.deepEqual(busy, [true]);

    pending.resolve({ status: 201 });
    assert.equal((await first).status, 'success');
    assert.deepEqual(busy, [true, false]);
    assert.equal(guard.current, false);
  });

  test('user list refresh failure is reported separately and does not look like a create failure', async () => {
    const busy = [];
    const result = await submitCreateUser({
      form: validForm(),
      post: async () => ({ status: 201 }),
      refresh: async () => {
        throw new Error('boom');
      },
      guard: { current: false },
      onBusyChange: (v) => busy.push(v)
    });
    assert.equal(result.status, 'success');
    assert.equal(result.listRefreshed, false);
    assert.deepEqual(busy, [true, false]);
  });

  test('refresh happens only after the POST resolves (new user appears in refreshed list)', async () => {
    const serverUsers = [{ username: 'root' }];
    let listed = [];
    await submitCreateUser({
      form: validForm(),
      post: async (_url, body) => {
        serverUsers.push({ username: body.username });
      },
      refresh: async () => {
        listed = [...serverUsers];
      },
      guard: { current: false },
      onBusyChange: () => {}
    });
    assert.deepEqual(listed.map((u) => u.username), ['root', 'new_user']);
  });
});
