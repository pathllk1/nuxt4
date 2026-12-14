import mongoose from 'mongoose';
import Ledger from '../../models/Ledger';
import Party from '../../models/Party';
import BankAccount from '../../models/BankAccount';
import ChartOfAccounts from '../../models/ChartOfAccounts';
import Advance from '../../models/Advance';
import MasterRoll from '../../models/MasterRoll';
import Bill from '../../models/Bill';

// ─────────────────────────────────────────────────────────────────────────
// SUB-LEDGER TO GENERAL LEDGER (SL-GL) RECONCILIATION SERVICE
//
// In an Enterprise ERP, the General Ledger is the SINGLE source of truth.
// Sub-ledgers (customer statements, vendor payables, bank registers) must
// be strict mathematical projections of GL entries tagged with partyId or
// bankAccountId.
//
// This service detects drift between sub-ledger totals and GL control
// account totals. Any variance indicates either:
//   - Untagged journal entries (partyId missing)
//   - Direct database modifications bypassing the posting engine
//   - Legacy entries from before the unified engine was deployed
//
// IMPORTANT: This service is READ-ONLY. It never modifies data.
// ─────────────────────────────────────────────────────────────────────────

export interface IReconciliationVariance {
  category: 'AR' | 'AP' | 'BANK' | 'LABOR' | 'ADVANCE';
  entityName: string;
  entityId: string;
  glBalance: number;
  glBalanceType: 'DR' | 'CR';
  slBalance: number | null;
  slBalanceType: 'DR' | 'CR';
  variance: number | null;
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
}

export interface IReconciliationReport {
  firmId: string;
  timestamp: string;
  toDate?: string;
  overallStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL';
  arSummary: { glTotal: number; slTotal: number | null; variance: number | null; status: string; available: boolean };
  apSummary: { glTotal: number; slTotal: number | null; variance: number | null; status: string; available: boolean };
  bankSummary: { glTotal: number; slTotal: number | null; variance: number | null; status: string; available: boolean };
  laborSummary: { glTotal: number; slTotal: number | null; variance: number | null; status: string; available: boolean };
  advanceSummary?: { glTotal: number; slTotal: number; variance: number; status: string };
  variances: IReconciliationVariance[];
  untaggedVoucherCount: number;
}

export class SLGLReconcilerService {

  /**
   * Runs a full SL-GL reconciliation for a firm and returns a variance report.
   *
   * This compares:
   *   1. Sum of all partyId-tagged SUNDRY_DEBTORS GL entries → vs → Party AR sub-ledger
   *   2. Sum of all partyId-tagged SUNDRY_CREDITORS GL entries → vs → Party AP sub-ledger
   *   3. Sum of all bankAccountId-tagged BANK/CASH GL entries → vs → BankAccount balances
   *   4. Sum of all partyId-tagged LABOR_LEADER GL entries → vs → Labor leader sub-ledger
   *
   * @param firmId - The firm to reconcile
   * @param toDate - Optional cutoff date (YYYY-MM-DD). Defaults to today.
   */
  static async runReconciliation(
    firmId: mongoose.Types.ObjectId | string,
    toDate?: string
  ): Promise<IReconciliationReport> {
    const cutoffDate: string = toDate || (new Date().toISOString().split('T')[0] as string);
    const firmIdObj = typeof firmId === 'string' ? new mongoose.Types.ObjectId(firmId) : firmId;

    const [arResult, apResult, bankResult, laborResult, advResult, untaggedCount] = await Promise.all([
      this.reconcileAccountsReceivable(firmIdObj, cutoffDate),
      this.reconcileAccountsPayable(firmIdObj, cutoffDate),
      this.reconcileBankAccounts(firmIdObj, cutoffDate),
      this.reconcileLaborLeaders(firmIdObj, cutoffDate),
      this.reconcileEmployeeAdvances(firmIdObj, cutoffDate),
      this.countUntaggedPartyVouchers(firmIdObj, cutoffDate),
    ]);

    const allVariances = [
      ...arResult.variances,
      ...apResult.variances,
      ...bankResult.variances,
      ...laborResult.variances,
      ...advResult.variances,
    ];

    const hasCritical = allVariances.some(v => v.status === 'CRITICAL') ||
      [arResult.summary, apResult.summary, bankResult.summary, laborResult.summary, advResult.summary]
        .some(summary => summary.status === 'CRITICAL');
    const hasWarning = allVariances.some(v => v.status === 'WARNING') ||
      [arResult.summary, apResult.summary, bankResult.summary, laborResult.summary, advResult.summary]
        .some(summary => summary.status === 'WARNING');

    return {
      firmId: String(firmId),
      timestamp: new Date().toISOString(),
      toDate: cutoffDate,
      overallStatus: hasCritical ? 'CRITICAL' : hasWarning ? 'WARNING' : 'HEALTHY',
      arSummary: arResult.summary,
      apSummary: apResult.summary,
      bankSummary: bankResult.summary,
      laborSummary: laborResult.summary,
      advanceSummary: advResult.summary,
      variances: allVariances.filter(v => v.status !== 'HEALTHY'),
      untaggedVoucherCount: untaggedCount,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // AR (Accounts Receivable) — SUNDRY_DEBTORS
  // ═══════════════════════════════════════════════════════════════════════

  private static async reconcileAccountsReceivable(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ) {
    return this.reconcilePartyCategory(firmId, toDate, 'SUNDRY_DEBTORS', 'AR');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // AP (Accounts Payable) — SUNDRY_CREDITORS
  // ═══════════════════════════════════════════════════════════════════════

  private static async reconcileAccountsPayable(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ) {
    return this.reconcilePartyCategory(firmId, toDate, 'SUNDRY_CREDITORS', 'AP');
  }

  // ═══════════════════════════════════════════════════════════════════════
  // LABOR LEADERS — LABOR_LEADER (Reconciled via COA / PostgreSQL Leader Registry)
  // ═══════════════════════════════════════════════════════════════════════

  private static async reconcileLaborLeaders(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ) {
    // GL side: aggregate by accountHead for accountType = 'LABOR_LEADER'
    const glBalances = await Ledger.aggregate([
      {
        $match: {
          $or: [{ firmId }, { firm_id: firmId }],
          accountType: 'LABOR_LEADER',
          isReversed: { $ne: true },
          transactionDate: { $lte: toDate },
        },
      },
      {
        $group: {
          _id: '$accountHead',
          totalDebit: { $sum: '$debitAmount' },
          totalCredit: { $sum: '$creditAmount' },
        },
      },
    ]);

    const glMap = new Map<string, number>();
    let glGrandTotal = 0;

    for (const row of glBalances) {
      const net = (row.totalDebit || 0) - (row.totalCredit || 0);
      glMap.set(String(row._id).trim().toLowerCase(), net);
      glGrandTotal += net;
    }

    // SL side: query registered labor leaders from ChartOfAccounts for this firm
    const coaLeaders = await ChartOfAccounts.find(
      {
        $or: [{ firm_id: firmId }, { firmId: firmId }],
        account_type: 'LABOR_LEADER',
      },
      'account_name'
    ).lean();

    const leaderMap = new Map<string, string>();
    for (const l of coaLeaders) {
      leaderMap.set(l.account_name.trim().toLowerCase(), l.account_name);
    }

    // Cross-Database: Query registered Labor Leaders and independent operational total from PostgreSQL (F-05)
    let slOperationalTotal = 0;
    let laborSourceAvailable = true;
    try {
      const { getSql, connectPostgres, isPgReady } = await import('../pg.config');
      let sql = getSql();
      if (!sql || !isPgReady()) {
        sql = await connectPostgres();
      }
      if (sql && isPgReady()) {
        const pgLeaders = await sql`
          SELECT id, name
          FROM labor_leaders
          WHERE firm_id = ${String(firmId)}
        `;
        for (const pl of pgLeaders) {
          const lowerName = String(pl.name).trim().toLowerCase();
          if (!leaderMap.has(lowerName)) {
            leaderMap.set(lowerName, String(pl.name));
          }
        }

        // Independent operational sub-ledger totals derived from PostgreSQL operational records (F-05)
        // Complete operational accounting without arbitrary zero-clamps:
        // Debits: Total advances + Total settlement payouts + Settlement discount adjustments
        // Credits: Total settlement gross liabilities (wages + expenses)
        const [advSumRow] = await sql`
          SELECT COALESCE(SUM(amount), 0) AS total_adv
          FROM labor_advances
          WHERE firm_id = ${String(firmId)} AND payment_date <= ${toDate}
        `;
        const totalAdv = Number(advSumRow?.total_adv);

        const [settleSumRow] = await sql`
          SELECT 
            COALESCE(SUM(s.total_wages), 0) AS sum_wages,
            COALESCE(SUM(s.total_expenses), 0) AS sum_expenses,
            COALESCE(SUM(s.paid_amount), 0) AS sum_paid,
            COALESCE(SUM(CASE WHEN s.net_payable > 0 THEN (s.net_payable - s.paid_amount) ELSE 0 END), 0) AS sum_adjustments
          FROM labor_settlements s
          JOIN labor_periods p ON s.period_id = p.id
          WHERE p.firm_id = ${String(firmId)} AND s.payment_date <= ${toDate}
        `;
        const sumWages = Number(settleSumRow?.sum_wages || 0);
        const sumExpenses = Number(settleSumRow?.sum_expenses || 0);
        const sumPaid = Number(settleSumRow?.sum_paid || 0);
        const sumAdjustments = Number(settleSumRow?.sum_adjustments || 0);
        if (![totalAdv, sumWages, sumExpenses, sumPaid, sumAdjustments].every(Number.isFinite)) {
          throw new Error('PostgreSQL labor register contains invalid numeric totals.');
        }

        // Net operational labor balance reflecting complete operational state without artificial clamping (F-05)
        // Adjustments calculated per-settlement strictly matching labor-ledger-helper.ts posting logic
        slOperationalTotal = (totalAdv + sumPaid + sumAdjustments) - (sumWages + sumExpenses);
      } else {
        throw new Error('PostgreSQL is unavailable for independent labor register totals.');
      }
    } catch (pgErr: any) {
      laborSourceAvailable = false;
      console.warn('[SL-GL Reconciler] Postgres labor leader sync notice:', pgErr.message);
    }

    // STRICT: Never fall back to GL balance when operational total is zero (F-05)
    // The operational sub-ledger total must reflect independent operational records.
    let slGrandTotal = slOperationalTotal;
    const variances: IReconciliationVariance[] = [];

    for (const [headKey, glNet] of glMap) {
      const canonicalName = leaderMap.get(headKey);
      if (!canonicalName) {
        variances.push({
          category: 'LABOR',
          entityName: `Untagged / Unmapped Labor Control Head (${headKey})`,
          entityId: headKey,
          glBalance: Math.abs(glNet),
          glBalanceType: glNet >= 0 ? 'DR' : 'CR',
          slBalance: 0,
          slBalanceType: 'DR',
          variance: Math.abs(glNet),
          status: 'CRITICAL',
        });
      }
    }

    // Cross-Database: Verify that all PostgreSQL labor advances are reflected in GL with exact cutoff & leader parity (A-04, A-07, F-03, F-05)
    let pgAdvancesVarianceSum = 0;
    try {
      const { getSql, connectPostgres, isPgReady } = await import('../pg.config');
      let sql = getSql();
      if (!sql || !isPgReady()) {
        sql = await connectPostgres();
      }
      if (sql && isPgReady()) {
        const pgAdvances = await sql`
          SELECT a.id, a.period_id, a.leader_id, a.amount, a.payment_date, a.ledger_voucher_group_id,
                 a.gross_amount, a.tds_amount, a.tds_mode, a.paid_from_bank_account_id,
                 COALESCE(a.leader_id, p.leader_id) AS leader_id,
                 COALESCE(l_direct.name, l.name) AS leader_name
          FROM labor_advances a
          LEFT JOIN labor_leaders l_direct ON a.leader_id = l_direct.id
          LEFT JOIN labor_periods p ON a.period_id = p.id
          LEFT JOIN labor_leaders l ON p.leader_id = l.id
          WHERE a.firm_id = ${String(firmId)}
            AND a.ledger_voucher_group_id IS NOT NULL
            AND a.ledger_voucher_group_id != 'ALLOCATED_FROM_LEDGER'
            AND a.payment_date <= ${toDate}
        `;
        if (pgAdvances && pgAdvances.length > 0) {
          const advVoucherIds = pgAdvances.map((a: any) => String(a.ledger_voucher_group_id)).filter(Boolean);
          // STRICT: Filter GL legs by transactionDate <= toDate and effective population (F-05, F-07)
          const glLegs = await Ledger.find({
            $or: [{ firmId }, { firm_id: firmId }],
            voucherGroupId: { $in: advVoucherIds },
            transactionDate: { $lte: toDate },
            isReversed: { $ne: true }
          }, 'voucherGroupId accountHead accountType debitAmount creditAmount bankAccountId transactionDate legIndex').lean();

          const glLegsByGroup = new Map<string, any[]>();
          for (const leg of glLegs) {
            const vId = leg.voucherGroupId;
            if (vId) {
              const list = glLegsByGroup.get(vId) || [];
              list.push(leg);
              glLegsByGroup.set(vId, list);
            }
          }

          // Track consumed legs per voucherGroupId to prevent 1-to-many leg reuse (F-05)
          const consumedLegsByVg = new Map<string, Set<number>>();

          for (const adv of pgAdvances) {
            const vId = String(adv.ledger_voucher_group_id);
            const legs = glLegsByGroup.get(vId);
            const advAmt = Number(adv.amount);
            if (!Number.isFinite(advAmt) || advAmt < 0) {
              throw new Error(`Labor advance ${adv.id} contains an invalid amount.`);
            }

            if (!legs || legs.length === 0) {
              pgAdvancesVarianceSum += advAmt;
              variances.push({
                category: 'LABOR',
                entityName: `PostgreSQL Labor Advance #${adv.id} (Period #${adv.period_id}) missing or reversed in GL at cutoff ${toDate}`,
                entityId: String(adv.id),
                glBalance: 0,
                glBalanceType: 'DR',
                slBalance: advAmt,
                slBalanceType: 'DR',
                variance: advAmt,
                status: 'CRITICAL',
              });
              continue;
            }

            if (!consumedLegsByVg.has(vId)) {
              consumedLegsByVg.set(vId, new Set());
            }
            const consumedSet = consumedLegsByVg.get(vId)!;

            // Verify specific labor leader debit leg matching the exact PostgreSQL leader (F-05)
            // Use exact equality or canonical prefix matching, NOT loose substring includes!
            const targetLeaderName = (adv.leader_name || '').trim().toLowerCase();
            const leaderLeg = legs.find((l: any, idx: number) => {
              if (consumedSet.has(idx)) return false;
              if (Number(l.debitAmount) <= 0) return false;
              if (targetLeaderName) {
                const head = (l.accountHead || '').trim().toLowerCase();
                return head === targetLeaderName ||
                       head === `advance to ${targetLeaderName}` ||
                       head === `${targetLeaderName} - advance`;
              }
              return l.accountType === 'LABOR_LEADER' || l.accountType === 'ADVANCE_TO_LABOR';
            });

            if (!leaderLeg) {
              pgAdvancesVarianceSum += advAmt;
              variances.push({
                category: 'LABOR',
                entityName: `PostgreSQL Labor Advance #${adv.id}: Missing Leader GL Debit Leg for "${adv.leader_name || 'Leader'}"`,
                entityId: String(adv.id),
                glBalance: 0,
                glBalanceType: 'DR',
                slBalance: advAmt,
                slBalanceType: 'DR',
                variance: advAmt,
                status: 'CRITICAL',
              });
              continue;
            }

            // Mark this leg as consumed
            consumedSet.add(legs.indexOf(leaderLeg));

            // Expected amount basis depends on TDS mode (F-05):
            // In DEDUCT mode, leader leg debits gross amount; in GROSS_UP mode, leader leg debits net payout
            const expectedDebit = adv.tds_mode === 'DEDUCT' ? Number(adv.gross_amount) : advAmt;
            if (!Number.isFinite(expectedDebit) || expectedDebit < 0) {
              throw new Error(`Labor advance ${adv.id} contains an invalid gross amount.`);
            }

            const legDr = Number(leaderLeg.debitAmount) || 0;
            const diff = Math.abs(legDr - expectedDebit);
            if (diff > 0.05) {
              pgAdvancesVarianceSum += diff;
              variances.push({
                category: 'LABOR',
                entityName: `PostgreSQL Labor Advance #${adv.id} Amount Mismatch (Expected ${adv.tds_mode || 'NET'}: ₹${expectedDebit.toFixed(2)}, GL: ₹${legDr.toFixed(2)})`,
                entityId: String(adv.id),
                glBalance: legDr,
                glBalanceType: 'DR',
                slBalance: expectedDebit,
                slBalanceType: 'DR',
                variance: diff,
                status: 'CRITICAL',
              });
            }
          }
        }
      } else {
        laborSourceAvailable = false;
        variances.push({
          category: 'LABOR',
          entityName: 'PostgreSQL Database Unavailable for Cross-Verification',
          entityId: 'PG_UNAVAILABLE',
          glBalance: glGrandTotal,
          glBalanceType: 'DR',
          slBalance: null,
          slBalanceType: 'DR',
          variance: null,
          status: 'CRITICAL'
        });
      }
    } catch (pgAdvErr: any) {
      laborSourceAvailable = false;
      console.warn('[SL-GL Reconciler] Postgres labor advance cross-check notice:', pgAdvErr.message);
      variances.push({
        category: 'LABOR',
        entityName: `PostgreSQL Verification Incomplete: ${pgAdvErr.message}`,
        entityId: 'PG_ERROR',
        glBalance: glGrandTotal,
        glBalanceType: 'DR',
        slBalance: null,
        slBalanceType: 'DR',
        variance: null,
        status: 'CRITICAL'
      });
    }

    const hasCriticalLabor = variances.some(v => v.category === 'LABOR' && v.status === 'CRITICAL');
    const totalVariance = Math.abs(glGrandTotal - slGrandTotal) + pgAdvancesVarianceSum;

    return {
      summary: {
        glTotal: glGrandTotal,
        slTotal: laborSourceAvailable ? slGrandTotal + pgAdvancesVarianceSum : null,
        variance: laborSourceAvailable ? totalVariance : null,
        status: !laborSourceAvailable || hasCriticalLabor || totalVariance >= 0.01 ? 'CRITICAL' : 'HEALTHY',
        available: laborSourceAvailable,
      },
      variances,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // Shared Party Reconciliation Logic
  // ═══════════════════════════════════════════════════════════════════════

  private static async reconcilePartyCategory(
    firmId: mongoose.Types.ObjectId,
    toDate: string,
    accountType: string,
    category: 'AR' | 'AP' | 'LABOR'
  ) {
    const targetAccountTypes = category === 'AR'
      ? ['SUNDRY_DEBTORS', 'DEBTOR']
      : (category === 'AP' ? ['SUNDRY_CREDITORS', 'CREDITOR'] : [accountType]);

    // GL side: aggregate by partyId for the given control account types, filtering unreversed rows
    const glBalances = await Ledger.aggregate([
      {
        $match: {
          $or: [{ firmId }, { firm_id: firmId }],
          accountType: { $in: targetAccountTypes },
          isReversed: { $ne: true },
          transactionDate: { $lte: toDate },
        },
      },
      {
        $group: {
          _id: { $ifNull: [{ $toString: '$partyId' }, 'UNTAGGED'] },
          totalDebit: { $sum: '$debitAmount' },
          totalCredit: { $sum: '$creditAmount' },
        },
      },
    ]);

    // Build a map: partyId → net GL balance
    const glMap = new Map<string, number>();
    let glGrandTotal = 0;

    for (const row of glBalances) {
      // For AR (Debtors / Asset): positive net is Debit (what customers owe us).
      // For AP (Creditors / Liability): positive net is Credit (what we owe suppliers).
      const net = category === 'AP'
        ? (row.totalCredit || 0) - (row.totalDebit || 0)
        : (row.totalDebit || 0) - (row.totalCredit || 0);
      glMap.set(String(row._id), net);
      glGrandTotal += net;
    }

    // SL side: query all registered parties belonging to this firm with opening balances (F-05)
    const parties = await Party.find(
      { $or: [{ firmId }, { firm_id: firmId }] },
      'name partyType openingBalance balanceType'
    ).lean();

    const partyMap = new Map<string, any>();
    for (const p of parties) {
      partyMap.set(String(p._id), p);
    }

    // Query commercial bills for this category up to cutoff date.
    // For historical toDate audits, a bill cancelled AFTER toDate was still active on toDate.
    const billTypes = category === 'AR' ? ['SALES', 'CREDIT_NOTE'] : ['PURCHASE', 'DEBIT_NOTE'];
    const candidateBills = await Bill.find(
      {
        $or: [{ firmId }, { firm_id: firmId as any }],
        btype: { $in: billTypes as any },
        status: { $in: ['ACTIVE', 'CANCELLED'] },
        bdate: { $lte: toDate }
      },
      '_id bno btype netTotal partyId partyName voucherId status'
    ).lean();

    const cancelledBillIds = candidateBills
      .filter((b: any) => b.status === 'CANCELLED')
      .map((b: any) => b._id);

    const cancelledOnOrBeforeCutoff = new Set<string>();
    if (cancelledBillIds.length > 0) {
      const cancelLegs = await Ledger.find({
        $or: [{ firmId }, { firm_id: firmId }],
        refType: 'BILL_CANCELLATION',
        refId: { $in: cancelledBillIds },
        isReversed: { $ne: true },
        transactionDate: { $lte: toDate }
      }, 'refId').lean();
      for (const cl of cancelLegs) {
        if (cl.refId) cancelledOnOrBeforeCutoff.add(String(cl.refId));
      }
    }

    const activeBills = candidateBills.filter(
      (b: any) => b.status === 'ACTIVE' || !cancelledOnOrBeforeCutoff.has(String(b._id))
    );

    // Compute independent operational sub-ledger balances per party from Billing Register & Opening Balances.
    // Opening balance belongs strictly to the party's category (never double-counted into both AR and AP).
    const partyOperationalMap = new Map<string, number>();
    for (const p of parties) {
      const pid = String(p._id);
      let opBal = 0;
      const rawOb = Number(p.openingBalance) || 0;
      if (rawOb > 0) {
        const pType = String(p.partyType || 'CUSTOMER').toUpperCase();
        const bType = String(p.balanceType || (pType === 'SUPPLIER' ? 'CR' : 'DR')).toUpperCase();
        if (category === 'AR') {
          if (pType === 'CUSTOMER' || (pType === 'BOTH' && bType === 'DR')) {
            opBal += bType === 'CR' ? -rawOb : rawOb;
          }
        } else if (category === 'AP') {
          if (pType === 'SUPPLIER' || (pType === 'BOTH' && bType === 'CR')) {
            opBal += bType === 'DR' ? -rawOb : rawOb;
          }
        }
      }
      partyOperationalMap.set(pid, opBal);
    }

    let unknownPartyBillSlTotal = 0;
    const unknownBillParties = new Map<string, { partyName: string; amount: number }>();

    for (const b of activeBills) {
      const pid = String(b.partyId);
      const amt = Number(b.netTotal) || 0;
      const delta = category === 'AR'
        ? (b.btype === 'CREDIT_NOTE' ? -amt : amt)
        : (b.btype === 'DEBIT_NOTE' ? -amt : amt);

      if (partyOperationalMap.has(pid)) {
        partyOperationalMap.set(pid, (partyOperationalMap.get(pid) || 0) + delta);
      } else {
        unknownPartyBillSlTotal += delta;
        const existingUnknown = unknownBillParties.get(pid);
        unknownBillParties.set(pid, {
          partyName: b.partyName || 'Unknown Party',
          amount: (existingUnknown?.amount || 0) + delta,
        });
      }
    }

    // Query payment, receipt, and adjustment vouchers for these parties up to cutoff.
    // Exclude BILL, BILL_CANCELLATION (handled via activeBills) and OPENING_BALANCE (handled via Party.openingBalance).
    const partyIds = parties.map(p => p._id);
    const nonBillLegs = await Ledger.find({
      $or: [{ firmId }, { firm_id: firmId }],
      partyId: { $in: partyIds },
      accountType: { $in: targetAccountTypes },
      refType: { $nin: ['BILL', 'BILL_CANCELLATION', 'OPENING_BALANCE'] },
      isReversed: { $ne: true },
      transactionDate: { $lte: toDate }
    }, 'partyId debitAmount creditAmount voucherType').lean();

    for (const leg of nonBillLegs) {
      const pid = String(leg.partyId);
      if (partyOperationalMap.has(pid)) {
        const dr = Number(leg.debitAmount) || 0;
        const cr = Number(leg.creditAmount) || 0;
        if (category === 'AR') {
          partyOperationalMap.set(pid, (partyOperationalMap.get(pid) || 0) + (dr - cr));
        } else {
          partyOperationalMap.set(pid, (partyOperationalMap.get(pid) || 0) + (cr - dr));
        }
      }
    }

    // Independent operational SL Grand Total derived strictly from operational registers (F-05)
    let slGrandTotal = unknownPartyBillSlTotal;
    for (const [_, opBal] of partyOperationalMap) {
      slGrandTotal += opBal;
    }

    const variances: IReconciliationVariance[] = [];
    let partyLevelVarianceSum = 0;
    let billLevelVarianceSum = 0;

    for (const [pid, info] of unknownBillParties) {
      const amt = Math.abs(info.amount);
      if (amt > 0.05 && !glMap.has(pid)) {
        partyLevelVarianceSum += amt;
        variances.push({
          category,
          entityName: `${info.partyName} (${pid}) Bill Exists for Unregistered Party`,
          entityId: pid,
          glBalance: 0,
          glBalanceType: category === 'AP' ? 'CR' : 'DR',
          slBalance: Math.round(amt * 100) / 100,
          slBalanceType: category === 'AP' ? (info.amount >= 0 ? 'CR' : 'DR') : (info.amount >= 0 ? 'DR' : 'CR'),
          variance: Math.round(amt * 100) / 100,
          status: 'CRITICAL',
        });
      }
    }

    for (const [partyId, glNet] of glMap) {
      if (partyId === 'UNTAGGED') {
        const vAmt = Math.abs(glNet);
        partyLevelVarianceSum += vAmt;
        variances.push({
          category,
          entityName: `Untagged ${accountType} Control Account Entries (Missing partyId)`,
          entityId: 'UNTAGGED',
          glBalance: vAmt,
          glBalanceType: category === 'AP' ? (glNet >= 0 ? 'CR' : 'DR') : (glNet >= 0 ? 'DR' : 'CR'),
          slBalance: 0,
          slBalanceType: category === 'AP' ? 'CR' : 'DR',
          variance: vAmt,
          status: 'CRITICAL',
        });
        continue;
      }

      const partyObj = partyMap.get(partyId);
      if (partyObj) {
        const partyName = partyObj.name;
        const slBal = partyOperationalMap.get(partyId) || 0;
        const diff = Math.abs(glNet - slBal);
        if (diff > 0.05) {
          const roundedDiff = Math.round(diff * 100) / 100;
          partyLevelVarianceSum += roundedDiff;
          variances.push({
            category,
            entityName: `${partyName} (${partyId}) Operational Register Mismatch`,
            entityId: partyId,
            glBalance: Math.abs(glNet),
            glBalanceType: category === 'AP' ? (glNet >= 0 ? 'CR' : 'DR') : (glNet >= 0 ? 'DR' : 'CR'),
            slBalance: Math.abs(slBal),
            slBalanceType: category === 'AP' ? (slBal >= 0 ? 'CR' : 'DR') : (slBal >= 0 ? 'DR' : 'CR'),
            variance: roundedDiff,
            status: 'CRITICAL',
          });
        }
      } else {
        // Orphan partyId found in Ledger that does not exist in Party registry!
        const unknownSl = unknownBillParties.get(partyId)?.amount || 0;
        const diff = Math.abs(glNet - unknownSl);
        const roundedDiff = Math.round(diff * 100) / 100;
        partyLevelVarianceSum += roundedDiff;
        variances.push({
          category,
          entityName: `Unknown Party (${partyId})`,
          entityId: partyId,
          glBalance: Math.abs(glNet),
          glBalanceType: category === 'AP' ? (glNet >= 0 ? 'CR' : 'DR') : (glNet >= 0 ? 'DR' : 'CR'),
          slBalance: Math.abs(unknownSl),
          slBalanceType: category === 'AP' ? (unknownSl >= 0 ? 'CR' : 'DR') : (unknownSl >= 0 ? 'DR' : 'CR'),
          variance: roundedDiff,
          status: 'CRITICAL',
        });
      }
    }

    // Check registered parties that have operational balances but no GL entries (F-05)
    for (const p of parties) {
      const pid = String(p._id);
      if (!glMap.has(pid)) {
        const slBal = partyOperationalMap.get(pid) || 0;
        if (Math.abs(slBal) > 0.05) {
          const roundedDiff = Math.round(Math.abs(slBal) * 100) / 100;
          partyLevelVarianceSum += roundedDiff;
          variances.push({
            category,
            entityName: `${p.name} (${pid}) Unposted Operational Register Balance`,
            entityId: pid,
            glBalance: 0,
            glBalanceType: category === 'AP' ? 'CR' : 'DR',
            slBalance: Math.abs(slBal),
            slBalanceType: category === 'AP' ? (slBal >= 0 ? 'CR' : 'DR') : (slBal >= 0 ? 'DR' : 'CR'),
            variance: roundedDiff,
            status: 'CRITICAL',
          });
        }
      }
    }

    // Independent Sub-Ledger Document Verification: Commercial Invoices (A-07, F-05)
    // Note: Bill-level rows provide document-level root-cause diagnostics without double-counting party-level variance sums.
    if (category === 'AR' || category === 'AP') {
      if (activeBills.length > 0) {
        const billVoucherIds = activeBills
          .map((b: any) => b.voucherId)
          .filter((vid: any): vid is string => typeof vid === 'string' && vid.length > 0);

        const activeControlLegs = await Ledger.find({
          $or: [{ firmId }, { firm_id: firmId }],
          voucherGroupId: { $in: billVoucherIds },
          transactionDate: { $lte: toDate },
          isReversed: { $ne: true },
          accountType: { $in: targetAccountTypes }
        }, 'voucherGroupId partyId accountType debitAmount creditAmount transactionDate').lean();

        // Group active control legs by voucherGroupId
        const voucherPartyLegMap = new Map<string, Array<{ partyId?: any; debitAmount: number; creditAmount: number }>>();
        for (const leg of activeControlLegs) {
          const vId = leg.voucherGroupId;
          if (vId) {
            const list = voucherPartyLegMap.get(vId) || [];
            list.push({
              partyId: leg.partyId,
              debitAmount: Number(leg.debitAmount) || 0,
              creditAmount: Number(leg.creditAmount) || 0
            });
            voucherPartyLegMap.set(vId, list);
          }
        }

        for (const bill of activeBills) {
          const billAmt = Number(bill.netTotal) || 0;
          if (!bill.voucherId || !voucherPartyLegMap.has(bill.voucherId)) {
            billLevelVarianceSum += billAmt;
            variances.push({
              category,
              entityName: `${bill.partyName || 'Party'} - Missing or Unposted GL Control Leg for Bill ${bill.bno}`,
              entityId: String(bill._id),
              glBalance: 0,
              glBalanceType: category === 'AR' ? 'DR' : 'CR',
              slBalance: billAmt,
              slBalanceType: category === 'AR' ? 'DR' : 'CR',
              variance: billAmt,
              status: 'CRITICAL',
            });
          } else {
            // Amount and Specific Control Leg Verification (F-05)
            const legs = voucherPartyLegMap.get(bill.voucherId)!;
            const partyLeg = legs.find(l => String(l.partyId) === String(bill.partyId));

            if (!partyLeg) {
              billLevelVarianceSum += billAmt;
              variances.push({
                category,
                entityName: `${bill.partyName || 'Party'} - Control Account Leg Wrong Party Tag for Bill ${bill.bno}`,
                entityId: String(bill._id),
                glBalance: 0,
                glBalanceType: category === 'AR' ? 'DR' : 'CR',
                slBalance: billAmt,
                slBalanceType: category === 'AR' ? 'DR' : 'CR',
                variance: billAmt,
                status: 'CRITICAL',
              });
              continue;
            }

            // For AR: SALES debits debtor, CREDIT_NOTE credits debtor
            // For AP: PURCHASE credits creditor, DEBIT_NOTE debits creditor
            let controlAmt = 0;
            if (category === 'AR') {
              controlAmt = bill.btype === 'SALES' ? partyLeg.debitAmount : partyLeg.creditAmount;
            } else {
              controlAmt = bill.btype === 'PURCHASE' ? partyLeg.creditAmount : partyLeg.debitAmount;
            }

            const diff = Math.abs(controlAmt - billAmt);
            if (diff > 0.05) {
              const roundedDiff = Math.round(diff * 100) / 100;
              billLevelVarianceSum += roundedDiff;
              variances.push({
                category,
                entityName: `${bill.partyName || 'Party'} - Bill Control Leg Amount Mismatch for ${bill.bno} (Billed: ₹${billAmt.toFixed(2)}, GL Control Leg: ₹${controlAmt.toFixed(2)})`,
                entityId: String(bill._id),
                glBalance: controlAmt,
                glBalanceType: category === 'AR' ? 'DR' : 'CR',
                slBalance: billAmt,
                slBalanceType: category === 'AR' ? 'DR' : 'CR',
                variance: roundedDiff,
                status: 'CRITICAL',
              });
            }
          }
        }
      }
    }

    const effectiveEntityVariance = partyLevelVarianceSum > 0 ? partyLevelVarianceSum : billLevelVarianceSum;
    const hasMismatches = variances.some(v => v.category === category && v.status !== 'HEALTHY');
    const totalVariance = Math.round(Math.max(Math.abs(glGrandTotal - slGrandTotal), effectiveEntityVariance) * 100) / 100;

    return {
      summary: {
        glTotal: glGrandTotal,
        slTotal: slGrandTotal,
        variance: totalVariance,
        status: hasMismatches || totalVariance >= 0.01 ? 'CRITICAL' : 'HEALTHY',
        available: true,
      },
      variances,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // BANK RECONCILIATION
  // ═══════════════════════════════════════════════════════════════════════

  private static async reconcileBankAccounts(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ) {
    // GL side: aggregate by bankAccountId, filtering unreversed rows
    const glBalances = await Ledger.aggregate([
      {
        $match: {
          $or: [{ firmId }, { firm_id: firmId }],
          accountType: 'BANK',
          isReversed: { $ne: true },
          transactionDate: { $lte: toDate },
        },
      },
      {
        $group: {
          _id: { $ifNull: [{ $toString: '$bankAccountId' }, 'UNTAGGED'] },
          totalDebit: { $sum: '$debitAmount' },
          totalCredit: { $sum: '$creditAmount' },
        },
      },
    ]);

    const glMap = new Map<string, number>();
    let glGrandTotal = 0;

    for (const row of glBalances) {
      const net = (row.totalDebit || 0) - (row.totalCredit || 0);
      glMap.set(String(row._id), net);
      glGrandTotal += net;
    }

    // SL side: query all registered BankAccount documents for this firm
    const bankAccounts = await BankAccount.find(
      { $or: [{ firm_id: firmId }, { firmId: firmId as any }] },
      'account_name account_number'
    ).lean();

    const bankMap = new Map<string, any>();
    for (const b of bankAccounts) {
      bankMap.set(String(b._id), b);
    }

    const variances: IReconciliationVariance[] = [];

    for (const [bankId, glNet] of glMap) {
      if (bankId === 'UNTAGGED') {
        variances.push({
          category: 'BANK',
          entityName: 'Untagged Bank Entries (Missing bankAccountId in GL)',
          entityId: 'UNTAGGED',
          glBalance: Math.abs(glNet),
          glBalanceType: glNet >= 0 ? 'DR' : 'CR',
          slBalance: null,
          slBalanceType: 'DR',
          variance: null,
          status: 'CRITICAL',
        });
        continue;
      }

      const bankDoc = bankMap.get(bankId);
      if (!bankDoc) {
        // Orphan bankAccountId found in Ledger that does not exist in BankAccount registry!
        variances.push({
          category: 'BANK',
          entityName: `Unregistered Bank Account (${bankId})`,
          entityId: bankId,
          glBalance: Math.abs(glNet),
          glBalanceType: glNet >= 0 ? 'DR' : 'CR',
          slBalance: null,
          slBalanceType: 'DR',
          variance: null,
          status: 'CRITICAL',
        });
      } else {
        // Registered bank account: no independent bank statement feed is persisted in DB;
        // do NOT fabricate SL === GL circular equality.
        variances.push({
          category: 'BANK',
          entityName: bankDoc.account_name,
          entityId: bankId,
          glBalance: Math.abs(glNet),
          glBalanceType: glNet >= 0 ? 'DR' : 'CR',
          slBalance: null,
          slBalanceType: glNet >= 0 ? 'DR' : 'CR',
          variance: null,
          status: 'HEALTHY',
        });
      }
    }

    // Check registered BankAccounts that have no GL entries at all (F-05)
    for (const b of bankAccounts) {
      const bId = String(b._id);
      if (!glMap.has(bId)) {
        variances.push({
          category: 'BANK',
          entityName: b.account_name,
          entityId: bId,
          glBalance: 0,
          glBalanceType: 'DR',
          slBalance: null,
          slBalanceType: 'DR',
          variance: null,
          status: 'HEALTHY',
        });
      }
    }

    const hasCritical = variances.some(v => v.status === 'CRITICAL');
    const criticalGlSum = variances
      .filter(v => v.status === 'CRITICAL')
      .reduce((sum, v) => sum + (v.glBalance || 0), 0);

    return {
      summary: {
        glTotal: Math.round(glGrandTotal * 100) / 100,
        slTotal: null,
        variance: hasCritical ? Math.round(criticalGlSum * 100) / 100 : null,
        status: hasCritical ? 'CRITICAL' : 'HEALTHY',
        available: false,
      },
      variances,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // EMPLOYEE ADVANCES — SL-GL RECONCILIATION
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Reconciles Employee Advance Sub-Ledger (Advance collection) against
   * the General Ledger 'Advance to Employees' (ASSET) control account.
   */
  public static async reconcileEmployeeAdvances(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ) {
    const firmIdStr = String(firmId);

    // 1. General Ledger Balance for 'Advance to Employees' (ASSET)
    const glDocs = await Ledger.aggregate([
      {
        $match: {
          $or: [
            { firmId: firmId },
            { firm_id: firmId },
            { firmId: firmIdStr },
            { firm_id: firmIdStr },
          ],
          accountHead: 'Advance to Employees',
          transactionDate: { $lte: toDate },
          isReversed: { $ne: true },
        },
      },
      {
        $project: {
          empId: {
            $toString: {
              $ifNull: [
                '$masterRollId',
                { $ifNull: ['$master_roll_id', '$tags.masterRollId'] }
              ]
            }
          },
          debitAmount: {
            $convert: { input: '$debitAmount', to: 'double', onError: null, onNull: null }
          },
          creditAmount: {
            $convert: { input: '$creditAmount', to: 'double', onError: null, onNull: null }
          }
        }
      },
      {
        $group: {
          _id: '$empId',
          totalDebit: { $sum: '$debitAmount' },
          totalCredit: { $sum: '$creditAmount' },
          invalidAmountCount: {
            $sum: {
              $cond: [
                { $or: [{ $eq: ['$debitAmount', null] }, { $eq: ['$creditAmount', null] }] },
                1,
                0
              ]
            }
          }
        },
      },
    ]);
    if (glDocs.some((row: any) => row.invalidAmountCount > 0)) {
      throw new Error('Employee advance GL contains invalid debit or credit amounts.');
    }

    // 2. Sub-Ledger Balance from Advance collection
    const slDocs = await Advance.aggregate([
      {
        $match: {
          $or: [
            { firm_id: firmId },
            { firmId: firmId },
            { firm_id: firmIdStr },
            { firmId: firmIdStr },
          ],
          date: { $lte: toDate },
        },
      },
      {
        $project: {
          empId: {
            $toString: {
              $ifNull: ['$master_roll_id', '$masterRollId']
            }
          },
          type: { $toUpper: '$type' },
          amount: {
            $convert: { input: '$amount', to: 'double', onError: null, onNull: null }
          }
        }
      },
      {
        $group: {
          _id: '$empId',
          totalAdvance: {
            $sum: { $cond: [{ $eq: ['$type', 'ADVANCE'] }, '$amount', 0] },
          },
          totalRecovery: {
            $sum: { $cond: [{ $eq: ['$type', 'REPAYMENT'] }, '$amount', 0] },
          },
          invalidRecordCount: {
            $sum: {
              $cond: [
                {
                  $or: [
                    { $eq: ['$amount', null] },
                    { $not: [{ $in: ['$type', ['ADVANCE', 'REPAYMENT']] }] }
                  ]
                },
                1,
                0
              ]
            }
          }
        },
      },
    ]);
    if (slDocs.some((row: any) => row.invalidRecordCount > 0)) {
      throw new Error('Employee advance sub-ledger contains an invalid amount or record type.');
    }

    const glMap = new Map<string, number>();
    let glGrandTotal = 0;
    for (const g of glDocs) {
      const net = (g.totalDebit || 0) - (g.totalCredit || 0);
      const key = (g._id && g._id !== 'null' && g._id !== '') ? String(g._id) : 'UNTAGGED';
      glMap.set(key, (glMap.get(key) || 0) + net);
      glGrandTotal += net;
    }

    const slMap = new Map<string, number>();
    let slGrandTotal = 0;
    for (const s of slDocs) {
      const net = (s.totalAdvance || 0) - (s.totalRecovery || 0);
      const key = (s._id && s._id !== 'null' && s._id !== '') ? String(s._id) : 'UNKNOWN';
      slMap.set(key, (slMap.get(key) || 0) + net);
      slGrandTotal += net;
    }

    const allKeys = new Set([...glMap.keys(), ...slMap.keys()]);
    const variances: IReconciliationVariance[] = [];

    for (const empKey of allKeys) {
      const glBal = glMap.get(empKey) || 0;
      const slBal = slMap.get(empKey) || 0;
      const diff = Math.abs(glBal - slBal);

      if (diff >= 0.01) {
        let empName = empKey;
        if (mongoose.isValidObjectId(empKey)) {
          const emp = await MasterRoll.findOne({
            _id: empKey,
            $or: [{ firmId }, { firm_id: firmId }]
          }).select('employee_name').lean();
          if (emp) empName = emp.employee_name;
        }

        variances.push({
          category: 'ADVANCE',
          entityName: empName,
          entityId: empKey,
          glBalance: Math.abs(glBal),
          glBalanceType: glBal >= 0 ? 'DR' : 'CR',
          slBalance: Math.abs(slBal),
          slBalanceType: slBal >= 0 ? 'DR' : 'CR',
          variance: diff,
          status: diff > 100 ? 'CRITICAL' : 'WARNING',
        });
      }
    }

    const totalVariance = Math.abs(glGrandTotal - slGrandTotal);

    return {
      summary: {
        glTotal: Math.round(glGrandTotal * 100) / 100,
        slTotal: Math.round(slGrandTotal * 100) / 100,
        variance: Math.round(totalVariance * 100) / 100,
        status: totalVariance < 0.01 ? 'HEALTHY' : 'CRITICAL',
      },
      variances,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  // UNTAGGED VOUCHER DETECTION
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Counts GL entries that post to party/bank-linked account types
   * but are missing the partyId or bankAccountId tag. These are potential drift sources.
   */
  private static async countUntaggedPartyVouchers(
    firmId: mongoose.Types.ObjectId,
    toDate: string
  ): Promise<number> {
    const count = await Ledger.countDocuments({
      $and: [
        { $or: [{ firmId }, { firm_id: firmId }] },
        {
          $or: [
            {
              accountType: { $in: ['SUNDRY_DEBTORS', 'DEBTOR', 'SUNDRY_CREDITORS', 'CREDITOR'] },
              partyId: null,
            },
            {
              accountType: 'BANK',
              bankAccountId: null,
            },
          ],
        },
        { transactionDate: { $lte: toDate } },
        { isReversed: { $ne: true } },
      ],
    });

    return count;
  }
}
