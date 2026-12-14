import mongoose from 'mongoose';
import QuotationSequence from '../../models/QuotationSequence';
import { getCurrentFinancialYear } from '../../../shared/utils/tax-calc';
import type { QuotationKind } from '../../../shared/utils/quotation-doc';

const KIND_PREFIXES: Record<QuotationKind, string> = {
  QUOTATION: 'QT',
  ESTIMATE: 'EST',
  RATE_SCHEDULE: 'RS',
  PROPOSAL: 'PROP',
};

export function normalizeQuotationKind(raw: unknown): QuotationKind {
  const upper = String(raw || 'QUOTATION').trim().toUpperCase();
  if (upper === 'ESTIMATE' || upper === 'RATE_SCHEDULE' || upper === 'PROPOSAL') {
    return upper;
  }
  return 'QUOTATION';
}

export function formatQuotationNumber(prefix: string, fy: string, seqNo: number): string {
  return `${prefix}/${fy}/${String(seqNo).padStart(4, '0')}`;
}

export async function previewNextQuotationNumber(
  firmId: mongoose.Types.ObjectId | string,
  rawKind: unknown,
  issueDate?: string
): Promise<{ quotationNo: string; financialYear: string; nextSeq: number }> {
  const docKind = normalizeQuotationKind(rawKind);
  const fy = getCurrentFinancialYear(issueDate);
  const prefix = KIND_PREFIXES[docKind];
  const firmOid = new mongoose.Types.ObjectId(String(firmId));

  const seq = await QuotationSequence.findOne({ firmId: firmOid, docKind, financialYear: fy }).lean();
  const nextSeq = (seq?.lastNo || 0) + 1;
  return {
    quotationNo: formatQuotationNumber(prefix, fy, nextSeq),
    financialYear: fy,
    nextSeq,
  };
}

export async function allocateNextQuotationNumber(
  firmId: mongoose.Types.ObjectId | string,
  rawKind: unknown,
  issueDate?: string
): Promise<{ quotationNo: string; financialYear: string; seqNo: number }> {
  const docKind = normalizeQuotationKind(rawKind);
  const fy = getCurrentFinancialYear(issueDate);
  const prefix = KIND_PREFIXES[docKind];
  const firmOid = new mongoose.Types.ObjectId(String(firmId));

  const seq = await QuotationSequence.findOneAndUpdate(
    { firmId: firmOid, docKind, financialYear: fy },
    {
      $inc: { lastNo: 1 },
      $setOnInsert: { prefix },
    },
    { upsert: true, returnDocument: 'after' }
  );

  const seqNo = seq.lastNo;
  return {
    quotationNo: formatQuotationNumber(seq.prefix || prefix, fy, seqNo),
    financialYear: fy,
    seqNo,
  };
}
