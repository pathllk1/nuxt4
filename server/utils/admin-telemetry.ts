import Firm from '../models/Firm';
import FirmSettings from '../models/FirmSettings';
import User from '../models/User';
import Bill from '../models/Bill';
import Session from '../models/Session';
import Ledger from '../models/Ledger';
import PeriodLock from '../models/PeriodLock';
import PostingBarrier from '../models/PostingBarrier';
import WageJob from '../models/WageJob';
import SiteExpenseClaim from '../models/SiteExpenseClaim';
import { getSql, connectPostgres } from './pg.config';

export async function getEnrichedAdminFirms() {
  const [firms, userAgg, billAgg, lockAgg, gstSettingsDocs] = await Promise.all([
    Firm.find().sort({ createdAt: -1 }).lean(),
    User.aggregate([
      { $unwind: '$firms' },
      {
        $group: {
          _id: '$firms.firm',
          memberCount: { $sum: 1 },
          owners: {
            $push: {
              $cond: [
                { $eq: ['$firms.grade', 'Owner'] },
                { name: '$name', email: '$email' },
                '$$REMOVE',
              ],
            },
          },
        },
      },
    ]),
    Bill.aggregate([
      { $match: { status: { $ne: 'CANCELLED' } } },
      { $group: { _id: '$firmId', billsCount: { $sum: 1 } } },
    ]),
    PeriodLock.find({ isActive: true })
      .sort({ lockDate: -1 })
      .select('firmId financialYear lockDate closingStatus')
      .lean(),
    FirmSettings.find({ settingKey: 'gst_enabled' }).select('firmId settingValue').lean(),
  ]);

  const pgDocsMap = new Map<string, number>();
  const pgLeadersMap = new Map<string, number>();
  try {
    let sql = getSql();
    if (!sql) sql = await connectPostgres();
    if (sql) {
      const [docRows, leaderRows] = await Promise.all([
        sql`SELECT firm_id, COUNT(*)::int AS cnt FROM documents GROUP BY firm_id`.catch(() => []),
        sql`SELECT firm_id, COUNT(*)::int AS cnt FROM labor_leaders GROUP BY firm_id`.catch(() => []),
      ]);
      for (const r of docRows as any[]) pgDocsMap.set(String(r.firm_id), Number(r.cnt || 0));
      for (const r of leaderRows as any[]) pgLeadersMap.set(String(r.firm_id), Number(r.cnt || 0));
    }
  } catch {
    // Postgres optional
  }

  const userMap = new Map<string, { memberCount: number; owner: { name: string; email: string } | null }>();
  for (const u of userAgg as any[]) {
    userMap.set(String(u._id), {
      memberCount: Number(u.memberCount || 0),
      owner: Array.isArray(u.owners) && u.owners.length > 0 ? u.owners[0] : null,
    });
  }

  const billMap = new Map<string, number>();
  for (const b of billAgg as any[]) {
    billMap.set(String(b._id), Number(b.billsCount || 0));
  }

  const lockMap = new Map<string, { financialYear: string; lockDate: string; closingStatus: string }>();
  for (const l of lockAgg as any[]) {
    const fid = String(l.firmId);
    if (!lockMap.has(fid)) {
      lockMap.set(fid, {
        financialYear: l.financialYear,
        lockDate: l.lockDate,
        closingStatus: l.closingStatus,
      });
    }
  }

  const gstEnabledMap = new Map<string, boolean>();
  for (const g of gstSettingsDocs as any[]) {
    gstEnabledMap.set(String(g.firmId), g.settingValue !== 'false');
  }

  return firms.map((firm: any) => {
    const fid = String(firm._id);
    const uInfo = userMap.get(fid);
    return {
      ...firm,
      id: fid,
      _id: fid,
      gst_enabled: gstEnabledMap.has(fid) ? gstEnabledMap.get(fid) : true,
      memberCount: uInfo?.memberCount || 0,
      owner: uInfo?.owner || null,
      billsCount: billMap.get(fid) || 0,
      documentsCount: pgDocsMap.get(fid) || 0,
      laborLeadersCount: pgLeadersMap.get(fid) || 0,
      periodLock: lockMap.get(fid) || null,
    };
  });
}

export async function getEnrichedAdminUsers() {
  const [users, activeSessionsAgg] = await Promise.all([
    User.find()
      .select('-password')
      .populate({ path: 'firms.firm', model: Firm, select: 'name code' })
      .sort({ createdAt: -1 })
      .lean(),
    Session.aggregate([
      { $match: { isActive: true, expiresAt: { $gt: new Date() } } },
      { $group: { _id: '$userId', count: { $sum: 1 }, lastActivity: { $max: '$lastActivity' } } },
    ]),
  ]);

  const sessionMap = new Map<string, { count: number; lastActivity: Date | null }>();
  for (const s of activeSessionsAgg as any[]) {
    sessionMap.set(String(s._id), {
      count: Number(s.count || 0),
      lastActivity: s.lastActivity || null,
    });
  }

  const now = new Date();
  return users.map((u: any) => {
    const uid = u._id.toString();
    const sInfo = sessionMap.get(uid);
    const sec = u.securitySettings || {};
    const isLocked = Boolean(
      sec.isAccountLocked && (!sec.accountLockedUntil || new Date(sec.accountLockedUntil) > now)
    );

    return {
      _id: uid,
      id: uid,
      name: u.name,
      email: u.email,
      role: u.role,
      status: u.status,
      lastLogin: u.lastLogin || null,
      createdAt: u.createdAt,
      isAccountLocked: isLocked,
      failedLoginAttempts: Number(sec.failedLoginAttempts || 0),
      accountLockedUntil: sec.accountLockedUntil || null,
      activeSessionsCount: sInfo?.count || 0,
      lastSessionActivity: sInfo?.lastActivity || null,
      firms: (u.firms || []).map((f: any) => ({
        firmId: typeof f.firm === 'object' && f.firm ? f.firm._id.toString() : f.firm?.toString(),
        firmName: typeof f.firm === 'object' && f.firm ? f.firm.name : 'Unknown Firm',
        grade: f.grade || 'Staff',
      })),
    };
  });
}

export async function getErpIntegritySnapshot() {
  const [
    firms,
    glBalancesAgg,
    periodLocks,
    activeBarriers,
    recentWageJobs,
    pendingImprestAgg,
    pendingUsersCount,
    lockedUsersCount,
  ] = await Promise.all([
    Firm.find().select('_id name code status').sort({ name: 1 }).lean(),
    Ledger.aggregate([
      { $match: { isReversed: { $ne: true } } },
      {
        $group: {
          _id: '$firmId',
          sumDr: { $sum: '$debitAmount' },
          sumCr: { $sum: '$creditAmount' },
          entriesCount: { $sum: 1 },
        },
      },
    ]),
    PeriodLock.find({ isActive: true })
      .sort({ lockDate: -1 })
      .select('firmId financialYear lockDate closingStatus')
      .lean(),
    PostingBarrier.find({ expiresAt: { $gt: new Date() } })
      .select('firmId financialYear postingId expiresAt')
      .lean(),
    WageJob.find()
      .sort({ createdAt: -1 })
      .limit(25)
      .select('firm_id salary_month status total_wages processed_wages failed_wages error_message createdAt')
      .lean(),
    SiteExpenseClaim.aggregate([
      { $match: { status: 'PENDING' } },
      { $group: { _id: '$firmId', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
    ]),
    User.countDocuments({ status: 'pending' }),
    User.countDocuments({ 'securitySettings.isAccountLocked': true }),
  ]);

  const glMap = new Map<string, { sumDr: number; sumCr: number; diff: number; entriesCount: number }>();
  for (const row of glBalancesAgg as any[]) {
    const sumDr = Number(row.sumDr || 0);
    const sumCr = Number(row.sumCr || 0);
    glMap.set(String(row._id), {
      sumDr,
      sumCr,
      diff: Math.abs(sumDr - sumCr),
      entriesCount: Number(row.entriesCount || 0),
    });
  }

  const lockMap = new Map<string, any>();
  for (const l of periodLocks as any[]) {
    const fid = String(l.firmId);
    if (!lockMap.has(fid)) lockMap.set(fid, l);
  }

  const barrierMap = new Map<string, number>();
  for (const b of activeBarriers as any[]) {
    const fid = String(b.firmId);
    barrierMap.set(fid, (barrierMap.get(fid) || 0) + 1);
  }

  const imprestMap = new Map<string, { count: number; amount: number }>();
  for (const imp of pendingImprestAgg as any[]) {
    imprestMap.set(String(imp._id), {
      count: Number(imp.count || 0),
      amount: Number(imp.amount || 0),
    });
  }

  let telegramCronRuns: any[] = [];
  let telegramConnectionsCount = 0;
  let expiringDocsCount = 0;
  try {
    let sql = getSql();
    if (!sql) sql = await connectPostgres();
    if (sql) {
      const [runs, connCnt, expCnt] = await Promise.all([
        sql`
          SELECT id, TO_CHAR(run_date, 'YYYY-MM-DD') AS run_date, status, documents_scanned,
                 users_notified, users_blocked, users_failed, error_message, ran_at
          FROM telegram_cron_runs
          ORDER BY ran_at DESC
          LIMIT 25
        `.catch(() => []),
        sql`SELECT COUNT(*)::int AS cnt FROM telegram_connections WHERE notifications_enabled = TRUE`.catch(() => []),
        sql`
          SELECT COUNT(*)::int AS cnt FROM documents
          WHERE COALESCE(status, 'Active') NOT IN ('Closed', 'Completed')
            AND COALESCE(extended_expiry_date, original_expiry_date) IS NOT NULL
            AND COALESCE(extended_expiry_date, original_expiry_date) <= (CURRENT_DATE + INTERVAL '30 days')
        `.catch(() => []),
      ]);
      telegramCronRuns = runs as any[];
      telegramConnectionsCount = Number((connCnt as any[])[0]?.cnt || 0);
      expiringDocsCount = Number((expCnt as any[])[0]?.cnt || 0);
    }
  } catch {
    // Postgres optional
  }

  const firmIntegrity = firms.map((f: any) => {
    const fid = String(f._id);
    const gl = glMap.get(fid) || { sumDr: 0, sumCr: 0, diff: 0, entriesCount: 0 };
    const lock = lockMap.get(fid);
    const imp = imprestMap.get(fid) || { count: 0, amount: 0 };
    const activeBarriersCount = barrierMap.get(fid) || 0;
    return {
      firmId: fid,
      name: f.name,
      code: f.code || 'FIRM',
      status: f.status,
      glBalanced: gl.diff < 0.05,
      glDiff: Number(gl.diff.toFixed(2)),
      sumDr: Number(gl.sumDr.toFixed(2)),
      sumCr: Number(gl.sumCr.toFixed(2)),
      glEntriesCount: gl.entriesCount,
      periodLockFy: lock?.financialYear || null,
      periodLockDate: lock?.lockDate || null,
      closingStatus: lock?.closingStatus || null,
      activeBarriersCount,
      pendingImprestCount: imp.count,
      pendingImprestAmount: Number(imp.amount.toFixed(2)),
    };
  });

  const firmNameMap = new Map(firms.map((f: any) => [String(f._id), f.name]));

  return {
    summary: {
      totalFirms: firms.length,
      unbalancedFirmsCount: firmIntegrity.filter((f) => !f.glBalanced).length,
      activeBarriersTotal: activeBarriers.length,
      pendingUsersCount,
      lockedUsersCount,
      telegramConnectionsCount,
      expiringDocsCount,
    },
    firmIntegrity,
    recentWageJobs: recentWageJobs.map((j: any) => ({
      id: String(j._id),
      firmName: firmNameMap.get(String(j.firm_id)) || String(j.firm_id),
      salaryMonth: j.salary_month,
      status: j.status,
      totalWages: j.total_wages,
      processedWages: j.processed_wages,
      failedWages: j.failed_wages,
      errorMessage: j.error_message,
      createdAt: j.createdAt,
    })),
    telegramCronRuns,
  };
}
