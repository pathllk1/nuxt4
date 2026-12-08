import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../../../utils/auth';
import { assertFirmDocument, fetchDocumentDetail, isValidUuid, requireDocumentsSql } from '../../../../utils/documents-db';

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

    await assertFirmDocument(sql, docId, firmId);

    const deleted = await sql`
      DELETE FROM document_variations
      WHERE id = ${varId} AND document_id = ${docId} AND firm_id = ${firmId}
      RETURNING id
    `;
    if (deleted.length === 0) {
      throw createError({ statusCode: 404, statusMessage: 'Variation not found' });
    }

    const detail = await fetchDocumentDetail(sql, docId, firmId);
    return { success: true, data: detail };
  } catch (err: any) {
    console.error('[DOCUMENTS_VARIATIONS_DELETE] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to delete variation',
    });
  }
});
