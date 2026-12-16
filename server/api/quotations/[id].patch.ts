import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../models/Quotation';
import { requireAuthSession } from '../../utils/auth';
import { sanitizeQuotationDoc, sanitizeQuotationTermsConfig } from '~~/shared/utils/quotation-doc';
import { normalizeQuotationKind } from '../../utils/quotations/quotation-sequence';
import { resolveQuotationTotals } from '../../utils/quotations/quotation-summary';

const ALLOWED_STATUSES = new Set([
  'DRAFT',
  'SENT',
  'REVISED',
  'ACCEPTED',
  'REJECTED',
  'EXPIRED',
  'CONVERTED',
]);

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const existing: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id });
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  const body = (await readBody(event)) || {};
  const updates: Record<string, any> = {
    updated_by: session._id.toString(),
  };

  if (body.doc_kind !== undefined) {
    updates.doc_kind = normalizeQuotationKind(body.doc_kind);
  }
  if (typeof body.status === 'string') {
    const upper = body.status.toUpperCase();
    if (!ALLOWED_STATUSES.has(upper)) {
      throw createError({ statusCode: 400, statusMessage: `Invalid quotation status: ${body.status}` });
    }
    updates.status = upper;
  }
  if (typeof body.issue_date === 'string' && body.issue_date.trim()) {
    updates.issue_date = body.issue_date.trim();
  }
  if (body.valid_until !== undefined) {
    updates.valid_until = typeof body.valid_until === 'string' ? body.valid_until.trim() : undefined;
  }
  if (typeof body.subject === 'string') {
    const s = body.subject.trim();
    if (!s) throw createError({ statusCode: 400, statusMessage: 'Subject cannot be empty' });
    updates.subject = s;
  }
  if (body.reference !== undefined) {
    updates.reference = typeof body.reference === 'string' ? body.reference.trim() : undefined;
  }
  if (body.firm_gstin !== undefined) {
    updates.firm_gstin = typeof body.firm_gstin === 'string' ? body.firm_gstin.trim() : undefined;
  }
  if (body.party_id !== undefined) {
    updates.party_id =
      body.party_id && mongoose.Types.ObjectId.isValid(String(body.party_id))
        ? new mongoose.Types.ObjectId(String(body.party_id))
        : null;
  }
  if (body.customer_snapshot && typeof body.customer_snapshot === 'object') {
    const c = body.customer_snapshot;
    const name = String(c.name || c.company || '').trim();
    if (!name) throw createError({ statusCode: 400, statusMessage: 'Customer name cannot be empty' });
    updates.customer_snapshot = {
      name,
      company: c.company ? String(c.company).trim() : undefined,
      attention: c.attention ? String(c.attention).trim() : undefined,
      email: c.email ? String(c.email).trim() : undefined,
      phone: c.phone ? String(c.phone).trim() : undefined,
      gstin: c.gstin ? String(c.gstin).trim() : undefined,
      address: c.address ? String(c.address).trim() : undefined,
      state: c.state ? String(c.state).trim() : undefined,
    };
  }
  if (body.body_mode === 'DYNAMIC_DOC' || body.body_mode === 'EXTERNAL_FILE') {
    updates.body_mode = body.body_mode;
  }
  if (body.body_doc !== undefined) {
    try {
      updates.body_doc = sanitizeQuotationDoc(body.body_doc);
    } catch (err: any) {
      throw createError({ statusCode: 400, statusMessage: err?.message || 'Invalid quotation body' });
    }
  }
  if (body.summary_config && typeof body.summary_config === 'object') {
    const sc = body.summary_config;
    updates.summary_config = {
      enabled: Boolean(sc.enabled),
      currency: String(sc.currency || 'INR').slice(0, 10),
      show_gst_breakdown: Boolean(sc.show_gst_breakdown),
      gst_mode: ['intra-state', 'inter-state', 'inclusive', 'none'].includes(sc.gst_mode) ? sc.gst_mode : 'none',
      gst_rate: Number.isFinite(Number(sc.gst_rate)) ? Number(sc.gst_rate) : 18,
      subtotal_override:
        sc.subtotal_override !== null && sc.subtotal_override !== undefined && sc.subtotal_override !== ''
          ? Number(sc.subtotal_override)
          : null,
      tax_amount:
        sc.tax_amount !== null && sc.tax_amount !== undefined && sc.tax_amount !== ''
          ? Number(sc.tax_amount)
          : null,
      grand_total:
        sc.grand_total !== null && sc.grand_total !== undefined && sc.grand_total !== ''
          ? Number(sc.grand_total)
          : null,
      amount_in_words: sc.amount_in_words !== false,
    };
  }
  if (body.terms_config !== undefined) {
    updates.terms_config = body.terms_config ? sanitizeQuotationTermsConfig(body.terms_config) : undefined;
  }
  if (body.internal_notes !== undefined) {
    updates.internal_notes = typeof body.internal_notes === 'string' ? body.internal_notes : '';
  }
  if (body.estimated_cost !== undefined) {
    updates.estimated_cost =
      body.estimated_cost !== null && body.estimated_cost !== '' ? Number(body.estimated_cost) : null;
  }
  if (body.estimated_margin_pct !== undefined) {
    updates.estimated_margin_pct =
      body.estimated_margin_pct !== null && body.estimated_margin_pct !== '' ? Number(body.estimated_margin_pct) : null;
  }

  const updated: any = await Quotation.findOneAndUpdate(
    { _id: id, firm_id: session.firm_id },
    { $set: updates },
    { returnDocument: 'after' }
  )
    .select('-external_attachment.data_base64')
    .lean();

  return {
    success: true,
    data: {
      ...updated,
      id: updated._id.toString(),
      computed_totals: resolveQuotationTotals(updated.body_doc, updated.summary_config),
    },
    message: 'Quotation updated',
  };
});
