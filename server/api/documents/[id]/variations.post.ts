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

    const parentDoc = await assertFirmDocument(sql, docId, firmId);
    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const variationNo = String(fields.variationNo ?? fields.variation_no ?? '').trim();
    const variationDate = toYmdDate(fields.variationDate ?? fields.variation_date);
    const rawType = String(fields.variationType ?? fields.variation_type ?? 'ADDITION').trim().toUpperCase();
    const variationType = rawType === 'DEDUCTION' ? 'DEDUCTION' : 'ADDITION';
    const amount = roundMoney(fields.amount ?? 0);
    const extendedExpiryDate = toYmdDate(fields.extendedExpiryDate ?? fields.extended_expiry_date);
    const remarks = fields.remarks ? String(fields.remarks).trim() || null : null;

    if (!variationNo || !variationDate || !Number.isFinite(amount) || amount < 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Variation number, valid date, and non-negative amount are required',
      });
    }

    await sql`
      INSERT INTO document_variations (
        document_id, firm_id, variation_no, variation_date, variation_type,
        amount, extended_expiry_date, remarks,
        file_url, file_name, file_size, file_type, created_by
      ) VALUES (
        ${docId}, ${firmId}, ${variationNo}, ${variationDate}, ${variationType},
        ${amount}, ${extendedExpiryDate}, ${remarks},
        ${attachment.fileUrl}, ${attachment.fileName}, ${attachment.fileSize}, ${attachment.fileType}, ${userId}
      )
    `;

    // Automatically extend document expiry if the variation grants a later expiry date
    if (extendedExpiryDate) {
      const currentExt = toYmdDate(parentDoc.extended_expiry_date) || toYmdDate(parentDoc.original_expiry_date);
      if (!currentExt || extendedExpiryDate > currentExt) {
        await sql`
          UPDATE documents
          SET extended_expiry_date = ${extendedExpiryDate}, updated_at = CURRENT_TIMESTAMP
          WHERE id = ${docId} AND firm_id = ${firmId}
        `;
      }
    }

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_VARIATIONS_POST] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to add variation',
    });
  }
});
