import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRetainerWorkKey,
  formatInrAmount,
  isTemplateDueForMonth,
  parseCronBoolFlag,
  parseCronInt,
  resolveRetainerTargetMonth,
} from '../../server/cron/cron-pure.ts';

describe('Cron pure helpers', () => {
  it('parses boolean query flags reliably', () => {
    assert.equal(parseCronBoolFlag('1'), true);
    assert.equal(parseCronBoolFlag('true'), true);
    assert.equal(parseCronBoolFlag('TRUE'), true);
    assert.equal(parseCronBoolFlag('yes'), true);
    assert.equal(parseCronBoolFlag(true), true);
    assert.equal(parseCronBoolFlag(1), true);

    assert.equal(parseCronBoolFlag('0'), false);
    assert.equal(parseCronBoolFlag('false'), false);
    assert.equal(parseCronBoolFlag(''), false);
    assert.equal(parseCronBoolFlag(undefined), false);
    assert.equal(parseCronBoolFlag(null), false);
  });

  it('clamps integer query options within bounds', () => {
    assert.equal(parseCronInt('45', 30, 7, 365), 45);
    assert.equal(parseCronInt('2', 30, 7, 365), 7);
    assert.equal(parseCronInt('999', 30, 7, 365), 365);
    assert.equal(parseCronInt('abc', 30, 7, 365), 30);
    assert.equal(parseCronInt(undefined, 30, 7, 365), 30);
  });

  it('validates and resolves retainer target month', () => {
    assert.equal(resolveRetainerTargetMonth('2026-04', 'Asia/Kolkata'), '2026-04');
    assert.throws(() => resolveRetainerTargetMonth('2026-13', 'Asia/Kolkata'), /Invalid month format/);
    assert.throws(() => resolveRetainerTargetMonth('2026-4', 'Asia/Kolkata'), /Invalid month format/);

    const fallback = resolveRetainerTargetMonth(undefined, 'Asia/Kolkata');
    assert.match(fallback, /^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it('evaluates template frequency eligibility per month', () => {
    // Monthly
    assert.equal(isTemplateDueForMonth('monthly', '2026-02'), true);
    assert.equal(isTemplateDueForMonth('', '2026-11'), true);

    // Quarterly (Jan, Apr, Jul, Oct)
    assert.equal(isTemplateDueForMonth('quarterly', '2026-01'), true);
    assert.equal(isTemplateDueForMonth('quarterly', '2026-04'), true);
    assert.equal(isTemplateDueForMonth('quarterly', '2026-07'), true);
    assert.equal(isTemplateDueForMonth('quarterly', '2026-10'), true);
    assert.equal(isTemplateDueForMonth('quarterly', '2026-05'), false);

    // Half-yearly (Jan, Jul)
    assert.equal(isTemplateDueForMonth('half-yearly', '2026-01'), true);
    assert.equal(isTemplateDueForMonth('half-yearly', '2026-07'), true);
    assert.equal(isTemplateDueForMonth('half-yearly', '2026-04'), false);

    // Yearly (Jan)
    assert.equal(isTemplateDueForMonth('yearly', '2026-01'), true);
    assert.equal(isTemplateDueForMonth('annual', '2026-01'), true);
    assert.equal(isTemplateDueForMonth('yearly', '2026-06'), false);
  });

  it('builds deterministic case-insensitive retainer dedupe keys', () => {
    assert.equal(
      buildRetainerWorkKey(42, ' GST Filing ', '2026-12-01'),
      '42::gst filing::2026-12-01'
    );
  });

  it('formats INR currency amounts cleanly', () => {
    const formatted = formatInrAmount(125000.5);
    assert.ok(formatted.includes('1,25,000.5'), `Unexpected INR format: ${formatted}`);
  });
});
