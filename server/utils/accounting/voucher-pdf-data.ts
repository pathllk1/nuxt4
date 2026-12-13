import { createError } from 'h3';
import mongoose from 'mongoose';
import Ledger from '../../models/Ledger';
import Firm from '../../models/Firm';
import BankAccount from '../../models/BankAccount';
import { exportSingleVoucherToPdfBuffer } from './pdf-export.utils';

export interface VoucherPdfBuildResult {
  pdfBuffer: Buffer;
  voucherGroupId: string;
  voucherNo: string;
  voucherType: string;
  transactionDate: string;
  narration: string;
  totalDebit: number;
  totalCredit: number;
  isVoided: boolean;
  orderedEntries: any[];
  firm: any;
}

/**
 * Queries ledger legs for a voucher group ID / voucher number and builds its PDF buffer.
 */
export async function buildVoucherPdfPayload(
  firmIdObj: mongoose.Types.ObjectId,
  voucherGroupId: string
): Promise<VoucherPdfBuildResult> {
  const targetId = voucherGroupId.trim();

  let entries = await Ledger.find({
    $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }],
    $and: [
      {
        $or: [
          { voucherGroupId: targetId },
          { voucherNo: targetId },
        ],
      },
      { isReversed: { $ne: true } },
    ],
  })
    .sort({ legIndex: 1, createdAt: 1 })
    .lean();

  if (!entries || entries.length === 0) {
    const altTarget = targetId.replace(/\//g, '-');
    entries = await Ledger.find({
      $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }],
      $and: [
        {
          $or: [
            { voucherGroupId: altTarget },
            { voucherNo: altTarget },
          ],
        },
        { isReversed: { $ne: true } },
      ],
    })
      .sort({ legIndex: 1, createdAt: 1 })
      .lean();
  }

  let isVoided = false;

  if (!entries || entries.length === 0) {
    const allReversed = await Ledger.find({
      $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }],
      $and: [
        {
          $or: [
            { voucherGroupId: targetId },
            { voucherNo: targetId },
          ],
        },
      ],
    })
      .sort({ legIndex: 1, createdAt: 1 })
      .lean();

    if (!allReversed || allReversed.length === 0) {
      throw createError({
        statusCode: 404,
        statusMessage: `Voucher "${voucherGroupId}" not found in General Ledger`,
      });
    }

    isVoided = true;
    const latestReversedAt = allReversed.reduce((latest, e) => {
      const d = e.reversedAt ? new Date(e.reversedAt).getTime() : 0;
      return d > latest ? d : latest;
    }, 0);

    if (latestReversedAt > 0) {
      const latestBatch = allReversed.filter(
        (e) => e.reversedAt && Math.abs(new Date(e.reversedAt).getTime() - latestReversedAt) < 2000
      );
      entries = latestBatch.length > 0 ? latestBatch : allReversed;
    } else {
      entries = allReversed;
    }
  }

  const debitLegs = entries.filter((e) => (Number(e.debitAmount) || 0) > 0);
  const creditLegs = entries.filter((e) => (Number(e.debitAmount) || 0) === 0);
  const orderedEntries = [...debitLegs, ...creditLegs];

  const firm = await Firm.findById(firmIdObj).lean();
  const firstEntry = orderedEntries[0]!;
  const voucherType = (firstEntry.voucherType || 'JOURNAL').toUpperCase();
  const transactionDate = firstEntry.transactionDate;
  const voucherNo = firstEntry.voucherNo || voucherGroupId;
  const narration = firstEntry.narration || '';

  let totalDebit = 0;
  let totalCredit = 0;
  let paymentMode = firstEntry.paymentMode || '';
  let bankAccountDetails = '';

  const bankLeg = orderedEntries.find((e) => e.bankAccountId);
  if (bankLeg && bankLeg.bankAccountId) {
    try {
      const bank = await BankAccount.findById(bankLeg.bankAccountId).lean();
      if (bank) {
        bankAccountDetails = `${bank.bank_name || bank.account_name} (${bank.account_number ? `A/C: ...${String(bank.account_number).slice(-4)}` : ''})`;
      }
    } catch {
      bankAccountDetails = bankLeg.accountHead;
    }
  } else {
    const liquidLeg = orderedEntries.find((e) => ['BANK', 'CASH'].includes((e.accountType || '').toUpperCase()));
    if (liquidLeg) {
      bankAccountDetails = liquidLeg.accountHead;
    }
  }

  let refNo = '';
  const refLeg = orderedEntries.find((e) => (e as any).refNo || (e as any).chequeNo);
  if (refLeg) {
    refNo = String((refLeg as any).refNo || (refLeg as any).chequeNo);
  } else if (narration) {
    const match = narration.match(/(?:chq|cheque|utr|ref|neft|rtgs|no)[\s.:#-]+([a-zA-Z0-9]+)/i);
    if (match && match[1]) {
      refNo = match[1];
    }
  }

  orderedEntries.forEach((e) => {
    totalDebit += Number(e.debitAmount) || 0;
    totalCredit += Number(e.creditAmount) || 0;
    if (!paymentMode && e.paymentMode) paymentMode = e.paymentMode;
  });

  const mappedEntries = orderedEntries.map((e) => ({
    accountHead: e.accountHead || 'General Account',
    accountType: e.accountType || 'GENERAL',
    accountCode: e.accountCode || '',
    debitAmount: Number(e.debitAmount) || 0,
    creditAmount: Number(e.creditAmount) || 0,
    narration: e.narration !== narration ? e.narration : undefined,
  }));

  const pdfBuffer = await exportSingleVoucherToPdfBuffer({
    firm,
    voucherGroupId,
    voucherNo,
    voucherType,
    transactionDate,
    narration,
    entries: mappedEntries,
    totalDebit,
    totalCredit,
    paymentMode,
    refNo,
    bankAccountDetails,
    costCenter: 'Civil Infrastructure / Site General',
    isVoided,
  });

  return {
    pdfBuffer,
    voucherGroupId: firstEntry.voucherGroupId || voucherGroupId,
    voucherNo,
    voucherType,
    transactionDate,
    narration,
    totalDebit,
    totalCredit,
    isVoided,
    orderedEntries,
    firm,
  };
}
