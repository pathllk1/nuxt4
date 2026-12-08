import { defineEventHandler, getQuery, createError, setHeader } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { downloadFromBackblazeB2 } from '../../utils/b2';
import { isValidUuid, requireDocumentsSql } from '../../utils/documents-db';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);
    const query = getQuery(event);

    const docId = String(query.docId || '').trim();
    const kind = String(query.kind || 'document').trim().toLowerCase();
    const itemId = String(query.itemId || '').trim();

    if (!isValidUuid(docId)) {
      throw createError({ statusCode: 400, statusMessage: 'Valid document ID is required' });
    }

    let record: { file_url: string | null; file_name: string | null; file_type: string | null } | undefined;

    if (kind === 'variation') {
      if (!isValidUuid(itemId)) throw createError({ statusCode: 400, statusMessage: 'Valid item ID is required' });
      const [row] = await sql`
        SELECT file_url, file_name, file_type FROM document_variations
        WHERE id = ${itemId} AND document_id = ${docId} AND firm_id = ${firmId}
      `;
      record = row as any;
    } else if (kind === 'bill') {
      if (!isValidUuid(itemId)) throw createError({ statusCode: 400, statusMessage: 'Valid item ID is required' });
      const [row] = await sql`
        SELECT file_url, file_name, file_type FROM document_running_bills
        WHERE id = ${itemId} AND document_id = ${docId} AND firm_id = ${firmId}
      `;
      record = row as any;
    } else if (kind === 'payment') {
      if (!isValidUuid(itemId)) throw createError({ statusCode: 400, statusMessage: 'Valid item ID is required' });
      const [row] = await sql`
        SELECT file_url, file_name, file_type FROM document_payments
        WHERE id = ${itemId} AND document_id = ${docId} AND firm_id = ${firmId}
      `;
      record = row as any;
    } else if (kind === 'attachment') {
      if (!isValidUuid(itemId)) throw createError({ statusCode: 400, statusMessage: 'Valid item ID is required' });
      const [row] = await sql`
        SELECT file_url, file_name, file_type FROM document_attachments
        WHERE id = ${itemId} AND document_id = ${docId} AND firm_id = ${firmId}
      `;
      record = row as any;
    } else {
      const [row] = await sql`
        SELECT file_url, file_name, file_type FROM documents
        WHERE id = ${docId} AND firm_id = ${firmId}
      `;
      record = row as any;
    }

    if (!record || !record.file_url) {
      throw createError({ statusCode: 404, statusMessage: 'Attachment not found' });
    }

    const fileName = (record.file_name || 'attachment').replace(/["\r\n]/g, '_');
    const isDownload = query.download === '1' || query.download === 'true';

    // Handle local dev Data URL fallback safely
    if (record.file_url.startsWith('data:')) {
      const match = record.file_url.match(/^data:([^;]+);base64,(.+)$/);
      if (!match || !match[2]) {
        throw createError({ statusCode: 500, statusMessage: 'Invalid stored attachment data' });
      }
      const buffer = Buffer.from(match[2], 'base64');
      const contentType = record.file_type || match[1] || 'application/octet-stream';
      setHeader(event, 'Content-Type', contentType);
      setHeader(event, 'Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(fileName)}"`);
      setHeader(event, 'Content-Length', buffer.length);
      setHeader(event, 'X-Content-Type-Options', 'nosniff');
      setHeader(event, 'Cache-Control', 'private, no-store');
      return buffer;
    }

    const downloaded = await downloadFromBackblazeB2(record.file_url);
    if (!downloaded || !downloaded.buffer) {
      throw createError({ statusCode: 404, statusMessage: 'Attachment file not found in cloud storage' });
    }

    const contentType = record.file_type || downloaded.contentType || 'application/octet-stream';
    setHeader(event, 'Content-Type', contentType);
    setHeader(event, 'Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(fileName)}"`);
    setHeader(event, 'Content-Length', downloaded.buffer.length);
    setHeader(event, 'X-Content-Type-Options', 'nosniff');
    setHeader(event, 'Cache-Control', 'private, no-store');

    return downloaded.buffer;
  } catch (err: any) {
    if (err.statusCode) throw err;
    console.error('[DOCUMENTS_ATTACHMENT_GET] Error:', err);
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to retrieve attachment',
    });
  }
});
