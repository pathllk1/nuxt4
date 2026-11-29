import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addDaysToYmd,
  diffDaysYmd,
  escapeTelegramHtml,
  formatDaysLeftLabel,
  getEligibleUserFirmIds,
  getIsoWeekKey,
  getTodayYmdInTimezone,
  pickReminderTier,
  safeEqual,
  splitTelegramBlocks,
} from '../../server/utils/telegram-pure.ts';

describe('Telegram HTML escaping & safe digest splitting', () => {
  it('escapes &, <, and > characters in untrusted document titles and firm names', () => {
    const raw = 'Fire & Safety <License> "2026"';
    assert.equal(escapeTelegramHtml(raw), 'Fire &amp; Safety &lt;License&gt; "2026"');
  });

  it('splits large digests strictly at block boundaries without truncating HTML tags', () => {
    const blocks = Array.from({ length: 15 }, (_, idx) => {
      return `• <b>Document #${idx + 1} — ${'X'.repeat(350)}</b>\n  ⏳ Expires in 7 days (2026-12-06)`;
    });

    const chunks = splitTelegramBlocks(blocks, {
      header: '🔔 <b>Document Expiry Alert</b>',
      footer: 'End of digest.',
      limit: 1200,
    });

    assert.ok(chunks.length > 1, 'Expected digest to split into multiple chunks');
    for (const chunk of chunks) {
      assert.ok(chunk.length <= 1200, `Chunk exceeded limit: ${chunk.length}`);
      const openTags = (chunk.match(/<b>/g) || []).length;
      const closeTags = (chunk.match(/<\/b>/g) || []).length;
      assert.equal(openTags, closeTags, 'HTML <b> tags must remain balanced in every chunk');
    }
  });
});

describe('IST timezone date math & catch-up reminder tiers', () => {
  it('computes Asia/Kolkata calendar date accurately even when UTC is on the previous day', () => {
    // 2026-03-04T20:30:00Z is 2026-03-05 02:00 AM IST
    const utcEvening = new Date('2026-03-04T20:30:00.000Z');
    assert.equal(getTodayYmdInTimezone('Asia/Kolkata', utcEvening), '2026-03-05');
    assert.equal(getTodayYmdInTimezone('UTC', utcEvening), '2026-03-04');
  });

  it('adds calendar days and computes exact day differences', () => {
    assert.equal(addDaysToYmd('2026-11-29', 30), '2026-12-29');
    assert.equal(diffDaysYmd('2026-12-06', '2026-11-29'), 7);
    assert.equal(diffDaysYmd('2026-11-29', '2026-11-29'), 0);
  });

  it('picks the most urgent catch-up tier >= daysLeft and weekly overdue tier when expired', () => {
    assert.equal(pickReminderTier(31, '2026-11-29'), undefined);
    assert.equal(pickReminderTier(30, '2026-11-29')?.tier, '30d');
    assert.equal(pickReminderTier(29, '2026-11-29')?.tier, '30d');
    assert.equal(pickReminderTier(8, '2026-11-29')?.tier, '30d');
    assert.equal(pickReminderTier(7, '2026-11-29')?.tier, '7d');
    assert.equal(pickReminderTier(6, '2026-11-29')?.tier, '7d');
    assert.equal(pickReminderTier(2, '2026-11-29')?.tier, '7d');
    assert.equal(pickReminderTier(1, '2026-11-29')?.tier, '1d');
    assert.equal(pickReminderTier(0, '2026-11-29')?.tier, '0d');
    assert.equal(getIsoWeekKey('2026-11-29'), 'ovd-2026-W48');
    assert.equal(pickReminderTier(-23, '2026-11-29')?.tier, 'ovd-2026-W48');
    assert.equal(pickReminderTier(-1), undefined);
  });

  it('formats human-readable expiry countdown and overdue labels', () => {
    assert.equal(formatDaysLeftLabel(-23), 'Expired 23 days ago');
    assert.equal(formatDaysLeftLabel(-1), 'Expired 1 day ago');
    assert.equal(formatDaysLeftLabel(0), 'Expires TODAY');
    assert.equal(formatDaysLeftLabel(1), 'Expires TOMORROW');
    assert.equal(formatDaysLeftLabel(6), 'Expires in 6 days');
  });
});

describe('Security helpers & multi-firm grade isolation', () => {
  it('performs constant-time secret comparison and rejects empty values', () => {
    assert.equal(safeEqual('', ''), false);
    assert.equal(safeEqual(null, 'abc'), false);
    assert.equal(safeEqual('secret-123', 'secret-123'), true);
    assert.equal(safeEqual('secret-123', 'secret-124'), false);
    assert.equal(safeEqual('short', 'longer'), false);
  });

  it('includes only back-office grades and excludes Supervisor/Subcontractor firms', () => {
    const mockUser = {
      firms: [
        { firm: '65f000000000000000000001', grade: 'Owner' },
        { firm: '65f000000000000000000002', grade: 'Manager' },
        { firm: '65f000000000000000000003', grade: 'Supervisor' },
        { firm: '65f000000000000000000004', grade: 'Subcontractor' },
        { firm: { _id: '65f000000000000000000005' }, grade: 'Staff' },
      ],
    };

    assert.deepEqual(getEligibleUserFirmIds(mockUser), [
      '65f000000000000000000001',
      '65f000000000000000000002',
      '65f000000000000000000005',
    ]);
  });
});
