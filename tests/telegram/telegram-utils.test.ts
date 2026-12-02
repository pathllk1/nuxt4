import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  addDaysToYmd,
  diffDaysYmd,
  escapeTelegramHtml,
  formatDaysLeftLabel,
  getDailyAlertKey,
  getEligibleUserFirmIds,
  getTodayYmdInTimezone,
  isWithinExpiryAlertWindow,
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
      header: '🔔 <b>Daily Document Expiry Alert</b>',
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

describe('IST timezone date math & daily 30-day/expired window', () => {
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

  it('includes all already-expired and next-30-day documents every calendar day', () => {
    assert.equal(isWithinExpiryAlertWindow(-120), true);
    assert.equal(isWithinExpiryAlertWindow(-1), true);
    assert.equal(isWithinExpiryAlertWindow(0), true);
    assert.equal(isWithinExpiryAlertWindow(1), true);
    assert.equal(isWithinExpiryAlertWindow(15), true);
    assert.equal(isWithinExpiryAlertWindow(30), true);
    assert.equal(isWithinExpiryAlertWindow(31), false);

    assert.equal(getDailyAlertKey('2026-12-02'), 'daily-2026-12-02');
    assert.notEqual(getDailyAlertKey('2026-12-02'), getDailyAlertKey('2026-12-03'));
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
