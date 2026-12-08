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
    const varId = getRouterParam(event, 'varId');
    if (!docId || !isValidUuid(varId)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid Document ID and Variation ID are required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    const parentDoc = await assertFirmDocument(sql, docId, firmId);

    const [existingVar] = await sql`
      SELECT * FROM document_variations
      WHERE id = ${varId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;
    if (!existingVar) {
      throw createError({ statusCode: 404, statusMessage: 'Variation not found' });
    }

    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const variationNo = fields.variationNo !== undefined || fields.variation_no !== undefined
      ? String(fields.variationNo ?? fields.variation_no ?? '').trim()
      : existingVar.variation_no;
    const variationDate = fields.variationDate !== undefined || fields.variation_date !== undefined
      ? toYmdDate(fields.variationDate ?? fields.variation_date)
      : toYmdDate(existingVar.variation_date);
    const rawType = String(fields.variationType ?? fields.variation_type ?? existingVar.variation_type ?? 'ADDITION').trim().toUpperCase();
    const variationType = rawType === 'DEDUCTION' ? 'DEDUCTION' : 'ADDITION';
    const amount = fields.amount !== undefined ? roundMoney(fields.amount) : roundMoney(existingVar.amount);
    const extendedExpiryDate = fields.extendedExpiryDate !== undefined || fields.extended_expiry_date !== undefined
      ? toYmdDate(fields.extendedExpiryDate ?? fields.extended_expiry_date)
      : toYmdDate(existingVar.extended_expiry_date);
    const remarks = fields.remarks !== undefined
      ? (String(fields.remarks || '').trim() || null)
      : existingVar.remarks;

    if (!variationNo || !variationDate || !Number.isFinite(amount) || amount < 0) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Variation number, valid date, and non-negative amount are required',
      });
    }

    const fileUrl = attachment.hasNewFile ? attachment.fileUrl : existingVar.file_url;
    const fileName = attachment.hasNewFile ? attachment.fileName : existingVar.file_name;
    const fileSize = attachment.hasNewFile ? attachment.fileSize : existingVar.file_size;
    const fileType = attachment.hasNewFile ? attachment.fileType : existingVar.file_type;

    await sql`
      UPDATE document_variations SET
        variation_no = ${variationNo},
        variation_date = ${variationDate},
        variation_type = ${variationType},
        amount = ${amount},
        extended_expiry_date = ${extendedExpiryDate},
        remarks = ${remarks},
        file_url = ${fileUrl},
        file_name = ${fileName},
        file_size = ${fileSize},
        file_type = ${fileType},
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${varId} AND document_id = ${docId} AND firm_id = ${firmId}
    `;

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
    console.error('[DOCUMENTS_VARIATIONS_PUT] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to update variation',
    });
  }
});
