import { defineEventHandler, createError, getRouterParam } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { fetchDocumentDetail, requireDocumentsSql } from '../../utils/documents-db';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const id = getRouterParam(event, 'id');
    if (!id) {
      throw createError({ statusCode: 400, statusMessage: 'Document ID is required' });
    }

    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    const detail = await fetchDocumentDetail(sql, id, firmId);

    return {
      success: true,
      data: detail,
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_DETAIL_GET] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to load document details',
    });
  }
});
