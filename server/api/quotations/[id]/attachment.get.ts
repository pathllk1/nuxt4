import { defineEventHandler, getRouterParam, setResponseHeader, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import { requireAuthSession } from '../../../utils/auth';
import { sanitizeAttachmentFilename } from '~~/shared/utils/mail-template';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id }).lean();
  if (!quotation || !quotation.external_attachment?.data_base64) {
    throw createError({ statusCode: 404, statusMessage: 'External quotation attachment not found' });
  }

  const att = quotation.external_attachment;
  const safeName = sanitizeAttachmentFilename(att.filename || 'attachment', 'attachment');

  setResponseHeader(event, 'Content-Type', att.mime_type || 'application/octet-stream');
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="${safeName}"`);
  return Buffer.from(att.data_base64, 'base64');
});
