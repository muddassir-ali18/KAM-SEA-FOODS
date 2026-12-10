import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUSINESS_TIMEZONE,
  getCalendarPartsInBusinessZone,
  isIssuedBeforeBusinessDay,
  isIssuedOnBusinessDay,
  startEndOfBusinessDay
} from './utils/businessTimezone.js';

describe('Asia/Kolkata business day boundaries', () => {
  it('exposes fixed business timezone', () => {
    assert.equal(BUSINESS_TIMEZONE, 'Asia/Kolkata');
  });

  it('maps UTC instant to Kolkata calendar date near midnight IST', () => {
    // 2026-03-31 20:30 UTC = 2026-04-01 02:00 IST
    const parts = getCalendarPartsInBusinessZone(new Date('2026-03-31T20:30:00.000Z'));
    assert.equal(parts.year, 2026);
    assert.equal(parts.month, 4);
    assert.equal(parts.day, 1);
  });

  it('YYYY-MM-DD input is that calendar day in Kolkata', () => {
    const { start, end } = startEndOfBusinessDay('2026-12-31');
    assert.equal(start.toISOString(), '2026-12-30T18:30:00.000Z');
    assert.equal(end.toISOString(), '2026-12-31T18:29:59.999Z');
  });

  it('today ref uses Kolkata date, not host TZ', () => {
    const instant = new Date('2026-01-01T00:00:00.000Z'); // 05:30 IST same calendar day
    const { start, end } = startEndOfBusinessDay(instant);
    assert.equal(start.toISOString(), '2025-12-31T18:30:00.000Z');
    assert.equal(end.toISOString(), '2026-01-01T18:29:59.999Z');
  });

  it('isIssuedBeforeBusinessDay excludes the ref calendar day', () => {
    const ref = new Date('2026-03-15T12:00:00.000Z');
    assert.ok(isIssuedBeforeBusinessDay('2026-03-14T18:29:59.999Z', ref));
    assert.ok(!isIssuedBeforeBusinessDay('2026-03-14T18:30:00.000Z', ref));
  });

  it('year boundary: New Year in Kolkata', () => {
    const nyIst = new Date('2025-12-31T19:00:00.000Z'); // 2026-01-01 00:30 IST
    assert.ok(isIssuedOnBusinessDay(nyIst, new Date('2025-12-31T19:00:00.000Z')));
    const still2025Ist = new Date('2025-12-31T18:00:00.000Z'); // 23:30 IST Dec 31
    assert.ok(isIssuedOnBusinessDay(still2025Ist, still2025Ist));
    assert.ok(!isIssuedOnBusinessDay(still2025Ist, nyIst));
  });
});