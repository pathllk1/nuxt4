import { defineEventHandler, getRouterParam, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import { requireAuthSession } from '../../../utils/auth';

const ALLOWED_TARGETS = new Set(['PROFORMA', 'SALES', 'WORK_ORDER']);

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const body = (await readBody(event)) || {};
  const targetType = String(body.targetType || '').toUpperCase();
  if (!ALLOWED_TARGETS.has(targetType)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid conversion target type' });
  }

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id });
  if (!quotation) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  quotation.status = 'CONVERTED';
  quotation.converted_refs = quotation.converted_refs || [];
  quotation.converted_refs.push({
    target_type: targetType as any,
    target_id: body.targetId ? String(body.targetId) : '',
    target_no: body.targetNo ? String(body.targetNo) : undefined,
    converted_at: new Date(),
    converted_by: session._id.toString(),
  });
  quotation.updated_by = session._id.toString();
  await quotation.save();

  return {
    success: true,
    data: {
      id: quotation._id.toString(),
      status: quotation.status,
      converted_refs: quotation.converted_refs,
    },
  };
});
