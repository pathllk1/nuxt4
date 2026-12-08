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
    const paymentId = getRouterParam(event, 'paymentId');
    if (!docId || !isValidUuid(paymentId)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid Document ID and Payment ID are required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    await assertFirmDocument(sql, docId, firmId);

    const [existingPayment] = await sql`
      SELECT * FROM document_payments
      WHERE id = ${paymentId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;
    if (!existingPayment) {
      throw createError({ statusCode: 404, statusMessage: 'Payment record not found' });
    }

    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const paymentDate = fields.paymentDate !== undefined || fields.payment_date !== undefined
      ? toYmdDate(fields.paymentDate ?? fields.payment_date)
      : toYmdDate(existingPayment.payment_date);
    const amount = fields.amount !== undefined ? roundMoney(fields.amount) : roundMoney(existingPayment.amount);
    const paymentMode = fields.paymentMode !== undefined || fields.payment_mode !== undefined
      ? (String(fields.paymentMode ?? fields.payment_mode ?? 'Bank / NEFT').trim() || 'Bank / NEFT')
      : existingPayment.payment_mode;
    const referenceNo = fields.referenceNo !== undefined || fields.reference_no !== undefined
      ? (String(fields.referenceNo ?? fields.reference_no ?? '').trim() || null)
      : existingPayment.reference_no;
    const remarks = fields.remarks !== undefined
      ? (String(fields.remarks || '').trim() || null)
      : existingPayment.remarks;

    let runningBillId: string | null = existingPayment.running_bill_id || null;
    if (fields.runningBillId !== undefined || fields.running_bill_id !== undefined) {
      const rawBillId = fields.runningBillId ?? fields.running_bill_id;
      if (rawBillId === null || String(rawBillId).trim() === '') {
        runningBillId = null;
      } else {
        const candidate = String(rawBillId).trim();
        if (!isValidUuid(candidate)) {
          throw createError({ statusCode: 400, statusMessage: 'Invalid running bill ID' });
        }
        const [bill] = await sql`
          SELECT id FROM document_running_bills
          WHERE id = ${candidate} AND document_id = ${docId} AND firm_id = ${firmId}
        `;
        if (!bill) {
          throw createError({ statusCode: 404, statusMessage: 'Selected running bill not found on this Work Order' });
        }
        runningBillId = bill.id;
      }
    }

    if (!paymentDate || !Number.isFinite(amount) || amount <= 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Valid payment date and positive amount are required',
      });
    }

    const fileUrl = attachment.hasNewFile ? attachment.fileUrl : existingPayment.file_url;
    const fileName = attachment.hasNewFile ? attachment.fileName : existingPayment.file_name;
    const fileSize = attachment.hasNewFile ? attachment.fileSize : existingPayment.file_size;
    const fileType = attachment.hasNewFile ? attachment.fileType : existingPayment.file_type;

    await sql`
      UPDATE document_payments SET
        running_bill_id = ${runningBillId},
        payment_date = ${paymentDate},
        amount = ${amount},
        payment_mode = ${paymentMode},
        reference_no = ${referenceNo},
        remarks = ${remarks},
        file_url = ${fileUrl},
        file_name = ${fileName},
        file_size = ${fileSize},
        file_type = ${fileType},
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${paymentId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_PAYMENTS_PUT] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to update payment',
    });
  }
});
