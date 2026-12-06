import { inflateRawSync } from 'node:zlib';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';

export const MAX_STATEMENT_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB (PDFs)
export const MAX_SPREADSHEET_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB (Excel)
export const MAX_ZIP_ENTRIES = 500;
export const MAX_ENTRY_UNCOMPRESSED_BYTES = 25 * 1024 * 1024; // 25 MB per XML entry
export const MAX_TOTAL_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB total uncompressed archive
export const MAX_SQREF_CELLS_PER_SHEET = 500_000;

export class StatementUploadSecurityError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'StatementUploadSecurityError';
    this.statusCode = statusCode;
  }
}

const ZIP_LOCAL_FILE_HEADER_SIG = 0x04034b50;
const ZIP_CENTRAL_DIR_HEADER_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;
const MAX_EOCD_SEARCH = 65_557;

const PROTOTYPE_POLLUTION_ATTR_RE =
  /=\s*(?:"(?:__proto__|constructor|prototype)"|'(?:__proto__|constructor|prototype)')/;
const PROTO_TOKEN_RE = /\b__proto__\b/;
const XXE_DTD_RE = /<!(?:DOCTYPE|ENTITY)\b/i;
const SQREF_ATTR_RE = /\bsqref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

function columnLettersToIndex(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    // Uppercase A-Z
    const upper = code >= 97 && code <= 122 ? code - 32 : code;
    if (upper < 65 || upper > 90) return -1;
    col = col * 26 + (upper - 64);
  }
  return col;
}

function parseCellRef(ref: string): { col: number; row: number } | null {
  const match = ref.match(/^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/);
  if (!match || !match[1] || !match[2]) return null;
  const col = columnLettersToIndex(match[1]);
  const row = Number.parseInt(match[2], 10);
  if (col < 1 || col > 16_384 || !Number.isFinite(row) || row < 1 || row > 1_048_576) {
    return null;
  }
  return { col, row };
}

function computeRangeCellCount(token: string): number {
  const trimmed = token.trim();
  if (!trimmed) return 0;

  if (!trimmed.includes(':')) {
    if (
      trimmed === '__proto__' ||
      trimmed === 'constructor' ||
      trimmed === 'prototype'
    ) {
      throw new StatementUploadSecurityError(
        'Rejected spreadsheet containing unsafe range identifier.',
        422
      );
    }
    return 1;
  }

  const parts = trimmed.split(':');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new StatementUploadSecurityError(
      'Rejected spreadsheet with malformed cell range.',
      422
    );
  }

  const start = parseCellRef(parts[0]);
  const end = parseCellRef(parts[1]);
  if (!start || !end) {
    throw new StatementUploadSecurityError(
      'Rejected spreadsheet with invalid cell range.',
      422
    );
  }

  const width = Math.abs(end.col - start.col) + 1;
  const height = Math.abs(end.row - start.row) + 1;
  return width * height;
}

function decodeXmlEntitiesForScan(xmlText: string): string {
  return xmlText.replace(/&#(?:x([0-9a-fA-F]+)|(\d+));/g, (_, hex, dec) => {
    const code = hex ? Number.parseInt(hex, 16) : Number.parseInt(dec, 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff
      ? String.fromCodePoint(code)
      : '';
  });
}

function validateXmlEntry(entryName: string, rawXmlText: string): void {
  const lowerName = entryName.toLowerCase();
  const xmlText = decodeXmlEntitiesForScan(rawXmlText);

  // OOXML explicitly forbids DTDs/external entities (XXE defense).
  if (XXE_DTD_RE.test(xmlText)) {
    throw new StatementUploadSecurityError(
      `Rejected spreadsheet XML (${entryName}) containing forbidden DTD/ENTITY declaration.`,
      422
    );
  }

  // Block prototype pollution targets in XML attributes across all XML parts
  // (e.g. CVE-2026-128336 definedName name="__proto__", CVE-2026-128337 cfRule id="__proto__").
  if (PROTOTYPE_POLLUTION_ATTR_RE.test(xmlText)) {
    throw new StatementUploadSecurityError(
      `Rejected spreadsheet XML (${entryName}) containing unsafe attribute identifier.`,
      422
    );
  }

  // Block any __proto__ identifier in structural workbook/worksheet XMLs outside sharedStrings text nodes.
  const isSharedStrings = lowerName.endsWith('sharedstrings.xml');
  if (!isSharedStrings && PROTO_TOKEN_RE.test(xmlText)) {
    throw new StatementUploadSecurityError(
      `Rejected spreadsheet XML (${entryName}) containing forbidden __proto__ token.`,
      422
    );
  }

  // Block CVE-2026-128341 DoS/OOM via gigantic dataValidation / conditionalFormatting sqref ranges.
  if (lowerName.includes('worksheets/') && lowerName.endsWith('.xml')) {
    SQREF_ATTR_RE.lastIndex = 0;
    let totalSqrefCells = 0;
    let match: RegExpExecArray | null;
    while ((match = SQREF_ATTR_RE.exec(xmlText)) !== null) {
      const sqrefValue = match[1] ?? match[2] ?? '';
      const tokens = sqrefValue.split(/\s+/);
      for (const token of tokens) {
        if (!token) continue;
        totalSqrefCells += computeRangeCellCount(token);
        if (totalSqrefCells > MAX_SQREF_CELLS_PER_SHEET) {
          throw new StatementUploadSecurityError(
            `Rejected spreadsheet worksheet (${entryName}) with excessive validation range (${totalSqrefCells} cells).`,
            422
          );
        }
      }
    }
  }
}

function findEocdOffset(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - MAX_EOCD_SEARCH);
  for (let offset = buffer.length - 22; offset >= minOffset; offset--) {
    if (buffer.readUInt32LE(offset) === ZIP_EOCD_SIG) {
      const commentLen = buffer.readUInt16LE(offset + 20);
      if (offset + 22 + commentLen === buffer.length) {
        return offset;
      }
    }
  }
  return -1;
}

/**
 * Inspects an `.xlsx` PKZIP buffer before handing it to ExcelJS:
 * - Enforces upload byte cap, ZIP entry count cap, and streaming inflate bounds (Zip Bomb defense)
 * - Blocks ZIP entry path traversal
 * - Blocks DTD/XXE declarations, `__proto__`/`constructor`/`prototype` attribute injection
 *   (CVE-2026-128336, CVE-2026-128337), and huge `sqref` OOM ranges (CVE-2026-128341)
 */
export function inspectXlsxBufferSafety(buffer: Buffer): void {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new StatementUploadSecurityError('Invalid or empty Excel (.xlsx) file.', 400);
  }

  if (buffer.length > MAX_SPREADSHEET_UPLOAD_BYTES) {
    throw new StatementUploadSecurityError(
      `Excel file exceeds maximum allowed size (${MAX_SPREADSHEET_UPLOAD_BYTES / (1024 * 1024)} MB).`,
      413
    );
  }

  if (buffer.readUInt32LE(0) !== ZIP_LOCAL_FILE_HEADER_SIG) {
    throw new StatementUploadSecurityError('Invalid Excel (.xlsx) ZIP header.', 400);
  }

  const eocdOffset = findEocdOffset(buffer);
  if (eocdOffset === -1) {
    throw new StatementUploadSecurityError('Corrupted Excel (.xlsx) ZIP directory.', 400);
  }

  const diskNumber = buffer.readUInt16LE(eocdOffset + 4);
  const cdStartDisk = buffer.readUInt16LE(eocdOffset + 6);
  const entriesOnDisk = buffer.readUInt16LE(eocdOffset + 8);
  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (
    diskNumber !== 0 ||
    cdStartDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdOffset === 0xffffffff
  ) {
    throw new StatementUploadSecurityError('Unsupported multi-disk or Zip64 spreadsheet archive.', 400);
  }

  if (totalEntries === 0 || totalEntries > MAX_ZIP_ENTRIES) {
    throw new StatementUploadSecurityError(
      `Spreadsheet contains an unsupported number of archive entries (${totalEntries}).`,
      422
    );
  }

  if (cdOffset + cdSize > eocdOffset) {
    throw new StatementUploadSecurityError('Corrupted Excel (.xlsx) central directory offsets.', 400);
  }

  let cursor = cdOffset;
  let declaredTotalBytes = 0;
  let actualTotalBytes = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > cdOffset + cdSize) {
      throw new StatementUploadSecurityError('Truncated Excel (.xlsx) ZIP central directory entry.', 400);
    }

    if (buffer.readUInt32LE(cursor) !== ZIP_CENTRAL_DIR_HEADER_SIG) {
      throw new StatementUploadSecurityError('Invalid Excel (.xlsx) ZIP central directory signature.', 400);
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localHeaderOffset === 0xffffffff
    ) {
      throw new StatementUploadSecurityError('Unsupported Zip64 entry in Excel (.xlsx) archive.', 400);
    }

    const entryRecordEnd = cursor + 46 + fileNameLen + extraLen + commentLen;
    if (entryRecordEnd > cdOffset + cdSize) {
      throw new StatementUploadSecurityError('Truncated Excel (.xlsx) ZIP entry metadata.', 400);
    }

    const entryName = buffer.toString('utf-8', cursor + 46, cursor + 46 + fileNameLen);
    cursor = entryRecordEnd;

    if (
      !entryName ||
      entryName.includes('\0') ||
      entryName.includes('\\') ||
      entryName.startsWith('/') ||
      /^[A-Za-z]:/.test(entryName) ||
      entryName.split('/').includes('..')
    ) {
      throw new StatementUploadSecurityError('Rejected Excel (.xlsx) archive with unsafe file path.', 422);
    }

    if (uncompressedSize > MAX_ENTRY_UNCOMPRESSED_BYTES) {
      throw new StatementUploadSecurityError(
        `Spreadsheet entry "${entryName}" exceeds uncompressed size limit.`,
        413
      );
    }

    declaredTotalBytes += uncompressedSize;
    if (declaredTotalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new StatementUploadSecurityError(
        'Spreadsheet total uncompressed size exceeds security limit.',
        413
      );
    }

    if (localHeaderOffset + 30 > cdOffset) {
      throw new StatementUploadSecurityError('Invalid Excel (.xlsx) local header offset.', 400);
    }
    if (buffer.readUInt32LE(localHeaderOffset) !== ZIP_LOCAL_FILE_HEADER_SIG) {
      throw new StatementUploadSecurityError('Invalid Excel (.xlsx) local entry header.', 400);
    }

    const localFnLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localFnLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > cdOffset) {
      throw new StatementUploadSecurityError('Truncated Excel (.xlsx) compressed entry payload.', 400);
    }

    if (compressionMethod !== 0 && compressionMethod !== 8) {
      throw new StatementUploadSecurityError(
        `Unsupported ZIP compression method (${compressionMethod}) in Excel (.xlsx) archive.`,
        422
      );
    }

    const payload = buffer.subarray(dataStart, dataEnd);
    let entryData: Buffer;
    if (entryName.endsWith('/') && compressedSize === 0) {
      entryData = Buffer.alloc(0);
    } else if (compressionMethod === 0) {
      entryData = payload;
    } else {
      try {
        entryData = inflateRawSync(payload, { maxOutputLength: MAX_ENTRY_UNCOMPRESSED_BYTES });
      } catch (err: any) {
        if (err?.code === 'ERR_BUFFER_TOO_LARGE') {
          throw new StatementUploadSecurityError(
            `Rejected Excel (.xlsx) archive: entry "${entryName}" decompresses beyond safe memory limit.`,
            413
          );
        }
        throw new StatementUploadSecurityError(
          `Corrupted compressed stream in Excel (.xlsx) entry "${entryName}".`,
          400
        );
      }
    }

    actualTotalBytes += entryData.length;
    if (actualTotalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new StatementUploadSecurityError(
        'Rejected Excel (.xlsx) archive exceeding total decompressed memory limit.',
        413
      );
    }

    const lowerEntry = entryName.toLowerCase();
    if (lowerEntry.endsWith('.xml') || lowerEntry.endsWith('.rels')) {
      validateXmlEntry(entryName, entryData.toString('utf-8'));
    }
  }
}

/**
 * Converts legacy binary `.xls` (BIFF) or HTML-disguised `.xls` netbanking exports
 * into a clean `.xlsx` buffer using SheetJS 0.20.3, then runs the strict `.xlsx` safety check.
 */
export function convertLegacySpreadsheetToXlsx(
  buffer: Buffer,
  fileType: 'xls-legacy' | 'html-xls'
): Buffer {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new StatementUploadSecurityError('Empty spreadsheet upload.', 400);
  }
  if (buffer.length > MAX_SPREADSHEET_UPLOAD_BYTES) {
    throw new StatementUploadSecurityError(
      `Excel file exceeds maximum allowed size (${MAX_SPREADSHEET_UPLOAD_BYTES / (1024 * 1024)} MB).`,
      413
    );
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, {
      type: 'buffer',
      cellDates: false,
      WTF: false,
    });
  } catch (err: any) {
    throw new StatementUploadSecurityError(
      `Failed to read ${fileType === 'html-xls' ? 'HTML' : 'legacy'} Excel statement: ${err?.message || 'invalid format'}`,
      422
    );
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new StatementUploadSecurityError('Uploaded spreadsheet contains no worksheets.', 422);
  }

  const out = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  const converted = Buffer.isBuffer(out) ? out : Buffer.from(out);
  inspectXlsxBufferSafety(converted);
  return converted;
}

/**
 * Safely validates and loads an `.xlsx` Buffer into an ExcelJS Workbook.
 */
export async function loadSafeExcelWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  inspectXlsxBufferSafety(buffer);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as any);
  return workbook;
}
