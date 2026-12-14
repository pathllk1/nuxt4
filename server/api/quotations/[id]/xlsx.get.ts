import { defineEventHandler, getRouterParam, setResponseHeader, createError } from 'h3';
import mongoose from 'mongoose';
import Quotation from '../../../models/Quotation';
import Firm from '../../../models/Firm';
import { requireAuthSession } from '../../../utils/auth';
import { exportQuotationToExcelBuffer } from '../../../utils/quotations/quotation-excel';
import { sanitizeAttachmentFilename } from '~~/shared/utils/mail-template';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const id = getRouterParam(event, 'id');

  if (!id || !mongoose.Types.ObjectId.isValid(id)) {
    throw createError({ statusCode: 400, statusMessage: 'Valid Quotation ID is required' });
  }

  const quotation: any = await Quotation.findOne({ _id: id, firm_id: session.firm_id }).lean();
  if (!quotation) {
    throw createError({ statusCode: 404, statusMessage: 'Quotation not found' });
  }

  const firm: any = await Firm.findById(session.firm_id).lean();
  const xlsxBuffer = await exportQuotationToExcelBuffer(quotation, firm);

  const safeNo = sanitizeAttachmentFilename(quotation.quotation_no || 'quotation', 'quotation').replace(/[^a-zA-Z0-9._-]/g, '_');
  const revSuffix = quotation.revision_no > 0 ? `_Rev${quotation.revision_no}` : '';

  setResponseHeader(event, 'Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="${safeNo}${revSuffix}.xlsx"`);
  return xlsxBuffer;
});
