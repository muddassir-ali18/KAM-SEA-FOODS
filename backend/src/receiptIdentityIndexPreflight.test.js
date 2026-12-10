import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { ObjectId } from 'mongodb';
import {
  classifyMongoUri,
  runReceiptIdentityIndexPreflight
} from './utils/receiptIdentityIndexPreflight.js';
import { resolveMongoUri, main } from '../scripts/receipt-identity-index-preflight.js';

describe('receiptIdentityIndexPreflight', () => {
  let mem;

  before(async () => {
    mem = await MongoMemoryServer.create();
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.disconnect();
    }
    await mem.stop();
  });

  async function withDb(fn) {
    await mongoose.disconnect();
    await mongoose.connect(mem.getUri(), { autoIndex: false, autoCreate: false });
    const db = mongoose.connection.db;
    await Promise.all([
      db.collection('payments').deleteMany({}),
      db.collection('collections').deleteMany({}),
      db.collection('receiptidentities').deleteMany({})
    ]);
    return fn(db);
  }

  async function snapshotCollections(db) {
    const cols = await db.listCollections().toArray();
    const snap = {};
    for (const { name } of cols) {
      snap[name] = await db.collection(name).countDocuments();
    }
    return snap;
  }

  it('classifies mongo URI without exposing credentials', () => {
    const meta = classifyMongoUri('mongodb://user:secret@staging.example.com:27017/billing_staging');
    assert.equal(meta.databaseName, 'billing_staging');
    assert.equal(meta.host, 'staging.example.com');
    assert.equal(meta.hostClassification, 'remote');
    assert.ok(!JSON.stringify(meta).includes('secret'));
  });

  it('resolveMongoUri refuses missing MONGO_URI', () => {
    const result = resolveMongoUri({});
    assert.equal(result.error?.includes('MONGO_URI is required'), true);
  });

  it('returns SAFE_FOR_INDEX for a clean registry', async () => {
    await withDb(async (db) => {
      const payId = new ObjectId();
      const colId = new ObjectId();
      await db.collection('payments').insertOne({
        _id: payId,
        receiptReference: 'PAY-1'
      });
      await db.collection('collections').insertOne({
        _id: colId,
        receiptReference: 'COL-2'
      });
      await db.collection('receiptidentities').insertOne({
        reference: 'PAY-1',
        sourceType: 'payment',
        sourceId: payId
      });

      const before = await snapshotCollections(db);
      const report = await runReceiptIdentityIndexPreflight(db);
      const after = await snapshotCollections(db);
      assert.deepEqual(after, before);
      assert.equal(report.indexReadiness, 'SAFE_FOR_INDEX');
      assert.equal(report.performedWrites, false);
    });
  });

  it('returns UNSAFE_FOR_INDEX for duplicate registry references', async () => {
    await withDb(async (db) => {
      await db.collection('receiptidentities').insertMany([
        { reference: 'DUP-1', sourceType: 'payment', sourceId: new ObjectId() },
        { reference: 'DUP-1', sourceType: 'collection', sourceId: new ObjectId() }
      ]);
      const report = await runReceiptIdentityIndexPreflight(db);
      assert.equal(report.indexReadiness, 'UNSAFE_FOR_INDEX');
      assert.equal(report.receiptIdentity.duplicateReferenceGroups.count, 1);
      assert.equal(report.receiptIdentity.duplicateReferenceGroups.sample[0].reference, 'DUP-1');
    });
  });

  it('reports historical cross-channel references without blocking index readiness', async () => {
    await withDb(async (db) => {
      await db.collection('payments').insertOne({
        _id: new ObjectId(),
        receiptReference: 'hist-1'
      });
      await db.collection('collections').insertOne({
        _id: new ObjectId(),
        receiptReference: 'HIST-1'
      });
      const report = await runReceiptIdentityIndexPreflight(db);
      assert.equal(report.indexReadiness, 'SAFE_FOR_INDEX');
      assert.equal(report.crossChannel.explicitReferencesInBothChannels.count, 1);
    });
  });

  it('returns REVIEW_REQUIRED for orphan registry entries', async () => {
    await withDb(async (db) => {
      await db.collection('receiptidentities').insertOne({
        reference: 'ORPHAN',
        sourceType: 'collection',
        sourceId: new ObjectId()
      });
      const report = await runReceiptIdentityIndexPreflight(db);
      assert.equal(report.indexReadiness, 'REVIEW_REQUIRED');
      assert.equal(report.registryIntegrity.missingCollectionSource.count, 1);
    });
  });

  it('returns REVIEW_REQUIRED for invalid sourceType', async () => {
    await withDb(async (db) => {
      await db.collection('receiptidentities').insertOne({
        reference: 'BAD-TYPE',
        sourceType: 'invoice',
        sourceId: new ObjectId()
      });
      const report = await runReceiptIdentityIndexPreflight(db);
      assert.equal(report.indexReadiness, 'REVIEW_REQUIRED');
      assert.equal(report.receiptIdentity.invalidSourceTypes.count, 1);
    });
  });

  it('reports unnormalized payment and collection references', async () => {
    await withDb(async (db) => {
      const payId = new ObjectId();
      await db.collection('payments').insertOne({
        _id: payId,
        receiptReference: ' utr 9 '
      });
      await db.collection('collections').insertOne({
        _id: new ObjectId(),
        receiptReference: 'col 9'
      });
      await db.collection('receiptidentities').insertOne({
        reference: 'UTR 9',
        sourceType: 'payment',
        sourceId: payId
      });
      const report = await runReceiptIdentityIndexPreflight(db);
      assert.equal(report.payments.referencesNotNormalized.count, 1);
      assert.equal(report.collections.referencesNotNormalized.count, 1);
      assert.equal(report.indexReadiness, 'SAFE_FOR_INDEX');
    });
  });

  it('main exits with code 1 when MONGO_URI is missing', async () => {
    const result = await main(['node', 'script'], {});
    assert.equal(result.exitCode, 1);
  });

  it('main runs read-only against memory URI with zero collection count changes', async () => {
    await withDb(async (db) => {
      await db.collection('receiptidentities').insertOne({
        reference: 'OK-1',
        sourceType: 'payment',
        sourceId: new ObjectId()
      });
      const before = await snapshotCollections(db);
      await mongoose.disconnect();

      const uri = mem.getUri();
      const result = await main(['node', 'script'], { MONGO_URI: uri });
      assert.equal(result.exitCode, 3);
      assert.equal(result.report.indexReadiness, 'REVIEW_REQUIRED');

      await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
      const after = await snapshotCollections(mongoose.connection.db);
      assert.deepEqual(after, before);
    });
  });
});