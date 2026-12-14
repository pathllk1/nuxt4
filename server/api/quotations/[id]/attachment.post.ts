import { defineEventHandler, getRouterParam, readMultipartFormData, createError } from 'h3';
import path from 'node:path';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import { requireAuthSession } from '../../../utils/auth';

const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;
const ALLOWED_EXT = new Set(['.pdf', '.docx', '.xlsx', '.xls', '.doc']);
const ALLOWED_MIME = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id });
  if (!quotation) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  const parts = await readMultipartFormData(event);
  const filePart = parts?.find(p => p.name === 'file' && p.data);
  if (!filePart || !filePart.filename) {
    throw createError({ statusCode: 400, statusMessage: 'File upload is required' });
  }

  if (filePart.data.length > MAX_ATTACHMENT_BYTES) {
    throw createError({ statusCode: 413, statusMessage: 'External quotation attachment exceeds 3 MB limit' });
  }

  const safeFilename = path.basename(filePart.filename).replace(/[^a-zA-Z0-9._ -]/g, '_');
  const ext = path.extname(safeFilename).toLowerCase();
  const mime = (filePart.type || '').toLowerCase();

  if (!ALLOWED_EXT.has(ext) && !ALLOWED_MIME.has(mime)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Only PDF, Word (.doc/.docx), and Excel (.xls/.xlsx) files are allowed',
    });
  }

  quotation.external_attachment = {
    filename: safeFilename,
    mime_type: mime || 'application/octet-stream',
    size_bytes: filePart.data.length,
    data_base64: filePart.data.toString('base64'),
    uploaded_at: new Date(),
  };
  quotation.body_mode = 'EXTERNAL_FILE';
  quotation.updated_by = session._id.toString();
  await quotation.save();

  return {
    success: true,
    data: {
      filename: safeFilename,
      mime_type: quotation.external_attachment.mime_type,
      size_bytes: quotation.external_attachment.size_bytes,
      uploaded_at: quotation.external_attachment.uploaded_at,
    },
    message: `Attached ${safeFilename}`,
  };
});
