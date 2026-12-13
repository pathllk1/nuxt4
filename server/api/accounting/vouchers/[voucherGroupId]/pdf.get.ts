import { defineEventHandler, createError, setHeader, getQuery } from 'h3';
import mongoose from 'mongoose';
import { requireAuthSession } from '../../../../utils/auth';
import { connectDB } from '../../../../plugins/mongodb';
import { buildVoucherPdfPayload } from '../../../../utils/accounting/voucher-pdf-data';

export default defineEventHandler(async (event) => {
  try {
    await connectDB();
    const session = await requireAuthSession(event);
    const firmIdObj = new mongoose.Types.ObjectId(String(session.firm_id));

    const voucherGroupId = event.context.params?.voucherGroupId;
    if (!voucherGroupId || !voucherGroupId.trim()) {
      throw createError({ statusCode: 400, statusMessage: 'Voucher Group ID is required' });
    }

    const result = await buildVoucherPdfPayload(firmIdObj, voucherGroupId);
    const query = getQuery(event);
    const disposition = (query.download === 'true' || query.download === '1') ? 'attachment' : 'inline';
    const safeFilename = `Voucher_${(result.voucherNo || voucherGroupId).replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;

    setHeader(event, 'Content-Type', 'application/pdf');
    setHeader(event, 'Content-Disposition', `${disposition}; filename="${safeFilename}"`);
    return result.pdfBuffer;
  } catch (err: any) {
    if (err.statusCode) throw err;
    console.error('Error generating voucher PDF:', err);
    throw createError({
      statusCode: 500,
      statusMessage: `Failed to generate voucher PDF: ${err.message || 'Internal Server Error'}`,
    });
  }
});
