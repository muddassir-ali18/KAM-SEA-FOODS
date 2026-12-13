/**
 * HTTP-level integration tests for POST /api/users (admin Create User).
 * Uses an in-memory standalone MongoDB; never touches a real database.
 * Run: RUN_TRANSACTION_INTEGRATION=1 npm run test:integration
 */
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../src/models/User.js';
import userRoutes from '../../src/routes/users.js';
import { authMiddleware } from '../../src/middleware/auth.js';
import { clearAuthUserCache } from '../../src/middleware/authUserCache.js';
import { authHeader } from './helpers/authFixtures.js';

const runIntegration = process.env.RUN_TRANSACTION_INTEGRATION === '1';

function createUsersTestApp() {
  const app = express();
  app.use(express.json());
  // Mirrors server.js mounting and global error handler.
  app.use('/api/users', authMiddleware, userRoutes);
  app.use((err, _req, res, _next) => {
    res.status(err.status || 500).json({ message: err.message || 'Server error' });
  });
  return app;
}

const validBody = () => ({
  username: 'new_user',
  email: 'New_User@Example.com',
  password: 'S3cure-pass!',
  role: 'sub_admin'
});

describe('POST /api/users (admin create user)', { skip: !runIntegration }, () => {
  let mongod;
  let app;
  let admin;
  let subAdmin;
  let staff;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    await mongoose.connect(mongod.getUri());
    await User.syncIndexes();
    app = createUsersTestApp();
  });

  after(async () => {
    await mongoose.disconnect();
    await mongod.stop();
  });

  beforeEach(async () => {
    clearAuthUserCache();
    await User.deleteMany({});
    admin = await User.create({ username: 'root_admin', email: 'root@test.com', passwordHash: 'x', role: 'admin' });
    subAdmin = await User.create({ username: 'sub_one', email: 'sub@test.com', passwordHash: 'x', role: 'sub_admin' });
    staff = await User.create({ username: 'staff_one', email: 'staff@test.com', passwordHash: 'x', role: 'staff' });
  });

  it('admin can create a user; password is hashed and never returned', async () => {
    const res = await request(app).post('/api/users').set(authHeader(admin)).send(validBody());
    assert.equal(res.status, 201);
    assert.equal(res.body.username, 'new_user');
    assert.equal(res.body.email, 'new_user@example.com');
    assert.equal(res.body.role, 'sub_admin');
    assert.ok(res.body.id);
    const raw = JSON.stringify(res.body);
    assert.ok(!raw.includes('passwordHash'));
    assert.ok(!raw.includes('password'));
    assert.ok(!raw.includes('S3cure-pass!'));

    const stored = await User.find({ username: 'new_user' }).lean();
    assert.equal(stored.length, 1);
    assert.notEqual(stored[0].passwordHash, 'S3cure-pass!');
    assert.match(stored[0].passwordHash, /^\$2[aby]\$/);
    assert.equal(await bcrypt.compare('S3cure-pass!', stored[0].passwordHash), true);
  });

  it('admin can create a staff user', async () => {
    const res = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ ...validBody(), username: 'new_staff', email: '', role: 'staff' });
    assert.equal(res.status, 201);
    assert.equal(res.body.role, 'staff');
  });

  it('GET /api/users never returns password hashes', async () => {
    const res = await request(app).get('/api/users').set(authHeader(admin));
    assert.equal(res.status, 200);
    assert.ok(res.body.length >= 3);
    assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
  });

  it('staff receives 403 and nothing is created', async () => {
    const res = await request(app).post('/api/users').set(authHeader(staff)).send(validBody());
    assert.equal(res.status, 403);
    assert.equal(await User.countDocuments({ username: 'new_user' }), 0);
  });

  it('sub_admin receives 403 (user management is admin-only) and nothing is created', async () => {
    const res = await request(app).post('/api/users').set(authHeader(subAdmin)).send(validBody());
    assert.equal(res.status, 403);
    assert.equal(await User.countDocuments({ username: 'new_user' }), 0);
  });

  it('unauthenticated request receives 401', async () => {
    const res = await request(app).post('/api/users').send(validBody());
    assert.equal(res.status, 401);
  });

  const invalidPayloads = [
    ['missing username', { username: undefined }],
    ['short username', { username: 'ab' }],
    ['whitespace-only username', { username: '     ' }],
    ['missing password', { password: undefined }],
    ['short password', { password: 'short' }],
    ['invalid email', { email: 'not-an-email' }],
    ['missing role', { role: undefined }],
    ['invalid role', { role: 'superuser' }],
    ['unknown field', { isAdmin: true }]
  ];
  for (const [label, patch] of invalidPayloads) {
    it(`rejects invalid payload: ${label}`, async () => {
      const before = await User.countDocuments();
      const res = await request(app)
        .post('/api/users')
        .set(authHeader(admin))
        .send({ ...validBody(), ...patch });
      assert.equal(res.status, 400);
      assert.equal(typeof res.body.message, 'string');
      assert.ok(res.body.message.length > 0);
      assert.equal(await User.countDocuments(), before);
    });
  }

  it('duplicate username returns a clear 409 and creates nothing', async () => {
    const res = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ ...validBody(), username: 'staff_one', email: 'other@test.com' });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /username.*already/i);
    assert.equal(await User.countDocuments({ username: 'staff_one' }), 1);
  });

  it('duplicate email (case-insensitive) returns a clear 409 and creates nothing', async () => {
    const res = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ ...validBody(), email: 'STAFF@test.com' });
    assert.equal(res.status, 409);
    assert.match(res.body.message, /email.*already/i);
    assert.equal(await User.countDocuments({ username: 'new_user' }), 0);
  });

  it('users without an email do not collide with each other', async () => {
    const a = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ ...validBody(), username: 'no_email_a', email: '' });
    const b = await request(app)
      .post('/api/users')
      .set(authHeader(admin))
      .send({ ...validBody(), username: 'no_email_b', email: '' });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
  });

  it('simultaneous identical requests create the user exactly once', async () => {
    const send = () => request(app).post('/api/users').set(authHeader(admin)).send(validBody());
    const results = await Promise.all([send(), send(), send()]);
    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1);
    assert.ok(statuses.filter((s) => s !== 201).every((s) => s === 409), `unexpected statuses ${statuses}`);
    assert.equal(await User.countDocuments({ username: 'new_user' }), 1);
  });
});
