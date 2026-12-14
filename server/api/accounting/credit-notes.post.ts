import { defineEventHandler, readBody, createError } from 'h3';
import mongoose from 'mongoose';
import { requireAuthSession } from '../../utils/auth';
import { getNextBillNumber, getNextVoucherNumber, getEffectiveItemQty, isServiceItem } from '../../utils/accounting/bill-utils';
import { calcBillTotals, getTodayIstDate } from '~~/shared/utils/tax-calc';
import { isGstEnabled } from '../../utils/accounting/bill-shared';
import { LedgerService } from '../../utils/accounting/ledger.service';
import { StockService } from '../../utils/inventory/stock.service';
import { connectDB } from '../../plugins/mongodb';
import Bill from '../../models/Bill';
import StockReg from '../../models/StockReg';

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  const firmIdObj = new mongoose.Types.ObjectId(String(user.firm_id));
  const username = user.username || user.email || 'system';

  const body = (await readBody(event)) || {};
  const { originalBillId, returnCart, narration, bdate } = body;

  if (!originalBillId || !mongoose.Types.ObjectId.isValid(originalBillId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid original sales bill ID' });
  }
  if (!Array.isArray(returnCart) || returnCart.length === 0) {
    throw createError({ statusCode: 400, statusMessage: 'Return cart cannot be empty' });
  }

  await connectDB();

  const executeCreditNote = async (session: mongoose.ClientSession) => {
    const originalBill = await (Bill as any)
      .findOne({ _id: new mongoose.Types.ObjectId(originalBillId), firmId: firmIdObj })
      .session(session)
      .lean();

    if (!originalBill || originalBill.btype !== 'SALES') {
      throw createError({ statusCode: 400, statusMessage: 'Invalid original sales bill' });
    }
    if (originalBill.status === 'CANCELLED') {
      throw createError({ statusCode: 400, statusMessage: 'Cannot create a credit note against a cancelled sales bill' });
    }

    const effectiveBdate = typeof bdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(bdate.trim())
      ? bdate.trim()
      : getTodayIstDate();
    const billNo = await getNextBillNumber(firmIdObj, 'CREDIT_NOTE', effectiveBdate);
    const voucherId = await getNextVoucherNumber(firmIdObj);
    const billType = String(originalBill.billSubtype || 'INTRA-STATE').toLowerCase();
    const gstEnabled = await isGstEnabled(firmIdObj);
    const totals = calcBillTotals(returnCart, [], gstEnabled, billType, !!originalBill.reverseCharge, getEffectiveItemQty);

    const processedItems = returnCart.map((item: any) => {
      const qty = getEffectiveItemQty(item);
      if (qty <= 0) {
        throw createError({ statusCode: 400, statusMessage: `Invalid return quantity for item "${item.item || 'Unknown'}"` });
      }
      const rate = parseFloat(item.rate) || 0;
      const disc = parseFloat(item.disc) || 0;
      const lineValue = qty * rate * (1 - disc / 100);
      const taxRate = parseFloat(item.grate) || 0;
      return {
        ...item,
        qty,
        rate,
        disc,
        grate: taxRate,
        total: lineValue,
        cgst: gstEnabled && billType === 'intra-state' ? lineValue * (taxRate / 200) : 0,
        sgst: gstEnabled && billType === 'intra-state' ? lineValue * (taxRate / 200) : 0,
        igst: gstEnabled && billType !== 'intra-state' ? lineValue * (taxRate / 100) : 0,
      };
    });

    const original = { ...originalBill };
    delete original._id;
    delete original.createdAt;
    delete original.updatedAt;

    const cnBillData = {
      ...original,
      firmId: firmIdObj,
      bno: billNo,
      voucherId: String(voucherId),
      btype: 'CREDIT_NOTE',
      bdate: effectiveBdate,
      items: processedItems,
      otherCharges: [],
      grossTotal: totals.grossTotal,
      netTotal: totals.netTotal,
      cgst: totals.cgst,
      sgst: totals.sgst,
      igst: totals.igst,
      roundOff: totals.roundOff,
      narration: narration || `Sales Return / Credit Note against Bill #${originalBill.bno}`,
      refBillId: originalBill._id,
      createdBy: username,
      status: 'ACTIVE',
    };

    const creditNote = (await (Bill as any).create([cnBillData], { session }))[0]!;
    const cogsLines: Array<{ stockId: any; stockRegId: any; item: string; cogsValue: number }> = [];
    let taxableItemsTotal = 0;

    for (const item of processedItems) {
      const isService = isServiceItem(item);
      const qty = item.qty;
      const lineValue = item.total;
      taxableItemsTotal += lineValue;

      if (isService) {
        await StockReg.create([{
          firm_id: firmIdObj,
          type: 'CREDIT_NOTE',
          bno: billNo,
          bdate: creditNote.bdate,
          supply: originalBill.partyName,
          item: item.item,
          item_type: 'SERVICE',
          qty,
          uom: item.uom || 'NOS',
          hsn: item.hsn || '',
          rate: item.rate,
          grate: item.grate,
          disc: item.disc || 0,
          total: lineValue,
          bill_id: creditNote._id,
          user: username,
          qtyh: 0,
          item_narration: item.narration,
        }], { session });
        continue;
      }

      // Use original sale's unit COGS rate if available so inventory & COGS reversal stay accurate
      let unitCostRate = item.rate * (1 - (item.disc || 0) / 100);
      if (item.stockId && mongoose.Types.ObjectId.isValid(String(item.stockId))) {
        const origOutReg: any = await StockReg.findOne({
          firm_id: firmIdObj,
          bill_id: originalBill._id,
          stock_id: new mongoose.Types.ObjectId(String(item.stockId)),
        }).session(session).lean();
        if (origOutReg && Number(origOutReg.cost_rate) > 0) {
          unitCostRate = Number(origOutReg.cost_rate);
        }
      }

      const updatedStock = await StockService.updateStockInward({
        firmId: firmIdObj,
        itemData: {
          stockId: item.stockId && mongoose.Types.ObjectId.isValid(String(item.stockId))
            ? new mongoose.Types.ObjectId(String(item.stockId))
            : undefined,
          item: item.item,
          hsn: item.hsn || '',
          qty,
          rate: unitCostRate,
          grate: item.grate || 0,
          batch: item.batch || 'DEFAULT',
          uom: item.uom || 'PCS',
          narration: item.narration || `Sales Return (${billNo})`,
        },
        billData: {
          bno: billNo,
          bdate: creditNote.bdate,
          supply: originalBill.partyName,
          billId: creditNote._id as mongoose.Types.ObjectId,
          btype: 'CREDIT_NOTE',
        },
        user: username,
        session,
      });

      const reg = await StockReg.findOne({
        bill_id: creditNote._id,
        stock_id: updatedStock._id,
      }).sort({ createdAt: -1 }).session(session).lean();

      cogsLines.push({
        stockId: updatedStock._id,
        stockRegId: reg?._id,
        item: item.item,
        cogsValue: qty * unitCostRate,
      });
    }

    const postResult = await LedgerService.postCreditNoteLedger({
      firmId: firmIdObj,
      billId: creditNote._id,
      voucherId: String(voucherId),
      billNo,
      billDate: creditNote.bdate,
      party: { name: originalBill.partyName, _id: originalBill.partyId },
      netTotal: totals.netTotal,
      cgst: totals.cgst,
      sgst: totals.sgst,
      igst: totals.igst,
      roundOff: totals.roundOff,
      otherCharges: [],
      taxableItemsTotal,
      cogsLines,
      reverseCharge: !!originalBill.reverseCharge,
      createdBy: username,
      session,
    });

    if (postResult?.voucherGroupId) {
      creditNote.voucherId = postResult.voucherGroupId;
      await Bill.updateOne(
        { _id: creditNote._id },
        { $set: { voucherId: postResult.voucherGroupId } },
        { session }
      );
    }

    return creditNote;
  };

  let session: mongoose.ClientSession | null = null;
  try {
    session = await mongoose.connection.startSession();
    session.startTransaction();
    const creditNote = await executeCreditNote(session);
    await session.commitTransaction();
    return {
      success: true,
      statusCode: 201,
      message: 'Credit Note created successfully',
      data: creditNote,
    };
  } catch (err: any) {
    if (session?.inTransaction()) {
      try { await session.abortTransaction(); } catch (_) {}
    }
    if (
      err.message?.includes('ClientSession must be from the same MongoClient') ||
      err.message?.includes('replica set') ||
      err.message?.includes('Transaction numbers')
    ) {
      console.error('[Credit Note Post] MongoDB transaction unsupported:', err.message);
      throw createError({
        statusCode: 500,
        statusMessage: 'MongoDB replica set transactions are required for credit note posting to guarantee atomic execution across billing, GL, and inventory.',
      });
    }
    throw createError({ statusCode: err.statusCode || 500, statusMessage: err.message || 'Failed to create credit note' });
  } finally {
    if (session) {
      try { await session.endSession(); } catch (_) {}
    }
  }
});
