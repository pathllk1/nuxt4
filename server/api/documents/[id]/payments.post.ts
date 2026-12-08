import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../../utils/auth';
import {
  assertFirmDocument,
  fetchDocumentDetail,
  isValidUuid,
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

    const paymentDate = toYmdDate(fields.paymentDate ?? fields.payment_date);
    const amount = roundMoney(fields.amount ?? 0);
    const paymentMode = String(fields.paymentMode ?? fields.payment_mode ?? 'Bank / NEFT').trim() || 'Bank / NEFT';
    const referenceNo = fields.referenceNo ?? fields.reference_no ? String(fields.referenceNo ?? fields.reference_no).trim() || null : null;
    const remarks = fields.remarks ? String(fields.remarks).trim() || null : null;

    const rawBillId = fields.runningBillId ?? fields.running_bill_id;
    let runningBillId: string | null = null;
    if (rawBillId !== undefined && rawBillId !== null && String(rawBillId).trim() !== '') {
      const candidate = String(rawBillId).trim();
      if (!isValidUuid(candidate)) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid running bill ID' });
      }
      const [bill] = await sql`
        SELECT id FROM document_running_bills
        WHERE id = ${candidate} AND document_id = ${docId} AND firm_id = ${firmId}
      `;
      if (!bill) {
        throw createError({ statusCode: 404, statusMessage: 'Selected running bill was not found on this Work Order' });
      }
      runningBillId = bill.id;
    }

    if (!paymentDate || !Number.isFinite(amount) || amount <= 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Valid payment date and positive amount are required',
      });
    }

    await sql`
      INSERT INTO document_payments (
        document_id, running_bill_id, firm_id, payment_date, amount,
        payment_mode, reference_no, remarks,
        file_url, file_name, file_size, file_type, created_by
      ) VALUES (
        ${docId}, ${runningBillId}, ${firmId}, ${paymentDate}, ${amount},
        ${paymentMode}, ${referenceNo}, ${remarks},
        ${attachment.fileUrl}, ${attachment.fileName}, ${attachment.fileSize}, ${attachment.fileType}, ${userId}
      )
    `;

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_PAYMENTS_POST] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to record payment',
    });
  }
});
