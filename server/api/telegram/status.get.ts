import mongoose from 'mongoose';
import { defineEventHandler } from 'h3';
import Firm from '../../models/Firm';
import { requireTelegramEligibleUser, requireTelegramSql } from '../../utils/telegram-security';

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const botUsername = String(config.telegramBotUsername || process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
  const currentUser = await requireTelegramEligibleUser(event);
  const sql = await requireTelegramSql();

  const [[conn], [lastRun]] = await Promise.all([
    sql<Array<{
      telegram_chat_id: string;
      notifications_enabled: boolean;
      linked_at: Date;
    }>>`
      SELECT telegram_chat_id, notifications_enabled, linked_at
      FROM telegram_connections
      WHERE user_id = ${currentUser.userId}
    `,
    sql<Array<{
      run_date: string;
      status: string;
      documents_scanned: number;
      users_notified: number;
      users_failed: number;
      error_message: string | null;
      ran_at: Date;
    }>>`
      SELECT
        TO_CHAR(run_date, 'YYYY-MM-DD') AS run_date,
        status,
        documents_scanned,
        users_notified,
        users_failed,
        error_message,
        ran_at
      FROM telegram_cron_runs
      ORDER BY ran_at DESC
      LIMIT 1
    `,
  ]);

  const firmObjectIds = currentUser.eligibleFirmIds
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  const firms = firmObjectIds.length > 0
    ? await Firm.find({ _id: { $in: firmObjectIds }, status: 'approved' }).select('name').lean()
    : [];

  // SECURITY: Never expose raw telegram_chat_id to browser clients
  return {
    success: true,
    configured: Boolean(botUsername && (config.telegramBotToken || process.env.TELEGRAM_BOT_TOKEN)),
    botUsername: botUsername || null,
    connected: Boolean(conn?.telegram_chat_id),
    notificationsEnabled: Boolean(conn?.notifications_enabled),
    linkedAt: conn?.linked_at ? new Date(conn.linked_at).toISOString() : null,
    firmNames: firms.map((f: any) => String(f.name)),
    lastCronRun: lastRun
      ? {
          runDate: lastRun.run_date,
          status: lastRun.status,
          documentsScanned: lastRun.documents_scanned,
          usersNotified: lastRun.users_notified,
          usersFailed: lastRun.users_failed,
          errorMessage: lastRun.error_message,
          ranAt: new Date(lastRun.ran_at).toISOString(),
        }
      : null,
  };
});
