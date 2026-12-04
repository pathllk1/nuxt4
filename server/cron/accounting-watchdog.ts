import mongoose from 'mongoose';
import Firm from '../models/Firm';
import SiteExpenseClaim from '../models/SiteExpenseClaim';
import { connectDB } from '../plugins/mongodb';
import { SLGLReconcilerService } from '../utils/accounting/sl-gl-reconciler.service';
import { sendTelegramDigest } from '../utils/telegram';
import { escapeTelegramHtml } from '../utils/telegram-pure';
import { requireTelegramSql } from '../utils/telegram-security';
import {
  getTodayYmd,
  hasCronDedupeMarker,
  resolveFirmTelegramContexts,
  setCronDedupeMarker,
  withCronLock,
} from './_shared';
import { formatInrAmount } from './cron-pure';

const WATCHDOG_GRADES = new Set(['Owner', 'Admin', 'Manager']);
const DEDUPE_TTL_SECONDS = 26 * 60 * 60;

export interface AccountingWatchdogOptions {
  dryRun?: boolean;
  force?: boolean;
  firmId?: string;
  includeReconcile?: boolean;
  includeImprest?: boolean;
}

interface FirmWatchdogFinding {
  firmId: string;
  firmName: string;
  reconcileStatus: 'HEALTHY' | 'WARNING' | 'CRITICAL' | 'SKIPPED';
  varianceCount: number;
  untaggedVoucherCount: number;
  pendingImprestCount: number;
  pendingImprestAmount: number;
  hasIssues: boolean;
  lines: string[];
}

/**
 * Daily accounting & approval watchdog:
 * 1. Runs read-only SL-GL reconciliation per approved firm to catch ledger drift early.
 * 2. Summarizes PENDING site imprest expense claims awaiting checker approval.
 * Sends one grouped Telegram digest to each connected Owner/Admin/Manager ONLY when issues or pending claims exist.
 */
export async function runAccountingWatchdogCron(options: AccountingWatchdogOptions = {}) {
  const dryRun = Boolean(options.dryRun);
  const force = Boolean(options.force);
  const includeReconcile = options.includeReconcile !== false;
  const includeImprest = options.includeImprest !== false;
  const todayYmd = getTodayYmd();

  const lockKey = options.firmId
    ? `cron:accounting-watchdog:${options.firmId}`
    : 'cron:accounting-watchdog:all';

  return await withCronLock(lockKey, 120_000, dryRun, async () => {
    const startedAt = Date.now();
    const dbReady = await connectDB();
    if (!dbReady || mongoose.connection.readyState !== 1) {
      throw new Error('MongoDB connection is not ready');
    }

    if (options.firmId && !mongoose.Types.ObjectId.isValid(options.firmId)) {
      throw new Error(`Invalid firmId "${options.firmId}"`);
    }

    const firmFilter: Record<string, any> = { status: 'approved' };
    if (options.firmId) {
      firmFilter._id = new mongoose.Types.ObjectId(options.firmId);
    }

    const firms = await Firm.find(firmFilter).select('_id name').lean();
    if (firms.length === 0) {
      return {
        ok: true,
        dryRun,
        today: todayYmd,
        firmsScanned: 0,
        firmsWithFindings: 0,
        usersNotified: 0,
        durationMs: Date.now() - startedAt,
      };
    }

    const firmIds = firms.map((f: any) => String(f._id));
    const firmObjectIds = firms.map((f: any) => new mongoose.Types.ObjectId(String(f._id)));

    // Pre-aggregate PENDING site expense claims across target firms in one MongoDB query
    const pendingImprestMap = new Map<string, { count: number; totalAmount: number }>();
    if (includeImprest) {
      const pendingAgg = await SiteExpenseClaim.aggregate([
        {
          $match: {
            firmId: { $in: firmObjectIds },
            status: 'PENDING',
          },
        },
        {
          $group: {
            _id: '$firmId',
            count: { $sum: 1 },
            totalAmount: { $sum: '$amount' },
          },
        },
      ]);

      for (const row of pendingAgg) {
        pendingImprestMap.set(String(row._id), {
          count: Number(row.count || 0),
          totalAmount: Number(row.totalAmount || 0),
        });
      }
    }

    const findings: FirmWatchdogFinding[] = [];

    for (const firm of firms as any[]) {
      const fid = String(firm._id);
      const firmName = String(firm.name || 'Firm');
      const lines: string[] = [];

      let reconcileStatus: FirmWatchdogFinding['reconcileStatus'] = 'SKIPPED';
      let varianceCount = 0;
      let untaggedVoucherCount = 0;

      if (includeReconcile) {
        const report = await SLGLReconcilerService.runReconciliation(fid, todayYmd);
        reconcileStatus = report.overallStatus;
        varianceCount = report.variances.filter((v) => v.status !== 'HEALTHY').length;
        untaggedVoucherCount = report.untaggedVoucherCount;

        if (report.overallStatus !== 'HEALTHY' || report.untaggedVoucherCount > 0) {
          const icon = report.overallStatus === 'CRITICAL' ? '🔴' : '⚠️';
          lines.push(
            `${icon} <b>SL–GL Reconciliation: ${escapeTelegramHtml(report.overallStatus)}</b>` +
              (varianceCount > 0 ? ` (${varianceCount} variance${varianceCount === 1 ? '' : 's'})` : '') +
              (untaggedVoucherCount > 0 ? ` • ${untaggedVoucherCount} untagged voucher${untaggedVoucherCount === 1 ? '' : 's'}` : '')
          );
        }
      }

      const imprest = pendingImprestMap.get(fid) || { count: 0, totalAmount: 0 };
      if (includeImprest && imprest.count > 0) {
        lines.push(
          `🧾 <b>Pending Imprest Claims:</b> ${imprest.count} (${escapeTelegramHtml(formatInrAmount(imprest.totalAmount))})`
        );
      }

      const hasIssues = lines.length > 0;
      findings.push({
        firmId: fid,
        firmName,
        reconcileStatus,
        varianceCount,
        untaggedVoucherCount,
        pendingImprestCount: imprest.count,
        pendingImprestAmount: imprest.totalAmount,
        hasIssues,
        lines,
      });
    }

    const actionableFindings = findings.filter((f) => f.hasIssues);
    if (actionableFindings.length === 0) {
      return {
        ok: true,
        dryRun,
        today: todayYmd,
        firmsScanned: firms.length,
        firmsWithFindings: 0,
        usersNotified: 0,
        durationMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      };
    }

    // Resolve eligible Telegram recipients only when actionable findings exist
    const telegramContexts = await resolveFirmTelegramContexts(
      actionableFindings.map((f) => f.firmId),
      WATCHDOG_GRADES
    );

    // Group findings per recipient user (one consolidated message per user across all their firms)
    const userDigestQueue = new Map<
      string,
      { userId: string; userName: string; chatId: string; firmFindings: FirmWatchdogFinding[]; dedupeKeys: string[] }
    >();

    for (const finding of actionableFindings) {
      const dedupeKey = `cron:accounting-watchdog:sent:${finding.firmId}:${todayYmd}`;
      if (!force && (await hasCronDedupeMarker(dedupeKey))) {
        continue;
      }

      const ctx = telegramContexts.get(finding.firmId);
      if (!ctx || ctx.recipients.length === 0) continue;

      for (const recipient of ctx.recipients) {
        if (!userDigestQueue.has(recipient.userId)) {
          userDigestQueue.set(recipient.userId, {
            userId: recipient.userId,
            userName: recipient.userName,
            chatId: recipient.chatId,
            firmFindings: [],
            dedupeKeys: [],
          });
        }
        const entry = userDigestQueue.get(recipient.userId)!;
        entry.firmFindings.push(finding);
        if (!entry.dedupeKeys.includes(dedupeKey)) {
          entry.dedupeKeys.push(dedupeKey);
        }
      }
    }

    if (dryRun) {
      return {
        ok: true,
        dryRun: true,
        today: todayYmd,
        firmsScanned: firms.length,
        firmsWithFindings: actionableFindings.length,
        findings: actionableFindings.map((f) => ({
          firmId: f.firmId,
          firmName: f.firmName,
          reconcileStatus: f.reconcileStatus,
          varianceCount: f.varianceCount,
          untaggedVoucherCount: f.untaggedVoucherCount,
          pendingImprestCount: f.pendingImprestCount,
          pendingImprestAmount: f.pendingImprestAmount,
        })),
        wouldNotifyUsers: Array.from(userDigestQueue.values()).map((u) => ({
          userId: u.userId,
          userName: u.userName,
          firmsCount: u.firmFindings.length,
        })),
        durationMs: Date.now() - startedAt,
      };
    }

    let usersNotified = 0;
    let usersBlocked = 0;
    let usersFailed = 0;
    const sentDedupeKeys = new Set<string>();
    const sql = await requireTelegramSql().catch(() => null);

    for (const entry of userDigestQueue.values()) {
      const blocks: string[] = [];
      for (const finding of entry.firmFindings) {
        blocks.push(`🏢 <b>${escapeTelegramHtml(finding.firmName.slice(0, 120))}</b>`);
        for (const line of finding.lines) {
          blocks.push(`• ${line}`);
        }
        blocks.push('');
      }

      const sendRes = await sendTelegramDigest(entry.chatId, blocks, {
        header: `📊 <b>Accounting & Approvals Watchdog</b> (${todayYmd})`,
        footer: `Review details in BusinessPro Suite → Accounting Audit / Imprest Approvals.`,
      });

      if (sendRes.ok) {
        usersNotified++;
        for (const key of entry.dedupeKeys) {
          sentDedupeKeys.add(key);
        }
      } else if (sendRes.blocked) {
        usersBlocked++;
        if (sql) {
          await sql`
            UPDATE telegram_connections
            SET notifications_enabled = FALSE, updated_at = NOW()
            WHERE user_id = ${entry.userId}
          `.catch(() => {});
        }
      } else {
        usersFailed++;
      }
    }

    for (const key of sentDedupeKeys) {
      await setCronDedupeMarker(key, DEDUPE_TTL_SECONDS);
    }

    const summary = {
      ok: true,
      dryRun: false,
      today: todayYmd,
      firmsScanned: firms.length,
      firmsWithFindings: actionableFindings.length,
      usersNotified,
      usersBlocked,
      usersFailed,
      durationMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    };

    console.log('[Cron:AccountingWatchdog]', JSON.stringify(summary));
    return summary;
  });
}
