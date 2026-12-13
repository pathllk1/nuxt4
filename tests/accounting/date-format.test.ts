import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatDate,
  formatDateTime,
  formatTimeOnly,
  formatDateRange,
} from '../../shared/utils/date-format.ts';

describe('Unified Date Format Utility (dd-mm-yyyy)', () => {
  it('formats YYYY-MM-DD strings without timezone shift', () => {
    assert.equal(formatDate('2026-12-13'), '13-12-2026');
    assert.equal(formatDate('2026-04-01'), '01-04-2026');
    assert.equal(formatDate('2026-1-5'), '05-01-2026');
    assert.equal(formatDate('2026-12-13T00:00:00'), '13-12-2026');
    assert.equal(formatDate('2026/03/31'), '31-03-2026');
  });

  it('formats UTC timestamps in Asia/Kolkata (IST) avoiding UTC off-by-one day bugs', () => {
    // 2026-12-12 19:00 UTC === 2026-12-13 00:30 IST
    assert.equal(formatDate('2026-12-12T19:00:00.000Z'), '13-12-2026');
    // 2026-12-13 18:29 UTC === 2026-12-13 23:59 IST
    assert.equal(formatDate('2026-12-13T18:29:00.000Z'), '13-12-2026');
    // 2026-12-13 18:30 UTC === 2026-12-14 00:00 IST
    assert.equal(formatDate('2026-12-13T18:30:00.000Z'), '14-12-2026');
  });

  it('normalizes existing DD-MM-YYYY and DD/MM/YYYY strings safely', () => {
    assert.equal(formatDate('13-12-2026'), '13-12-2026');
    assert.equal(formatDate('13/12/2026'), '13-12-2026');
    assert.equal(formatDate('5/4/2026'), '05-04-2026');
  });

  it('handles Date objects, epoch timestamps, and invalid/empty inputs', () => {
    assert.equal(formatDate(new Date('2026-12-12T19:00:00.000Z')), '13-12-2026');
    assert.equal(formatDate(Date.UTC(2026, 3, 1, 0, 0, 0)), '01-04-2026');
    assert.equal(formatDate(null), '');
    assert.equal(formatDate(undefined, '—'), '—');
    assert.equal(formatDate('', 'N/A'), 'N/A');
    assert.equal(formatDate('not-a-date', '—'), '—');
    assert.equal(formatDate('2026-02-30', '—'), '—');
  });

  it('formats date-times and time-only in IST', () => {
    const dt = formatDateTime('2026-12-12T19:05:00.000Z');
    assert.match(dt, /^13-12-2026, 12:35\s?AM$/i);

    // Date-only string should not fabricate 05:30 AM
    assert.equal(formatDateTime('2026-12-13'), '13-12-2026');

    const time = formatTimeOnly('2026-12-13T09:12:00.000Z');
    assert.match(time, /^02:42\s?PM$/i);
  });

  it('formats date ranges consistently', () => {
    assert.equal(formatDateRange('2026-04-01', '2027-03-31'), '01-04-2026 to 31-03-2027');
    assert.equal(formatDateRange('2026-04-01', undefined), 'From 01-04-2026');
    assert.equal(formatDateRange(undefined, '2027-03-31'), 'Up to 31-03-2027');
    assert.equal(formatDateRange(undefined, undefined), 'All Time');
  });
});
