import { defineEventHandler, getRouterParam, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../models/Quotation';
import QuotationRevision from '../../models/QuotationRevision';
import { requireAuthSession } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const existing: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id }).lean();
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  if (existing.status === 'CONVERTED' || existing.status === 'ACCEPTED') {
    throw createError({
      statusCode: 400,
      statusMessage: `Cannot delete a ${existing.status.toLowerCase()} quotation. Mark as Rejected/Expired instead.`,
    });
  }

  await Promise.all([
    Quotation.deleteOne({ _id: existing._id, firm_id: session.firm_id }),
    QuotationRevision.deleteMany({ quotation_id: existing._id, firm_id: session.firm_id }),
  ]);

  return {
    success: true,
    message: `Quotation ${existing.quotation_no} deleted`,
  };
});
