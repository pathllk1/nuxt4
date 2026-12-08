import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../../utils/auth';
import {
  assertFirmDocument,
  fetchDocumentDetail,
  parseRequestFieldsAndFile,
  requireDocumentsSql,
} from '../../../utils/documents-db';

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

    if (!attachment.hasNewFile || !attachment.fileUrl || !attachment.fileName) {
      throw createError({ statusCode: 400, statusMessage: 'A valid attachment file is required' });
    }

    const label = fields.label ? String(fields.label).trim() || attachment.fileName : attachment.fileName;

    await sql`
      INSERT INTO document_attachments (
        document_id, firm_id, label, file_url, file_name, file_size, file_type, created_by
      ) VALUES (
        ${docId}, ${firmId}, ${label}, ${attachment.fileUrl}, ${attachment.fileName},
        ${attachment.fileSize}, ${attachment.fileType}, ${userId}
      )
    `;

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_ATTACHMENTS_POST] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to add attachment',
    });
  }
});
