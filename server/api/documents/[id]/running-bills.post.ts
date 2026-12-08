import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../../utils/auth';
import {
  assertFirmDocument,
  fetchDocumentDetail,
  parseRequestFieldsAndFile,
  requireDocumentsSql,
} from '../../../utils/documents-db';
import { roundMoney, toYmdDate } from '../../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const docId = getRouterParam(event, 'id');
    if (!docId) {
      throw createError({ statusCode: 400, statusMessage: 'Document ID is required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);
    const userId = String(session._id);

    await assertFirmDocument(sql, docId, firmId);
    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const billNo = String(fields.billNo ?? fields.bill_no ?? '').trim();
    const billDate = toYmdDate(fields.billDate ?? fields.bill_date);
    const billAmount = roundMoney(fields.billAmount ?? fields.bill_amount ?? 0);
    const remarks = fields.remarks ? String(fields.remarks).trim() || null : null;

    if (!billNo || !billDate || !Number.isFinite(billAmount) || billAmount < 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Running bill number, valid date, and non-negative amount are required',
      });
    }

    await sql`
      INSERT INTO document_running_bills (
        document_id, firm_id, bill_no, bill_date, bill_amount, remarks,
        file_url, file_name, file_size, file_type, created_by
      ) VALUES (
        ${docId}, ${firmId}, ${billNo}, ${billDate}, ${billAmount}, ${remarks},
        ${attachment.fileUrl}, ${attachment.fileName}, ${attachment.fileSize}, ${attachment.fileType}, ${userId}
      )
    `;

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_RA_BILLS_POST] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to add running bill',
    });
  }
});
