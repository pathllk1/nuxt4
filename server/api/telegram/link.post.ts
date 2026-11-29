import crypto from 'node:crypto';
import { createError, defineEventHandler } from 'h3';
import { requireTelegramEligibleUser, requireTelegramSql } from '../../utils/telegram-security';

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig();
  const botUsername = String(config.telegramBotUsername || process.env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');

  if (!botUsername) {
    throw createError({
      statusCode: 500,
      statusMessage: 'TELEGRAM_BOT_USERNAME is not configured on the server.',
    });
  }

  // SECURITY: Always derives userId from verified server JWT session context (never from body)
  const currentUser = await requireTelegramEligibleUser(event);
  const sql = await requireTelegramSql();

  const token = crypto.randomBytes(24).toString('hex'); // 48 safe hex chars (Telegram max: 64)
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await sql.begin(async (tx) => {
    await tx`DELETE FROM telegram_link_tokens WHERE user_id = ${currentUser.userId}`;
    await tx`
      INSERT INTO telegram_link_tokens (token, user_id, expires_at)
      VALUES (${token}, ${currentUser.userId}, ${expiresAt})
    `;
  });

  return {
    success: true,
    url: `https://t.me/${botUsername}?start=${token}`,
    expiresInMinutes: 10,
  };
});
