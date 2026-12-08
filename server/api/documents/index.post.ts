import { defineEventHandler, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import {
  fetchDocumentDetail,
  normalizeDocCategory,
  parseRequestFieldsAndFile,
  requireDocumentsSql,
} from '../../utils/documents-db';
import { roundMoney, toYmdDate } from '../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);
    const userId = String(session._id);

    const { fields, attachment } = await parseRequestFieldsAndFile(event, firmId);

    const name = String(fields.name || '').trim();
    const referenceNumber = String(fields.referenceNumber ?? fields.reference_number ?? '').trim();
    const docCategory = normalizeDocCategory(fields.docCategory ?? fields.doc_category);
    const originalExpiryDate = toYmdDate(fields.originalExpiryDate ?? fields.original_expiry_date);

    if (!name || !referenceNumber) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Document Name and Reference Number are required',
      });
    }

    if (docCategory === 'COMPLIANCE' && !originalExpiryDate) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Original Expiry Date is required for compliance documents',
      });
    }

    const partyName = fields.partyName ?? fields.party_name ? String(fields.partyName ?? fields.party_name).trim() || null : null;
    const projectSite = fields.projectSite ?? fields.project_site ? String(fields.projectSite ?? fields.project_site).trim() || null : null;
    const description = fields.description ? String(fields.description).trim() || null : null;
    const startDate = toYmdDate(fields.startDate ?? fields.start_date);
    const closedDate = toYmdDate(fields.closedDate ?? fields.closed_date);
    const extendedExpiryDate = toYmdDate(fields.extendedExpiryDate ?? fields.extended_expiry_date);
    const baseValue = Math.max(0, roundMoney(fields.baseValue ?? fields.base_value ?? fields.value ?? 0));
    const status = String(fields.status || 'Active').trim() || 'Active';

    const [newDoc] = await sql`
      INSERT INTO documents (
        firm_id, user_id, doc_category, name, reference_number, party_name, project_site,
        description, start_date, original_expiry_date, closed_date, extended_expiry_date,
        value, base_value, status, file_url, file_name, file_size, file_type
      ) VALUES (
        ${firmId}, ${userId}, ${docCategory}, ${name}, ${referenceNumber}, ${partyName}, ${projectSite},
        ${description}, ${startDate}, ${originalExpiryDate}, ${closedDate}, ${extendedExpiryDate},
        ${baseValue}, ${baseValue}, ${status},
        ${attachment.fileUrl}, ${attachment.fileName}, ${attachment.fileSize}, ${attachment.fileType}
      ) RETURNING id
    `;

    if (!newDoc) {
      throw createError({ statusCode: 500, statusMessage: 'Failed to create document' });
    }

    const detail = await fetchDocumentDetail(sql, newDoc.id, firmId);

    return {
      success: true,
      data: detail.document,
      detail,
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_POST] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to create document',
    });
  }
});
