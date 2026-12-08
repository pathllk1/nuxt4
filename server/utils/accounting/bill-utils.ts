import mongoose from 'mongoose';
import Bill from '../../models/Bill';
import BillSequence from '../../models/BillSequence';
import VoucherSequence from '../../models/VoucherSequence';
import { getCurrentFinancialYear } from '../../../shared/utils/tax-calc';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds the highest numeric sequence already persisted in `bills` matching `PREFIX/FY/NNNN`.
 * Ignores imported/legacy custom bill numbers (e.g. "168") so auto-numbering is never polluted.
 */
async function findMaxExistingBillSeqInFy(
  firmId: mongoose.Types.ObjectId,
  prefix: string,
  fy: string
): Promise<number> {
  const rx = new RegExp(`^${escapeRegex(prefix)}/${escapeRegex(fy)}/(\\d+)$`);
  const docs = await Bill.find({ firmId, bno: { $regex: rx } } as any)
    .select('bno')
    .lean();
  let maxSeq = 0;
  for (const doc of docs as any[]) {
    const m = typeof doc?.bno === 'string' ? doc.bno.match(rx) : null;
    if (m?.[1]) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return maxSeq;
}

async function resolveLegacySequenceLastNo(
  firmId: mongoose.Types.ObjectId,
  normalizedType: string,
  fy: string
): Promise<number> {
  if (fy !== getCurrentFinancialYear()) return 0;
  const legacySeq = await BillSequence.findOne({
    firmId,
    btype: normalizedType,
    financialYear: { $exists: false },
  } as any)
    .select('lastNo')
    .lean();
  return Number((legacySeq as any)?.lastNo || 0);
}

export const getActorUsername = (request: any) => request?.user?.username ?? 'system';

export function normalizeOptionalText(value: any, maxLen = 120) {
  if (value === undefined || value === null) return null;
  const normalized = String(value).trim().replace(/\s+/g, ' ');
  if (!normalized) return null;
  return normalized.slice(0, maxLen);
}

export function normalizeOptionalMultilineText(value: any, maxLen = 2000) {
  if (value === undefined || value === null) return null;
  const normalized = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(line => line.trim())
    .join('\n')
    .trim();
  if (!normalized) return null;
  return normalized.slice(0, maxLen);
}

export function isServiceItem(item: any) {
  return String(item?.itemType || item?.item_type || 'GOODS').toUpperCase() === 'SERVICE';
}

export function getEffectiveItemQty(item: any) {
  const qty = parseFloat(item?.qty);
  if (Number.isFinite(qty) && qty > 0) return qty;
  return 0;
}

export const BILL_PREFIX: any = {
  SALES: 'SI', PURCHASE: 'PI', CREDIT_NOTE: 'CN', DEBIT_NOTE: 'DN',
  PROFORMA: 'PFI', DELIVERY_NOTE: 'DC',
  PAYMENT: 'PV', RECEIPT: 'RV', JOURNAL: 'JV', CONTRA: 'CV',
  ACCOUNTING_SALES: 'ASI', ACCOUNTING_PURCHASE: 'API'
};

export async function getNextBillNumber(
  firmId: mongoose.Types.ObjectId,
  type: string = 'SALES',
  billDate?: string | Date
) {
  const fy = getCurrentFinancialYear(billDate);
  const normalizedType = type.toUpperCase();
  const prefix = BILL_PREFIX[normalizedType] || normalizedType.slice(0, 3);

  const [existingSeq, maxExistingBillSeq] = await Promise.all([
    BillSequence.findOne({ firmId, btype: normalizedType, financialYear: fy } as any).select('lastNo').lean(),
    findMaxExistingBillSeqInFy(firmId, prefix, fy),
  ]);
  const legacyFloor = existingSeq ? 0 : await resolveLegacySequenceLastNo(firmId, normalizedType, fy);
  const floorLastNo = Math.max(Number((existingSeq as any)?.lastNo || 0), legacyFloor, maxExistingBillSeq);

  if (!existingSeq || Number((existingSeq as any).lastNo || 0) < floorLastNo) {
    await BillSequence.updateOne(
      { firmId, btype: normalizedType, financialYear: fy } as any,
      { $max: { lastNo: floorLastNo }, $setOnInsert: { prefix } },
      { upsert: true }
    );
  }

  const seq = await BillSequence.findOneAndUpdate(
    { firmId, btype: normalizedType, financialYear: fy } as any,
    { $inc: { lastNo: 1 }, $setOnInsert: { prefix } },
    { returnDocument: 'after', upsert: true }
  );
  return `${prefix}/${fy}/${String((seq as any)?.lastNo || 1).padStart(4, '0')}`;
}

export async function previewNextBillNumber(
  firmId: mongoose.Types.ObjectId,
  type: string = 'SALES',
  billDate?: string | Date
) {
  const fy = getCurrentFinancialYear(billDate);
  const normalizedType = type.toUpperCase();
  const prefix = BILL_PREFIX[normalizedType] || normalizedType.slice(0, 3);

  const [seq, maxExistingBillSeq] = await Promise.all([
    BillSequence.findOne({ firmId, btype: normalizedType, financialYear: fy } as any).select('lastNo').lean(),
    findMaxExistingBillSeqInFy(firmId, prefix, fy),
  ]);
  const legacyFloor = seq ? 0 : await resolveLegacySequenceLastNo(firmId, normalizedType, fy);
  const nextNum = Math.max(Number((seq as any)?.lastNo || 0), legacyFloor, maxExistingBillSeq) + 1;
  return `${prefix}/${fy}/${String(nextNum).padStart(4, '0')}`;
}

export async function getNextVoucherNumber(firmId: mongoose.Types.ObjectId) {
  const seq = await VoucherSequence.findOneAndUpdate(
    { firmId, vtype: 'JOURNAL' } as any,
    { $inc: { lastNo: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return (seq as any)?.lastNo || 1;
}

export async function ensureUniqueSupplierBillNo(params: {
  firmId: mongoose.Types.ObjectId,
  partyId: mongoose.Types.ObjectId,
  supplierBillNo: string,
  excludeBillId?: mongoose.Types.ObjectId
}) {
  const { firmId, partyId, supplierBillNo, excludeBillId } = params;
  if (!supplierBillNo) return;

  const query: any = {
    firmId,
    partyId,
    btype: 'PURCHASE',
    status: { $ne: 'CANCELLED' },
    supplierBillNo: { $regex: `^${supplierBillNo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
  };
  if (excludeBillId) query._id = { $ne: excludeBillId };

  const duplicate = await mongoose.model('Bill').findOne(query).select('_id bno supplierBillNo').lean();
  if (duplicate) {
    throw new Error(
      `Supplier bill number "${supplierBillNo}" already exists for this supplier under purchase ${(duplicate as any).bno}`
    );
  }
}


export function reverseWAC(existingTotal: number, existingQty: number, removedQty: number, costValue: number) {
  const newQty = Math.max(0, existingQty - removedQty);
  const newTotal = Math.max(0, (existingTotal ?? 0) - costValue);
  const newRate = newQty > 0
    ? newTotal / newQty
    : (existingQty > 0 ? (existingTotal ?? 0) / existingQty : 0);
  return { newRate: Number(newRate.toFixed(6)), newTotal, newQty };
}
