import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_ADMIN_EXPORT_ROWS,
  formatIstTimestamp,
  sanitizeExportFilename,
  sanitizeSpreadsheetCell,
  sanitizeSpreadsheetRow,
  serializeCsv,
} from '../../shared/utils/export-safety.ts';

describe('SuperAdmin Export Safety Utilities', () => {
  it('enforces the 5000-row admin export cap constant', () => {
    assert.equal(MAX_ADMIN_EXPORT_ROWS, 5000);
  });

  it('neutralizes spreadsheet formula injection triggers on strings while keeping numbers intact', () => {
    assert.equal(sanitizeSpreadsheetCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
    assert.equal(sanitizeSpreadsheetCell('+cmd|calc'), "'+cmd|calc");
    assert.equal(sanitizeSpreadsheetCell('-1+1'), "'-1+1");
    assert.equal(sanitizeSpreadsheetCell('@SUM(1,1)'), "'@SUM(1,1)");
    assert.equal(sanitizeSpreadsheetCell('\t=1+1'), "'\t=1+1");
    assert.equal(sanitizeSpreadsheetCell('\r=1+1'), "'\r=1+1");

    // Safe numeric and plain values remain unchanged
    assert.equal(sanitizeSpreadsheetCell(-2500.5), -2500.5);
    assert.equal(sanitizeSpreadsheetCell(42), 42);
    assert.equal(sanitizeSpreadsheetCell(true), true);
    assert.equal(sanitizeSpreadsheetCell('Normal Text'), 'Normal Text');
    assert.equal(sanitizeSpreadsheetCell(null), '');
    assert.equal(sanitizeSpreadsheetCell(undefined), '');
  });

  it('sanitizes full rows and serializes RFC-4180 CSV cleanly', () => {
    const sanitized = sanitizeSpreadsheetRow(['FIRM-1', '=IMPORTXML()', 1200, null]);
    assert.deepEqual(sanitized, ['FIRM-1', "'=IMPORTXML()", 1200, '']);

    const csv = serializeCsv(
      ['Code', 'Note', 'Amount'],
      [
        ['A,1', 'Hello "World"', 500],
        ['B2', '=1+1', -99],
      ],
    );
    assert.ok(csv.includes('"A,1"'));
    assert.ok(csv.includes('"Hello ""World"""'));
    assert.ok(csv.includes("'=1+1"));
    assert.ok(csv.includes('-99'));
  });

  it('sanitizes export filenames by replacing unsafe path, traversal, and punctuation characters', () => {
    const clean = sanitizeExportFilename('../../../etc/passwd:audit?.xlsx');
    assert.ok(!clean.includes('..'));
    assert.ok(!clean.includes('/'));
    assert.ok(!clean.includes('\\'));
    assert.ok(!clean.includes(':'));
    assert.ok(!clean.includes('?'));
    assert.ok(clean.endsWith('.xlsx'));
  });

  it('formats timestamps into IST safely and returns em-dash on nullish/empty values', () => {
    assert.equal(formatIstTimestamp(null), '—');
    assert.equal(formatIstTimestamp(undefined), '—');
    assert.equal(formatIstTimestamp(''), '—');
    assert.equal(formatIstTimestamp(), '—');
    // 2026-01-15T10:00:00Z -> 15 Jan 2026, 15:30:00 IST
    const formatted = formatIstTimestamp('2026-01-15T10:00:00.000Z');
    assert.ok(formatted.includes('2026'));
    assert.ok(formatted.includes('15'));
    assert.ok(formatted.includes('IST'));
  });
});
