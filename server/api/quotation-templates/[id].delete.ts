import { defineEventHandler, getRouterParam, createError } from 'h3';
import mongoose from 'mongoose';
import QuotationTemplate from '../../models/QuotationTemplate';
import { requireAuthSession } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Template ID is required' });
  }

  const res = await QuotationTemplate.deleteOne({ _id: id, firm_id: session.firm_id });
  if ((res.deletedCount || 0) === 0) {
    throw createError({ statusCode: 404, statusMessage: 'Template not found' });
  }

  return {
    success: true,
    message: 'Template deleted',
  };
});
