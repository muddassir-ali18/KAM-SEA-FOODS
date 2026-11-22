import { describe, it } from 'node:test';
import assert from 'node:assert';
import { matchByName } from './entityMatcher.js';

const customers = [
  { _id: '1', name: 'Rahman' },
  { _id: '2', name: 'Rahman Ali' },
  { _id: '3', name: 'Ahmed' }
];

describe('matchByName', () => {
  it('unique exact match', () => {
    const r = matchByName('Ahmed', customers);
    assert.equal(r.status, 'unique');
    assert.equal(r.match._id, '3');
  });

  it('ambiguous partial names', () => {
    const r = matchByName('Rah', customers);
    assert.equal(r.status, 'ambiguous');
    assert.ok(r.matches.length >= 2);
  });

  it('exact name beats longer partial match', () => {
    const r = matchByName('Rahman', customers);
    assert.equal(r.status, 'unique');
    assert.equal(r.match._id, '1');
  });

  it('none when missing', () => {
    const r = matchByName('Nobody', customers);
    assert.equal(r.status, 'none');
  });

  it('missing query', () => {
    const r = matchByName('', customers);
    assert.equal(r.status, 'missing');
  });
});