import { defineEventHandler, getRouterParam, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../models/Quotation';
import QuotationRevision from '../../models/QuotationRevision';
import { requireAuthSession } from '../../utils/auth';
import { resolveQuotationTotals } from '../../utils/quotations/quotation-summary';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id })
    .select('-external_attachment.data_base64')
    .lean();

  if (!quotation) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  const revisions = await QuotationRevision.find({
    quotation_id: quotation._id,
    firm_id: session.firm_id,
  })
    .sort({ revision_no: -1 })
    .lean();

  return {
    success: true,
    data: {
      ...quotation,
      id: quotation._id.toString(),
      computed_totals: resolveQuotationTotals(quotation.body_doc, quotation.summary_config),
      revisions: revisions.map((r: any) => ({
        ...r,
        id: r._id.toString(),
      })),
    },
  };
});
