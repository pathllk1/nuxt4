import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeEffectiveStatus,
  computeWorkOrderSummary,
  diffCalendarDays,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  toYmdDate,
  validateAttachmentMeta,
} from '../../shared/utils/documents-calc.ts';

describe('Work Order summary math & soft warnings', () => {
  it('computes net variations, final agreement, RA billed, paid, and balances accurately', () => {
    const summary = computeWorkOrderSummary({
      baseValue: 1_000_000,
      variations: [
        { variation_type: 'ADDITION', amount: 150_000 },
        { variation_type: 'DEDUCTION', amount: 25_000 },
      ],
      runningBills: [
        { bill_amount: 400_000 },
        { bill_amount: 350_000 },
      ],
      payments: [
        { amount: 400_000 },
        { amount: 200_000 },
      ],
    });

    assert.equal(summary.baseValue, 1_000_000);
    assert.equal(summary.additionVariations, 150_000);
    assert.equal(summary.deductionVariations, 25_000);
    assert.equal(summary.netVariation, 125_000);
    assert.equal(summary.finalAgreementAmount, 1_125_000);
    assert.equal(summary.totalBilled, 750_000);
    assert.equal(summary.totalPaid, 600_000);
    assert.equal(summary.agreementBalance, 525_000);
    assert.equal(summary.unbilledScope, 375_000);
    assert.equal(summary.billedDue, 150_000);
    assert.equal(summary.warnings.overBilled, false);
    assert.equal(summary.warnings.overPaidVsAgreement, false);
    assert.equal(summary.warnings.overPaidVsBilled, false);
    assert.equal(summary.warnings.messages.length, 0);
  });

  it('flags soft warnings when running bills or payments exceed agreement or billed totals', () => {
    const overBilledSummary = computeWorkOrderSummary({
      baseValue: 500_000,
      variations: [{ variation_type: 'DEDUCTION', amount: 50_000 }],
      runningBills: [{ bill_amount: 480_000 }],
      payments: [{ amount: 490_000 }],
    });

    assert.equal(overBilledSummary.finalAgreementAmount, 450_000);
    assert.equal(overBilledSummary.warnings.overBilled, true);
    assert.equal(overBilledSummary.warnings.overPaidVsAgreement, true);
    assert.equal(overBilledSummary.warnings.overPaidVsBilled, true);
    assert.equal(overBilledSummary.warnings.messages.length, 2);
  });

  it('triggers overPaidVsBilled warning when payments exceed billed RA total while under agreement', () => {
    const advanceSummary = computeWorkOrderSummary({
      baseValue: 500_000,
      variations: [],
      runningBills: [{ bill_amount: 100_000 }],
      payments: [{ amount: 150_000 }],
    });

    assert.equal(advanceSummary.warnings.overBilled, false);
    assert.equal(advanceSummary.warnings.overPaidVsAgreement, false);
    assert.equal(advanceSummary.warnings.overPaidVsBilled, true);
    assert.equal(advanceSummary.warnings.messages.length, 1);
  });
});

describe('Document expiry date & status computation', () => {
  it('handles null expiry dates cleanly without forcing Expired', () => {
    const res = computeEffectiveStatus('Active', null, null, '2026-12-08');
    assert.equal(res.computedStatus, 'Active');
    assert.equal(res.effectiveExpiryDate, null);
    assert.equal(res.daysRemaining, null);
  });

  it('prioritizes extended_expiry_date over original_expiry_date and computes 30-day window', () => {
    const expiring = computeEffectiveStatus('Active', '2026-12-01', '2026-12-20', '2026-12-08');
    assert.equal(expiring.effectiveExpiryDate, '2026-12-20');
    assert.equal(expiring.daysRemaining, 12);
    assert.equal(expiring.computedStatus, 'Expiring Soon');

    const expired = computeEffectiveStatus('In Progress', '2026-12-05', null, '2026-12-08');
    assert.equal(expired.daysRemaining, -3);
    assert.equal(expired.computedStatus, 'Expired');

    const completed = computeEffectiveStatus('Completed', '2026-12-01', null, '2026-12-08');
    assert.equal(completed.computedStatus, 'Completed');
  });

  it('normalizes dates and diffs calendar days without timezone drift', () => {
    assert.equal(toYmdDate('2026-12-08T18:30:00.000Z'), '2026-12-08');
    assert.equal(diffCalendarDays('2026-12-08', '2026-12-08'), 0);
    assert.equal(diffCalendarDays('2027-01-07', '2026-12-08'), 30);
  });
});

describe('Document attachment validation (10 MB & allow-list)', () => {
  it('accepts valid PDF up to 10 MB', () => {
    const res = validateAttachmentMeta({
      fileName: 'Work_Order_Copy.pdf',
      fileType: 'application/pdf',
      fileSize: MAX_DOCUMENT_FILE_SIZE_BYTES,
    });
    assert.equal(res.ok, true);
  });

  it('rejects files exceeding 10 MB, unsupported extensions, or path traversal names', () => {
    const tooLarge = validateAttachmentMeta({
      fileName: 'huge.pdf',
      fileType: 'application/pdf',
      fileSize: MAX_DOCUMENT_FILE_SIZE_BYTES + 1,
    });
    assert.equal(tooLarge.ok, false);

    const badExt = validateAttachmentMeta({
      fileName: 'payload.exe',
      fileType: 'application/octet-stream',
      fileSize: 1024,
    });
    assert.equal(badExt.ok, false);

    const traversal = validateAttachmentMeta({
      fileName: '../secret.pdf',
      fileType: 'application/pdf',
      fileSize: 1024,
    });
    assert.equal(traversal.ok, false);
  });
});
