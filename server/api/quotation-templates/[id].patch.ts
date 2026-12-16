import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import QuotationTemplate from '../../models/QuotationTemplate';
import { requireAuthSession } from '../../utils/auth';
import { sanitizeQuotationDoc, sanitizeQuotationTermsConfig } from '~~/shared/utils/quotation-doc';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Template ID is required' });
  }

  const body = (await readBody(event)) || {};
  const updates: Record<string, any> = { updated_by: session._id.toString() };

  if (typeof body.name === 'string' && body.name.trim()) {
    updates.name = body.name.trim();
  }
  if (body.description !== undefined) {
    updates.description = typeof body.description === 'string' ? body.description.trim() : '';
  }
  if (body.scope && ['FULL_DOC', 'SNIPPET'].includes(body.scope)) {
    updates.scope = body.scope;
  }
  if (
    body.category &&
    ['PANEL_BOQ', 'RATE_MATRIX', 'SERVICE_PROPOSAL', 'TERMS_SNIPPET', 'GENERAL'].includes(body.category)
  ) {
    updates.category = body.category;
  }
  if (
    body.doc_kind &&
    ['QUOTATION', 'ESTIMATE', 'RATE_SCHEDULE', 'PROPOSAL'].includes(body.doc_kind)
  ) {
    updates.doc_kind = body.doc_kind;
  }
  if (body.body_doc !== undefined) {
    updates.body_doc = sanitizeQuotationDoc(body.body_doc);
  }
  if (body.summary_config !== undefined) {
    updates.summary_config = body.summary_config;
  }
  if (body.terms_config !== undefined) {
    updates.terms_config = body.terms_config ? sanitizeQuotationTermsConfig(body.terms_config) : undefined;
  }

  const updated: any = await QuotationTemplate.findOneAndUpdate(
    { _id: id, firm_id: session.firm_id },
    { $set: updates },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw createError({ statusCode: 404, statusMessage: 'Template not found' });
  }

  return {
    success: true,
    data: { ...updated, id: updated._id.toString() },
  };
});
