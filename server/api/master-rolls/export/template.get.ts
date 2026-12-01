import ExcelJS from 'exceljs';
import { defineEventHandler, setResponseHeader, createError } from 'h3';
import { requireAuthSession } from '../../../utils/auth';
import MasterRoll from '../../../models/MasterRoll';
import Wage from '../../../models/Wage';
import EmployeeSiteTransfer from '../../../models/EmployeeSiteTransfer';
import {
  MASTER_ROLL_COLUMNS,
  MASTER_ROLL_DEFAULT_CATEGORIES,
  MASTER_ROLL_STATUSES,
  type FieldRequirementTier,
} from '../../../../shared/utils/master-roll-schema';

function sanitizeDistinctStrings(items: unknown[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    if (typeof item === 'string') {
      const trimmed = item.trim();
      if (trimmed.length > 0) set.add(trimmed);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

const TIER_STYLES: Record<FieldRequirementTier, { headerBg: string; hintBg: string; hintFg: string; label: string }> = {
  required: {
    headerBg: 'FF9F1239', // Rose-800
    hintBg: 'FFFFF1F2',   // Rose-50
    hintFg: 'FF9F1239',
    label: 'REQUIRED',
  },
  recommended: {
    headerBg: 'FFB45309', // Amber-700
    hintBg: 'FFFFFBEB',   // Amber-50
    hintFg: 'FF92400E',
    label: 'RECOMMENDED (AUDIT)',
  },
  optional: {
    headerBg: 'FF334155', // Slate-700
    hintBg: 'FFF8FAFC',   // Slate-50
    hintFg: 'FF475569',
    label: 'OPTIONAL',
  },
};

function colIndexToLetter(colNum: number): string {
  let letter = '';
  let n = colNum;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    n = Math.floor((n - 1) / 26);
  }
  return letter;
}

/**
 * GET /api/master-rolls/export/template
 * Generates an upgraded enterprise Excel template with:
 * - All 24 MasterRoll fields (including Card Valid Until)
 * - Color-coded Required / Recommended / Optional indicators
 * - Row 2 format/requirement guide banner (auto-skipped on import)
 * - Text number formatting (@) on ID/phone/account/date columns to prevent Excel scientific notation
 * - Dynamic Excel dropdown lists populated from the firm's live Projects, Sites, Categories, Banks
 * - Comprehensive Field Guide & Sample Data sheet
 */
export default defineEventHandler(async (event) => {
  try {
    const user = await requireAuthSession(event);

    // Fetch firm-specific unique options for smart Excel dropdowns
    let firmProjects: string[] = [];
    let firmSites: string[] = [];
    let firmCategories: string[] = [];
    let firmBanks: string[] = [];

    if (user?.firm_id) {
      const [mrProjects, wageProjects, trProjects, mrSites, wageSites, trSites, categories, banks] = await Promise.all([
        MasterRoll.distinct('project', { firm_id: user.firm_id, project: { $nin: [null, ''] } }),
        Wage.distinct('project', { firm_id: user.firm_id, project: { $nin: [null, ''] } }),
        EmployeeSiteTransfer.distinct('to_project', { firm_id: user.firm_id, to_project: { $nin: [null, ''] } }),
        MasterRoll.distinct('site', { firm_id: user.firm_id, site: { $nin: [null, ''] } }),
        Wage.distinct('site', { firm_id: user.firm_id, site: { $nin: [null, ''] } }),
        EmployeeSiteTransfer.distinct('to_site', { firm_id: user.firm_id, to_site: { $nin: [null, ''] } }),
        MasterRoll.distinct('category', { firm_id: user.firm_id, category: { $nin: [null, ''] } }),
        MasterRoll.distinct('bank', { firm_id: user.firm_id, bank: { $nin: [null, ''] } }),
      ]);

      firmProjects = sanitizeDistinctStrings([...mrProjects, ...wageProjects, ...trProjects]);
      firmSites = sanitizeDistinctStrings([...mrSites, ...wageSites, ...trSites]);
      firmCategories = sanitizeDistinctStrings([...MASTER_ROLL_DEFAULT_CATEGORIES, ...categories.map((c: any) => String(c || '').toUpperCase())]);
      firmBanks = sanitizeDistinctStrings(banks);
    } else {
      firmCategories = [...MASTER_ROLL_DEFAULT_CATEGORIES];
    }

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Enterprise Master Roll System';
    workbook.created = new Date();

    // ── Sheet 1: Employee Import Template ─────────────────────────────────────
    const worksheet = workbook.addWorksheet('Employee Import Template', {
      views: [{ state: 'frozen', ySplit: 2 }],
    });

    worksheet.columns = MASTER_ROLL_COLUMNS.map((col) => ({
      header: col.header,
      key: col.key,
      width: col.width,
      style: col.textFormat ? { numFmt: '@' } : undefined,
    }));

    // Row 1: Color-coded headers + cell notes
    const headerRow = worksheet.getRow(1);
    headerRow.height = 30;
    MASTER_ROLL_COLUMNS.forEach((col, idx) => {
      const cell = headerRow.getCell(idx + 1);
      const theme = TIER_STYLES[col.tier];
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.headerBg } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      cell.note = `${theme.label}\n${col.rules}`;
    });

    // Row 2: Format & Requirement Hint Row (automatically skipped during import)
    const hintValues: Record<string, string> = {};
    for (const col of MASTER_ROLL_COLUMNS) {
      hintValues[col.key] = col.formatHint;
    }
    const hintRow = worksheet.addRow(hintValues);
    hintRow.height = 22;
    MASTER_ROLL_COLUMNS.forEach((col, idx) => {
      const cell = hintRow.getCell(idx + 1);
      const theme = TIER_STYLES[col.tier];
      cell.font = { bold: true, size: 8.5, color: { argb: theme.hintFg } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.hintBg } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'medium', color: { argb: 'FF94A3B8' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });

    // Sheet 3: Reference Lists (Hidden) for clean Excel dropdown validation
    const refSheet = workbook.addWorksheet('Reference Lists');
    refSheet.state = 'hidden';

    const refColumns: { name: string; values: string[]; targetKey: string; strict: boolean }[] = [
      { name: 'Statuses', values: [...MASTER_ROLL_STATUSES], targetKey: 'status', strict: true },
      { name: 'Categories', values: firmCategories, targetKey: 'category', strict: false },
      { name: 'Projects', values: firmProjects, targetKey: 'project', strict: false },
      { name: 'Sites', values: firmSites, targetKey: 'site', strict: false },
      { name: 'Banks', values: firmBanks, targetKey: 'bank', strict: false },
    ];

    const colKeyToIndex = new Map<string, number>();
    MASTER_ROLL_COLUMNS.forEach((col, idx) => colKeyToIndex.set(col.key, idx + 1));

    const refFormulas = new Map<number, { formula: string; strict: boolean }>();
    refColumns.forEach((refCol, rIdx) => {
      const excelColIdx = rIdx + 1;
      const colLetter = colIndexToLetter(excelColIdx);
      refSheet.getCell(1, excelColIdx).value = refCol.name;
      if (refCol.values.length > 0) {
        refCol.values.forEach((val, vIdx) => {
          refSheet.getCell(vIdx + 2, excelColIdx).value = val;
        });
        const targetColIdx = colKeyToIndex.get(refCol.targetKey);
        if (targetColIdx) {
          refFormulas.set(targetColIdx, {
            formula: `'Reference Lists'!$${colLetter}$2:$${colLetter}$${refCol.values.length + 1}`,
            strict: refCol.strict,
          });
        }
      }
    });

    // Pre-format data entry rows (Rows 3 to 502)
    const MAX_ENTRY_ROW = 502;
    const gridBorder = {
      top: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      left: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      bottom: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin' as const, color: { argb: 'FFE2E8F0' } },
    };

    for (let r = 3; r <= MAX_ENTRY_ROW; r++) {
      const row = worksheet.getRow(r);
      if (r <= 102) {
        row.height = 20;
      }
      MASTER_ROLL_COLUMNS.forEach((col, idx) => {
        const cIdx = idx + 1;
        const cell = row.getCell(cIdx);
        if (col.textFormat) {
          cell.numFmt = '@';
        } else if (col.key === 'p_day_wage') {
          cell.numFmt = '#,##0.00';
        } else if (col.key === 'resignation_notice_period') {
          cell.numFmt = '0';
        }

        if (r <= 102) {
          cell.border = gridBorder;
          cell.font = { size: 10, color: { argb: 'FF0F172A' } };
        }

        const dv = refFormulas.get(cIdx);
        if (dv) {
          cell.dataValidation = {
            type: 'list',
            allowBlank: true,
            showErrorMessage: dv.strict,
            errorStyle: dv.strict ? 'stop' : 'information',
            errorTitle: dv.strict ? 'Invalid Selection' : undefined,
            error: dv.strict ? 'Please select Active, Inactive, or Left.' : undefined,
            formulae: [dv.formula],
          };
        }
      });
    }

    // ── Sheet 2: Field Guide & Sample Data ────────────────────────────────────
    const guideSheet = workbook.addWorksheet('Field Guide & Sample');
    guideSheet.columns = [
      { header: 'Column Header', key: 'header', width: 26 },
      { header: 'Requirement Tier', key: 'tier', width: 22 },
      { header: 'Validation Rules & Format', key: 'rules', width: 64 },
      { header: 'Valid Sample Value', key: 'sample', width: 32 },
    ];

    const guideHeader = guideSheet.getRow(1);
    guideHeader.height = 28;
    guideHeader.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    guideHeader.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    guideHeader.alignment = { vertical: 'middle', horizontal: 'center' };

    MASTER_ROLL_COLUMNS.forEach((col) => {
      const theme = TIER_STYLES[col.tier];
      const row = guideSheet.addRow({
        header: col.header,
        tier: theme.label,
        rules: col.rules,
        sample: col.sampleValue === '' ? '(Leave blank for Active employees)' : col.sampleValue,
      });
      row.height = 22;
      const tierCell = row.getCell(2);
      tierCell.font = { bold: true, size: 9.5, color: { argb: theme.hintFg } };
      tierCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: theme.hintBg } };
      tierCell.alignment = { vertical: 'middle', horizontal: 'center' };

      row.eachCell((c, cIdx) => {
        if (cIdx !== 2) {
          c.font = { size: 9.5, color: { argb: 'FF1E293B' } };
          c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        }
        if (cIdx === 4 && col.textFormat) {
          c.numFmt = '@';
        }
        c.border = gridBorder;
      });
    });

    // Add instructions footer note on Sheet 2
    guideSheet.addRow([]);
    const noteRow = guideSheet.addRow([
      'IMPORT TIPS:',
      'Start entering employee rows on Row 3 of "Employee Import Template". Do NOT rename Row 1 headers. Row 2 hints are automatically skipped during import.',
    ]);
    noteRow.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF0F766E' } };
    noteRow.getCell(2).font = { italic: true, size: 10, color: { argb: 'FF334155' } };

    const buffer = await workbook.xlsx.writeBuffer();
    setResponseHeader(
      event,
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    setResponseHeader(event, 'Content-Disposition', 'attachment; filename="MasterRoll_Template.xlsx"');

    return buffer;
  } catch (error: any) {
    console.error('Export template error:', error);
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || 'Error exporting template',
    });
  }
});
