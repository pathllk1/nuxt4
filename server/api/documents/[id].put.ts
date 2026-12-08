import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import {
  assertFirmDocument,
  fetchDocumentDetail,
  normalizeDocCategory,
  parseRequestFieldsAndFile,
  requireDocumentsSql,
} from '../../utils/documents-db';
import { roundMoney, toYmdDate } from '../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const id = getRouterParam(event, 'id');
    if (!id) {
      throw createError({ statusCode: 400, statusMessage: 'Document ID is required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    const existingDoc = await assertFirmDocument(sql, id, firmId);
    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const name = fields.name !== undefined ? String(fields.name).trim() : existingDoc.name;
    const referenceNumber = fields.referenceNumber !== undefined
      ? String(fields.referenceNumber).trim()
      : (fields.reference_number !== undefined ? String(fields.reference_number).trim() : existingDoc.reference_number);

    if (!name || !referenceNumber) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Document Name and Reference Number are required',
      });
    }

    const docCategory = fields.docCategory !== undefined || fields.doc_category !== undefined
      ? normalizeDocCategory(fields.docCategory ?? fields.doc_category)
      : normalizeDocCategory(existingDoc.doc_category);

    const partyName = fields.partyName !== undefined || fields.party_name !== undefined
      ? (String(fields.partyName ?? fields.party_name ?? '').trim() || null)
      : existingDoc.party_name;

    const projectSite = fields.projectSite !== undefined || fields.project_site !== undefined
      ? (String(fields.projectSite ?? fields.project_site ?? '').trim() || null)
      : existingDoc.project_site;

    const description = fields.description !== undefined
      ? (String(fields.description || '').trim() || null)
      : existingDoc.description;

    const startDate = fields.startDate !== undefined || fields.start_date !== undefined
      ? toYmdDate(fields.startDate ?? fields.start_date)
      : toYmdDate(existingDoc.start_date);

    const originalExpiryDate = fields.originalExpiryDate !== undefined || fields.original_expiry_date !== undefined
      ? toYmdDate(fields.originalExpiryDate ?? fields.original_expiry_date)
      : toYmdDate(existingDoc.original_expiry_date);

    if (docCategory === 'COMPLIANCE' && !originalExpiryDate) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Original Expiry Date is required for compliance documents',
      });
    }

    const closedDate = fields.closedDate !== undefined || fields.closed_date !== undefined
      ? toYmdDate(fields.closedDate ?? fields.closed_date)
      : toYmdDate(existingDoc.closed_date);

    const extendedExpiryDate = fields.extendedExpiryDate !== undefined || fields.extended_expiry_date !== undefined
      ? toYmdDate(fields.extendedExpiryDate ?? fields.extended_expiry_date)
      : toYmdDate(existingDoc.extended_expiry_date);

    const rawBaseVal = fields.baseValue ?? fields.base_value ?? fields.value;
    const baseValue = rawBaseVal !== undefined
      ? Math.max(0, roundMoney(rawBaseVal))
      : roundMoney(existingDoc.base_value ?? existingDoc.value ?? 0);

    const status = fields.status !== undefined
      ? (String(fields.status || 'Active').trim() || 'Active')
      : existingDoc.status;

    const fileUrl = attachment.hasNewFile ? attachment.fileUrl : existingDoc.file_url;
    const fileName = attachment.hasNewFile ? attachment.fileName : existingDoc.file_name;
    const fileSize = attachment.hasNewFile ? attachment.fileSize : existingDoc.file_size;
    const fileType = attachment.hasNewFile ? attachment.fileType : existingDoc.file_type;

    await sql`
      UPDATE documents SET
        doc_category = ${docCategory},
        name = ${name},
        reference_number = ${referenceNumber},
        party_name = ${partyName},
        project_site = ${projectSite},
        description = ${description},
        start_date = ${startDate},
        original_expiry_date = ${originalExpiryDate},
        closed_date = ${closedDate},
        extended_expiry_date = ${extendedExpiryDate},
        value = ${baseValue},
        base_value = ${baseValue},
        status = ${status},
        file_url = ${fileUrl},
        file_name = ${fileName},
        file_size = ${fileSize},
        file_type = ${fileType},
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id} AND firm_id = ${firmId}
    `;

    const detail = await fetchDocumentDetail(sql, id, firmId);

    return {
      success: true,
      data: detail.document,
      detail,
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_PUT] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to update document',
    });
  }
});
