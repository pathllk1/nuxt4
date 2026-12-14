import mongoose from 'mongoose';
import Ledger, { type ILedger } from '../../models/Ledger';
import ChartOfAccounts from '../../models/ChartOfAccounts';
import Stock from '../../models/Stock';
import { resolveLedgerPostingAccount, normalizeLedgerAccountHead } from './ledger-account-resolver';
import {
  classifyAccountType,
  PARTY_REQUIRED_ACCOUNT_TYPES,
  roundCurrency,
  toPaise,
  fromPaise,
} from '../../types/accounting';

export interface LedgerEntryParams {
  firmId: mongoose.Types.ObjectId;
  transactionDate: string;
  accountHead: string;
  accountType: string;
  debitAmount: number;
  creditAmount: number;
  narration?: string;
  refType?: string;
  refId?: mongoose.Types.ObjectId;
  voucherGroupId?: string;
  voucherNo?: string;
  voucherType?: string;
  partyId?: mongoose.Types.ObjectId;
  stockId?: mongoose.Types.ObjectId;
  stockRegId?: mongoose.Types.ObjectId;
  bankAccountId?: mongoose.Types.ObjectId;
  paymentMode?: string;
  createdBy: string;
}

export class LedgerService {
  private static assertBalanced(entries: LedgerEntryParams[], voucherType: string, voucherNo: string) {
    const totals = entries.reduce((acc, entry) => {
      acc.debitPaise += toPaise(entry.debitAmount || 0);
      acc.creditPaise += toPaise(entry.creditAmount || 0);
      return acc;
    }, { debitPaise: 0, creditPaise: 0 });

    const diffPaise = Math.abs(totals.debitPaise - totals.creditPaise);
    if (diffPaise > 0) {
      throw new Error(
        `Unbalanced ${voucherType} ledger for ${voucherNo}: DR ₹${fromPaise(totals.debitPaise).toFixed(2)} vs CR ₹${fromPaise(totals.creditPaise).toFixed(2)}`
      );
    }
  }

  /**
   * Internal helper that translates LedgerEntryParams into IVoucherPayload
   * and routes posting through UnifiedPostingService.
   */
  private static async executeUnifiedPost(params: {
    firmId: mongoose.Types.ObjectId;
    voucherType: string;
    voucherGroupId: string;
    voucherNo: string;
    transactionDate: string;
    narration: string;
    docs: LedgerEntryParams[];
    createdBy: string;
    refType?: string;
    refId?: mongoose.Types.ObjectId;
    session?: mongoose.ClientSession;
  }): Promise<any> {
    const { UnifiedPostingService } = await import('./unified-posting.service');
    const { mapLegacyVoucherType } = await import('./posting-adapter');

    const legs = params.docs.map(d => ({
      accountHead: d.accountHead,
      accountType: d.accountType,
      debitAmount: d.debitAmount || 0,
      creditAmount: d.creditAmount || 0,
      partyId: d.partyId || null,
      bankAccountId: d.bankAccountId || null,
      stockId: d.stockId || null,
      stockRegId: d.stockRegId || null,
      narration: d.narration || params.narration,
      paymentMode: d.paymentMode || null,
    }));

    const mappedVtype = mapLegacyVoucherType(params.voucherType);

    // If params.voucherGroupId is a bare numeric ID (legacy counter from bill-utils, e.g. "60"),
    // DO NOT pass it as externalVoucherGroupId because bare integers have no voucher-type scoping
    // and cause cross-voucher-type collision errors (e.g. SALES vs PURCHASE).
    // Let UnifiedPostingService generate the canonical, scoped voucherGroupId (e.g. PI-2026-27-000001).
    const isBareNumericId = /^\d+$/.test(String(params.voucherGroupId || '').trim());
    const externalVoucherGroupId = isBareNumericId ? undefined : params.voucherGroupId;

    return await UnifiedPostingService.postVoucher({
      firmId: params.firmId,
      voucherType: mappedVtype,
      transactionDate: params.transactionDate || (new Date().toISOString().split('T')[0] as string),
      narration: params.narration,
      legs,
      createdBy: params.createdBy || 'system',
      refType: params.refType || 'BILL',
      refId: params.refId,
      externalVoucherGroupId,
      externalVoucherNo: params.voucherNo,
    }, params.session);
  }

  static async initializeChartOfAccounts(
    firmId: mongoose.Types.ObjectId,
    userId: mongoose.Types.ObjectId | string,
    session?: mongoose.ClientSession
  ) {
    const DEFAULT_SYSTEM_ACCOUNTS = [
      { account_name: 'Salaries & Wages', account_type: 'EXPENSE', is_system: true },
      { account_name: 'EPF Payable', account_type: 'PAYABLE', is_system: true },
      { account_name: 'ESIC Payable', account_type: 'PAYABLE', is_system: true },
      { account_name: 'Other Deductions', account_type: 'PAYABLE', is_system: true },
      { account_name: 'Advance to Employees', account_type: 'ASSET', is_system: true },
      { account_name: 'Cash in Hand', account_type: 'CASH', is_system: true },
      { account_name: 'Sales', account_type: 'INCOME', is_system: true },
      { account_name: 'Purchases', account_type: 'EXPENSE', is_system: true },
      { account_name: 'Inventory', account_type: 'ASSET', is_system: true },
      { account_name: 'COGS', account_type: 'EXPENSE', is_system: true },
      { account_name: 'Round Off', account_type: 'GENERAL', is_system: true },
      { account_name: 'Stock Adjustment', account_type: 'INCOME', is_system: true },
      { account_name: 'Opening Balance', account_type: 'CAPITAL', is_system: true },
      { account_name: 'Difference in Opening Balances', account_type: 'CAPITAL', is_system: true },
      { account_name: 'CGST Input Credit', account_type: 'ASSET', is_system: true },
      { account_name: 'SGST Input Credit', account_type: 'ASSET', is_system: true },
      { account_name: 'IGST Input Credit', account_type: 'ASSET', is_system: true },
      { account_name: 'Cess Input Credit', account_type: 'ASSET', is_system: true },
      { account_name: 'CGST Payable', account_type: 'LIABILITY', is_system: true },
      { account_name: 'SGST Payable', account_type: 'LIABILITY', is_system: true },
      { account_name: 'IGST Payable', account_type: 'LIABILITY', is_system: true },
      { account_name: 'Cess Payable', account_type: 'LIABILITY', is_system: true },
      { account_name: 'TDS Payable u/s 194C', account_type: 'DUTIES_AND_TAXES', is_system: true },
      { account_name: 'TDS Borne by Company', account_type: 'EXPENSE', is_system: true },
    ];

    const createdBy = typeof userId === 'string' && mongoose.Types.ObjectId.isValid(userId)
      ? new mongoose.Types.ObjectId(userId)
      : userId instanceof mongoose.Types.ObjectId ? userId : null;

    for (const account of DEFAULT_SYSTEM_ACCOUNTS) {
      const existing = await ChartOfAccounts.findOne({
        $or: [{ firm_id: firmId }, { firmId: firmId }],
        account_name: account.account_name
      }).session(session || null).lean();

      if (!existing) {
        await ChartOfAccounts.create([{
          firm_id: firmId,
          firmId: firmId,
          account_name: account.account_name,
          account_type: account.account_type,
          bs_classification: account.account_type === 'EXPENSE' ? 'PNL' : 'BALANCE_SHEET',
          is_system: account.is_system,
          is_active: true,
          created_by: createdBy,
          updated_by: createdBy
        }], session ? { session } : undefined);
      } else if (account.account_name === 'TDS Payable u/s 194C' && existing.account_type !== 'DUTIES_AND_TAXES') {
        await ChartOfAccounts.updateOne(
          { _id: existing._id },
          { $set: { account_type: 'DUTIES_AND_TAXES', is_system: true } },
          session ? { session } : undefined
        );
      }
    }
  }

  static async postPurchaseLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, cess, roundOff, otherCharges, purchasedItems, reverseCharge, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'PURCHASE', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const cessVal = roundCurrency(parseFloat(cess) || 0);
    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);

    // Vendor is credited the net bill amount (under RCM, netTotal does not include GST as taxes are self-paid to Govt)
    const partyCredit = roundCurrency(netTotal);

    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_CREDITORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: 0, creditAmount: partyCredit, narration: `Purchase Bill No: ${billNo}` });

    if (reverseCharge) {
      // Under RCM: Firm claims ITC and also owes equal Tax Liability directly to Govt
      if (cgstVal > 0) {
        docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: cgstVal, creditAmount: 0, narration: `RCM CGST Input: ${billNo}` });
        docs.push({ ...base, accountHead: 'CGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cgstVal, narration: `RCM CGST Liability: ${billNo}` });
      }
      if (sgstVal > 0) {
        docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: sgstVal, creditAmount: 0, narration: `RCM SGST Input: ${billNo}` });
        docs.push({ ...base, accountHead: 'SGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: sgstVal, narration: `RCM SGST Liability: ${billNo}` });
      }
      if (igstVal > 0) {
        docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: igstVal, creditAmount: 0, narration: `RCM IGST Input: ${billNo}` });
        docs.push({ ...base, accountHead: 'IGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: igstVal, narration: `RCM IGST Liability: ${billNo}` });
      }
      if (cessVal > 0) {
        docs.push({ ...base, accountHead: 'Cess Input Credit', accountType: 'ASSET', debitAmount: cessVal, creditAmount: 0, narration: `RCM Cess Input: ${billNo}` });
        docs.push({ ...base, accountHead: 'Cess Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cessVal, narration: `RCM Cess Liability: ${billNo}` });
      }
    } else {
      if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: cgstVal, creditAmount: 0, narration: `CGST Input on Purchase: ${billNo}` });
      if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: sgstVal, creditAmount: 0, narration: `SGST Input on Purchase: ${billNo}` });
      if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: igstVal, creditAmount: 0, narration: `IGST Input on Purchase: ${billNo}` });
      if (cessVal > 0) docs.push({ ...base, accountHead: 'Cess Input Credit', accountType: 'ASSET', debitAmount: cessVal, creditAmount: 0, narration: `Cess Input on Purchase: ${billNo}` });
    }

    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_EXPENSE', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: amt, creditAmount: 0, narration: `${cL.accountHead} on Purchase: ${billNo}` });
      }
    }

    for (const pi of (purchasedItems || [])) {
      const lineVal = roundCurrency(pi.lineValue ?? pi.total ?? 0);
      if (lineVal > 0) {
        docs.push({ ...base, accountHead: 'Inventory', accountType: 'ASSET', stockId: pi.stockId, stockRegId: pi.stockRegId, debitAmount: lineVal, creditAmount: 0, narration: `Purchase of ${pi.item} - Bill No: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalDebitsPaise - totalCreditsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_EXPENSE', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise < 0 ? rofAmount : 0,
        creditAmount: diffPaise > 0 ? rofAmount : 0,
        narration: `Round Off on Purchase: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'PURCHASE', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'PURCHASE',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Purchase Bill No: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postSalesLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, roundOff, otherCharges, taxableItemsTotal, cogsLines, reverseCharge, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'SALES', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_DEBTORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: roundCurrency(netTotal), creditAmount: 0, narration: `Sales Bill No: ${billNo}` });

    // In Reverse Charge (RCM), tax is payable directly by the recipient, not collected or credited by supplier
    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);
    if (!reverseCharge) {
      if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cgstVal, narration: `CGST on Sales: ${billNo}` });
      if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: sgstVal, narration: `SGST on Sales: ${billNo}` });
      if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: igstVal, narration: `IGST on Sales: ${billNo}` });
    }

    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_INCOME', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: 0, creditAmount: amt, narration: `${cL.accountHead} on Sales: ${billNo}` });
      }
    }

    const salesL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Sales', fallbackType: 'INCOME', session });
    docs.push({ ...base, accountHead: salesL.accountHead, accountType: salesL.accountType, debitAmount: 0, creditAmount: roundCurrency(taxableItemsTotal), narration: `Sales of items - Bill No: ${billNo}` });

    for (const cl of (cogsLines || [])) {
      const cogsVal = roundCurrency(cl.cogsValue || 0);
      if (cogsVal > 0) {
        docs.push({ ...base, accountHead: 'COGS', accountType: 'EXPENSE', stockId: cl.stockId, stockRegId: cl.stockRegId, debitAmount: cogsVal, creditAmount: 0, narration: `COGS: ${cl.item} - Bill No: ${billNo}` });
        docs.push({ ...base, accountHead: 'Inventory', accountType: 'ASSET', stockId: cl.stockId, stockRegId: cl.stockRegId, debitAmount: 0, creditAmount: cogsVal, narration: `Inventory out: ${cl.item} - Bill No: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalCreditsPaise - totalDebitsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_INCOME', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise > 0 ? rofAmount : 0,
        creditAmount: diffPaise < 0 ? rofAmount : 0,
        narration: `Round Off on Sales: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'SALES', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'SALES',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Sales Bill No: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postAccountingSalesLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, roundOff, otherCharges, serviceItems, reverseCharge, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'SALES', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    // Dr Party (Sundry Debtors) = netTotal
    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_DEBTORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: roundCurrency(netTotal), creditAmount: 0, narration: `Service Sales Invoice: ${billNo}` });

    // Cr each line item's specific Income ledger head
    for (const item of (serviceItems || [])) {
      const lineAmount = roundCurrency(parseFloat(item.amount) || 0);
      if (lineAmount > 0) {
        const itemL = await resolveLedgerPostingAccount({ firmId, accountHead: item.ledgerAccountHead, fallbackType: 'INCOME', session });
        docs.push({ ...base, accountHead: itemL.accountHead, accountType: itemL.accountType, debitAmount: 0, creditAmount: lineAmount, narration: `${itemL.accountHead}: ${item.description || ''} - Invoice: ${billNo}` });
      }
    }

    // Cr GST Payable (unless Reverse Charge)
    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);
    if (!reverseCharge) {
      if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cgstVal, narration: `CGST on Service Sales: ${billNo}` });
      if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: sgstVal, narration: `SGST on Service Sales: ${billNo}` });
      if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Payable', accountType: 'LIABILITY', debitAmount: 0, creditAmount: igstVal, narration: `IGST on Service Sales: ${billNo}` });
    }

    // Other Charges (Cr)
    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_INCOME', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: 0, creditAmount: amt, narration: `${cL.accountHead} on Service Sales: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalCreditsPaise - totalDebitsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_INCOME', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise > 0 ? rofAmount : 0,
        creditAmount: diffPaise < 0 ? rofAmount : 0,
        narration: `Round Off on Service Sales: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'ACCOUNTING_SALES', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'SALES',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Service Sales Invoice: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postAccountingPurchaseLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, cess, roundOff, otherCharges, serviceItems, reverseCharge, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'PURCHASE', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const cessVal = roundCurrency(parseFloat(cess) || 0);
    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);

    // Vendor is credited the net bill amount (under RCM, netTotal does not include GST as taxes are self-paid to Govt)
    const partyCredit = roundCurrency(netTotal);

    // Cr Party (Sundry Creditors)
    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_CREDITORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: 0, creditAmount: partyCredit, narration: `Service Purchase Bill: ${billNo}` });

    // Dr each line item's specific Expense/Asset ledger head
    for (const item of (serviceItems || [])) {
      const lineAmount = roundCurrency(parseFloat(item.amount) || 0);
      if (lineAmount > 0) {
        const itemL = await resolveLedgerPostingAccount({ firmId, accountHead: item.ledgerAccountHead, fallbackType: 'EXPENSE', session });
        docs.push({ ...base, accountHead: itemL.accountHead, accountType: itemL.accountType, debitAmount: lineAmount, creditAmount: 0, narration: `${itemL.accountHead}: ${item.description || ''} - Bill: ${billNo}` });
      }
    }

    // Dr GST Input Credit (or RCM pattern)
    if (reverseCharge) {
      if (cgstVal > 0) {
        docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: cgstVal, creditAmount: 0, narration: `RCM CGST Input on Service: ${billNo}` });
        docs.push({ ...base, accountHead: 'CGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cgstVal, narration: `RCM CGST Liability on Service: ${billNo}` });
      }
      if (sgstVal > 0) {
        docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: sgstVal, creditAmount: 0, narration: `RCM SGST Input on Service: ${billNo}` });
        docs.push({ ...base, accountHead: 'SGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: sgstVal, narration: `RCM SGST Liability on Service: ${billNo}` });
      }
      if (igstVal > 0) {
        docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: igstVal, creditAmount: 0, narration: `RCM IGST Input on Service: ${billNo}` });
        docs.push({ ...base, accountHead: 'IGST Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: igstVal, narration: `RCM IGST Liability on Service: ${billNo}` });
      }
      if (cessVal > 0) {
        docs.push({ ...base, accountHead: 'Cess Input Credit', accountType: 'ASSET', debitAmount: cessVal, creditAmount: 0, narration: `RCM Cess Input on Service: ${billNo}` });
        docs.push({ ...base, accountHead: 'Cess Payable (RCM)', accountType: 'LIABILITY', debitAmount: 0, creditAmount: cessVal, narration: `RCM Cess Liability on Service: ${billNo}` });
      }
    } else {
      if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: cgstVal, creditAmount: 0, narration: `CGST Input on Service Purchase: ${billNo}` });
      if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: sgstVal, creditAmount: 0, narration: `SGST Input on Service Purchase: ${billNo}` });
      if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: igstVal, creditAmount: 0, narration: `IGST Input on Service Purchase: ${billNo}` });
      if (cessVal > 0) docs.push({ ...base, accountHead: 'Cess Input Credit', accountType: 'ASSET', debitAmount: cessVal, creditAmount: 0, narration: `Cess Input on Service Purchase: ${billNo}` });
    }

    // Other Charges (Dr)
    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_EXPENSE', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: amt, creditAmount: 0, narration: `${cL.accountHead} on Service Purchase: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalDebitsPaise - totalCreditsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_EXPENSE', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise < 0 ? rofAmount : 0,
        creditAmount: diffPaise > 0 ? rofAmount : 0,
        narration: `Round Off on Service Purchase: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'ACCOUNTING_PURCHASE', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'PURCHASE',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Service Purchase Bill: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postAccountingDebitNoteLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, cess, roundOff, otherCharges, serviceItems, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'DEBIT_NOTE', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const cessVal = roundCurrency(parseFloat(cess) || 0);
    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);

    // Dr Party (Sundry Creditors) = netTotal (reduces supplier liability)
    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_CREDITORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: roundCurrency(netTotal), creditAmount: 0, narration: `Purchase Return / Debit Note: ${billNo}` });

    // Cr each line item's specific Expense ledger head (reduces expense)
    for (const item of (serviceItems || [])) {
      const lineAmount = roundCurrency(parseFloat(item.amount) || 0);
      if (lineAmount > 0) {
        const itemL = await resolveLedgerPostingAccount({ firmId, accountHead: item.ledgerAccountHead, fallbackType: 'EXPENSE', session });
        docs.push({ ...base, accountHead: itemL.accountHead, accountType: itemL.accountType, debitAmount: 0, creditAmount: lineAmount, narration: `Reversal of ${itemL.accountHead}: ${item.description || ''} - Note: ${billNo}` });
      }
    }

    // Cr GST Input Credit accounts (reverses claimed input tax credit)
    if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: cgstVal, narration: `CGST Reversal on Debit Note: ${billNo}` });
    if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: sgstVal, narration: `SGST Reversal on Debit Note: ${billNo}` });
    if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: igstVal, narration: `IGST Reversal on Debit Note: ${billNo}` });
    if (cessVal > 0) docs.push({ ...base, accountHead: 'Cess Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: cessVal, narration: `Cess Reversal on Debit Note: ${billNo}` });

    // Other Charges (Cr)
    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_EXPENSE', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: 0, creditAmount: amt, narration: `Reversal of ${cL.accountHead} on Debit Note: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + toPaise(d.debitAmount || 0), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + toPaise(d.creditAmount || 0), 0);
    const diffPaise = totalDebitsPaise - totalCreditsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_EXPENSE', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise < 0 ? rofAmount : 0,
        creditAmount: diffPaise > 0 ? rofAmount : 0,
        narration: `Round Off on Debit Note: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'ACCOUNTING_DEBIT_NOTE', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'DEBIT_NOTE',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Purchase Return / Debit Note: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postCreditNoteLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, roundOff, otherCharges, taxableItemsTotal, cogsLines, reverseCharge, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'CREDIT_NOTE', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_DEBTORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: 0, creditAmount: roundCurrency(netTotal), narration: `Credit Note No: ${billNo}` });

    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);
    if (!reverseCharge) {
      if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Payable', accountType: 'LIABILITY', debitAmount: cgstVal, creditAmount: 0, narration: `CGST Reversal on CN: ${billNo}` });
      if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Payable', accountType: 'LIABILITY', debitAmount: sgstVal, creditAmount: 0, narration: `SGST Reversal on CN: ${billNo}` });
      if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Payable', accountType: 'LIABILITY', debitAmount: igstVal, creditAmount: 0, narration: `IGST Reversal on CN: ${billNo}` });
    }

    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_INCOME', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: amt, creditAmount: 0, narration: `Reversal of ${cL.accountHead} on CN: ${billNo}` });
      }
    }

    const salesL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Sales', fallbackType: 'INCOME', session });
    docs.push({ ...base, accountHead: salesL.accountHead, accountType: salesL.accountType, debitAmount: roundCurrency(taxableItemsTotal), creditAmount: 0, narration: `Sales reversal on CN: ${billNo}` });

    for (const cl of (cogsLines || [])) {
      const cogsVal = roundCurrency(cl.cogsValue || 0);
      if (cogsVal > 0) {
        docs.push({ ...base, accountHead: 'Inventory', accountType: 'ASSET', stockId: cl.stockId, stockRegId: cl.stockRegId, debitAmount: cogsVal, creditAmount: 0, narration: `Goods returned to inventory: ${cl.item} - CN No: ${billNo}` });
        docs.push({ ...base, accountHead: 'COGS', accountType: 'EXPENSE', stockId: cl.stockId, stockRegId: cl.stockRegId, debitAmount: 0, creditAmount: cogsVal, narration: `COGS reversal: ${cl.item} - CN No: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalDebitsPaise - totalCreditsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_INCOME', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise < 0 ? rofAmount : 0,
        creditAmount: diffPaise > 0 ? rofAmount : 0,
        narration: `Round Off reversal on CN: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'CREDIT_NOTE', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'CREDIT_NOTE',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Credit Note No: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postDebitNoteLedger(params: any) {
    const { firmId, billId, voucherId, billNo, billDate, party, netTotal, cgst, sgst, igst, roundOff, otherCharges, purchasedItems, createdBy, session } = params;
    const base = { firmId, transactionDate: billDate, voucherGroupId: voucherId, voucherType: 'DEBIT_NOTE', voucherNo: billNo, refType: 'BILL', refId: billId, createdBy };
    const docs: LedgerEntryParams[] = [];

    const partyL = await resolveLedgerPostingAccount({ firmId, accountHead: party.name || party.firm, fallbackType: 'SUNDRY_CREDITORS', partyId: party._id, session });
    docs.push({ ...base, accountHead: partyL.accountHead, accountType: partyL.accountType, partyId: party._id, debitAmount: roundCurrency(netTotal), creditAmount: 0, narration: `Debit Note No: ${billNo}` });

    const cgstVal = roundCurrency(cgst || 0);
    const sgstVal = roundCurrency(sgst || 0);
    const igstVal = roundCurrency(igst || 0);
    if (cgstVal > 0) docs.push({ ...base, accountHead: 'CGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: cgstVal, narration: `CGST Input Reversal on DN: ${billNo}` });
    if (sgstVal > 0) docs.push({ ...base, accountHead: 'SGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: sgstVal, narration: `SGST Input Reversal on DN: ${billNo}` });
    if (igstVal > 0) docs.push({ ...base, accountHead: 'IGST Input Credit', accountType: 'ASSET', debitAmount: 0, creditAmount: igstVal, narration: `IGST Input Reversal on DN: ${billNo}` });

    for (const pi of (purchasedItems || [])) {
      const lineVal = roundCurrency(pi.lineValue ?? pi.total ?? 0);
      if (lineVal > 0) {
        docs.push({ ...base, accountHead: 'Inventory', accountType: 'ASSET', stockId: pi.stockId, stockRegId: pi.stockRegId, debitAmount: 0, creditAmount: lineVal, narration: `Goods returned to supplier: ${pi.item} - DN No: ${billNo}` });
      }
    }

    for (const charge of (otherCharges || [])) {
      const amt = roundCurrency(parseFloat(charge.amount) || 0);
      if (amt > 0) {
        const cL = await resolveLedgerPostingAccount({ firmId, accountHead: normalizeLedgerAccountHead(charge.name), fallbackType: 'INDIRECT_EXPENSE', session });
        docs.push({ ...base, accountHead: cL.accountHead, accountType: cL.accountType, debitAmount: 0, creditAmount: amt, narration: `Reversal of ${cL.accountHead} on DN: ${billNo}` });
      }
    }

    // Exact Double-Entry Balance Guard:
    // Any fractional paise difference between debits and credits is absorbed by Round Off
    const totalDebitsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.debitAmount || 0) + Number.EPSILON) * 100), 0);
    const totalCreditsPaise = docs.reduce((sum, d) => sum + Math.round((Number(d.creditAmount || 0) + Number.EPSILON) * 100), 0);
    const diffPaise = totalCreditsPaise - totalDebitsPaise;

    if (diffPaise !== 0) {
      const rofL = await resolveLedgerPostingAccount({ firmId, accountHead: 'Round Off', fallbackType: 'INDIRECT_EXPENSE', session });
      const rofAmount = Math.abs(diffPaise) / 100;
      docs.push({
        ...base,
        accountHead: rofL.accountHead,
        accountType: rofL.accountType,
        debitAmount: diffPaise > 0 ? rofAmount : 0,
        creditAmount: diffPaise < 0 ? rofAmount : 0,
        narration: `Round Off reversal on DN: ${billNo}`
      });
    }

    this.assertBalanced(docs, 'DEBIT_NOTE', billNo);
    return await this.executeUnifiedPost({
      firmId,
      voucherType: 'DEBIT_NOTE',
      voucherGroupId: voucherId,
      voucherNo: billNo,
      transactionDate: billDate,
      narration: `Debit Note No: ${billNo}`,
      docs,
      createdBy,
      refType: 'BILL',
      refId: billId,
      session,
    });
  }

  static async postStockAdjustmentLedger(params: any) {
    const { firmId, voucherId, type, item, qty, total, reference, createdBy, stockId, stockRegId, session } = params;
    const base = { firmId, transactionDate: new Date().toISOString().split('T')[0] || '', voucherGroupId: voucherId, voucherType: 'STOCK_ADJUSTMENT', voucherNo: reference || `SA-${voucherId}`, refType: 'STOCK_MOVEMENT', refId: stockRegId, createdBy, stockId, stockRegId };
    const docs: LedgerEntryParams[] = [];

    docs.push({ ...base, accountHead: 'Inventory', accountType: 'ASSET', debitAmount: total, creditAmount: 0, narration: `${type} of ${item}: ${qty} units - ${reference || 'Manual Adjustment'}` });

    const adjHead = (type === 'OPENING') ? 'Opening Balance' : 'Stock Adjustment';
    const adjType = (type === 'OPENING') ? 'CAPITAL' : 'INDIRECT_INCOME';
    const adjL = await resolveLedgerPostingAccount({ firmId, accountHead: adjHead, fallbackType: adjType, session });

    docs.push({ ...base, accountHead: adjL.accountHead, accountType: adjL.accountType, debitAmount: 0, creditAmount: total, narration: `${type} of ${item}: ${qty} units - ${reference || 'Manual Adjustment'}` });

    this.assertBalanced(docs, 'STOCK_ADJUSTMENT', base.voucherNo);
    await this.executeUnifiedPost({
      firmId,
      voucherType: 'STOCK_ADJUSTMENT',
      voucherGroupId: voucherId,
      voucherNo: base.voucherNo,
      transactionDate: base.transactionDate,
      narration: docs[0]?.narration || 'Stock Adjustment',
      docs,
      createdBy,
      refType: 'STOCK_MOVEMENT',
      refId: stockRegId,
      session,
    });
  }

  static async postVoucherToLedger(voucherData: any, createdBy: string): Promise<ILedger[]> {
    const { firmId, voucherId, voucherType, voucherNo, transactionDate, narration, entries: voucherEntries, session } = voucherData;
    const base = { firmId, voucherGroupId: voucherId.toString(), voucherType, voucherNo, transactionDate: transactionDate || new Date().toISOString().split('T')[0] || '', refType: 'VOUCHER', createdBy };
    const ledgerEntries: LedgerEntryParams[] = [];

    for (const entry of voucherEntries) {
      const l = await resolveLedgerPostingAccount({ firmId, accountHead: entry.accountHead, fallbackType: entry.accountType || 'ASSET', partyId: entry.partyId, session });
      ledgerEntries.push({ ...base, accountHead: l.accountHead, accountType: l.accountType, partyId: entry.partyId, bankAccountId: entry.bankAccountId, debitAmount: entry.debitAmount || 0, creditAmount: entry.creditAmount || 0, narration: entry.narration || narration, paymentMode: entry.paymentMode });
    }

    this.assertBalanced(ledgerEntries, voucherType, voucherNo);
    await this.executeUnifiedPost({
      firmId,
      voucherType,
      voucherGroupId: voucherId.toString(),
      voucherNo,
      transactionDate: transactionDate || new Date().toISOString().split('T')[0] || '',
      narration,
      docs: ledgerEntries,
      createdBy,
      refType: 'VOUCHER',
      session,
    });
    return [] as any;
  }

  static getEffectiveLedgerMatch(firmId: mongoose.Types.ObjectId, extra: Record<string, any> = {}) {
    return {
      $or: [{ firmId }, { firm_id: firmId }],
      isReversed: { $ne: true },
      ...extra
    };
  }

  static async getAccountBalance(firmId: mongoose.Types.ObjectId, accountHead: string, toDate?: string) {
    const query = this.getEffectiveLedgerMatch(firmId, { accountHead });
    if (toDate) (query as any).transactionDate = { $lte: toDate };
    const result = await Ledger.aggregate([{ $match: query }, { $group: { _id: null, totalDebit: { $sum: '$debitAmount' }, totalCredit: { $sum: '$creditAmount' } } }]);
    if (result.length === 0) return { totalDebit: 0, totalCredit: 0, balance: 0, balanceType: 'DR' };
    const { totalDebit, totalCredit } = result[0];
    const balance = totalDebit - totalCredit;
    return { totalDebit, totalCredit, balance: Math.abs(balance), balanceType: balance >= 0 ? 'DR' : 'CR' };
  }

  static async getTrialBalance(firmId: mongoose.Types.ObjectId, fromDate?: string, toDate?: string, session?: mongoose.ClientSession) {
    const query = this.getEffectiveLedgerMatch(firmId);
    if (fromDate || toDate) {
      (query as any).transactionDate = {};
      if (fromDate) (query as any).transactionDate.$gte = fromDate;
      if (toDate) (query as any).transactionDate.$lte = toDate;
    }

    // 1. Fetch COA master registry for the firm — Chart of Accounts is the single source of truth
    const coaQuery = ChartOfAccounts.find(
      { $or: [{ firm_id: firmId }, { firmId: firmId }] },
      'account_name account_type bs_classification'
    );
    if (session) coaQuery.session(session);
    const coaList = await coaQuery.lean();

    const canonicalCoaMap = new Map<string, { accountType: string; bsClassification?: 'PNL' | 'BALANCE_SHEET' | null }>();
    for (const coa of coaList) {
      canonicalCoaMap.set(coa.account_name.toLowerCase().trim(), {
        accountType: coa.account_type,
        bsClassification: coa.bs_classification
      });
    }

    const agg = Ledger.aggregate([
      { $match: query },
      {
        $group: {
          _id: { accountHead: '$accountHead', accountType: '$accountType' },
          totalDebit: { $sum: '$debitAmount' },
          totalCredit: { $sum: '$creditAmount' },
        },
      },
      { $sort: { '_id.accountHead': 1, '_id.accountType': 1 } },
    ]);
    if (session) agg.session(session);
    const balances = await agg;

    return balances.map(b => {
      const accountHead = String(b._id?.accountHead || '');
      const legType = String(b._id?.accountType || '').toUpperCase();
      const balance = b.totalDebit - b.totalCredit;
      // Resolve canonical accountType & bsClassification from Chart of Accounts master,
      // while preserving explicit AR/AP party control separation (SUNDRY_DEBTORS vs SUNDRY_CREDITORS).
      const coaEntry = canonicalCoaMap.get(accountHead.toLowerCase().trim());
      const canonicalType = PARTY_REQUIRED_ACCOUNT_TYPES.has(legType)
        ? legType
        : (coaEntry?.accountType || legType);
      const bsClassification = PARTY_REQUIRED_ACCOUNT_TYPES.has(legType)
        ? classifyAccountType(legType)
        : (coaEntry?.bsClassification || classifyAccountType(canonicalType));
      return {
        accountHead,
        accountType: canonicalType,
        bsClassification,
        totalDebit: b.totalDebit,
        totalCredit: b.totalCredit,
        balance: Math.abs(balance),
        balanceType: balance >= 0 ? 'DR' : 'CR',
      };
    });
  }

  static async getVouchersSummary(firmId: mongoose.Types.ObjectId) {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const dateStr = thirtyDaysAgo.toISOString().split('T')[0];

    const receipts = await Ledger.aggregate([
      { $match: this.getEffectiveLedgerMatch(firmId, { voucherType: 'RECEIPT' }) },
      { $group: { _id: null, total: { $sum: '$debitAmount' } } }
    ]);

    const payments = await Ledger.aggregate([
      { $match: this.getEffectiveLedgerMatch(firmId, { voucherType: 'PAYMENT' }) },
      { $group: { _id: null, total: { $sum: '$creditAmount' } } }
    ]);

    const recentCount = await Ledger.distinct('voucherGroupId', this.getEffectiveLedgerMatch(firmId, {
      transactionDate: { $gte: dateStr }
    }));

    const netPosition = (receipts[0]?.total || 0) - (payments[0]?.total || 0);

    return {
      total_receipts: receipts[0]?.total || 0,
      total_payments: payments[0]?.total || 0,
      recent_transactions_count: recentCount.length,
      net_position: netPosition
    };
  }

  static async getJournalSummary(firmId: mongoose.Types.ObjectId) {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const dateStr = thirtyDaysAgo.toISOString().split('T')[0];

    const total = await Ledger.countDocuments(this.getEffectiveLedgerMatch(firmId, { voucherType: 'JOURNAL' }));
    const recent = await Ledger.countDocuments(this.getEffectiveLedgerMatch(firmId, {
      voucherType: 'JOURNAL',
      transactionDate: { $gte: dateStr }
    }));

    return {
      total_journal_entries: total,
      recent_journal_entries_count: recent
    };
  }

  static async getAccountTypeSummaries(firmId: mongoose.Types.ObjectId, toDate?: string) {
    const query = this.getEffectiveLedgerMatch(firmId);
    if (toDate) (query as any).transactionDate = { $lte: toDate };

    const summaries = await Ledger.aggregate([
      { $match: query },
      {
        $group: {
          _id: '$accountType',
          account_count: { $addToSet: '$accountHead' },
          total_debit: { $sum: '$debitAmount' },
          total_credit: { $sum: '$creditAmount' },
        }
      },
      {
        $project: {
          account_type: '$_id',
          account_count: { $size: '$account_count' },
          total_debit: 1,
          total_credit: 1,
          total_balance: { $subtract: ['$total_debit', '$total_credit'] }
        }
      },
      { $sort: { account_type: 1 } }
    ]);

    return summaries;
  }

  static async getLedger(firmId: mongoose.Types.ObjectId, accountHead: string, fromDate?: string, toDate?: string) {
    let rawBal = 0;
    if (fromDate) {
      const startingBalQuery = this.getEffectiveLedgerMatch(firmId, {
        accountHead,
        transactionDate: { $lt: fromDate }
      });
      const startingRes = await Ledger.aggregate([
        { $match: startingBalQuery },
        { $group: { _id: null, totalDr: { $sum: '$debitAmount' }, totalCr: { $sum: '$creditAmount' } } }
      ]);
      rawBal = (startingRes[0]?.totalDr || 0) - (startingRes[0]?.totalCr || 0);
    }
    const startingBal = {
      rawBalance: rawBal,
      balance: Math.abs(rawBal),
      balanceType: rawBal >= 0 ? 'DR' : 'CR'
    };

    const query = this.getEffectiveLedgerMatch(firmId, { accountHead });
    if (fromDate || toDate) {
      (query as any).transactionDate = {};
      if (fromDate) (query as any).transactionDate.$gte = fromDate;
      if (toDate) (query as any).transactionDate.$lte = toDate;
    }

    const entries = await Ledger.find(query).sort({ transactionDate: 1, createdAt: 1 }).lean();

    // Resolve opposing / contra account head(s) for each entry
    const voucherGroupIds = Array.from(new Set(entries.map((e: any) => e.voucherGroupId).filter(Boolean)));
    const voucherNos = Array.from(new Set(entries.filter((e: any) => !e.voucherGroupId && e.voucherNo).map((e: any) => e.voucherNo)));
    const refIds = Array.from(new Set(entries.filter((e: any) => !e.voucherGroupId && !e.voucherNo && e.refId).map((e: any) => e.refId)));

    const orClauses: any[] = [];
    if (voucherGroupIds.length > 0) orClauses.push({ voucherGroupId: { $in: voucherGroupIds } });
    if (voucherNos.length > 0) orClauses.push({ voucherNo: { $in: voucherNos } });
    if (refIds.length > 0) orClauses.push({ refId: { $in: refIds } });

    const byVoucherGroupId = new Map<string, any[]>();
    const byVoucherNo = new Map<string, any[]>();
    const byRefId = new Map<string, any[]>();

    if (orClauses.length > 0) {
      const opposingLegs = await Ledger.find(this.getEffectiveLedgerMatch(firmId, {
        $or: orClauses,
        accountHead: { $ne: accountHead }
      }), 'voucherGroupId voucherNo refId accountHead debitAmount creditAmount narration').lean();

      for (const leg of opposingLegs) {
        if (leg.voucherGroupId) {
          const list = byVoucherGroupId.get(leg.voucherGroupId) || [];
          list.push(leg);
          byVoucherGroupId.set(leg.voucherGroupId, list);
        }
        if (leg.voucherNo) {
          const list = byVoucherNo.get(leg.voucherNo) || [];
          list.push(leg);
          byVoucherNo.set(leg.voucherNo, list);
        }
        if (leg.refId) {
          const key = String(leg.refId);
          const list = byRefId.get(key) || [];
          list.push(leg);
          byRefId.set(key, list);
        }
      }
    }

    let runningBal = rawBal;
    const mappedEntries = entries.map((entry: any) => {
      runningBal += (entry.debitAmount || 0) - (entry.creditAmount || 0);

      let matchedLegs: any[] = [];
      if (entry.voucherGroupId && byVoucherGroupId.has(entry.voucherGroupId)) {
        matchedLegs = byVoucherGroupId.get(entry.voucherGroupId)!;
      } else if (entry.voucherNo && byVoucherNo.has(entry.voucherNo)) {
        matchedLegs = byVoucherNo.get(entry.voucherNo)!;
      } else if (entry.refId && byRefId.has(String(entry.refId))) {
        matchedLegs = byRefId.get(String(entry.refId))!;
      }

      // Contra legs have opposite polarity (credit against debit, debit against credit)
      const contraLegs = (entry.debitAmount > 0
        ? matchedLegs.filter((l: any) => (l.creditAmount || 0) > 0)
        : matchedLegs.filter((l: any) => (l.debitAmount || 0) > 0));

      const candidateLegs = contraLegs.length > 0 ? contraLegs : matchedLegs;
      const heads = Array.from(new Set(candidateLegs.map((l: any) => l.accountHead).filter(Boolean)));

      let opposingAccountHead = heads.join(', ');
      if (!opposingAccountHead) {
        if (entry.voucherType === 'OPENING_BALANCE') {
          opposingAccountHead = 'Opening Balance';
        } else {
          opposingAccountHead = '—';
        }
      }

      return {
        ...entry,
        opposingAccountHead,
        opposingAccountHeads: heads,
        runningBalance: Math.abs(runningBal),
        runningBalanceType: runningBal >= 0 ? 'DR' : 'CR'
      };
    });

    const totalDebits = entries.reduce((s: number, e: any) => s + (e.debitAmount || 0), 0);
    const totalCredits = entries.reduce((s: number, e: any) => s + (e.creditAmount || 0), 0);
    const finalBalance = Math.abs(runningBal);
    const finalBalanceType = runningBal >= 0 ? 'DR' : 'CR';

    return {
      startingBal,
      entries: mappedEntries,
      totalDebits,
      totalCredits,
      finalBalance,
      finalBalanceType
    };
  }

  static async getProfitAndLossModel(firmId: mongoose.Types.ObjectId, fromDate?: string, toDate?: string) {
    const trialBalance = await this.getTrialBalance(firmId, fromDate, toDate);
    const isCOGS = (head: string, type: string) => {
      if (type === 'COGS' || type === 'DIRECT_EXPENSE' || type === 'CASUAL_LABOR') return true;
      const h = head.trim().toLowerCase();
      return (
        h === 'cogs' ||
        h === 'cost of goods sold' ||
        h === 'purchases' ||
        h === 'purchase account' ||
        h === 'purchase' ||
        h.startsWith('cogs -') ||
        h.startsWith('cost of goods')
      ) && (type === 'EXPENSE' || type === 'COGS' || type === 'DIRECT_EXPENSE' || type === 'CASUAL_LABOR');
    };

    const isIncomeType = (type: string) => ['INCOME', 'DIRECT_INCOME', 'INDIRECT_INCOME'].includes(type?.toUpperCase() || '');
    const isExpenseType = (type: string) => ['EXPENSE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'COGS', 'CASUAL_LABOR'].includes(type?.toUpperCase() || '');

    const plAccounts = trialBalance.filter(a =>
      ['INCOME', 'DIRECT_INCOME', 'INDIRECT_INCOME', 'EXPENSE', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'COGS', 'GENERAL', 'CASUAL_LABOR'].includes(a.accountType)
    ).map(a => {
      const netDr = a.totalDebit - a.totalCredit;
      const netCr = a.totalCredit - a.totalDebit;
      return { head: a.accountHead, type: a.accountType, netDr, netCr, totalDebit: a.totalDebit, totalCredit: a.totalCredit };
    });

    const income = plAccounts.filter(a => isIncomeType(a.type));
    const expense = plAccounts.filter(a => isExpenseType(a.type));
    const general = plAccounts.filter(a => a.type === 'GENERAL');

    const cogs = expense.filter(a => isCOGS(a.head, a.type));
    const opex = expense.filter(a => !isCOGS(a.head, a.type));

    const crIncome = income.filter(a => a.netCr >= 0);
    const drContraIncome = income.filter(a => a.netCr < 0);
    const drCOGS = cogs.filter(a => a.netCr <= 0);
    const crCOGS = cogs.filter(a => a.netCr > 0);
    const drOpex = opex.filter(a => a.netCr <= 0);
    const crOpex = opex.filter(a => a.netCr > 0);
    const crGeneral = general.filter(a => a.netCr >= 0);
    const drGeneral = general.filter(a => a.netCr < 0);

    const sumDrCOGS = drCOGS.reduce((s, a) => s + Math.abs(a.netCr), 0);
    const sumCrCOGS = crCOGS.reduce((s, a) => s + a.netCr, 0);
    const sumDrOpex = drOpex.reduce((s, a) => s + Math.abs(a.netCr), 0);
    const sumCrOpex = crOpex.reduce((s, a) => s + a.netCr, 0);
    const sumDrGeneral = drGeneral.reduce((s, a) => s + Math.abs(a.netCr), 0);
    const sumCrGeneral = crGeneral.reduce((s, a) => s + a.netCr, 0);
    const sumContraExpense = sumCrCOGS + sumCrOpex;

    const totalRevenueCr = crIncome.reduce((s, a) => s + a.netCr, 0);
    const totalContraInc = drContraIncome.reduce((s, a) => s + Math.abs(a.netCr), 0);
    const totalCOGS = sumDrCOGS - sumCrCOGS;
    const totalOpex = sumDrOpex - sumCrOpex;
    const totalGeneralNet = sumCrGeneral - sumDrGeneral;

    const effectiveRevenue = totalRevenueCr - totalContraInc;
    const grossProfit = effectiveRevenue - totalCOGS;
    const netProfit = grossProfit - totalOpex + totalGeneralNet;
    const gpMargin = effectiveRevenue ? (grossProfit / effectiveRevenue) * 100 : 0;
    const npMargin = effectiveRevenue ? (netProfit / effectiveRevenue) * 100 : 0;

    // The Debit side T-table displays drCOGS, drContraIncome, drOpex, drGeneral
    const drItems = sumDrCOGS + totalContraInc + sumDrOpex + sumDrGeneral;

    // The Credit side T-table displays crIncome, crGeneral, and contra expense credit balances (crCOGS + crOpex)
    const crItems = totalRevenueCr + sumCrGeneral + sumContraExpense;

    const casualLaborAccounts = drCOGS.filter(a => a.type === 'CASUAL_LABOR');
    const casualLaborTotal = casualLaborAccounts.reduce((s, a) => s + Math.abs(a.netCr), 0);
    const directCogsAccounts = drCOGS.filter(a => a.type !== 'CASUAL_LABOR');
    const drGrand = drItems + Math.max(netProfit, 0);
    const crGrand = crItems + Math.max(-netProfit, 0);

    return {
      crIncome,
      crRevenue: crIncome,
      drContraIncome,
      drCOGS,
      casualLaborAccounts,
      casualLaborTotal,
      directCogsAccounts,
      crCOGS,
      drOpex,
      crOpex,
      crGeneral,
      drGeneral,
      totalRevenueCr,
      totalIncomeCr: totalRevenueCr,
      totalExpensesDr: sumDrCOGS + sumDrOpex + totalContraInc + sumDrGeneral,
      totalContraInc,
      effectiveRevenue,
      totalCOGS,
      totalOpex,
      totalGeneralNet,
      sumDrCOGS,
      sumCrCOGS,
      sumDrOpex,
      sumCrOpex,
      sumContraExpense,
      sumCrGeneral,
      sumDrGeneral,
      grossProfit,
      netProfit,
      gpMargin,
      npMargin,
      drGrand,
      crGrand,
    };
  }

  static async getBalanceSheetModel(firmId: mongoose.Types.ObjectId, asOfDate?: string) {
    const trialBalance = await this.getTrialBalance(firmId, undefined, asOfDate);
    const plModel = await this.getProfitAndLossModel(firmId, undefined, asOfDate);

    const isAssetType = (type: string) => ['ASSET', 'FIXED_ASSETS', 'LOANS_ADVANCES'].includes(type?.toUpperCase() || '');
    const isDebtorType = (type: string) => ['DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE'].includes(type?.toUpperCase() || '');
    const isCreditorType = (type: string) => ['CREDITOR', 'SUNDRY_CREDITORS', 'PAYABLE', 'TRANSPORTER'].includes(type?.toUpperCase() || '');
    const isCashBankType = (type: string) => ['CASH', 'BANK', 'BANK_ACCOUNT'].includes(type?.toUpperCase() || '');
    const isStock = (head: string) => ['inventory', 'stock'].some(k => head.toLowerCase().includes(k));
    const isGSTRec = (head: string) => ['gst', 'cgst', 'sgst', 'igst', 'tax receivable', 'input credit', 'input tax'].some(k => head.toLowerCase().includes(k));
    const isDiffOb = (head: string) => head === 'Difference in Opening Balances' || head === 'Opening Balance';

    const bsAccounts = trialBalance.filter(a => 
      ['ASSET', 'LIABILITY', 'DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE', 'CREDITOR', 'SUNDRY_CREDITORS', 'PAYABLE', 'CASH', 'BANK', 'BANK_ACCOUNT', 'CAPITAL', 'LABOR_LEADER', 'TRANSPORTER', 'STAFF', 'LOANS_BORROWINGS', 'LOANS_ADVANCES', 'DUTIES_AND_TAXES', 'FIXED_ASSETS'].includes(a.accountType)
    ).map(a => {
      const netDr = a.totalDebit - a.totalCredit;
      const netCr = a.totalCredit - a.totalDebit;
      return {
        head: a.accountHead,
        type: a.accountType,
        netDr,
        netCr,
        totalDebit: a.totalDebit,
        totalCredit: a.totalCredit,
      };
    });

    const assetsRaw = bsAccounts.filter(a => ['ASSET', 'CASH', 'BANK', 'BANK_ACCOUNT', 'DEBTOR', 'SUNDRY_DEBTORS', 'RECEIVABLE', 'FIXED_ASSETS', 'LOANS_ADVANCES', 'DUTIES_AND_TAXES'].includes(a.type));
    const liabilitiesRaw = bsAccounts.filter(a => ['LIABILITY', 'PAYABLE', 'CREDITOR', 'SUNDRY_CREDITORS', 'LABOR_LEADER', 'CAPITAL', 'TRANSPORTER', 'STAFF', 'LOANS_BORROWINGS', 'DUTIES_AND_TAXES'].includes(a.type));

    const diffObAccount = bsAccounts.find(a => isDiffOb(a.head));
    const diffObNet = diffObAccount ? diffObAccount.netCr : 0;
    const diffObCr = diffObNet > 0 ? diffObNet : 0;
    const diffObDr = diffObNet < 0 ? Math.abs(diffObNet) : 0;

    const stockAssets = assetsRaw.filter(a => isStock(a.head) && a.netDr > 0);
    const gstAssets = assetsRaw.filter(a => !isStock(a.head) && (isGSTRec(a.head) || a.type === 'DUTIES_AND_TAXES') && a.netDr > 0);
    const otherAssets = assetsRaw.filter(a => !isStock(a.head) && !isGSTRec(a.head) && a.type !== 'DUTIES_AND_TAXES' && isAssetType(a.type) && !isDiffOb(a.head) && a.netDr > 0);
    const debtors = assetsRaw.filter(a => isDebtorType(a.type) && a.netDr > 0);
    const cashBank = assetsRaw.filter(a => isCashBankType(a.type) && a.netDr > 0);
    const liabilityDebitBalances = liabilitiesRaw.filter(a => !isDiffOb(a.head) && a.type !== 'DUTIES_AND_TAXES' && a.netDr > 0);

    const totalStock = stockAssets.reduce((s, a) => s + a.netDr, 0);
    const totalGST = gstAssets.reduce((s, a) => s + a.netDr, 0);
    const totalOtherA = otherAssets.reduce((s, a) => s + a.netDr, 0);
    const totalDebtors = debtors.reduce((s, a) => s + a.netDr, 0);
    const totalCashBank = cashBank.reduce((s, a) => s + a.netDr, 0);
    const totalLiabilityDebitBalances = liabilityDebitBalances.reduce((s, a) => s + a.netDr, 0);

    const totalAssets = totalStock + totalGST + totalOtherA + totalDebtors + totalCashBank + totalLiabilityDebitBalances + diffObDr;

    const liabilities = liabilitiesRaw.filter(a => ['LIABILITY', 'LABOR_LEADER', 'STAFF', 'LOANS_BORROWINGS', 'DUTIES_AND_TAXES'].includes(a.type) && a.netCr > 0);
    const creditors = liabilitiesRaw.filter(a => isCreditorType(a.type) && a.netCr > 0);
    const assetCreditBalances = assetsRaw.filter(a => isAssetType(a.type) && !isDiffOb(a.head) && a.netCr > 0);
    const debtorCreditBalances = assetsRaw.filter(a => isDebtorType(a.type) && a.netCr > 0);
    const cashBankCreditBalances = assetsRaw.filter(a => isCashBankType(a.type) && a.netCr > 0);

    const totalLiab = liabilities.reduce((s, a) => s + a.netCr, 0);
    const totalCred = creditors.reduce((s, a) => s + a.netCr, 0);
    const totalAssetCreditBalances = assetCreditBalances.reduce((s, a) => s + a.netCr, 0);
    const totalDebtorCreditBalances = debtorCreditBalances.reduce((s, a) => s + a.netCr, 0);
    const totalCashBankCreditBalances = cashBankCreditBalances.reduce((s, a) => s + a.netCr, 0);

    const totalExtLib = totalLiab + totalCred + totalAssetCreditBalances + totalDebtorCreditBalances + totalCashBankCreditBalances;

    const netProfit = plModel.netProfit;
    const capital = totalAssets - totalExtLib - netProfit;
    const totalLiabSide = totalExtLib + capital + netProfit;

    const balanced = Math.abs(totalAssets - totalLiabSide) < 0.02;

    const currentAssets = totalStock + totalGST + totalOtherA + totalDebtors + totalCashBank;
    const currentLiabilities = totalLiab + totalCred + totalDebtorCreditBalances + totalCashBankCreditBalances;
    const currentRatio = currentLiabilities > 0 ? (currentAssets / currentLiabilities) : (currentAssets > 0 ? 99 : 0);
    const quickRatio = currentLiabilities > 0 ? ((currentAssets - totalStock) / currentLiabilities) : (currentAssets - totalStock > 0 ? 99 : 0);
    const workingCapital = currentAssets - currentLiabilities;

    const assetSideCount = stockAssets.length + gstAssets.length + otherAssets.length + debtors.length + cashBank.length + liabilityDebitBalances.length + (diffObDr > 0 ? 1 : 0);
    const liabilitySideCount = liabilities.length + creditors.length + assetCreditBalances.length + debtorCreditBalances.length + cashBankCreditBalances.length + (diffObCr > 0 ? 1 : 0);

    return {
      capital,
      netProfit,
      diffObCr,
      diffObDr,
      differenceInOpeningBalances: {
        amount: Math.abs(diffObNet),
        type: diffObNet >= 0 ? 'CR' : 'DR',
        isCredit: diffObNet > 0,
        isDebit: diffObNet < 0,
        isZero: Math.abs(diffObNet) < 0.01
      },
      stockAssets,
      gstAssets,
      otherAssets,
      debtors,
      cashBank,
      liabilityDebitBalances,
      totalStock,
      totalGST,
      totalOtherA,
      totalDebtors,
      totalCashBank,
      totalLiabilityDebitBalances,
      totalAssets,
      liabilities,
      creditors,
      assetCreditBalances,
      debtorCreditBalances,
      cashBankCreditBalances,
      totalLiab,
      totalCred,
      totalAssetCreditBalances,
      totalDebtorCreditBalances,
      totalCashBankCreditBalances,
      totalExtLib,
      totalLiabSide,
      balanced,
      currentAssets,
      currentLiabilities,
      currentRatio,
      quickRatio,
      workingCapital,
      assetSideCount,
      liabilitySideCount,
      isEmpty: bsAccounts.length === 0,
    };
  }

  static async getDayBook(
    firmId: mongoose.Types.ObjectId,
    options: {
      date?: string;
      fromDate?: string;
      toDate?: string;
      voucherType?: string;
      accountHead?: string;
      partyId?: string | mongoose.Types.ObjectId;
      search?: string;
      limit?: number;
      offset?: number;
    } = {}
  ) {
    const { date, fromDate, toDate, voucherType, accountHead, partyId, search, limit = 500, offset = 0 } = options;

    const fDate = fromDate || date;
    const tDate = toDate || date;

    const andConditions: any[] = [
      { $or: [{ firmId }, { firm_id: firmId }] },
      { isReversed: { $ne: true } }
    ];

    if (fDate || tDate) {
      const dateFilter: any = {};
      if (fDate) dateFilter.$gte = fDate;
      if (tDate) dateFilter.$lte = tDate;
      andConditions.push({ transactionDate: dateFilter });
    }

    if (voucherType && voucherType !== 'ALL') {
      andConditions.push({ voucherType: voucherType.toUpperCase() });
    }

    if (accountHead) {
      andConditions.push({ accountHead });
    }

    if (partyId && mongoose.Types.ObjectId.isValid(String(partyId))) {
      andConditions.push({ partyId: new mongoose.Types.ObjectId(String(partyId)) });
    }

    if (search) {
      const q = search.trim();
      andConditions.push({
        $or: [
          { voucherNo: { $regex: q, $options: 'i' } },
          { narration: { $regex: q, $options: 'i' } },
          { accountHead: { $regex: q, $options: 'i' } },
          { createdBy: { $regex: q, $options: 'i' } }
        ]
      });
    }

    const baseFilter: any = { $and: andConditions };

    // Fetch matching ledger rows
    const entries = await Ledger.find(baseFilter)
      .sort({ transactionDate: -1, createdAt: -1, voucherNo: 1 })
      .lean();

    // Group entries by Voucher Group / Voucher No
    const voucherMap = new Map<string, any>();

    entries.forEach((e: any) => {
      const groupKey = e.voucherGroupId || `${e.voucherType || 'VOUCHER'}_${e.voucherNo || ''}_${e.transactionDate}`;
      if (!voucherMap.has(groupKey)) {
        voucherMap.set(groupKey, {
          voucherGroupId: e.voucherGroupId || groupKey,
          voucherNo: e.voucherNo || '-',
          voucherType: e.voucherType || 'JOURNAL',
          transactionDate: e.transactionDate,
          narration: e.narration || '',
          refType: e.refType || '',
          refId: e.refId ? String(e.refId) : undefined,
          partyId: e.partyId ? String(e.partyId) : undefined,
          paymentMode: e.paymentMode || '',
          createdBy: e.createdBy || '',
          createdAt: e.createdAt,
          entries: [],
          totalDebit: 0,
          totalCredit: 0,
          primaryAccount: '',
          contraAccount: '',
        });
      }

      const v = voucherMap.get(groupKey);
      v.entries.push({
        _id: e._id ? String(e._id) : undefined,
        accountHead: e.accountHead,
        accountType: e.accountType,
        debitAmount: Number(e.debitAmount || 0),
        creditAmount: Number(e.creditAmount || 0),
        narration: e.narration || '',
        paymentMode: e.paymentMode || ''
      });

      v.totalDebit += Number(e.debitAmount || 0);
      v.totalCredit += Number(e.creditAmount || 0);
    });

    const allVouchers = Array.from(voucherMap.values()).map(v => {
      v.totalDebit = Number(v.totalDebit.toFixed(2));
      v.totalCredit = Number(v.totalCredit.toFixed(2));
      
      const drHeads = v.entries.filter((en: any) => en.debitAmount > 0).map((en: any) => en.accountHead);
      const crHeads = v.entries.filter((en: any) => en.creditAmount > 0).map((en: any) => en.accountHead);
      v.drParticulars = drHeads.join(', ');
      v.crParticulars = crHeads.join(', ');
      v.primaryAccount = drHeads[0] || crHeads[0] || v.entries[0]?.accountHead || 'General';
      v.contraAccount = crHeads[0] || drHeads[0] || '';
      v.isBalanced = Math.abs(v.totalDebit - v.totalCredit) < 0.01;
      return v;
    });

    let totalDebits = 0;
    let totalCredits = 0;
    let totalReceipts = 0;
    let totalPayments = 0;
    let totalSales = 0;
    let totalPurchases = 0;
    let totalJournals = 0;
    let totalContras = 0;

    const voucherTypeCounts: Record<string, number> = {};

    allVouchers.forEach(v => {
      const vtype = (v.voucherType || 'JOURNAL').toUpperCase();
      voucherTypeCounts[vtype] = (voucherTypeCounts[vtype] || 0) + 1;

      totalDebits += v.totalDebit;
      totalCredits += v.totalCredit;

      if (vtype.includes('RECEIPT')) totalReceipts += v.totalDebit;
      else if (vtype.includes('PAYMENT')) totalPayments += v.totalCredit;
      else if (vtype.includes('SALES')) totalSales += v.totalDebit;
      else if (vtype.includes('PURCHASE')) totalPurchases += v.totalCredit;
      else if (vtype.includes('CONTRA')) totalContras += v.totalDebit;
      else totalJournals += v.totalDebit;
    });

    const totalVouchers = allVouchers.length;
    const paginatedVouchers = allVouchers.slice(offset, offset + limit);

    return {
      vouchers: paginatedVouchers,
      totalCount: totalVouchers,
      summary: {
        totalVouchers,
        totalDebits: Number(totalDebits.toFixed(2)),
        totalCredits: Number(totalCredits.toFixed(2)),
        totalReceipts: Number(totalReceipts.toFixed(2)),
        totalPayments: Number(totalPayments.toFixed(2)),
        totalSales: Number(totalSales.toFixed(2)),
        totalPurchases: Number(totalPurchases.toFixed(2)),
        totalJournals: Number(totalJournals.toFixed(2)),
        totalContras: Number(totalContras.toFixed(2)),
        netFlow: Number((totalReceipts - totalPayments).toFixed(2)),
        isBooksBalanced: Math.abs(totalDebits - totalCredits) < 0.01,
        voucherTypeCounts,
        period: {
          fromDate: fDate || 'Beginning',
          toDate: tDate || 'Today'
        }
      }
    };
  }
}
