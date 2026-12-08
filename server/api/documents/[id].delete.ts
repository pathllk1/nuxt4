import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { isValidUuid, requireDocumentsSql } from '../../utils/documents-db';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const id = getRouterParam(event, 'id');
    if (!id || !isValidUuid(id)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid Document ID is required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    const result = await sql`
      DELETE FROM documents
      WHERE id = ${id} AND firm_id = ${firmId}
      RETURNING id
    `;

    if (result.length === 0) {
      throw createError({ statusCode: 404, statusMessage: 'Document not found' });
    }

    return {
      success: true,
      message: 'Document deleted successfully',
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_DELETE] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to delete document',
    });
  }
});
