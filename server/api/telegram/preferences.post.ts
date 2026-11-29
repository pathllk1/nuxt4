import { createError, defineEventHandler, readBody } from 'h3';
import { requireTelegramEligibleUser, requireTelegramSql } from '../../utils/telegram-security';

export default defineEventHandler(async (event) => {
  const currentUser = await requireTelegramEligibleUser(event);
  const body = await readBody(event).catch(() => ({}));

  if (typeof body?.enabled !== 'boolean') {
    throw createError({
      statusCode: 400,
      statusMessage: '"enabled" must be true or false.',
    });
  }

  const sql = await requireTelegramSql();

  const updated = await sql<Array<{ notifications_enabled: boolean }>>`
    UPDATE telegram_connections
    SET notifications_enabled = ${body.enabled}, updated_at = NOW()
    WHERE user_id = ${currentUser.userId}
    RETURNING notifications_enabled
  `;

  if (updated.length === 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Telegram is not connected.',
    });
  }

  return {
    success: true,
    notificationsEnabled: Boolean(updated[0]?.notifications_enabled),
  };
});
