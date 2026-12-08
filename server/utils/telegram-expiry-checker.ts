import mongoose from 'mongoose';
import Firm from '../models/Firm';
import User from '../models/User';
import { connectDB } from '../plugins/mongodb';
import { acquireRedisLock, releaseRedisLock } from './redis';
import { sendTelegramDigest } from './telegram';
import {
  ALLOWED_DOCUMENT_NOTIFICATION_GRADES,
  EXPIRY_ALERT_WINDOW_DAYS,
  addDaysToYmd,
  diffDaysYmd,
  escapeTelegramHtml,
  formatDaysLeftLabel,
  getDailyAlertKey,
  getTodayYmdInTimezone,
  isWithinExpiryAlertWindow,
} from './telegram-pure';
import { requireTelegramSql } from './telegram-security';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface ExpiringDocRow {
  id: string;
  firm_id: string;
  name: string;
  reference_number: string;
  effective_expiry_date: string;
}

interface PendingAlert {
  documentId: string;
  firmId: string;
  firmName: string;
  documentName: string;
  referenceNumber: string;
  targetExpiryDate: string;
  daysLeft: number;
  label: string;
}

interface QueuedUserDigest {
  userId: string;
  userName: string;
  chatId: string;
  alerts: PendingAlert[];
}

export interface ExpiryCheckOptions {
  dryRun?: boolean;
  force?: boolean;
  firmId?: string;
}

async function recordCronRun(
  sql: Awaited<ReturnType<typeof requireTelegramSql>> | null,
  entry: {
    runDate: string;
    status: 'success' | 'partial_failure' | 'failed';
    documentsScanned: number;
    usersNotified: number;
    usersBlocked: number;
    usersFailed: number;
    errorMessage?: string;
  }
) {
  if (!sql) return;
  try {
    await sql`
      INSERT INTO telegram_cron_runs (
        run_date,
        status,
        documents_scanned,
        users_notified,
        users_blocked,
        users_failed,
        error_message
      ) VALUES (
        ${entry.runDate}::DATE,
        ${entry.status},
        ${entry.documentsScanned},
        ${entry.usersNotified},
        ${entry.usersBlocked},
        ${entry.usersFailed},
        ${entry.errorMessage || null}
      )
    `;
  } catch (err) {
    console.warn('[Cron:TelegramExpiries] Failed to write cron run audit row:', err);
  }
}

/**
 * Daily Telegram document expiry check:
 * Strictly sends one daily digest per connected back-office user containing all
 * open documents that are already expired or expire within the next 30 days.
 */
export async function runTelegramExpiryCheck(options: ExpiryCheckOptions = {}) {
  let timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  try {
    const config = useRuntimeConfig();
    if (config.appTimezone) timeZone = String(config.appTimezone);
  } catch {
    // Fallback to process.env outside Nuxt runtime
  }

  const todayYmd = getTodayYmdInTimezone(timeZone);
  const windowEndYmd = addDaysToYmd(todayYmd, EXPIRY_ALERT_WINDOW_DAYS);
  const dailyKey = getDailyAlertKey(todayYmd);

  const lockKey = options.firmId
    ? `cron:telegram-expiries:${options.firmId}`
    : 'cron:telegram-expiries:all';
  let lockId: string | null = null;

  if (!options.dryRun) {
    lockId = await acquireRedisLock(lockKey, 120_000);
    const { useRedis } = await import('./redis');
    if (useRedis() && !lockId) {
      return {
        ok: true,
        skipped: true,
        reason: 'Expiry check is already running on another worker.',
      };
    }
  }

  let sql: Awaited<ReturnType<typeof requireTelegramSql>> | null = null;

  try {
    sql = await requireTelegramSql();
    await connectDB();

    // Housekeeping: delete expired one-time link tokens
    await sql`DELETE FROM telegram_link_tokens WHERE expires_at < NOW()`;

    // 1. Query all open documents already expired or expiring within next 30 days
    const expiringDocs = options.firmId
      ? await sql<ExpiringDocRow[]>`
          SELECT
            id,
            firm_id,
            name,
            reference_number,
            TO_CHAR(COALESCE(extended_expiry_date, original_expiry_date), 'YYYY-MM-DD') AS effective_expiry_date
          FROM documents
          WHERE firm_id = ${options.firmId}
            AND COALESCE(status, 'Active') NOT IN ('Closed', 'Completed')
            AND COALESCE(extended_expiry_date, original_expiry_date) IS NOT NULL
            AND COALESCE(extended_expiry_date, original_expiry_date) <= ${windowEndYmd}::DATE
          ORDER BY COALESCE(extended_expiry_date, original_expiry_date) ASC
        `
      : await sql<ExpiringDocRow[]>`
          SELECT
            id,
            firm_id,
            name,
            reference_number,
            TO_CHAR(COALESCE(extended_expiry_date, original_expiry_date), 'YYYY-MM-DD') AS effective_expiry_date
          FROM documents
          WHERE COALESCE(status, 'Active') NOT IN ('Closed', 'Completed')
            AND COALESCE(extended_expiry_date, original_expiry_date) IS NOT NULL
            AND COALESCE(extended_expiry_date, original_expiry_date) <= ${windowEndYmd}::DATE
          ORDER BY COALESCE(extended_expiry_date, original_expiry_date) ASC
        `;

    if (expiringDocs.length === 0) {
      const summary = {
        ok: true,
        dryRun: Boolean(options.dryRun),
        today: todayYmd,
        documentsScanned: 0,
        usersNotified: 0,
        usersBlocked: 0,
        usersFailed: 0,
        checkedAt: new Date().toISOString(),
      };
      if (!options.dryRun) {
        await recordCronRun(sql, {
          runDate: todayYmd,
          status: 'success',
          documentsScanned: 0,
          usersNotified: 0,
          usersBlocked: 0,
          usersFailed: 0,
        });
      }
      console.log(`[Cron:TelegramExpiries] today=${todayYmd} scanned=0 notified=0`);
      return summary;
    }

    // 2. Resolve approved Firms and active Back-Office Users from MongoDB strictly by firm_id
    const distinctFirmIds = Array.from(
      new Set(
        expiringDocs
          .map((d) => String(d.firm_id))
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      )
    );

    if (distinctFirmIds.length === 0) {
      if (!options.dryRun) {
        await recordCronRun(sql, {
          runDate: todayYmd,
          status: 'success',
          documentsScanned: expiringDocs.length,
          usersNotified: 0,
          usersBlocked: 0,
          usersFailed: 0,
        });
      }
      console.log(`[Cron:TelegramExpiries] today=${todayYmd} scanned=${expiringDocs.length} eligibleFirms=0 notified=0`);
      return {
        ok: true,
        dryRun: Boolean(options.dryRun),
        today: todayYmd,
        documentsScanned: expiringDocs.length,
        usersNotified: 0,
        usersBlocked: 0,
        usersFailed: 0,
        checkedAt: new Date().toISOString(),
      };
    }

    const firmObjectIds = distinctFirmIds.map((id) => new mongoose.Types.ObjectId(id));

    const [approvedFirms, eligibleUsers] = await Promise.all([
      Firm.find({
        _id: { $in: firmObjectIds },
        status: 'approved',
      })
        .select('_id name')
        .lean(),
      User.find({
        status: 'active',
        isAccountLocked: { $ne: true },
        'firms.firm': { $in: firmObjectIds },
      })
        .select('_id name firms')
        .lean(),
    ]);

    const firmNameMap = new Map<string, string>();
    for (const firm of approvedFirms as any[]) {
      firmNameMap.set(String(firm._id), String(firm.name || 'Firm'));
    }

    const firmUsersMap = new Map<string, Array<{ userId: string; userName: string }>>();
    const allEligibleUserIds = new Set<string>();

    for (const user of eligibleUsers as any[]) {
      const uid = String(user._id);
      const uName = String(user.name || 'User');

      for (const membership of user.firms || []) {
        const fid = membership?.firm ? String(membership.firm) : '';
        const grade = String(membership?.grade || 'Staff');
        if (!fid || !firmNameMap.has(fid)) continue;
        if (!ALLOWED_DOCUMENT_NOTIFICATION_GRADES.has(grade)) continue;

        if (!firmUsersMap.has(fid)) firmUsersMap.set(fid, []);
        const list = firmUsersMap.get(fid)!;
        if (!list.some((u) => u.userId === uid)) {
          list.push({ userId: uid, userName: uName });
          allEligibleUserIds.add(uid);
        }
      }
    }

    if (allEligibleUserIds.size === 0) {
      if (!options.dryRun) {
        await recordCronRun(sql, {
          runDate: todayYmd,
          status: 'success',
          documentsScanned: expiringDocs.length,
          usersNotified: 0,
          usersBlocked: 0,
          usersFailed: 0,
        });
      }
      console.log(`[Cron:TelegramExpiries] today=${todayYmd} scanned=${expiringDocs.length} eligibleUsers=0 notified=0`);
      return {
        ok: true,
        dryRun: Boolean(options.dryRun),
        today: todayYmd,
        documentsScanned: expiringDocs.length,
        usersNotified: 0,
        usersBlocked: 0,
        usersFailed: 0,
        checkedAt: new Date().toISOString(),
      };
    }

    // 3. Fetch active Telegram connections & today's already-sent logs
    const userIdList = Array.from(allEligibleUserIds);

    const [connections, todayLogs] = await Promise.all([
      sql<Array<{ user_id: string; telegram_chat_id: string }>>`
        SELECT user_id, telegram_chat_id
        FROM telegram_connections
        WHERE user_id = ANY(${userIdList}::varchar[])
          AND notifications_enabled = TRUE
      `,
      options.force
        ? Promise.resolve([] as Array<{ document_id: string; user_id: string; target_expiry_date: string }>)
        : sql<Array<{ document_id: string; user_id: string; target_expiry_date: string }>>`
            SELECT
              document_id,
              user_id,
              TO_CHAR(target_expiry_date, 'YYYY-MM-DD') AS target_expiry_date
            FROM telegram_notification_logs
            WHERE reminder_tier = ${dailyKey}
          `,
    ]);

    const connectionMap = new Map<string, string>();
    for (const c of connections) {
      connectionMap.set(String(c.user_id), String(c.telegram_chat_id));
    }

    const sentTodayKeys = new Set<string>();
    for (const log of todayLogs) {
      sentTodayKeys.add(`${log.document_id}:${log.user_id}:${log.target_expiry_date}`);
    }

    // 4. Build per-user daily digest queue (all expired + expiring within 30 days)
    const userQueue = new Map<string, QueuedUserDigest>();

    for (const doc of expiringDocs) {
      const firmName = firmNameMap.get(doc.firm_id);
      if (!firmName) continue;

      const daysLeft = diffDaysYmd(doc.effective_expiry_date, todayYmd);
      if (!isWithinExpiryAlertWindow(daysLeft)) continue;

      const firmRecipients = firmUsersMap.get(doc.firm_id) || [];
      for (const recipient of firmRecipients) {
        const chatId = connectionMap.get(recipient.userId);
        if (!chatId) continue;

        const sameDayKey = `${doc.id}:${recipient.userId}:${doc.effective_expiry_date}`;
        if (!options.force && sentTodayKeys.has(sameDayKey)) continue;

        if (!userQueue.has(recipient.userId)) {
          userQueue.set(recipient.userId, {
            userId: recipient.userId,
            userName: recipient.userName,
            chatId,
            alerts: [],
          });
        }

        userQueue.get(recipient.userId)!.alerts.push({
          documentId: doc.id,
          firmId: doc.firm_id,
          firmName,
          documentName: doc.name,
          referenceNumber: doc.reference_number,
          targetExpiryDate: doc.effective_expiry_date,
          daysLeft,
          label: formatDaysLeftLabel(daysLeft),
        });
      }
    }

    for (const entry of userQueue.values()) {
      entry.alerts.sort((a, b) => a.daysLeft - b.daysLeft || a.firmName.localeCompare(b.firmName));
    }

    if (options.dryRun) {
      return {
        ok: true,
        dryRun: true,
        today: todayYmd,
        documentsScanned: expiringDocs.length,
        connectedUsers: connectionMap.size,
        wouldNotify: Array.from(userQueue.values()).map((entry) => ({
          userId: entry.userId,
          userName: entry.userName,
          alerts: entry.alerts.map((a) => ({
            firm: a.firmName,
            document: a.documentName,
            reference: a.referenceNumber,
            expiryDate: a.targetExpiryDate,
            label: a.label,
          })),
        })),
      };
    }

    // 5. Dispatch one grouped daily digest per user
    let usersNotified = 0;
    let usersBlocked = 0;
    let usersFailed = 0;

    for (const entry of userQueue.values()) {
      const alertsByFirm = new Map<string, PendingAlert[]>();
      for (const alert of entry.alerts) {
        if (!alertsByFirm.has(alert.firmName)) alertsByFirm.set(alert.firmName, []);
        alertsByFirm.get(alert.firmName)!.push(alert);
      }

      const blocks: string[] = [];
      for (const [firmName, firmAlerts] of alertsByFirm.entries()) {
        blocks.push(`🏢 <b>${escapeTelegramHtml(firmName.slice(0, 120))}</b>`);
        for (const alert of firmAlerts) {
          const titleSafe = escapeTelegramHtml(alert.documentName.slice(0, 140));
          const refSafe = escapeTelegramHtml(alert.referenceNumber.slice(0, 60));
          const icon = alert.daysLeft < 0 ? '🔴' : '⏳';
          blocks.push(
            `• <b>${titleSafe}</b> (${refSafe})\n  ${icon} ${alert.label} (${alert.targetExpiryDate})`
          );
        }
        blocks.push('');
      }

      const result = await sendTelegramDigest(entry.chatId, blocks, {
        header: `🔔 <b>Daily Document Expiry Alert</b> (${todayYmd})`,
        footer: `Log in to BusinessPro Suite → Documents to renew or close these records.\nSend /stop to pause alerts.`,
      });

      if (result.ok) {
        usersNotified++;

        const logRows = entry.alerts.map((alert) => ({
          document_id: alert.documentId,
          firm_id: alert.firmId,
          user_id: entry.userId,
          reminder_tier: dailyKey,
          target_expiry_date: alert.targetExpiryDate,
        }));

        if (logRows.length > 0) {
          await sql`
            INSERT INTO telegram_notification_logs ${sql(
              logRows,
              'document_id',
              'firm_id',
              'user_id',
              'reminder_tier',
              'target_expiry_date'
            )}
            ON CONFLICT (document_id, user_id, reminder_tier, target_expiry_date) DO NOTHING
          `;
        }
      } else if (result.blocked) {
        usersBlocked++;
        await sql`
          UPDATE telegram_connections
          SET notifications_enabled = FALSE, updated_at = NOW()
          WHERE user_id = ${entry.userId}
        `;
      } else {
        usersFailed++;
      }

      await sleep(60);
    }

    await recordCronRun(sql, {
      runDate: todayYmd,
      status: usersFailed > 0 ? 'partial_failure' : 'success',
      documentsScanned: expiringDocs.length,
      usersNotified,
      usersBlocked,
      usersFailed,
    });

    console.log(
      `[Cron:TelegramExpiries] today=${todayYmd} scanned=${expiringDocs.length} connected=${connectionMap.size} queued=${userQueue.size} notified=${usersNotified} blocked=${usersBlocked} failed=${usersFailed}`
    );

    return {
      ok: true,
      dryRun: false,
      today: todayYmd,
      documentsScanned: expiringDocs.length,
      usersNotified,
      usersBlocked,
      usersFailed,
      checkedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    const message = err?.message || String(err);
    console.error(`[Cron:TelegramExpiries] Failed for today=${todayYmd}:`, message);
    if (!options.dryRun) {
      await recordCronRun(sql, {
        runDate: todayYmd,
        status: 'failed',
        documentsScanned: 0,
        usersNotified: 0,
        usersBlocked: 0,
        usersFailed: 0,
        errorMessage: message.slice(0, 500),
      });
    }
    throw err;
  } finally {
    if (lockId) {
      await releaseRedisLock(lockKey, lockId).catch(() => {});
    }
  }
}
