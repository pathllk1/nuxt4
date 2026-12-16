import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import QuotationRevision from '../../../models/QuotationRevision';
import { requireAuthSession } from '../../../utils/auth';
import { sanitizeQuotationDoc, sanitizeQuotationTermsConfig } from '~~/shared/utils/quotation-doc';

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

  const body = (await readBody(event)) || {};
  const nextRev = Number(quotation.revision_no || 0) + 1;

  if (body.body_doc !== undefined) {
    quotation.body_doc = sanitizeQuotationDoc(body.body_doc);
  }
  if (typeof body.subject === 'string' && body.subject.trim()) {
    quotation.subject = body.subject.trim();
  }
  if (body.summary_config && typeof body.summary_config === 'object') {
    quotation.summary_config = { ...quotation.summary_config, ...body.summary_config };
  }
  if (body.terms_config !== undefined) {
    quotation.terms_config = body.terms_config ? sanitizeQuotationTermsConfig(body.terms_config) : undefined;
  }
  if (body.customer_snapshot && typeof body.customer_snapshot === 'object') {
    quotation.customer_snapshot = { ...quotation.customer_snapshot, ...body.customer_snapshot };
  }

  quotation.revision_no = nextRev;
  if (quotation.status === 'SENT' || quotation.status === 'DRAFT') {
    quotation.status = 'REVISED';
  }
  quotation.updated_by = session._id.toString();
  await quotation.save();

  const rev = await QuotationRevision.create({
    firm_id: session.firm_id,
    quotation_id: quotation._id,
    quotation_no: quotation.quotation_no,
    revision_no: nextRev,
    subject: quotation.subject,
    customer_snapshot: quotation.customer_snapshot,
    body_doc: quotation.body_doc,
    summary_config: quotation.summary_config,
    ...(quotation.terms_config ? { terms_config: quotation.terms_config } : {}),
    change_note: typeof body.change_note === 'string' && body.change_note.trim()
      ? body.change_note.trim().slice(0, 500)
      : `Revision ${nextRev}`,
    created_by: session._id.toString(),
  });

  return {
    success: true,
    data: {
      quotation: {
        ...quotation.toObject(),
        id: quotation._id.toString(),
      },
      revision: {
        ...rev.toObject(),
        id: rev._id.toString(),
      },
    },
    message: `Created Revision ${nextRev} for ${quotation.quotation_no}`,
  };
});
