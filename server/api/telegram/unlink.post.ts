import { defineEventHandler } from 'h3';
import { sendTelegramMessage } from '../../utils/telegram';
import { requireTelegramEligibleUser, requireTelegramSql } from '../../utils/telegram-security';

export default defineEventHandler(async (event) => {
  const currentUser = await requireTelegramEligibleUser(event);
  const sql = await requireTelegramSql();

  const deleted = await sql<Array<{ telegram_chat_id: string }>>`
    DELETE FROM telegram_connections
    WHERE user_id = ${currentUser.userId}
    RETURNING telegram_chat_id
  `;

  await sql`DELETE FROM telegram_link_tokens WHERE user_id = ${currentUser.userId}`;

  const chatId = deleted[0]?.telegram_chat_id;
  if (chatId) {
    await sendTelegramMessage(
      String(chatId),
      '🔌 This chat has been disconnected from your BusinessPro Suite account. You will no longer receive document expiry alerts here.'
    ).catch(() => {});
  }

  return {
    success: true,
    disconnected: Boolean(chatId),
  };
});
