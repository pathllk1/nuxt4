import mongoose from 'mongoose';
import Session from '../models/Session';
import TokenBlacklist from '../models/TokenBlacklist';
import SecurityLog from '../models/SecurityLog';
import { connectDB } from '../plugins/mongodb';
import { cleanupExpiredData, cleanupInactiveSessions } from '../utils/session-cleanup';
import { getSql, connectPostgres } from '../utils/pg.config';
import { withCronLock } from './_shared';

export interface CleanupSessionsOptions {
  dryRun?: boolean;
  inactiveDays?: number;
  cleanupTelegramTokens?: boolean;
}

/**
 * Automated housekeeping for expired sessions, JWT blacklist entries,
 * aged low/medium security logs, inactive sessions, and expired Telegram link tokens.
 */
export async function runCleanupSessionsCron(options: CleanupSessionsOptions = {}) {
  const dryRun = Boolean(options.dryRun);
  const inactiveDays = Number.isFinite(options.inactiveDays) ? Number(options.inactiveDays) : 30;

  return await withCronLock('cron:cleanup-sessions', 120_000, dryRun, async () => {
    const startedAt = Date.now();
    const dbReady = await connectDB();
    if (!dbReady || mongoose.connection.readyState !== 1) {
      throw new Error('MongoDB connection is not ready');
    }

    const now = new Date();
    const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const inactiveCutoff = new Date(now.getTime() - inactiveDays * 24 * 60 * 60 * 1000);

    let expiredTelegramTokensDeleted = 0;

    if (dryRun) {
      const [expiredSessions, expiredTokens, oldLogs, inactiveSessions] = await Promise.all([
        Session.countDocuments({ expiresAt: { $lt: now } }),
        TokenBlacklist.countDocuments({ expiresAt: { $lt: now } }),
        SecurityLog.countDocuments({
          timestamp: { $lt: ninetyDaysAgo },
          severity: { $in: ['low', 'medium'] },
        }),
        Session.countDocuments({
          isActive: true,
          lastActivity: { $lt: inactiveCutoff },
        }),
      ]);

      return {
        ok: true,
        dryRun: true,
        inactiveDays,
        wouldDeleteOrDeactivate: {
          expiredSessions,
          expiredTokens,
          oldLogs,
          inactiveSessions,
        },
        durationMs: Date.now() - startedAt,
        checkedAt: new Date().toISOString(),
      };
    }

    const [expiredResult, inactiveDeactivated] = await Promise.all([
      cleanupExpiredData(),
      cleanupInactiveSessions(inactiveDays),
    ]);

    if (options.cleanupTelegramTokens !== false && (process.env.POSTGRES_URL || process.env.DATABASE_URL)) {
      try {
        const sql = getSql() || await connectPostgres();
        if (sql) {
          const rows = await sql<Array<{ token: string }>>`
            DELETE FROM telegram_link_tokens
            WHERE expires_at < NOW()
            RETURNING token
          `;
          expiredTelegramTokensDeleted = rows.length;
        }
      } catch (pgErr: any) {
        console.warn('[Cron:CleanupSessions] Optional Telegram token cleanup skipped:', pgErr?.message || pgErr);
      }
    }

    const summary = {
      ok: true,
      dryRun: false,
      inactiveDays,
      deleted: {
        expiredSessions: expiredResult.sessions,
        expiredTokens: expiredResult.blacklist,
        oldLogs: expiredResult.logs,
        inactiveSessionsDeactivated: inactiveDeactivated,
        expiredTelegramTokens: expiredTelegramTokensDeleted,
      },
      durationMs: Date.now() - startedAt,
      checkedAt: new Date().toISOString(),
    };

    console.log('[Cron:CleanupSessions]', JSON.stringify(summary.deleted));
    return summary;
  });
}
