import { defineEventHandler, readBody, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { getB2UploadCredentials } from '../../utils/b2';
import { isB2Configured } from '../../utils/documents-db';
import { MAX_DOCUMENT_FILE_SIZE_BYTES, validateAttachmentMeta } from '../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  try {
    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);
    const body = (await readBody(event).catch(() => ({}))) || {};

    const rawFilename = String(body.filename || body.fileName || '').trim();
    const safeFilename = rawFilename.split(/[/\\]/).pop() || '';
    const fileType = String(body.fileType || body.contentType || '').trim();
    const fileSize = Number(body.fileSize || 0);

    const check = validateAttachmentMeta({
      fileName: safeFilename,
      fileType,
      fileSize,
      maxBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
    });

    if (!check.ok) {
      throw createError({
        statusCode: 400,
        statusMessage: check.error || 'Invalid file parameters',
      });
    }

    if (!isB2Configured()) {
      return {
        success: true,
        b2Configured: false,
        data: null,
      };
    }

    const b2Prefix = `documents/${firmId}`;
    const credentials = await getB2UploadCredentials(safeFilename, b2Prefix);

    return {
      success: true,
      b2Configured: true,
      data: credentials,
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_UPLOAD_URL] Error:', err?.message || err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Failed to prepare file upload',
    });
  }
});
