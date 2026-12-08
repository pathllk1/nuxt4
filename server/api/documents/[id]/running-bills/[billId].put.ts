import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../../../utils/auth';
import {
  assertFirmDocument,
  fetchDocumentDetail,
  isValidUuid,
  parseRequestFieldsAndFile,
  requireDocumentsSql,
} from '../../../../utils/documents-db';
import { roundMoney, toYmdDate } from '../../../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const docId = getRouterParam(event, 'id');
    const billId = getRouterParam(event, 'billId');
    if (!docId || !isValidUuid(billId)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid Document ID and Bill ID are required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    await assertFirmDocument(sql, docId, firmId);

    const [existingBill] = await sql`
      SELECT * FROM document_running_bills
      WHERE id = ${billId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;
    if (!existingBill) {
      throw createError({ statusCode: 404, statusMessage: 'Running bill not found' });
    }

    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const billNo = fields.billNo !== undefined || fields.bill_no !== undefined
      ? String(fields.billNo ?? fields.bill_no ?? '').trim()
      : existingBill.bill_no;
    const billDate = fields.billDate !== undefined || fields.bill_date !== undefined
      ? toYmdDate(fields.billDate ?? fields.bill_date)
      : toYmdDate(existingBill.bill_date);
    const billAmount = fields.billAmount !== undefined || fields.bill_amount !== undefined
      ? roundMoney(fields.billAmount ?? fields.bill_amount)
      : roundMoney(existingBill.bill_amount);
    const remarks = fields.remarks !== undefined
      ? (String(fields.remarks || '').trim() || null)
      : existingBill.remarks;

    if (!billNo || !billDate || !Number.isFinite(billAmount) || billAmount < 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Running bill number, valid date, and non-negative amount are required',
      });
    }

    const fileUrl = attachment.hasNewFile ? attachment.fileUrl : existingBill.file_url;
    const fileName = attachment.hasNewFile ? attachment.fileName : existingBill.file_name;
    const fileSize = attachment.hasNewFile ? attachment.fileSize : existingBill.file_size;
    const fileType = attachment.hasNewFile ? attachment.fileType : existingBill.file_type;

    await sql`
      UPDATE document_running_bills SET
        bill_no = ${billNo},
        bill_date = ${billDate},
        bill_amount = ${billAmount},
        remarks = ${remarks},
        file_url = ${fileUrl},
        file_name = ${fileName},
        file_size = ${fileSize},
        file_type = ${fileType},
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${billId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_RA_BILLS_PUT] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to update running bill',
    });
  }
});
