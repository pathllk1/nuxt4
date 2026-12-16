import { defineEventHandler, readBody, createError } from 'h3';
import QuotationTemplate from '../../models/QuotationTemplate';
import { requireAuthSession } from '../../utils/auth';
import { sanitizeQuotationDoc, sanitizeQuotationTermsConfig, type QuotationTemplateCategory } from '~~/shared/utils/quotation-doc';
import { normalizeQuotationKind } from '../../utils/quotations/quotation-sequence';

const ALLOWED_CATEGORIES = new Set([
  'PANEL_BOQ',
  'RATE_MATRIX',
  'SERVICE_PROPOSAL',
  'TERMS_SNIPPET',
  'GENERAL',
]);

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const body = (await readBody(event)) || {};

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: 'Template name is required' });
  }

  let bodyDoc;
  try {
    bodyDoc = sanitizeQuotationDoc(body.body_doc);
  } catch (err: any) {
    throw createError({ statusCode: 400, statusMessage: err?.message || 'Invalid template document' });
  }

  const rawCat = String(body.category || '').toUpperCase();
  const category: QuotationTemplateCategory = ALLOWED_CATEGORIES.has(rawCat)
    ? (rawCat as QuotationTemplateCategory)
    : 'GENERAL';
  const scope = body.scope === 'SNIPPET' ? 'SNIPPET' : 'FULL_DOC';
  const docKind = normalizeQuotationKind(body.doc_kind);
  const userId = session._id.toString();

  const created = await QuotationTemplate.create({
    firm_id: session.firm_id,
    name,
    description: typeof body.description === 'string' ? body.description.trim() : undefined,
    category,
    scope,
    doc_kind: docKind,
    body_doc: bodyDoc,
    summary_config: body.summary_config || undefined,
    ...(body.terms_config ? { terms_config: sanitizeQuotationTermsConfig(body.terms_config) } : {}),
    created_by: userId,
    updated_by: userId,
  });

  const plain = created.toObject();
  return {
    success: true,
    data: { ...plain, id: plain._id.toString() },
    message: `Template "${name}" saved`,
  };
});
