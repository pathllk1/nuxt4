import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';

import {
  MASTER_ROLL_COLUMNS,
  MASTER_ROLL_REQUIRED_KEYS,
  isTemplateHintRow,
  mapRawExcelRowToEmployee,
  normalizeMasterRollDate,
  normalizeMasterRollImportRow,
  resolveMasterRollFieldKey,
  validateNormalizedMasterRollRow,
} from '../../shared/utils/master-roll-schema.ts';

describe('Master Roll Schema & Bulk Import Helpers', () => {
  it('defines all 24 MasterRoll fields including card_valid_until and distinguishes required vs optional', () => {
    assert.equal(MASTER_ROLL_COLUMNS.length, 24);
    assert.ok(MASTER_ROLL_COLUMNS.some((c) => c.key === 'card_valid_until'));
    assert.deepEqual(MASTER_ROLL_REQUIRED_KEYS, [
      'employee_name',
      'father_husband_name',
      'date_of_birth',
      'aadhar',
      'phone_no',
      'address',
      'bank',
      'account_no',
      'ifsc',
      'date_of_joining',
    ]);
  });

  it('resolves upgraded headers, legacy headers, export headers, and raw keys', () => {
    assert.equal(resolveMasterRollFieldKey('Employee Name *'), 'employee_name');
    assert.equal(resolveMasterRollFieldKey('Employee Name'), 'employee_name');
    assert.equal(resolveMasterRollFieldKey('Aadhar *'), 'aadhar');
    assert.equal(resolveMasterRollFieldKey('Aadhaar Number'), 'aadhar');
    assert.equal(resolveMasterRollFieldKey('Card Valid Until'), 'card_valid_until');
    assert.equal(resolveMasterRollFieldKey('I-Card Valid Until'), 'card_valid_until');
    assert.equal(resolveMasterRollFieldKey('Notice Period (Days)'), 'resignation_notice_period');
    assert.equal(resolveMasterRollFieldKey('S.No'), null);
  });

  it('normalizes dates in YYYY-MM-DD and DD-MM-YYYY without shifting days', () => {
    assert.equal(normalizeMasterRollDate('1992-08-15'), '1992-08-15');
    assert.equal(normalizeMasterRollDate('15-08-1992'), '1992-08-15');
    assert.equal(normalizeMasterRollDate('5/8/1992'), '1992-08-05');
    assert.equal(normalizeMasterRollDate('2025-04-01T00:00:00.000Z'), '2025-04-01');
  });

  it('detects template hint row and skips it cleanly', () => {
    const hintRow: Record<string, string> = {};
    for (const col of MASTER_ROLL_COLUMNS) {
      hintRow[col.header] = col.formatHint;
    }
    const mapped = mapRawExcelRowToEmployee(hintRow);
    assert.equal(isTemplateHintRow(mapped), true);

    const normalRow = mapRawExcelRowToEmployee({
      'Employee Name *': 'Ramesh Kumar',
      'Aadhar *': '348291047562',
    });
    assert.equal(isTemplateHintRow(normalRow), false);
  });

  it('normalizes spaces, uppercase codes, numeric trailing .0, and auto-sets Left when exit date is provided', () => {
    const mapped = mapRawExcelRowToEmployee({
      'Employee Name *': '  Ramesh Kumar  ',
      'Father/Husband Name *': 'Suresh Kumar',
      'Date of Birth *': '15-08-1992',
      'Aadhar *': '3482 9104 7562',
      'Phone No *': '9835412076.0',
      'Address *': 'Bokaro, Jharkhand',
      'Bank *': 'State Bank of India',
      'Account No *': '30987654321',
      'IFSC *': ' sbin0001234 ',
      'Date of Joining *': '2025-04-01',
      'PAN': 'abcde1234f',
      'Category': 'skilled',
      'Card Valid Until': '2027-03-31',
      'Date of Exit': '2026-01-15',
      'Status': 'Active',
    });

    const normalized = normalizeMasterRollImportRow(mapped);
    assert.equal(normalized.employee_name, 'Ramesh Kumar');
    assert.equal(normalized.date_of_birth, '1992-08-15');
    assert.equal(normalized.aadhar, '348291047562');
    assert.equal(normalized.phone_no, '9835412076');
    assert.equal(normalized.ifsc, 'SBIN0001234');
    assert.equal(normalized.pan, 'ABCDE1234F');
    assert.equal(normalized.category, 'SKILLED');
    assert.equal(normalized.card_valid_until, '2027-03-31');
    assert.equal(normalized.status, 'Left');
    assert.equal(normalized.p_day_wage, undefined);

    const validation = validateNormalizedMasterRollRow(normalized);
    assert.equal(validation.valid, true);
    assert.deepEqual(validation.errors, []);
  });

  it('validates sample row from MASTER_ROLL_COLUMNS with zero errors and rejects missing/invalid rows', () => {
    const sampleRaw: Record<string, any> = {};
    for (const col of MASTER_ROLL_COLUMNS) {
      sampleRaw[col.header] = col.sampleValue;
    }
    const sampleNormalized = normalizeMasterRollImportRow(mapRawExcelRowToEmployee(sampleRaw));
    const sampleRes = validateNormalizedMasterRollRow(sampleNormalized);
    assert.equal(sampleRes.valid, true, `Expected sample row valid, got: ${sampleRes.errors.join('; ')}`);

    // Missing required fields & placeholder N/A address
    const badNormalized = normalizeMasterRollImportRow({
      employee_name: 'Test User',
      address: 'N/A',
      aadhar: '123456789012', // invalid start digit 1 + sequential
      phone_no: '1234567890', // invalid start digit 1
      date_of_birth: '2015-01-01', // underage
      date_of_joining: '2025-01-01',
      date_of_exit: '2024-01-01', // before joining
    });
    const badRes = validateNormalizedMasterRollRow(badNormalized);
    assert.equal(badRes.valid, false);
    assert.ok(badRes.errors.some((e) => e.includes('Permanent Address is required')));
    assert.ok(badRes.errors.some((e) => e.includes('Aadhaar')));
    assert.ok(badRes.errors.some((e) => e.includes('Phone No')));
    assert.ok(badRes.errors.some((e) => e.includes('below statutory minimum')));
    assert.ok(badRes.errors.some((e) => e.includes('Exit cannot be before Date of Joining')));
  });

  it('round-trips Excel workbook with hidden Reference Lists and serial date codes accurately', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Employee Import Template');
    const ref = wb.addWorksheet('Reference Lists');
    ref.state = 'hidden';
    ref.getColumn(1).values = ['Statuses', 'Active', 'Inactive', 'Left'];

    ws.columns = MASTER_ROLL_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
    const hint: Record<string, string> = {};
    const sample: Record<string, any> = {};
    for (const col of MASTER_ROLL_COLUMNS) {
      hint[col.key] = col.formatHint;
      sample[col.key] = col.key === 'date_of_birth' ? new Date(Date.UTC(1992, 7, 15)) : col.sampleValue;
    }
    ws.addRow(hint);
    ws.addRow(sample);

    const buf = await wb.xlsx.writeBuffer();
    const xwb = XLSX.read(buf, { type: 'buffer', cellDates: false });
    const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(xwb.Sheets['Employee Import Template']!, {
      defval: '',
      raw: true,
    });

    const parsed: any[] = [];
    const ssf = (XLSX as any).SSF || (XLSX as any).default?.SSF;
    for (const r of rawRows) {
      const mapped = mapRawExcelRowToEmployee(r);
      if (isTemplateHintRow(mapped)) continue;
      if (typeof mapped.date_of_birth === 'number') {
        const d = ssf.parse_date_code(mapped.date_of_birth);
        mapped.date_of_birth = `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
      }
      parsed.push(normalizeMasterRollImportRow(mapped));
    }

    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].date_of_birth, '1992-08-15');
    assert.equal(validateNormalizedMasterRollRow(parsed[0]).valid, true);
  });
});
