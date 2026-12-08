import ExcelJS from 'exceljs';
import { setHeader, type H3Event } from 'h3';
import {
  formatIstTimestamp,
  sanitizeExportFilename,
  sanitizeSpreadsheetCell,
} from '../../../shared/utils/export-safety';

export function createAdminWorkbook(creator = 'BusinessPro Suite — SuperAdmin'): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = creator;
  workbook.created = new Date();
  workbook.modified = new Date();
  return workbook;
}

export function addAdminBanner(
  ws: ExcelJS.Worksheet,
  options: {
    title: string;
    subtitle?: string;
    exportedBy?: string;
    colCount: number;
  }
): number {
  const lastCol = Math.max(options.colCount, 2);
  ws.mergeCells(1, 1, 1, lastCol);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = options.title;
  titleCell.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(2, 1, 2, lastCol);
  const subCell = ws.getCell(2, 1);
  const metaParts = [
    options.subtitle || '',
    options.exportedBy ? `Exported by: ${options.exportedBy}` : '',
    `Generated: ${formatIstTimestamp(new Date())}`,
  ].filter(Boolean);
  subCell.value = metaParts.join('  |  ');
  subCell.font = { name: 'Segoe UI', size: 9, italic: true, color: { argb: 'FF475569' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;
  return 4; // Next row index for table headers
}

export function styleTableHeaderRow(row: ExcelJS.Row, colCount: number): void {
  row.height = 24;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E293B' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } },
    };
  }
}

export function addSanitizedTableRows(
  ws: ExcelJS.Worksheet,
  startRowIdx: number,
  rows: unknown[][]
): void {
  const thinBorder = { style: 'thin' as const, color: { argb: 'FFE2E8F0' } };

  rows.forEach((rawRow, idx) => {
    const row = ws.getRow(startRowIdx + idx);
    row.height = 20;
    const isEven = idx % 2 === 0;
    const fill = {
      type: 'pattern' as const,
      pattern: 'solid' as const,
      fgColor: { argb: isEven ? 'FFFFFFFF' : 'FFF8FAFC' },
    };

    rawRow.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = sanitizeSpreadsheetCell(val);
      cell.font = { name: 'Segoe UI', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.fill = fill;
      cell.border = { top: thinBorder, bottom: thinBorder, left: thinBorder, right: thinBorder };
      cell.alignment = {
        vertical: 'middle',
        horizontal: typeof val === 'number' ? 'right' : 'left',
      };
    });
  });
}

export function autoFitWorksheetColumns(
  ws: ExcelJS.Worksheet,
  minWidth = 12,
  maxWidth = 48,
  headerRowIdx = 4
): void {
  ws.columns.forEach((column: any) => {
    let maxLen = minWidth;
    column.eachCell({ includeEmpty: false }, (cell: ExcelJS.Cell) => {
      if (Number((cell as any).row) < headerRowIdx) return;
      const text = cell.value ? String(cell.value) : '';
      if (text.length + 3 > maxLen) {
        maxLen = Math.min(text.length + 3, maxWidth);
      }
    });
    column.width = maxLen;
  });
}

export async function sendExcelResponse(
  event: H3Event,
  workbook: ExcelJS.Workbook,
  filenameBase: string
): Promise<Buffer> {
  const safeName = sanitizeExportFilename(filenameBase, 'superadmin_export');
  const buffer = Buffer.from((await workbook.xlsx.writeBuffer()) as ArrayBuffer);
  setHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  setHeader(event, 'Content-Disposition', `attachment; filename="${safeName}.xlsx"`);
  setHeader(event, 'Cache-Control', 'private, no-store');
  setHeader(event, 'X-Content-Type-Options', 'nosniff');
  return buffer;
}

export function sendCsvResponse(event: H3Event, csvContent: string, filenameBase: string): string {
  const safeName = sanitizeExportFilename(filenameBase, 'superadmin_export');
  setHeader(event, 'Content-Type', 'text/csv; charset=utf-8');
  setHeader(event, 'Content-Disposition', `attachment; filename="${safeName}.csv"`);
  setHeader(event, 'Cache-Control', 'private, no-store');
  setHeader(event, 'X-Content-Type-Options', 'nosniff');
  return `\uFEFF${csvContent}`;
}

export function sendJsonExportResponse(event: H3Event, data: unknown, filenameBase: string): string {
  const safeName = sanitizeExportFilename(filenameBase, 'superadmin_export');
  setHeader(event, 'Content-Type', 'application/json; charset=utf-8');
  setHeader(event, 'Content-Disposition', `attachment; filename="${safeName}.json"`);
  setHeader(event, 'Cache-Control', 'private, no-store');
  setHeader(event, 'X-Content-Type-Options', 'nosniff');
  return JSON.stringify(data, null, 2);
}
