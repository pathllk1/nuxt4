import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { getCurrentFinancialYear, getTodayIstDate } from '../../shared/utils/tax-calc.ts';

describe('Financial Year & IST Date Helpers for Bill Numbering', () => {
  it('computes Indian Financial Year without UTC timezone drift on boundary dates', () => {
    assert.equal(getCurrentFinancialYear('2026-04-01'), '2026-27');
    assert.equal(getCurrentFinancialYear('2026-03-31'), '2025-26');
    assert.equal(getCurrentFinancialYear('2026-12-08'), '2026-27');
    assert.equal(getCurrentFinancialYear('2027-01-15'), '2026-27');
    assert.equal(getCurrentFinancialYear('2027-04-01'), '2027-28');
  });

  it('handles UTC timestamps near IST midnight accurately', () => {
    // 2026-03-31T19:00:00Z is 2026-04-01 00:30:00 IST -> FY 2026-27
    const aprilFirstIstUtc = new Date('2026-03-31T19:00:00.000Z');
    assert.equal(getTodayIstDate(aprilFirstIstUtc), '2026-04-01');
    assert.equal(getCurrentFinancialYear(aprilFirstIstUtc), '2026-27');

    // 2026-03-31T18:00:00Z is 2026-03-31 23:30:00 IST -> FY 2025-26
    const marchLastIstUtc = new Date('2026-03-31T18:00:00.000Z');
    assert.equal(getTodayIstDate(marchLastIstUtc), '2026-03-31');
    assert.equal(getCurrentFinancialYear(marchLastIstUtc), '2025-26');
  });
});
