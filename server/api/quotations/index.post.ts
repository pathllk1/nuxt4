import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../models/Quotation';
import QuotationRevision from '../../models/QuotationRevision';
import { requireAuthSession } from '../../utils/auth';
import { getTodayIstDate } from '~~/shared/utils/tax-calc';
import { sanitizeQuotationDoc, sanitizeQuotationTermsConfig } from '~~/shared/utils/quotation-doc';
import { allocateNextQuotationNumber, normalizeQuotationKind } from '../../utils/quotations/quotation-sequence';
import { resolveQuotationTotals } from '../../utils/quotations/quotation-summary';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const body = (await readBody(event)) || {};

  const docKind = normalizeQuotationKind(body.doc_kind);
  const issueDate = typeof body.issue_date === 'string' && body.issue_date.trim()
    ? body.issue_date.trim()
    : getTodayIstDate();
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';

  if (!subject) {
    throw createError({ statusCode: 400, statusMessage: 'Subject / title is required' });
  }

  const cust = body.customer_snapshot || {};
  const customerName = String(cust.name || cust.company || '').trim();
  if (!customerName) {
    throw createError({ statusCode: 400, statusMessage: 'Customer or prospect name is required' });
  }

  let bodyDoc;
  try {
    bodyDoc = sanitizeQuotationDoc(body.body_doc);
  } catch (err: any) {
    throw createError({ statusCode: 400, statusMessage: err?.message || 'Invalid quotation body' });
  }

  const partyId =
    body.party_id && mongoose.Types.ObjectId.isValid(String(body.party_id))
      ? new mongoose.Types.ObjectId(String(body.party_id))
      : null;

  const { quotationNo } = await allocateNextQuotationNumber(session.firm_id, docKind, issueDate);

  const summaryConfig = {
    enabled: Boolean(body.summary_config?.enabled),
    currency: String(body.summary_config?.currency || 'INR').slice(0, 10),
    show_gst_breakdown: Boolean(body.summary_config?.show_gst_breakdown),
    gst_mode: ['intra-state', 'inter-state', 'inclusive', 'none'].includes(body.summary_config?.gst_mode)
      ? body.summary_config.gst_mode
      : 'none',
    gst_rate: Number.isFinite(Number(body.summary_config?.gst_rate)) ? Number(body.summary_config.gst_rate) : 18,
    subtotal_override:
      body.summary_config?.subtotal_override !== null &&
      body.summary_config?.subtotal_override !== undefined &&
      body.summary_config?.subtotal_override !== ''
        ? Number(body.summary_config.subtotal_override)
        : null,
    tax_amount:
      body.summary_config?.tax_amount !== null &&
      body.summary_config?.tax_amount !== undefined &&
      body.summary_config?.tax_amount !== ''
        ? Number(body.summary_config.tax_amount)
        : null,
    grand_total:
      body.summary_config?.grand_total !== null &&
      body.summary_config?.grand_total !== undefined &&
      body.summary_config?.grand_total !== ''
        ? Number(body.summary_config.grand_total)
        : null,
    amount_in_words: body.summary_config?.amount_in_words !== false,
  };

  const userId = session._id.toString();
  const termsConfig = body.terms_config ? sanitizeQuotationTermsConfig(body.terms_config) : undefined;

  const created = await Quotation.create({
    firm_id: session.firm_id,
    quotation_no: quotationNo,
    revision_no: 0,
    doc_kind: docKind,
    status: 'DRAFT',
    issue_date: issueDate,
    valid_until: typeof body.valid_until === 'string' && body.valid_until.trim() ? body.valid_until.trim() : undefined,
    subject,
    reference: typeof body.reference === 'string' ? body.reference.trim() : undefined,
    party_id: partyId,
    customer_snapshot: {
      name: customerName,
      company: cust.company ? String(cust.company).trim() : undefined,
      attention: cust.attention ? String(cust.attention).trim() : undefined,
      email: cust.email ? String(cust.email).trim() : undefined,
      phone: cust.phone ? String(cust.phone).trim() : undefined,
      gstin: cust.gstin ? String(cust.gstin).trim() : undefined,
      address: cust.address ? String(cust.address).trim() : undefined,
      state: cust.state ? String(cust.state).trim() : undefined,
    },
    firm_gstin: typeof body.firm_gstin === 'string' ? body.firm_gstin.trim() : undefined,
    body_mode: body.body_mode === 'EXTERNAL_FILE' ? 'EXTERNAL_FILE' : 'DYNAMIC_DOC',
    body_doc: bodyDoc,
    summary_config: summaryConfig,
    ...(termsConfig ? { terms_config: termsConfig } : {}),
    internal_notes: typeof body.internal_notes === 'string' ? body.internal_notes : undefined,
    estimated_cost:
      body.estimated_cost !== null && body.estimated_cost !== undefined && body.estimated_cost !== ''
        ? Number(body.estimated_cost)
        : null,
    estimated_margin_pct:
      body.estimated_margin_pct !== null && body.estimated_margin_pct !== undefined && body.estimated_margin_pct !== ''
        ? Number(body.estimated_margin_pct)
        : null,
    created_by: userId,
    updated_by: userId,
  });

  await QuotationRevision.create({
    firm_id: session.firm_id,
    quotation_id: created._id,
    quotation_no: created.quotation_no,
    revision_no: 0,
    subject: created.subject,
    customer_snapshot: created.customer_snapshot,
    body_doc: created.body_doc,
    summary_config: created.summary_config,
    ...(created.terms_config ? { terms_config: created.terms_config } : {}),
    change_note: 'Initial draft created',
    created_by: userId,
  });

  const plain = created.toObject();
  return {
    success: true,
    data: {
      ...plain,
      id: plain._id.toString(),
      computed_totals: resolveQuotationTotals(plain.body_doc as any, plain.summary_config),
    },
    message: `Quotation ${quotationNo} created`,
  };
});
