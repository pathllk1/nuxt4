import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  PDF_STUDIO_TOOLS,
  computeSafeRenderScale,
  formatBytes,
  isWinAnsiEncodable,
  parseEveryNPagesRanges,
  parsePageRange,
  sanitizeCsvCell,
  sanitizeFilename,
} from '../../shared/utils/pdf-studio.ts';

describe('PDF Studio pure helpers & security guards', () => {
  it('populates every declared tool category with zero empty tabs', () => {
    const categories = new Set(PDF_STUDIO_TOOLS.map(t => t.category));
    assert.equal(categories.has('organize'), true);
    assert.equal(categories.has('optimize'), true);
    assert.equal(categories.has('convert'), true);
    assert.equal(categories.has('security'), true);
    assert.equal(PDF_STUDIO_TOOLS.length >= 14, true);

    const ids = new Set(PDF_STUDIO_TOOLS.map(t => t.id));
    assert.equal(ids.size, PDF_STUDIO_TOOLS.length);
  });

  it('parses valid, inverted, out-of-bounds, and duplicate page ranges safely', () => {
    assert.deepEqual(parsePageRange('1-3, 5, 3, 12, 0, 8-7', 10), [0, 1, 2, 4, 6, 7]);
    assert.deepEqual(parsePageRange('abc, -, ', 10), []);
    assert.deepEqual(parsePageRange('1-5', 0), []);
  });

  it('partitions total pages into fixed chunks cleanly', () => {
    assert.deepEqual(parseEveryNPagesRanges(5, 2), [[0, 1], [2, 3], [4]]);
    assert.deepEqual(parseEveryNPagesRanges(3, 1), [[0], [1], [2]]);
    assert.deepEqual(parseEveryNPagesRanges(0, 2), []);
  });

  it('sanitizes filenames against path traversal and Windows forbidden characters', () => {
    assert.equal(sanitizeFilename('../../etc/passwd.pdf'), 'passwd');
    assert.equal(sanitizeFilename('..\\..\\secret<file>:name?.pdf'), 'secret_file_name_');
    assert.equal(sanitizeFilename('Invoice #001/26-27.pdf'), '26-27');
    assert.equal(sanitizeFilename('   '), 'document');
  });

  it('escapes CSV values and neutralizes spreadsheet formula injection', () => {
    assert.equal(sanitizeCsvCell('=cmd|"/C calc"!A0'), `"'=cmd|""/C calc""!A0"`);
    assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
    assert.equal(sanitizeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
    assert.equal(sanitizeCsvCell(-1250.5), '-1250.5');
    assert.equal(sanitizeCsvCell('-1250.50'), '-1250.50');
    assert.equal(sanitizeCsvCell('A, "B"'), '"A, ""B"""');
  });

  it('detects non-WinAnsi characters like Rupee symbol and regional scripts', () => {
    assert.equal(isWinAnsiEncodable('CONFIDENTIAL - COPY'), true);
    assert.equal(isWinAnsiEncodable('PAID ₹50,000'), false);
    assert.equal(isWinAnsiEncodable('रसीद • COPY'), false);
  });

  it('clamps render scale within safe maximum canvas bounds', () => {
    assert.equal(computeSafeRenderScale(600, 800, 2, 4096), 2);
    assert.equal(computeSafeRenderScale(5000, 3000, 2, 4096), 4096 / 5000);
  });

  it('formats byte sizes cleanly', () => {
    assert.equal(formatBytes(0), '0 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(2 * 1024 * 1024), '2 MB');
  });
});
