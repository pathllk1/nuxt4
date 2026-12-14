import mongoose from 'mongoose';
import Ledger from '../../../models/Ledger';
import Advance from '../../../models/Advance';
import MasterRoll from '../../../models/MasterRoll';
import Party from '../../../models/Party';
import Bill from '../../../models/Bill';
import BankAccount from '../../../models/BankAccount';
import Wage from '../../../models/Wage';
import { requireAuthSession } from '../../../utils/auth';
import { getSql, connectPostgres } from '../../../utils/pg.config';

export default defineEventHandler(async (event) => {
  const user = await requireAuthSession(event);
  if (!user.firm_id) {
    throw createError({ statusCode: 400, statusMessage: 'No firm associated' });
  }

  const query = getQuery(event);
  const targetId = query.id ? String(query.id) : '';
  const category = query.category ? String(query.category).toUpperCase() : undefined;
  const toDate = query.toDate ? String(query.toDate) : undefined;
  const firmIdObj = new mongoose.Types.ObjectId(String(user.firm_id));
  const firmIdStr = String(user.firm_id);

  if (!targetId) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid entity ID' });
  }
  if (category && !['AR', 'AP', 'BANK', 'LABOR', 'ADVANCE'].includes(category)) {
    throw createError({ statusCode: 400, statusMessage: 'Unsupported reconciliation category' });
  }
  if (toDate) {
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toDate);
    if (!dateMatch) throw createError({ statusCode: 400, statusMessage: 'Invalid toDate. Expected YYYY-MM-DD.' });
    const [, year, month, day] = dateMatch;
    const parsedDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (
      parsedDate.getUTCFullYear() !== Number(year) ||
      parsedDate.getUTCMonth() !== Number(month) - 1 ||
      parsedDate.getUTCDate() !== Number(day)
    ) {
      throw createError({ statusCode: 400, statusMessage: 'toDate must be a real calendar date.' });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Handle Labor Leader category (targetId can be UUID, Leader Name, or Head)
  // ─────────────────────────────────────────────────────────────────────────
  if (category === 'LABOR' || !mongoose.Types.ObjectId.isValid(targetId)) {
    let sql = getSql();
    if (!sql) sql = await connectPostgres();
    if (sql) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId);
      let leader: any = null;
      if (isUuid) {
        const [l] = await sql`SELECT id, name, pan, phone FROM labor_leaders WHERE firm_id = ${firmIdStr} AND id = ${targetId} LIMIT 1`;
        leader = l;
        if (!leader) {
          const [adv] = await sql`
            SELECT a.id, p.leader_id, l.name as leader_name
            FROM labor_advances a
            JOIN labor_periods p ON a.period_id = p.id
            JOIN labor_leaders l ON p.leader_id = l.id
            WHERE a.firm_id = ${firmIdStr} AND a.id = ${targetId}
            LIMIT 1
          `;
          if (adv) {
            leader = { id: adv.leader_id, name: adv.leader_name };
          }
        }
      } else {
        const [l] = await sql`
          SELECT id, name, pan, phone
          FROM labor_leaders
          WHERE firm_id = ${firmIdStr} AND LOWER(TRIM(name)) = ${targetId.toLowerCase().trim()}
          LIMIT 1
        `;
        leader = l;
      }

      const leaderName = leader?.name || targetId;
      const ledgerFilter: any = {
        $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }, { firmId: firmIdStr }, { firm_id: firmIdStr }],
        accountHead: { $regex: `^${leaderName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
        accountType: 'LABOR_LEADER',
        isReversed: { $ne: true }
      };
      if (toDate) ledgerFilter.transactionDate = { $lte: toDate };
      const ledgerEntries = await Ledger.find(ledgerFilter).sort({ transactionDate: 1 }).lean();

      let glDebit = 0;
      let glCredit = 0;
      for (const l of ledgerEntries) {
        glDebit += Number(l.debitAmount || 0);
        glCredit += Number(l.creditAmount || 0);
      }
      const glNet = glDebit - glCredit;

      let subledgerEntries: any[] = [];
      let slNet = 0;
      if (leader) {
        const advances = await sql`
          SELECT a.id, a.amount, a.payment_date, a.payment_mode, a.ledger_voucher_group_id,
                 a.gross_amount, a.tds_amount, a.tds_mode, 'ADVANCE' as type
          FROM labor_advances a
          JOIN labor_periods p ON a.period_id = p.id
          WHERE a.firm_id = ${firmIdStr} AND p.leader_id = ${leader.id}
            ${toDate ? sql`AND a.payment_date <= ${toDate}` : sql``}
          ORDER BY a.payment_date ASC
        `;

        const settlements = await sql`
          SELECT s.id, s.total_wages, s.total_expenses, s.paid_amount, s.net_payable, s.payment_date,
                 s.ledger_voucher_group_id, 'SETTLEMENT' as type
          FROM labor_settlements s
          JOIN labor_periods p ON s.period_id = p.id
          WHERE p.firm_id = ${firmIdStr} AND p.leader_id = ${leader.id}
            ${toDate ? sql`AND s.payment_date <= ${toDate}` : sql``}
          ORDER BY s.payment_date ASC
        `;

        let totalAdv = 0;
        for (const a of advances) totalAdv += Number(a.amount || 0);
        let sumW = 0, sumE = 0, sumP = 0, sumAdj = 0;
        for (const s of settlements) {
          sumW += Number(s.total_wages || 0);
          sumE += Number(s.total_expenses || 0);
          sumP += Number(s.paid_amount || 0);
          const adj = Number(s.net_payable || 0) > 0 ? (Number(s.net_payable) - Number(s.paid_amount || 0)) : 0;
          sumAdj += adj;
        }

        slNet = (totalAdv + sumP + sumAdj) - (sumW + sumE);
        subledgerEntries = [
          ...advances.map((a: any) => ({ ...a, date: a.payment_date, amount: Number(a.amount) })),
          ...settlements.map((s: any) => ({ ...s, date: s.payment_date, amount: Number(s.paid_amount) }))
        ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      }

      const variance = Math.round(Math.abs(glNet - slNet) * 100) / 100;
      return {
        success: true,
        data: {
          entityType: 'LABOR_LEADER',
          category: 'LABOR',
          entityName: leaderName,
          leader,
          glSummary: {
            totalDebit: glDebit,
            totalCredit: glCredit,
            netBalance: glNet,
            balanceType: glNet >= 0 ? 'DR' : 'CR',
            entryCount: ledgerEntries.length
          },
          slSummary: {
            totalAdvances: slNet,
            netBalance: slNet,
            balanceType: slNet >= 0 ? 'DR' : 'CR',
            entryCount: subledgerEntries.length
          },
          variance,
          ledgerEntries,
          subledgerEntries
        }
      };
    }
  }

  if (!mongoose.Types.ObjectId.isValid(targetId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid entity ID' });
  }
  const targetIdObj = new mongoose.Types.ObjectId(targetId);

  // ─────────────────────────────────────────────────────────────────────────
  // 1. Check if targetId is a Party (Trade Creditor / Debtor) OR a Bill ID
  // ─────────────────────────────────────────────────────────────────────────
  let party = null;
  let inspectedBill: any = null;
  if (category === 'AP' || category === 'AR' || !category) {
    party = await Party.findOne({
      _id: targetIdObj,
      $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }]
    }, 'name partyType openingBalance balanceType').lean();

    if (!party) {
      inspectedBill = await Bill.findOne({
        _id: targetIdObj,
        $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }]
      }).lean();
      if (inspectedBill?.partyId) {
        party = await Party.findOne({
          _id: inspectedBill.partyId,
          $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }]
        }, 'name partyType openingBalance balanceType').lean();
      }
    }
  }

  if (party || inspectedBill || category === 'AP' || category === 'AR') {
    if (!party && !inspectedBill) {
      throw createError({ statusCode: 404, statusMessage: 'Party or bill not found in current firm' });
    }
    const partyCategory = category === 'AR' || category === 'AP'
      ? category
      : (inspectedBill
          ? (['SALES', 'CREDIT_NOTE'].includes(String(inspectedBill.btype)) ? 'AR' : 'AP')
          : (party?.partyType === 'SUPPLIER' ? 'AP' : 'AR'));
    const targetAccountTypes = partyCategory === 'AR'
      ? ['SUNDRY_DEBTORS', 'DEBTOR']
      : ['SUNDRY_CREDITORS', 'CREDITOR'];

    const partyIdForQuery = party?._id || inspectedBill?.partyId;

    // Query GL ledger entries: when inspecting a specific Bill, show all party-control legs for that voucher/bill
    // across BOTH SUNDRY_DEBTORS & SUNDRY_CREDITORS so cross-posted legs (e.g. SALES posted to SUNDRY_CREDITORS) are visible!
    const ledgerFilter: any = inspectedBill
      ? {
          $or: [
            { firmId: firmIdObj },
            { firm_id: firmIdObj },
            { firmId: firmIdStr },
            { firm_id: firmIdStr }
          ],
          $and: [
            {
              $or: [
                ...(inspectedBill.voucherId ? [{ voucherGroupId: inspectedBill.voucherId }] : []),
                { refId: inspectedBill._id }
              ]
            }
          ],
          accountType: { $in: ['SUNDRY_DEBTORS', 'DEBTOR', 'SUNDRY_CREDITORS', 'CREDITOR'] },
          isReversed: { $ne: true }
        }
      : {
          $or: [
            { firmId: firmIdObj },
            { firm_id: firmIdObj },
            { firmId: firmIdStr },
            { firm_id: firmIdStr }
          ],
          partyId: partyIdForQuery,
          accountType: { $in: targetAccountTypes },
          isReversed: { $ne: true }
        };
    if (toDate) {
      ledgerFilter.transactionDate = { $lte: toDate };
    }
    const ledgerEntries = await Ledger.find(ledgerFilter).sort({ transactionDate: 1 }).lean();

    let glDebit = 0;
    let glCredit = 0;
    for (const l of ledgerEntries) {
      const debit = Number(l.debitAmount);
      const credit = Number(l.creditAmount);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw createError({ statusCode: 409, statusMessage: `Ledger record ${l._id} has invalid debit or credit amounts.` });
      }
      if (inspectedBill) {
        // Only count legs in the expected control category toward glNet for that category
        if (targetAccountTypes.includes(String(l.accountType || '').toUpperCase())) {
          glDebit += debit;
          glCredit += credit;
        }
      } else {
        glDebit += debit;
        glCredit += credit;
      }
    }
    // For AP (Creditors): Net balance is Credit. For AR (Debtors): Net balance is Debit.
    const glNet = partyCategory === 'AP' ? (glCredit - glDebit) : (glDebit - glCredit);

    const subledgerEntries: any[] = [];
    let slNet = 0;

    if (inspectedBill) {
      const amt = Number(inspectedBill.netTotal);
      if (!Number.isFinite(amt)) {
        throw createError({ statusCode: 409, statusMessage: `Bill ${inspectedBill.bno} has an invalid net total.` });
      }
      const billDelta = partyCategory === 'AR'
        ? (inspectedBill.btype === 'CREDIT_NOTE' ? -amt : amt)
        : (inspectedBill.btype === 'DEBIT_NOTE' ? -amt : amt);
      slNet = billDelta;
      subledgerEntries.push({
        _id: String(inspectedBill._id),
        date: inspectedBill.bdate,
        type: inspectedBill.btype,
        remarks: `Bill #${inspectedBill.bno} (Voucher: ${inspectedBill.voucherId || 'None'})`,
        amount: amt,
        bno: inspectedBill.bno,
        voucherId: inspectedBill.voucherId
      });
    } else if (party) {
      const rawOb = Number(party.openingBalance || 0);
      if (!Number.isFinite(rawOb)) {
        throw createError({ statusCode: 409, statusMessage: 'Party opening balance is invalid.' });
      }
      if (rawOb > 0) {
        const pType = String(party.partyType || 'CUSTOMER').toUpperCase();
        const balType = String(party.balanceType || (pType === 'SUPPLIER' ? 'CR' : 'DR')).toUpperCase();
        const appliesToCategory = partyCategory === 'AR'
          ? (pType === 'CUSTOMER' || (pType === 'BOTH' && balType === 'DR'))
          : (pType === 'SUPPLIER' || (pType === 'BOTH' && balType === 'CR'));

        if (appliesToCategory) {
          const obDelta = partyCategory === 'AR'
            ? (balType === 'CR' ? -rawOb : rawOb)
            : (balType === 'DR' ? -rawOb : rawOb);
          slNet += obDelta;
          subledgerEntries.push({
            _id: 'OPENING',
            date: 'Opening',
            type: `OPENING (${balType})`,
            remarks: `Party Opening Balance (${balType})`,
            amount: rawOb,
            bno: 'OPENING'
          });
        }
      }

      // Commercial bills (including bills cancelled after toDate when toDate is historical)
      const billTypes = partyCategory === 'AR' ? ['SALES', 'CREDIT_NOTE'] : ['PURCHASE', 'DEBIT_NOTE'];
      const billFilter: any = {
        $or: [
          { firmId: firmIdObj },
          { firm_id: firmIdObj },
          { firmId: firmIdStr },
          { firm_id: firmIdStr }
        ],
        partyId: partyIdForQuery,
        btype: { $in: billTypes },
        status: { $in: ['ACTIVE', 'CANCELLED'] }
      };
      if (toDate) {
        billFilter.bdate = { $lte: toDate };
      }
      const candidateBills = await Bill.find(billFilter).sort({ bdate: 1 }).lean();
      const cancelledIds = candidateBills.filter((b: any) => b.status === 'CANCELLED').map((b: any) => b._id);
      const cancelledSet = new Set<string>();
      if (cancelledIds.length > 0) {
        const cancelQuery: any = {
          $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }],
          refType: 'BILL_CANCELLATION',
          refId: { $in: cancelledIds },
          isReversed: { $ne: true }
        };
        if (toDate) cancelQuery.transactionDate = { $lte: toDate };
        const cancelDocs = await Ledger.find(cancelQuery, 'refId').lean();
        for (const c of cancelDocs) {
          if (c.refId) cancelledSet.add(String(c.refId));
        }
      }
      const bills = candidateBills.filter((b: any) => b.status === 'ACTIVE' || !cancelledSet.has(String(b._id)));

      for (const b of bills) {
        const amt = Number(b.netTotal);
        if (!Number.isFinite(amt)) {
          throw createError({ statusCode: 409, statusMessage: `Bill ${b.bno} has an invalid net total.` });
        }
        const delta = partyCategory === 'AR'
          ? (b.btype === 'CREDIT_NOTE' ? -amt : amt)
          : (b.btype === 'DEBIT_NOTE' ? -amt : amt);
        slNet += delta;
        subledgerEntries.push({
          _id: String(b._id),
          date: b.bdate,
          type: b.btype,
          remarks: `Bill #${b.bno} (Voucher: ${b.voucherId || 'None'})`,
          amount: amt,
          bno: b.bno,
          voucherId: b.voucherId
        });
      }

      // Non-bill vouchers (Payments / Receipts / Journals excluding BILL, BILL_CANCELLATION, OPENING_BALANCE)
      const nonBillFilter: any = {
        $or: [
          { firmId: firmIdObj },
          { firm_id: firmIdObj },
          { firmId: firmIdStr },
          { firm_id: firmIdStr }
        ],
        partyId: partyIdForQuery,
        accountType: { $in: targetAccountTypes },
        refType: { $nin: ['BILL', 'BILL_CANCELLATION', 'OPENING_BALANCE'] },
        isReversed: { $ne: true }
      };
      if (toDate) nonBillFilter.transactionDate = { $lte: toDate };
      const nonBillLegs = await Ledger.find(nonBillFilter).sort({ transactionDate: 1 }).lean();
      for (const leg of nonBillLegs) {
        const dr = Number(leg.debitAmount || 0);
        const cr = Number(leg.creditAmount || 0);
        const delta = partyCategory === 'AR' ? (dr - cr) : (cr - dr);
        slNet += delta;
        subledgerEntries.push({
          _id: String(leg._id),
          date: leg.transactionDate,
          type: leg.voucherType || leg.refType || 'VOUCHER',
          remarks: leg.narration || `Voucher ${leg.voucherNo || leg.voucherGroupId || ''}`,
          amount: dr > 0 ? dr : cr,
          bno: leg.voucherNo || leg.voucherGroupId || 'VOUCHER',
          voucherId: leg.voucherGroupId
        });
      }
    }

    const variance = Math.round(Math.abs(glNet - slNet) * 100) / 100;

    return {
      success: true,
      data: {
        entityType: inspectedBill ? 'BILL' : 'PARTY',
        category: partyCategory,
        entityName: inspectedBill
          ? `${party?.name || inspectedBill.partyName || 'Party'} — Bill ${inspectedBill.bno}`
          : (party?.name || 'Party Account'),
        party,
        bill: inspectedBill,
        employee: null,
        glSummary: {
          totalDebit: glDebit,
          totalCredit: glCredit,
          netBalance: glNet,
          balanceType: partyCategory === 'AP' ? (glNet >= 0 ? 'CR' : 'DR') : (glNet >= 0 ? 'DR' : 'CR'),
          entryCount: ledgerEntries.length
        },
        slSummary: {
          available: true,
          reason: null,
          netBalance: Math.abs(slNet),
          balanceType: partyCategory === 'AP' ? (slNet >= 0 ? 'CR' : 'DR') : (slNet >= 0 ? 'DR' : 'CR'),
          entryCount: subledgerEntries.length
        },
        variance,
        ledgerEntries,
        subledgerEntries,
        advanceEntries: subledgerEntries // Alias for template compatibility
      }
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 2. Check if targetId is a BankAccount
  // ─────────────────────────────────────────────────────────────────────────
  let bankAccount = null;
  if (category === 'BANK' || !category) {
    bankAccount = await BankAccount.findOne({
      _id: targetIdObj,
      $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }]
    }, 'account_name account_number').lean();
  }

  if (bankAccount || category === 'BANK') {
    if (!bankAccount) throw createError({ statusCode: 404, statusMessage: 'Bank account not found in current firm' });
    const glFilter: any = {
      $or: [
        { firmId: firmIdObj },
        { firm_id: firmIdObj },
        { firmId: firmIdStr },
        { firm_id: firmIdStr }
      ],
      bankAccountId: targetIdObj,
      isReversed: { $ne: true }
    };
    if (toDate) {
      glFilter.transactionDate = { $lte: toDate };
    }
    const ledgerEntries = await Ledger.find(glFilter).sort({ transactionDate: 1 }).lean();

    let glDebit = 0;
    let glCredit = 0;
    for (const l of ledgerEntries) {
      glDebit += Number(l.debitAmount || 0);
      glCredit += Number(l.creditAmount || 0);
    }
    const glNet = glDebit - glCredit;

    // Build operational subledger from registered wage disbursements and operational vouchers
    const wageEntries = await Wage.find({
      $or: [
        { firmId: firmIdObj },
        { firm_id: firmIdObj },
        { firmId: firmIdStr },
        { firm_id: firmIdStr }
      ],
      bank_account_id: targetIdObj,
      status: 'POSTED',
      ...(toDate ? { paid_date: { $lte: toDate } } : {})
    })
      .populate('master_roll_id', 'employee_name')
      .sort({ paid_date: 1 })
      .lean();

    const subledgerEntries: any[] = [];
    const wageVoucherGroupIds = new Set<string>();

    for (const w of wageEntries) {
      const empName = (w.master_roll_id as any)?.employee_name || 'Employee';
      const amt = Number(w.net_salary || 0);
      if (w.voucher_group_id) {
        wageVoucherGroupIds.add(String(w.voucher_group_id));
      }
      subledgerEntries.push({
        _id: String(w._id),
        date: w.paid_date || 'N/A',
        type: `WAGE (${w.payment_mode || 'NEFT'})`,
        remarks: `Wages paid to ${empName} - ${w.salary_month}${w.cheque_no ? ` - Chq: ${w.cheque_no}` : ''}`,
        amount: amt,
        bno: w.cheque_no || w.salary_month,
        voucherId: w.voucher_group_id
      });
    }

    // Non-wage operational payments / transfers in GL
    const nonWageLegs = ledgerEntries.filter(
      (l: any) => !l.isWageEntry && l.refType !== 'WAGE' && l.refType !== 'WAGE_PAYOUT' && !wageVoucherGroupIds.has(String(l.voucherGroupId))
    );
    for (const leg of nonWageLegs) {
      const amt = Number(leg.creditAmount || leg.debitAmount || 0);
      subledgerEntries.push({
        _id: String(leg._id),
        date: leg.transactionDate,
        type: leg.voucherType || (Number(leg.creditAmount) > 0 ? 'PAYMENT' : 'RECEIPT'),
        remarks: leg.narration || 'Bank Operational Transaction',
        amount: amt,
        bno: leg.voucherNo || leg.voucherGroupId || 'N/A',
        voucherId: leg.voucherGroupId
      });
    }

    // Sort all subledger entries chronologically
    subledgerEntries.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    return {
      success: true,
      data: {
        entityType: 'BANK',
        category: 'BANK',
        entityName: bankAccount.account_name,
        bankAccount,
        employee: null,
        glSummary: {
          totalDebit: glDebit,
          totalCredit: glCredit,
          netBalance: glNet,
          balanceType: glNet >= 0 ? 'DR' : 'CR',
          entryCount: ledgerEntries.length
        },
        slSummary: {
          available: false,
          reason: 'No independent bank statement feed is available for comparison against GL bank entries.',
          netBalance: null,
          balanceType: null,
          entryCount: subledgerEntries.length
        },
        variance: null,
        ledgerEntries,
        subledgerEntries,
        advanceEntries: subledgerEntries
      }
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // 3. Fallback to Employee / MasterRoll (Labor Leaders & Employee Advances)
  // ─────────────────────────────────────────────────────────────────────────
  const employee = await MasterRoll.findOne({
    _id: targetIdObj,
    $or: [{ firmId: firmIdObj }, { firm_id: firmIdObj }]
  }, 'employee_name').lean();
  if (!employee) throw createError({ statusCode: 404, statusMessage: 'Employee not found in current firm' });

  const ledgerFilter: any = {
    $or: [
      { firmId: firmIdObj },
      { firm_id: firmIdObj },
      { firmId: firmIdStr },
      { firm_id: firmIdStr }
    ],
    $and: [
      {
        $or: [
          { masterRollId: targetIdObj },
          { masterRollId: targetId },
          { master_roll_id: targetIdObj },
          { master_roll_id: targetId },
          { 'tags.masterRollId': targetIdObj },
          { 'tags.masterRollId': targetId }
        ]
      }
    ],
    accountHead: 'Advance to Employees',
    isReversed: { $ne: true }
  };
  if (toDate) {
    ledgerFilter.transactionDate = { $lte: toDate };
  }
  const ledgerEntries = await Ledger.find(ledgerFilter).sort({ transactionDate: 1 }).lean();

  const advanceFilter: any = {
    $or: [
      { firm_id: firmIdObj },
      { firmId: firmIdObj },
      { firm_id: firmIdStr },
      { firmId: firmIdStr }
    ],
    $and: [
      {
        $or: [
          { master_roll_id: targetIdObj },
          { master_roll_id: targetId },
          { masterRollId: targetIdObj },
          { masterRollId: targetId }
        ]
      }
    ]
  };
  if (toDate) {
    advanceFilter.date = { $lte: toDate };
  }
  const advanceEntries = await Advance.find(advanceFilter).sort({ date: 1 }).lean();

  let glDebit = 0;
  let glCredit = 0;
  for (const l of ledgerEntries) {
    glDebit += Number(l.debitAmount || 0);
    glCredit += Number(l.creditAmount || 0);
  }

  let slAdvances = 0;
  let slRepayments = 0;
  for (const a of advanceEntries) {
    const amount = Number(a.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw createError({ statusCode: 409, statusMessage: `Advance record ${a._id} has an invalid amount.` });
    }
    if (a.type === 'ADVANCE') slAdvances += amount;
    else if (a.type === 'REPAYMENT') slRepayments += amount;
    else throw createError({ statusCode: 409, statusMessage: `Advance record ${a._id} has unsupported type "${a.type}".` });
  }

  const glNet = glDebit - glCredit;
  const slNet = slAdvances - slRepayments;
  const variance = Math.round(Math.abs(glNet - slNet) * 100) / 100;

  return {
    success: true,
    data: {
      entityType: 'EMPLOYEE',
      category: 'LABOR',
      entityName: employee.employee_name,
      employee,
      glSummary: {
        totalDebit: glDebit,
        totalCredit: glCredit,
        netBalance: glNet,
        balanceType: glNet >= 0 ? 'DR' : 'CR',
        entryCount: ledgerEntries.length
      },
      slSummary: {
        totalAdvances: slAdvances,
        totalRepayments: slRepayments,
        netBalance: slNet,
        balanceType: slNet >= 0 ? 'DR' : 'CR',
        entryCount: advanceEntries.length
      },
      variance,
      ledgerEntries,
      advanceEntries,
      subledgerEntries: advanceEntries
    }
  };
});
