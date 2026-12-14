import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  analyzePageLayout,
  deduplicateFauxBoldTokens,
  detectLatticeTables,
  extractRepeatingHeadersFooters,
  orderRegionsByXYCut,
  parseSmartSpreadsheetValue,
  sanitizePdfText,
  type PageGeometryInput,
} from '../../shared/utils/pdf-layout-engine.ts';

describe('Advanced PDF Layout Engine (Lattice, XY-Cut++, Stream Tables)', () => {
  it('parses currency, percentages, negatives, while preserving IDs and dates', () => {
    assert.deepEqual(parseSmartSpreadsheetValue('₹ 1,25,400.50'), { display: '₹ 1,25,400.50', numericValue: 125400.5 });
    assert.deepEqual(parseSmartSpreadsheetValue('(450.00)'), { display: '(450.00)', numericValue: -450 });
    assert.deepEqual(parseSmartSpreadsheetValue('18%'), { display: '18%', numericValue: 0.18, isPercent: true });
    assert.deepEqual(parseSmartSpreadsheetValue('00421'), { display: '00421' });
    assert.deepEqual(parseSmartSpreadsheetValue('13-12-2026'), { display: '13-12-2026' });
  });

  it('reconstructs explicit bordered Lattice table with wrapped cell text, shading, and colSpan', () => {
    // 2 rows x 3 columns: Row 0 has Header shading + colSpan 2 across col 0..1; Row 1 has wrapped 2-line description
    const input: PageGeometryInput = {
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      lines: [
        // Top, middle, bottom horizontal borders
        { x1: 50, y1: 700, x2: 550, y2: 700 },
        { x1: 50, y1: 660, x2: 550, y2: 660 },
        { x1: 50, y1: 600, x2: 550, y2: 600 },
        // Outer left & right borders full height
        { x1: 50, y1: 600, x2: 50, y2: 700 },
        { x1: 550, y1: 600, x2: 550, y2: 700 },
        // Col 2 separator full height
        { x1: 420, y1: 600, x2: 420, y2: 700 },
        // Col 1 separator ONLY on row 1 (missing on header row -> header row col 0 gets colSpan=2!)
        { x1: 120, y1: 600, x2: 120, y2: 660 },
      ],
      rects: [
        { x: 50, y: 660, width: 500, height: 40, colorHex: '#e0e7ff' },
      ],
      tokens: [
        { str: 'Item Details', x: 65, y: 675, width: 70, height: 11, fontSize: 11, bold: true },
        { str: 'Amount', x: 460, y: 675, width: 45, height: 11, fontSize: 11, bold: true },
        { str: '1', x: 75, y: 635, width: 8, height: 10, fontSize: 10 },
        { str: 'Heavy Duty Cable', x: 130, y: 638, width: 110, height: 10, fontSize: 10 },
        { str: '11kV Shielded', x: 130, y: 622, width: 90, height: 10, fontSize: 10 },
        { str: '₹ 4,500.00', x: 470, y: 635, width: 60, height: 10, fontSize: 10 },
      ],
    };

    const { tables } = detectLatticeTables(input);
    assert.equal(tables.length, 1);
    const tbl = tables[0]!;
    assert.equal(tbl.numRows, 2);
    assert.equal(tbl.numCols, 3);
    assert.equal(tbl.hasExplicitBorders, true);

    const headerFirst = tbl.cells.find(c => c.row === 0 && c.col === 0)!;
    assert.equal(headerFirst.colSpan, 2);
    assert.equal(headerFirst.fillColorHex, '#e0e7ff');
    assert.equal(headerFirst.text, 'Item Details');

    const descCell = tbl.cells.find(c => c.row === 1 && c.col === 1)!;
    assert.equal(descCell.text, 'Heavy Duty Cable\n11kV Shielded');

    const amtCell = tbl.cells.find(c => c.row === 1 && c.col === 2)!;
    assert.equal(amtCell.numericValue, 4500);
  });

  it('orders multi-column blocks top-to-bottom left-column first via Recursive XY-Cut++', () => {
    const blocks = [
      { minX: 320, minY: 620, maxX: 540, maxY: 640, id: 'R1' },
      { minX: 40, minY: 700, maxX: 540, maxY: 730, id: 'BANNER' },
      { minX: 40, minY: 620, maxX: 260, maxY: 640, id: 'L1' },
      { minX: 320, minY: 570, maxX: 540, maxY: 590, id: 'R2' },
      { minX: 40, minY: 570, maxX: 260, maxY: 590, id: 'L2' },
    ];
    const ordered = orderRegionsByXYCut(blocks, 560).map(b => b.id);
    assert.deepEqual(ordered, ['BANNER', 'L1', 'L2', 'R1', 'R2']);
  });

  it('stitches wrapped description lines in borderless Stream tables instead of creating orphan rows', () => {
    const res = analyzePageLayout({
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      tokens: [
        { str: 'Date', x: 50, y: 650, width: 25, height: 10, fontSize: 10, bold: true },
        { str: 'Particulars', x: 160, y: 650, width: 65, height: 10, fontSize: 10, bold: true },
        { str: 'Debit', x: 470, y: 650, width: 30, height: 10, fontSize: 10, bold: true },
        { str: '01-12-2026', x: 50, y: 625, width: 55, height: 10, fontSize: 10 },
        { str: 'NEFT Payment to Vendor', x: 160, y: 625, width: 120, height: 10, fontSize: 10 },
        { str: '12,000.00', x: 470, y: 625, width: 50, height: 10, fontSize: 10 },
        { str: 'Ref UTR 998123', x: 160, y: 612, width: 85, height: 10, fontSize: 10 },
      ],
    });

    const tblBlock = res.blocks.find(b => b.type === 'table');
    assert.ok(tblBlock?.table);
    assert.equal(tblBlock.table.numRows, 2);
    assert.equal(tblBlock.table.matrix[1]![1], 'NEFT Payment to Vendor Ref UTR 998123');
    assert.equal(tblBlock.table.matrix[1]![2], 12000);
  });

  it('extracts repeating headers and footers across multi-page documents', () => {
    const pages = [1, 2, 3].map(p => ({
      pageNumber: p,
      pageWidth: 600,
      pageHeight: 800,
      blocks: [
        { type: 'paragraph' as const, bbox: { minX: 40, minY: 750, maxX: 300, maxY: 765 }, text: 'ACME INFRA PROJECTS PVT LTD' },
        { type: 'paragraph' as const, bbox: { minX: 40, minY: 500, maxX: 300, maxY: 515 }, text: `Body paragraph page ${p}` },
        { type: 'paragraph' as const, bbox: { minX: 250, minY: 30, maxX: 350, maxY: 45 }, text: `Page ${p} of 3` },
      ],
    }));

    const out = extractRepeatingHeadersFooters(pages);
    assert.equal(out.headerText, 'ACME INFRA PROJECTS PVT LTD');
    assert.equal(out.footerText, 'Page 1 of 3');
    assert.equal(out.cleanedPages[0]!.blocks.length, 1);
  });

  it('deduplicates faux-bold shadow glyphs and strips XML-invalid C0 control characters', () => {
    assert.equal(sanitizePdfText('अनुबंध \u0010मांक'), 'अनुबंध मांक');
    const deduped = deduplicateFauxBoldTokens([
      { str: 'Seller \u0010Details', x: 50, y: 700, width: 80, height: 10, fontSize: 10 },
      { str: 'Seller \u0010Details', x: 50.6, y: 700, width: 80, height: 10, fontSize: 10 },
    ]);
    assert.equal(deduped.length, 1);
    assert.equal(deduped[0]!.str, 'Seller Details');
    assert.equal(deduped[0]!.bold, true);
  });

  it('splits multi-word PDF.js tokens that straddle an explicit vertical column wall in Lattice tables', () => {
    const input: PageGeometryInput = {
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      lines: [
        { x1: 350, y1: 215, x2: 550, y2: 215 },
        { x1: 350, y1: 185, x2: 550, y2: 185 },
        { x1: 350, y1: 155, x2: 550, y2: 155 },
        { x1: 350, y1: 155, x2: 350, y2: 215 },
        { x1: 395, y1: 155, x2: 395, y2: 215 },
        { x1: 438.5, y1: 155, x2: 438.5, y2: 215 },
        { x1: 482, y1: 155, x2: 482, y2: 215 },
        { x1: 550, y1: 155, x2: 550, y2: 215 },
      ],
      tokens: [
        { str: 'Unit', x: 360, y: 196, width: 20, height: 10, fontSize: 10 },
        { str: 'Qty', x: 410, y: 196, width: 16, height: 10, fontSize: 10 },
        { str: 'Rate', x: 450, y: 196, width: 22, height: 10, fontSize: 10 },
        { str: 'Amount', x: 500, y: 196, width: 35, height: 10, fontSize: 10 },
        { str: 'Set', x: 356, y: 166, width: 14, height: 10, fontSize: 10 },
        // Single glued token crossing wall x=438.5
        { str: '25.00 81106.00', x: 413.3, y: 166, width: 67.1, height: 10, fontSize: 10 },
        { str: '2027650.00', x: 494, y: 166, width: 50, height: 10, fontSize: 10 },
      ],
    };

    const { tables } = detectLatticeTables(input);
    assert.equal(tables.length, 1);
    assert.deepEqual(tables[0]!.matrix[1], ['Set', 25, 81106, 2027650]);
  });

  it('bridges zebra-striped white rows and trailing unshaded rows across shaded table boxes', () => {
    const shadedRow = (y: number, col1: string, col2: string) => ({
      rects: [
        { x: 40, y, width: 80, height: 18, colorHex: '#e2e8f0' },
        { x: 120, y, width: 160, height: 18, colorHex: '#e2e8f0' },
        { x: 280, y, width: 100, height: 18, colorHex: '#e2e8f0' },
      ],
      tokens: [
        { str: col1, x: 48, y: y + 5, width: 20, height: 10, fontSize: 10 },
        { str: col2, x: 128, y: y + 5, width: 80, height: 10, fontSize: 10 },
        { str: '100', x: 290, y: y + 5, width: 24, height: 10, fontSize: 10 },
      ],
    });
    const r0 = shadedRow(500, 'SL', 'Name');
    const r2 = shadedRow(460, '2', 'Worker Two');
    const { tables } = detectLatticeTables({
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      rects: [...r0.rects, ...r2.rects],
      tokens: [
        ...r0.tokens,
        // Unshaded zebra row r1 between r0 and r2
        { str: '1', x: 48, y: 485, width: 10, height: 10, fontSize: 10 },
        { str: 'Worker One', x: 128, y: 485, width: 65, height: 10, fontSize: 10 },
        { str: '50', x: 290, y: 485, width: 15, height: 10, fontSize: 10 },
        ...r2.tokens,
        // Unshaded trailing zebra row r3 below final shaded row
        { str: '3', x: 48, y: 445, width: 10, height: 10, fontSize: 10 },
        { str: 'Worker Three', x: 128, y: 445, width: 70, height: 10, fontSize: 10 },
        { str: '150', x: 290, y: 445, width: 20, height: 10, fontSize: 10 },
      ],
    });

    assert.equal(tables.length, 1);
    assert.equal(tables[0]!.numRows, 4);
    assert.equal(tables[0]!.numCols, 3);
    assert.equal(tables[0]!.matrix[1]![1], 'Worker One');
    assert.equal(tables[0]!.matrix[3]![1], 'Worker Three');
    assert.equal(tables[0]!.matrix[3]![2], 150);
  });

  it('separates key-value metadata rows from dense multi-column borderless Stream tables', () => {
    const res = analyzePageLayout({
      pageNumber: 1,
      pageWidth: 842,
      pageHeight: 595,
      tokens: [
        { str: 'Establishment Code & Name :', x: 40, y: 475, width: 134, height: 10, fontSize: 10 },
        { str: 'JLSLG0050136000', x: 250, y: 475, width: 86, height: 10, fontSize: 10 },
        { str: 'M/S PRAKASH ENTERPRISE', x: 381, y: 475, width: 135, height: 10, fontSize: 10 },
        { str: 'Total Subscribers :', x: 40, y: 458, width: 84, height: 10, fontSize: 10 },
        { str: '73', x: 250, y: 458, width: 12, height: 10, fontSize: 10 },
        // Gap > 2x before 6-column header row
        { str: 'SL.', x: 40, y: 412, width: 15, height: 10, fontSize: 10 },
        { str: 'PARTICULARS', x: 74, y: 412, width: 70, height: 10, fontSize: 10 },
        { str: 'A/C.01 (Rs.)', x: 315, y: 412, width: 55, height: 10, fontSize: 10 },
        { str: 'A/C.02 (Rs.)', x: 405, y: 412, width: 55, height: 10, fontSize: 10 },
        { str: 'A/C.10 (Rs.)', x: 495, y: 412, width: 55, height: 10, fontSize: 10 },
        { str: 'TOTAL', x: 788, y: 412, width: 32, height: 10, fontSize: 10 },
        { str: '1', x: 40, y: 385, width: 6, height: 10, fontSize: 10 },
        { str: 'Employee Share', x: 75, y: 385, width: 100, height: 10, fontSize: 10 },
        { str: '118731', x: 338, y: 385, width: 34, height: 10, fontSize: 10 },
        { str: 'NA', x: 446, y: 385, width: 14, height: 10, fontSize: 10 },
        { str: 'NA', x: 536, y: 385, width: 14, height: 10, fontSize: 10 },
        { str: '118731', x: 788, y: 385, width: 34, height: 10, fontSize: 10 },
      ],
    });

    const tables = res.blocks.filter(b => b.type === 'table').map(b => b.table!);
    assert.equal(tables.length, 2);
    assert.equal(tables[0]!.numCols, 3);
    assert.equal(tables[1]!.numCols, 6);
    assert.deepEqual(tables[1]!.matrix[0], ['SL.', 'PARTICULARS', 'A/C.01 (Rs.)', 'A/C.02 (Rs.)', 'A/C.10 (Rs.)', 'TOTAL']);
    assert.deepEqual(tables[1]!.matrix[1], [1, 'Employee Share', 118731, 'NA', 'NA', 118731]);
  });
});
