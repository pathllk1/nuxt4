import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import { requireAuthSession } from '../../utils/auth';
import { getNextBillNumber } from '../../utils/accounting/bill-utils';
import { getTodayIstDate } from '~~/shared/utils/tax-calc';
import Bill from '../../models/Bill';
import StockReg from '../../models/StockReg';
import Stock from '../../models/Stock';

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event);
  const firmId = new mongoose.Types.ObjectId(String(session.firm_id));

  const body = (await readBody(event)) || {};
  const { originalBillId, returnCart, narration, bdate } = body;

  let originalBill = null;
  if (originalBillId && mongoose.Types.ObjectId.isValid(originalBillId)) {
    originalBill = await Bill.findOne({ _id: originalBillId, firmId });
  }

  const effectiveBdate = typeof bdate === 'string' && bdate.trim() ? bdate.trim() : getTodayIstDate();
  const billNo = await getNextBillNumber(firmId, 'CREDIT_NOTE', effectiveBdate);
  const creditNote = new Bill({
    firmId: firmId,
    firm_id: firmId,
    btype: 'CREDIT_NOTE',
    bno: billNo,
    bdate: effectiveBdate,
    partyId: originalBill?.partyId,
    partyName: originalBill?.partyName || 'Customer',
    partyGstin: originalBill?.partyGstin,
    partyAddress: originalBill?.partyAddress,
    narration: narration || `Sales Return for Bill #${originalBill?.bno || ''}`,
    items: returnCart || [],
    grossTotal: (returnCart || []).reduce((sum: number, i: any) => sum + ((parseFloat(i.qty) || 0) * (parseFloat(i.rate) || 0)), 0),
    netTotal: Math.round((returnCart || []).reduce((sum: number, i: any) => sum + ((parseFloat(i.qty) || 0) * (parseFloat(i.rate) || 0)), 0))
  });

  await creditNote.save();

  // Create stock movements for returned items (inward stock return)
  if (Array.isArray(returnCart)) {
    for (const item of returnCart) {
      const qty = parseFloat(item.qty) || 0;
      if (qty <= 0) continue;

      const reg = new StockReg({
        firm_id: firmId,
        firmId: firmId,
        type: 'CREDIT_NOTE',
        bno: billNo,
        bdate: creditNote.bdate,
        supply: originalBill?.partyName || 'Customer',
        item: item.item,
        batch: item.batch || 'DEFAULT',
        qty: qty,
        uom: item.uom || 'PCS',
        rate: parseFloat(item.rate) || 0,
        total: qty * (parseFloat(item.rate) || 0),
        bill_id: creditNote._id,
        stock_id: item.stockId && mongoose.Types.ObjectId.isValid(item.stockId) ? new mongoose.Types.ObjectId(item.stockId) : null
      });
      await reg.save();

      // Return stock back to inventory
      if (item.stockId && mongoose.Types.ObjectId.isValid(item.stockId)) {
        const stock = await Stock.findById(item.stockId);
        if (stock) {
          stock.qty += qty;
          stock.total = stock.qty * stock.rate;
          await stock.save();
        }
      }
    }
  }

  return {
    success: true,
    statusCode: 201,
    message: 'Credit Note created successfully',
    data: creditNote
  };
});
