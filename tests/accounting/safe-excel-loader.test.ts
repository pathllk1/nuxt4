import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import {
  MAX_ENTRY_UNCOMPRESSED_BYTES,
  MAX_SPREADSHEET_UPLOAD_BYTES,
  StatementUploadSecurityError,
  convertLegacySpreadsheetToXlsx,
  inspectXlsxBufferSafety,
  loadSafeExcelWorkbook,
} from '../../server/utils/statementParser/safeExcelLoader.ts';

interface ZipEntrySpec {
  name: string;
  content: Buffer;
  compressionMethod?: number;
  compressedOverride?: Buffer;
  declaredUncompressedSize?: number;
}

function buildTestZip(entries: ZipEntrySpec[]): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf-8');
    const method = entry.compressionMethod ?? 8;
    const compressed =
      entry.compressedOverride ??
      (method === 0 ? entry.content : deflateRawSync(entry.content));
    const uncompressedSize = entry.declaredUncompressedSize ?? entry.content.length;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    localParts.push(local, nameBuf, compressed);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(uncompressedSize, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt32LE(offset, 42);

    cdParts.push(cd, nameBuf);
    offset += 30 + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe('safeExcelLoader security & regression guards', () => {
  it('loads valid ExcelJS bank statement .xlsx including narration containing "prototype"', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Statement');
    ws.addRow(['Date', 'Description', 'Ref No', 'Debit', 'Credit', 'Balance']);
    ws.addRow(['01-04-2026', 'Payment for prototype hardware kit', 'UTR12345', 2500, 0, 97500]);
    ws.addRow(['02-04-2026', 'NEFT receipt from constructor LLP', 'UTR67890', 0, 5000, 102500]);

    const raw = await wb.xlsx.writeBuffer();
    const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);

    const loaded = await loadSafeExcelWorkbook(buf);
    const sheet = loaded.worksheets[0];
    assert.ok(sheet);
    assert.equal(sheet.getRow(2).getCell(2).text?.trim(), 'Payment for prototype hardware kit');
    assert.equal(sheet.getRow(2).getCell(4).text?.trim(), '2500');
    assert.equal(sheet.getRow(3).getCell(5).text?.trim(), '5000');
  });

  it('converts HTML-disguised .xls statements safely and loads rows via loadSafeExcelWorkbook', async () => {
    const html = Buffer.from(
      `<html><body><table>
        <tr><th>Date</th><th>Description</th><th>Ref No</th><th>Debit</th><th>Credit</th><th>Balance</th></tr>
        <tr><td>05-04-2026</td><td>UPI Transfer</td><td>REF99</td><td>1200</td><td>0</td><td>48800</td></tr>
      </table></body></html>`,
      'utf-8'
    );

    const safeXlsx = convertLegacySpreadsheetToXlsx(html, 'html-xls');
    const loaded = await loadSafeExcelWorkbook(safeXlsx);
    const sheet = loaded.worksheets[0];
    assert.ok(sheet);
    assert.equal(sheet.getRow(2).getCell(2).text?.trim(), 'UPI Transfer');
    assert.equal(sheet.getRow(2).getCell(4).text?.trim(), '1200');
  });

  it('blocks CVE-2026-128336 prototype pollution in xl/workbook.xml definedName (plain and entity-encoded)', async () => {
    const plainZip = buildTestZip([
      {
        name: 'xl/workbook.xml',
        content: Buffer.from(
          '<workbook><definedNames><definedName name="__proto__">Sheet1!$A$1</definedName></definedNames></workbook>'
        ),
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(plainZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );

    const encodedZip = buildTestZip([
      {
        name: 'xl/workbook.xml',
        content: Buffer.from(
          '<workbook><definedNames><definedName name="&#95;&#95;proto&#95;&#95;">Sheet1!$A$1</definedName></definedNames></workbook>'
        ),
      },
    ]);

    await assert.rejects(
      () => loadSafeExcelWorkbook(encodedZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );
  });

  it('blocks CVE-2026-128337 cfRule prototype pollution and CVE-2026-128341 huge sqref OOM payloads', () => {
    const cfRuleZip = buildTestZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: Buffer.from(
          '<worksheet><conditionalFormatting sqref="A1:A5"><cfRule id="__proto__" type="expression"/></conditionalFormatting></worksheet>'
        ),
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(cfRuleZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );

    const sqrefBombsZip = buildTestZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: Buffer.from(
          '<worksheet><dataValidations count="1"><dataValidation type="list" sqref="A1:XFD1048576"/></dataValidations></worksheet>'
        ),
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(sqrefBombsZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );
  });

  it('blocks XXE DOCTYPE declarations and ZIP path traversal entries', () => {
    const xxeZip = buildTestZip([
      {
        name: 'xl/workbook.xml',
        content: Buffer.from(
          '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><workbook/>'
        ),
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(xxeZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );

    const traversalZip = buildTestZip([
      {
        name: '../../evil.xml',
        content: Buffer.from('<evil/>'),
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(traversalZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 422
    );
  });

  it('blocks deceptive ZIP bombs exceeding uncompressed entry memory limit', () => {
    // 26 MB of zeros compresses to ~26 KB, but declare small size in ZIP header to verify inflate bound enforcement
    const overLimit = Buffer.alloc(MAX_ENTRY_UNCOMPRESSED_BYTES + 1024 * 1024, 0x41);
    const compressedBomb = deflateRawSync(overLimit);
    const bombZip = buildTestZip([
      {
        name: 'xl/worksheets/sheet1.xml',
        content: Buffer.from('<worksheet/>'),
        compressedOverride: compressedBomb,
        declaredUncompressedSize: 1024, // Lied about uncompressed size
      },
    ]);

    assert.throws(
      () => inspectXlsxBufferSafety(bombZip),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 413
    );
  });

  it('rejects oversized spreadsheet buffers before parsing', () => {
    const oversized = Buffer.alloc(MAX_SPREADSHEET_UPLOAD_BYTES + 1);
    assert.throws(
      () => inspectXlsxBufferSafety(oversized),
      (err: unknown) => err instanceof StatementUploadSecurityError && err.statusCode === 413
    );
  });
});
