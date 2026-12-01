import { defineEventHandler, readBody, createError } from 'h3';
import MasterRoll from '../../models/MasterRoll';
import { requireAuthSession } from '../../utils/auth';
import { pickMasterRollFields } from '../../utils/master-roll-fields';
import {
  normalizeMasterRollImportRow,
  validateNormalizedMasterRollRow,
} from '../../../shared/utils/master-roll-schema';

export default defineEventHandler(async (event) => {
  try {
    const user = await requireAuthSession(event);
    if (!user?.firm_id) {
      throw createError({ statusCode: 400, statusMessage: 'Firm context required' });
    }

    const body = await readBody(event);
    const employees = body?.employees || [];

    if (!Array.isArray(employees) || employees.length === 0) {
      throw createError({ statusCode: 400, statusMessage: 'No employees provided' });
    }

    const prepared = employees.map((raw: any, index: number) => {
      const rowNum = typeof raw?._rowNumber === 'number' ? raw._rowNumber : index + 1;
      const normalized = normalizeMasterRollImportRow(raw || {});
      return { rowNum, raw, normalized };
    });

    const candidateAadhars = Array.from(
      new Set(
        prepared
          .map((p) => p.normalized.aadhar)
          .filter((a): a is string => typeof a === 'string' && a.length > 0)
      )
    );

    const existingDocs = candidateAadhars.length > 0
      ? await MasterRoll.find({
          firm_id: user.firm_id,
          aadhar: { $in: candidateAadhars },
        })
          .select('aadhar')
          .lean()
      : [];

    const existingAadharSet = new Set(existingDocs.map((d) => String(d.aadhar)));
    const seenInBatch = new Set<string>();

    let imported = 0;
    let failed = 0;
    const errors: Array<{ row: number; employee: string; aadhar: string; error: string }> = [];

    for (const { rowNum, raw, normalized } of prepared) {
      const empName = normalized.employee_name || raw?.employee_name || 'Unknown';
      const empAadhar = normalized.aadhar || raw?.aadhar || '';

      try {
        const valRes = validateNormalizedMasterRollRow(normalized);
        if (!valRes.valid) {
          throw new Error(valRes.errors.join('; '));
        }

        if (normalized.aadhar) {
          if (seenInBatch.has(normalized.aadhar)) {
            throw new Error(`Duplicate Aadhaar (${normalized.aadhar}) within import batch`);
          }
          if (existingAadharSet.has(normalized.aadhar)) {
            throw new Error(`Employee with Aadhaar ${normalized.aadhar} already exists`);
          }
        }

        await MasterRoll.create({
          ...pickMasterRollFields(normalized),
          firm_id: user.firm_id,
          created_by: user._id,
          updated_by: user._id,
        });

        if (normalized.aadhar) {
          seenInBatch.add(normalized.aadhar);
          existingAadharSet.add(normalized.aadhar);
        }
        imported++;
      } catch (err: any) {
        failed++;
        const message =
          err?.code === 11000
            ? `Employee with Aadhaar ${empAadhar || '(duplicate)'} already exists`
            : err?.message || 'Import failed';
        errors.push({
          row: rowNum,
          employee: String(empName),
          aadhar: String(empAadhar),
          error: message,
        });
      }
    }

    return {
      success: true,
      message: `Import complete: ${imported} imported, ${failed} failed`,
      data: {
        imported,
        failed,
        total: employees.length,
        errors,
      },
    };
  } catch (error: any) {
    console.error('Bulk import master-rolls error:', error);
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || 'Error importing employees',
    });
  }
});
