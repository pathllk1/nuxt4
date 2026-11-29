import mongoose from 'mongoose';
import Firm from '../models/Firm';
import User from '../models/User';
import { connectDB } from '../plugins/mongodb';
import { acquireRedisLock, releaseRedisLock } from './redis';
import { sendTelegramDigest } from './telegram';
import {
  ALLOWED_DOCUMENT_NOTIFICATION_GRADES,
  REMINDER_TIERS,
  addDaysToYmd,
  diffDaysYmd,
  escapeTelegramHtml,
  formatDaysLeftLabel,
  getTodayYmdInTimezone,
  pickReminderTier,
  type ReminderTierCode,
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
  tier: ReminderTierCode;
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
  firmId?: string;
}

/**
 * Executes the multi-firm Telegram document expiry check.
 * Isolation guarantees:
 * 1. Documents come from PostgreSQL `documents` filtered by effective expiry date & status != 'Closed'.
 * 2. Recipients are resolved ONLY from MongoDB approved `Firm` + active/unlocked `User` with back-office grades for that exact `firm_id`.
 * 3. Deduplication logs `(document_id, user_id, reminder_tier, target_expiry_date)` only after Telegram confirms delivery.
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
  const largestTierDays = REMINDER_TIERS[REMINDER_TIERS.length - 1]?.daysBefore ?? 30;
  const windowEndYmd = addDaysToYmd(todayYmd, largestTierDays);

  const lockKey = options.firmId
    ? `cron:telegram-expiries:${options.firmId}`
    : 'cron:telegram-expiries:all';
  let lockId: string | null = null;

  if (!options.dryRun) {
    lockId = await acquireRedisLock(lockKey, 120_000);
    // If Redis is available and lock is already held, skip concurrent run cleanly.
    // acquireRedisLock returns null both when lock is held and when Redis is unconfigured;
    // check `useRedis()` indirectly by only skipping if Redis client exists.
    const { useRedis } = await import('./redis');
    if (useRedis() && !lockId) {
      return {
        ok: true,
        skipped: true,
        reason: 'Expiry check is already running on another worker.',
      };
    }
  }

  try {
    const sql = await requireTelegramSql();
    await connectDB();

    // Housekeeping: delete expired one-time link tokens
    await sql`DELETE FROM telegram_link_tokens WHERE expires_at < NOW()`;

    // 1. Query expiring PostgreSQL documents (excluding Closed)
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
            AND status != 'Closed'
            AND COALESCE(extended_expiry_date, original_expiry_date) >= ${todayYmd}::DATE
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
          WHERE status != 'Closed'
            AND COALESCE(extended_expiry_date, original_expiry_date) >= ${todayYmd}::DATE
            AND COALESCE(extended_expiry_date, original_expiry_date) <= ${windowEndYmd}::DATE
          ORDER BY COALESCE(extended_expiry_date, original_expiry_date) ASC
        `;

    if (expiringDocs.length === 0) {
      return {
        ok: true,
        dryRun: Boolean(options.dryRun),
        today: todayYmd,
        documentsScanned: 0,
        usersNotified: 0,
        usersBlocked: 0,
        usersFailed: 0,
        checkedAt: new Date().toISOString(),
      };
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

    // Map firmId -> eligible users belonging to THAT firm with back-office grades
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

    // 3. Fetch active Telegram connections & existing notification logs from PostgreSQL
    const userIdList = Array.from(allEligibleUserIds);
    const docIdList = expiringDocs.map((d) => d.id);

    const [connections, existingLogs] = await Promise.all([
      sql<Array<{ user_id: string; telegram_chat_id: string }>>`
        SELECT user_id, telegram_chat_id
        FROM telegram_connections
        WHERE user_id = ANY(${userIdList}::varchar[])
          AND notifications_enabled = TRUE
      `,
      sql<Array<{ document_id: string; user_id: string; reminder_tier: string; target_expiry_date: string }>>`
        SELECT
          document_id,
          user_id,
          reminder_tier,
          TO_CHAR(target_expiry_date, 'YYYY-MM-DD') AS target_expiry_date
        FROM telegram_notification_logs
        WHERE document_id = ANY(${docIdList}::uuid[])
      `,
    ]);

    const connectionMap = new Map<string, string>();
    for (const c of connections) {
      connectionMap.set(String(c.user_id), String(c.telegram_chat_id));
    }

    const sentLogKeys = new Set<string>();
    for (const log of existingLogs) {
      sentLogKeys.add(
        `${log.document_id}:${log.user_id}:${log.reminder_tier}:${log.target_expiry_date}`
      );
    }

    // 4. Build per-user alert queues (strictly firm-isolated)
    const userQueue = new Map<string, QueuedUserDigest>();

    for (const doc of expiringDocs) {
      const firmName = firmNameMap.get(doc.firm_id);
      if (!firmName) continue;

      const daysLeft = diffDaysYmd(doc.effective_expiry_date, todayYmd);
      const tierObj = pickReminderTier(daysLeft);
      if (!tierObj) continue;

      const firmRecipients = firmUsersMap.get(doc.firm_id) || [];
      for (const recipient of firmRecipients) {
        const chatId = connectionMap.get(recipient.userId);
        if (!chatId) continue;

        const dedupeKey = `${doc.id}:${recipient.userId}:${tierObj.tier}:${doc.effective_expiry_date}`;
        if (sentLogKeys.has(dedupeKey)) continue;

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
          tier: tierObj.tier,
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
        wouldNotify: Array.from(userQueue.values()).map((entry) => ({
          userId: entry.userId,
          userName: entry.userName,
          alerts: entry.alerts.map((a) => ({
            firm: a.firmName,
            document: a.documentName,
            reference: a.referenceNumber,
            expiryDate: a.targetExpiryDate,
            label: a.label,
            tier: a.tier,
          })),
        })),
      };
    }

    // 5. Dispatch one grouped digest per user (grouped cleanly by firm)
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
          blocks.push(
            `• <b>${titleSafe}</b> (${refSafe})\n  ⏳ ${alert.label} (${alert.targetExpiryDate})`
          );
        }
        blocks.push('');
      }

      const result = await sendTelegramDigest(entry.chatId, blocks, {
        header: `🔔 <b>Document Expiry Alert</b> (${todayYmd})`,
        footer: `Log in to BusinessPro Suite → Documents to renew or close these records.\nSend /stop to pause alerts.`,
      });

      if (result.ok) {
        usersNotified++;

        const logRows = entry.alerts.map((alert) => ({
          document_id: alert.documentId,
          firm_id: alert.firmId,
          user_id: entry.userId,
          reminder_tier: alert.tier,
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
  } finally {
    if (lockId) {
      await releaseRedisLock(lockKey, lockId).catch(() => {});
    }
  }
}
