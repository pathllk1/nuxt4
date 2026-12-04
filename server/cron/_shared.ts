import { createError, getQuery, type H3Event } from 'h3';
import mongoose from 'mongoose';
import Firm from '../models/Firm';
import User from '../models/User';
import { connectDB } from '../plugins/mongodb';
import { acquireRedisLock, releaseRedisLock, useRedis } from '../utils/redis';
import { getTodayYmdInTimezone } from '../utils/telegram-pure';
import { assertCronAuth, requireTelegramSql } from '../utils/telegram-security';
import { parseCronBoolFlag } from './cron-pure';

export { assertCronAuth };

/**
 * Validates HTTP method (GET or POST for cron-job.org / manual triggers) and CRON_SECRET Bearer token.
 */
export function assertCronRequest(event: H3Event) {
  if (event.method !== 'GET' && event.method !== 'POST') {
    throw createError({
      statusCode: 405,
      statusMessage: 'Method Not Allowed. Cron endpoints accept GET or POST.',
    });
  }

  assertCronAuth(event);
  return getQuery(event);
}

/**
 * Reads common cron query options (`dryRun`, `force`, `firmId`).
 */
export function getCommonCronOptions(event: H3Event) {
  const query = assertCronRequest(event);
  return {
    query,
    dryRun: parseCronBoolFlag(query.dryRun),
    force: parseCronBoolFlag(query.force),
    firmId: typeof query.firmId === 'string' && query.firmId.trim() ? query.firmId.trim() : undefined,
  };
}

/**
 * Resolves the configured application timezone (defaults to Asia/Kolkata).
 */
export function getAppTimezone(): string {
  try {
    const config = useRuntimeConfig();
    if (config.appTimezone) return String(config.appTimezone);
  } catch {
    // Fallback outside Nuxt runtime context
  }
  return process.env.APP_TIMEZONE || 'Asia/Kolkata';
}

/**
 * Returns today's YYYY-MM-DD date string in the configured application timezone.
 */
export function getTodayYmd(): string {
  return getTodayYmdInTimezone(getAppTimezone());
}

/**
 * Executes a cron routine under a distributed Upstash Redis lock (skipped during dry-runs).
 */
export async function withCronLock<T extends Record<string, any>>(
  lockKey: string,
  ttlMs: number,
  dryRun: boolean,
  fn: () => Promise<T>
): Promise<T | { ok: true; skipped: true; reason: string }> {
  let lockId: string | null = null;

  if (!dryRun) {
    lockId = await acquireRedisLock(lockKey, ttlMs);
    if (useRedis() && !lockId) {
      return {
        ok: true,
        skipped: true,
        reason: `Cron job lock "${lockKey}" is already held by another worker.`,
      };
    }
  }

  try {
    return await fn();
  } finally {
    if (lockId) {
      await releaseRedisLock(lockKey, lockId).catch(() => {});
    }
  }
}

/**
 * Checks whether a Redis dedupe marker key has already been recorded.
 */
export async function hasCronDedupeMarker(key: string): Promise<boolean> {
  const redis = useRedis();
  if (!redis) return false;
  try {
    const val = await redis.get(key);
    return val !== null && val !== undefined;
  } catch (err) {
    console.warn(`[Cron] Redis dedupe read failed for ${key}:`, err);
    return false;
  }
}

/**
 * Sets a Redis dedupe marker key with TTL in seconds.
 */
export async function setCronDedupeMarker(key: string, ttlSeconds: number, value = '1'): Promise<void> {
  const redis = useRedis();
  if (!redis) return;
  try {
    await redis.set(key, value, { ex: ttlSeconds });
  } catch (err) {
    console.warn(`[Cron] Redis dedupe write failed for ${key}:`, err);
  }
}

export interface FirmTelegramRecipient {
  userId: string;
  userName: string;
  chatId: string;
}

export interface FirmTelegramContext {
  firmId: string;
  firmName: string;
  recipients: FirmTelegramRecipient[];
}

/**
 * Resolves approved firms and their Telegram-connected active users whose firm grade is in `allowedGrades`.
 */
export async function resolveFirmTelegramContexts(
  firmIds: string[],
  allowedGrades: Set<string>
): Promise<Map<string, FirmTelegramContext>> {
  const result = new Map<string, FirmTelegramContext>();
  const validIds = Array.from(new Set(firmIds.filter((id) => mongoose.Types.ObjectId.isValid(id))));
  if (validIds.length === 0) return result;

  await connectDB();
  const sql = await requireTelegramSql();
  const firmObjectIds = validIds.map((id) => new mongoose.Types.ObjectId(id));

  const [approvedFirms, eligibleUsers] = await Promise.all([
    Firm.find({ _id: { $in: firmObjectIds }, status: 'approved' }).select('_id name').lean(),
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
    const fid = String(firm._id);
    const name = String(firm.name || 'Firm');
    firmNameMap.set(fid, name);
    result.set(fid, { firmId: fid, firmName: name, recipients: [] });
  }

  const pendingMembership = new Map<string, Array<{ userId: string; userName: string }>>();
  const candidateUserIds = new Set<string>();

  for (const user of eligibleUsers as any[]) {
    const uid = String(user._id);
    const userName = String(user.name || 'User');

    for (const membership of user.firms || []) {
      const fid = membership?.firm ? String(membership.firm) : '';
      const grade = String(membership?.grade || 'Staff');
      if (!fid || !firmNameMap.has(fid)) continue;
      if (!allowedGrades.has(grade)) continue;

      if (!pendingMembership.has(fid)) pendingMembership.set(fid, []);
      const list = pendingMembership.get(fid)!;
      if (!list.some((u) => u.userId === uid)) {
        list.push({ userId: uid, userName });
        candidateUserIds.add(uid);
      }
    }
  }

  if (candidateUserIds.size === 0) return result;

  const userIdList = Array.from(candidateUserIds);
  const connections = await sql<Array<{ user_id: string; telegram_chat_id: string }>>`
    SELECT user_id, telegram_chat_id
    FROM telegram_connections
    WHERE user_id = ANY(${userIdList}::varchar[])
      AND notifications_enabled = TRUE
  `;

  const chatMap = new Map<string, string>();
  for (const conn of connections) {
    chatMap.set(String(conn.user_id), String(conn.telegram_chat_id));
  }

  for (const [fid, members] of pendingMembership.entries()) {
    const ctx = result.get(fid);
    if (!ctx) continue;
    for (const member of members) {
      const chatId = chatMap.get(member.userId);
      if (chatId) {
        ctx.recipients.push({
          userId: member.userId,
          userName: member.userName,
          chatId,
        });
      }
    }
  }

  return result;
}
