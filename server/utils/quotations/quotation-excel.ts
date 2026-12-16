import ExcelJS from 'exceljs';
import { loadSafeExcelWorkbook } from '../statementParser/safeExcelLoader';
import {
  extractCellText,
  parseNumericCell,
  createDynamicTableNode,
  resolveActiveQuotationTerms,
  type ProseMirrorNode,
  type TableColumnRoles,
} from '../../../shared/utils/quotation-doc';
import { resolveQuotationTotals } from './quotation-summary';

const MAX_IMPORT_ROWS = 400;
const MAX_IMPORT_COLS = 25;

function colIndexToLetter(zeroBased: number): string {
  let n = zeroBased + 1;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

function collectTables(node: ProseMirrorNode, out: ProseMirrorNode[] = []): ProseMirrorNode[] {
  if (node.type === 'table') {
    out.push(node);
    return out;
  }
  if (Array.isArray(node.content)) {
    for (const child of node.content) {
      collectTables(child, out);
    }
  }
  return out;
}

/**
 * Exports all tables from a dynamic quotation body to an .xlsx workbook.
 * BOQ-tagged tables include live Excel formulas (=Qty*Rate, =SUM(...)).
 */
export async function exportQuotationToExcelBuffer(quotation: any, firm: any): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = String(firm?.name || 'ERP');
  wb.created = new Date();

  const tables = collectTables(quotation.body_doc || { type: 'doc', content: [] });
  const overview = wb.addWorksheet('Quotation');

  overview.addRow([String(firm?.name || firm?.legal_name || 'Quotation')]).font = { bold: true, size: 14 };
  overview.addRow([
    `${quotation.doc_kind || 'QUOTATION'} #`,
    `${quotation.quotation_no}${quotation.revision_no > 0 ? ` (Rev ${quotation.revision_no})` : ''}`,
    'Date',
    quotation.issue_date || '',
  ]);
  overview.addRow([
    'Customer',
    quotation.customer_snapshot?.company || quotation.customer_snapshot?.name || '',
    'Subject',
    quotation.subject || '',
  ]);
  overview.addRow([]);

  if (tables.length === 0) {
    overview.addRow(['No tabular schedules in this quotation body.']);
  }

  tables.forEach((tableNode, tableIdx) => {
    const sheet = tableIdx === 0 ? overview : wb.addWorksheet(`Schedule ${tableIdx + 1}`);
    const isBoq = tableNode.attrs?.tableMode === 'boq';
    const roles: TableColumnRoles = tableNode.attrs?.columnRoles || {};
    const trList = (tableNode.content || []).filter(n => n.type === 'tableRow');

    const startRowNum = sheet.rowCount + 1;
    let dataStartRow = 0;
    let dataEndRow = 0;

    trList.forEach((tr, rIdx) => {
      const cells = tr.content || [];
      const rowValues: any[] = [];
      let colCursor = 0;

      for (const cell of cells) {
        const text = extractCellText(cell);
        const span = Math.max(1, Number(cell.attrs?.colspan || 1));
        const num = cell.type === 'tableHeader' ? null : parseNumericCell(text);
        rowValues[colCursor] = num !== null && !/[a-zA-Z]/.test(text.replace(/INR|Rs/gi, '')) ? num : text;
        colCursor += span;
      }

      const excelRow = sheet.addRow(rowValues);
      const isHeader = cells.length > 0 && cells.every(c => c.type === 'tableHeader');
      const isSectionHeader = tr.attrs?.rowRole === 'section_header';
      const isTotalRow = tr.attrs?.rowRole === 'total_row';

      if (isHeader) {
        excelRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
        dataStartRow = excelRow.number + 1;
      } else if (isSectionHeader) {
        excelRow.font = { bold: true };
        excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      } else if (isTotalRow) {
        excelRow.font = { bold: true };
        excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      } else if (
        isBoq &&
        typeof roles.qtyCol === 'number' &&
        typeof roles.rateCol === 'number' &&
        typeof roles.amountCol === 'number'
      ) {
        const qtyNum = parseNumericCell(extractCellText(cells[roles.qtyCol]));
        const rateNum = parseNumericCell(extractCellText(cells[roles.rateCol]));
        if (qtyNum !== null && rateNum !== null) {
          const qtyRef = `${colIndexToLetter(roles.qtyCol)}${excelRow.number}`;
          const rateRef = `${colIndexToLetter(roles.rateCol)}${excelRow.number}`;
          const safeFormula =
            typeof roles.discCol === 'number'
              ? `${qtyRef}*${rateRef}*(1-${colIndexToLetter(roles.discCol)}${excelRow.number}/100)`
              : `${qtyRef}*${rateRef}`;
          excelRow.getCell(roles.amountCol + 1).value = {
            formula: safeFormula,
            result: qtyNum * rateNum * (1 - (typeof roles.discCol === 'number' ? parseNumericCell(extractCellText(cells[roles.discCol])) || 0 : 0) / 100),
          };
          dataEndRow = excelRow.number;
        }
      }

      if (rIdx === 0 && !isHeader) {
        dataStartRow = startRowNum;
      }
    });

    const hasExplicitTotalRow = trList.some(tr => tr.attrs?.rowRole === 'total_row');
    if (
      !hasExplicitTotalRow &&
      isBoq &&
      typeof roles.amountCol === 'number' &&
      dataStartRow > 0 &&
      dataEndRow >= dataStartRow
    ) {
      const amtLetter = colIndexToLetter(roles.amountCol);
      const totalRow = sheet.addRow([]);
      totalRow.getCell(Math.max(1, roles.amountCol)).value = 'Schedule Total';
      totalRow.getCell(roles.amountCol + 1).value = { formula: `SUM(${amtLetter}${dataStartRow}:${amtLetter}${dataEndRow})` };
      totalRow.font = { bold: true };
    }

    sheet.columns.forEach(col => {
      col.width = 22;
    });
  });

  const totals = resolveQuotationTotals(quotation.body_doc, quotation.summary_config);
  if (totals.enabled) {
    overview.addRow([]);
    overview.addRow(['Subtotal', totals.subtotal]);
    if (totals.cgst > 0) overview.addRow(['CGST', totals.cgst]);
    if (totals.sgst > 0) overview.addRow(['SGST', totals.sgst]);
    if (totals.igst > 0) overview.addRow(['IGST', totals.igst]);
    const grandRow = overview.addRow(['Grand Total', totals.grandTotal]);
    grandRow.font = { bold: true };
  }

  const activeTerms = resolveActiveQuotationTerms(quotation.terms_config);
  if (activeTerms.length > 0) {
    const termsHeading =
      typeof quotation.terms_config?.heading === 'string' && quotation.terms_config.heading.trim()
        ? quotation.terms_config.heading.trim()
        : 'Terms & Conditions';
    const mergeEndCol = Math.min(12, Math.max(4, overview.columnCount || 4));

    overview.addRow([]);
    const hdrRow = overview.addRow([termsHeading.toUpperCase()]);
    hdrRow.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
    hdrRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    overview.mergeCells(hdrRow.number, 1, hdrRow.number, mergeEndCol);

    activeTerms.forEach((term, idx) => {
      const lineText = `${idx + 1}. ${term.formatted}`;
      const row = overview.addRow([lineText]);
      overview.mergeCells(row.number, 1, row.number, mergeEndCol);
      row.font = { size: 10, color: { argb: 'FF334155' } };
      row.alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
      const estimatedLines = Math.max(1, Math.ceil(lineText.length / (mergeEndCol * 18)));
      row.height = Math.max(18, estimatedLines * 15);
    });
  }

  const arrBuf = await wb.xlsx.writeBuffer();
  return Buffer.from(arrBuf);
}

function cellValueToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return String(val.result);
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map(r => r.text).join('');
    }
    if ('text' in val) return String(val.text);
    if (val instanceof Date) return val.toISOString().slice(0, 10);
  }
  return String(val).trim();
}

/**
 * Safely imports an Excel buffer into a ProseMirror dynamic table node.
 */
export async function importExcelBufferToProsemirrorTable(buffer: Buffer): Promise<{
  sheetName: string;
  rowCount: number;
  colCount: number;
  tableNode: ProseMirrorNode;
}> {
  const wb = await loadSafeExcelWorkbook(buffer);
  const ws = wb.worksheets.find(s => s.actualRowCount > 0) || wb.worksheets[0];
  if (!ws || ws.actualRowCount === 0) {
    throw new Error('The uploaded Excel file does not contain any populated rows.');
  }

  const rawRows: string[][] = [];
  let maxCols = 0;

  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber > MAX_IMPORT_ROWS || rawRows.length >= MAX_IMPORT_ROWS) return;
    const vals: string[] = [];
    const colLimit = Math.min(MAX_IMPORT_COLS, Math.max(row.cellCount, row.actualCellCount));
    for (let c = 1; c <= colLimit; c++) {
      vals.push(cellValueToString(row.getCell(c).value));
    }
    while (vals.length > 0 && vals[vals.length - 1] === '') {
      vals.pop();
    }
    if (vals.some(v => v !== '')) {
      maxCols = Math.max(maxCols, vals.length);
      rawRows.push(vals);
    }
  });

  if (rawRows.length === 0 || maxCols === 0) {
    throw new Error('No non-empty cells found in the worksheet.');
  }

  const headers = Array.from({ length: maxCols }, (_, i) => rawRows[0]![i] || `Col ${i + 1}`);
  const bodyRows = rawRows.slice(1).map(r => Array.from({ length: maxCols }, (_, i) => r[i] || ''));

  const tableNode = createDynamicTableNode({
    headers,
    rows: bodyRows.length > 0 ? bodyRows : [Array(maxCols).fill('')],
    tableMode: 'plain',
  });

  return {
    sheetName: ws.name,
    rowCount: rawRows.length,
    colCount: maxCols,
    tableNode,
  };
}
