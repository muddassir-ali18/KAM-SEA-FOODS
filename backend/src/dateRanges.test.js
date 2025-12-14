import { describe, it } from 'node:test';
import assert from 'node:assert';
import { resolveRange } from './utils/dateRanges.js';

describe('resolveRange', () => {
  it('returns today range by default', () => {
    const { start, end } = resolveRange();
    assert.ok(start instanceof Date);
    assert.ok(end instanceof Date);
    assert.ok(start <= end);
  });

  it('respects preset', () => {
    const { start, end } = resolveRange('7d');
    const diff = end.getTime() - start.getTime();
    assert.ok(diff >= 6 * 24 * 60 * 60 * 1000);
  });

  it('uses custom range', () => {
    const from = '2024-01-01';
    const to = '2024-01-31';
    const { start, end } = resolveRange(null, from, to);
    assert.equal(start.getFullYear(), 2024);
    assert.equal(end.getMonth(), 0);
  });
});

