import mongoose from 'mongoose';
import { defineEventHandler, readBody } from 'h3';
import Firm from '../../models/Firm';
import User from '../../models/User';
import { connectDB } from '../../plugins/mongodb';
import { logSecurityEvent } from '../../utils/security';
import { sendTelegramMessage } from '../../utils/telegram';
import { escapeTelegramHtml, getEligibleUserFirmIds } from '../../utils/telegram-pure';
import {
  assertTelegramWebhookSecret,
  requireTelegramSql,
} from '../../utils/telegram-security';

// Matches "/start", "/start TOKEN" and "/start@YourBot TOKEN"
const START_PATTERN = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/i;

export default defineEventHandler(async (event) => {
  // 1. Verify Telegram webhook secret header before doing any work
  try {
    assertTelegramWebhookSecret(event);
  } catch (err) {
    await logSecurityEvent({
      action: 'invalid_token',
      event,
      metadata: { reason: 'Rejected Telegram webhook with invalid or missing secret header' },
      severity: 'medium',
    }).catch(() => {});
    throw err;
  }

  const update = await readBody(event).catch(() => null);

  // 2. Always return 200 OK after secret verification so Telegram doesn't infinitely retry bad payloads
  try {
    if (update && typeof update === 'object') {
      await handleTelegramUpdate(update);
    }
  } catch (err) {
    console.error('[Telegram Webhook] Error handling update:', err);
  }

  return { ok: true };
});

async function handleTelegramUpdate(update: any): Promise<void> {
  const sql = await requireTelegramSql();

  // A) User blocked or deleted the bot chat -> pause notifications automatically
  const memberUpdate = update?.my_chat_member;
  if (memberUpdate?.chat?.type === 'private' && memberUpdate?.chat?.id) {
    const newStatus = memberUpdate.new_chat_member?.status;
    if (newStatus === 'kicked' || newStatus === 'left') {
      await sql`
        UPDATE telegram_connections
        SET notifications_enabled = FALSE, updated_at = NOW()
        WHERE telegram_chat_id = ${String(memberUpdate.chat.id)}
      `;
    }
    return;
  }

  // B) Private text messages / bot commands only
  const message = update?.message;
  if (!message?.text || !message.chat?.id || message.chat.type !== 'private') {
    return;
  }

  const chatId = String(message.chat.id);
  const text = String(message.text).trim();

  // C) "/start" or "/start <token>"
  const startMatch = text.match(START_PATTERN);
  if (startMatch) {
    const token = startMatch[1];
    if (token) {
      await linkAccountWithToken(sql, chatId, token);
    } else {
      await replyPlainStart(sql, chatId);
    }
    return;
  }

  // D) Standard bot commands
  const command = (text.split(/\s+/)[0] || '').toLowerCase().replace(/@\w+$/, '');

  switch (command) {
    case '/status':
      await replyStatus(sql, chatId);
      break;
    case '/stop':
      await setNotificationsEnabled(sql, chatId, false);
      break;
    case '/resume':
      await setNotificationsEnabled(sql, chatId, true);
      break;
    case '/help':
      await sendTelegramMessage(
        chatId,
        [
          '<b>BusinessPro Suite — Document Alerts</b>',
          '/status — show your linked account & firms',
          '/stop — pause expiry alerts',
          '/resume — resume expiry alerts',
          '/help — show this help message',
        ].join('\n')
      );
      break;
    default:
      await sendTelegramMessage(
        chatId,
        '👋 To link your account, click <b>Telegram Alerts → Connect Telegram</b> inside your BusinessPro Suite Documents dashboard.\n\nType /help to view commands.'
      );
  }
}

async function linkAccountWithToken(sql: Awaited<ReturnType<typeof requireTelegramSql>>, chatId: string, token: string) {
  // Atomically consume the token so duplicate webhook deliveries can never reuse it
  const consumed = await sql<Array<{ user_id: string }>>`
    DELETE FROM telegram_link_tokens
    WHERE token = ${token} AND expires_at > NOW()
    RETURNING user_id
  `;

  const userId = consumed[0]?.user_id;
  if (!userId) {
    await sendTelegramMessage(
      chatId,
      '❌ <b>Link expired, invalid, or already used.</b>\nPlease go back to BusinessPro Suite and click <b>Connect Telegram</b> again.'
    );
    return;
  }

  await connectDB();
  const userDoc: any = await User.findById(userId).select('name status role isAccountLocked firms').lean();

  if (
    !userDoc ||
    userDoc.isAccountLocked ||
    (userDoc.role !== 'superadmin' && userDoc.status !== 'active')
  ) {
    await sendTelegramMessage(
      chatId,
      '❌ <b>Account unavailable.</b>\nYour BusinessPro Suite account is inactive or locked.'
    );
    return;
  }

  const eligibleFirmIds = getEligibleUserFirmIds(userDoc)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  if (userDoc.role !== 'superadmin' && eligibleFirmIds.length === 0) {
    await sendTelegramMessage(
      chatId,
      '⛔ <b>Access restricted.</b>\nOnly Back-Office firm users can connect document expiry alerts.'
    );
    return;
  }

  // Bind chatId exclusively to this user inside a transaction
  await sql.begin(async (tx) => {
    await tx`
      DELETE FROM telegram_connections
      WHERE telegram_chat_id = ${chatId} AND user_id != ${userId}
    `;

    await tx`
      INSERT INTO telegram_connections (user_id, telegram_chat_id, notifications_enabled, linked_at, updated_at)
      VALUES (${userId}, ${chatId}, TRUE, NOW(), NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        telegram_chat_id = EXCLUDED.telegram_chat_id,
        notifications_enabled = TRUE,
        linked_at = NOW(),
        updated_at = NOW()
    `;
  });

  const firms = eligibleFirmIds.length > 0
    ? await Firm.find({ _id: { $in: eligibleFirmIds }, status: 'approved' }).select('name').lean()
    : [];

  const firmListText = firms.length > 0
    ? firms.map((f: any) => `• <b>${escapeTelegramHtml(String(f.name))}</b>`).join('\n')
    : '• Assigned firms';

  await sendTelegramMessage(
    chatId,
    [
      '✅ <b>Connected successfully!</b>',
      '',
      `Hi ${escapeTelegramHtml(String(userDoc.name || 'User'))}, you will receive document expiry alerts exclusively for:`,
      firmListText,
      '',
      'Type /help to see commands.',
    ].join('\n')
  );
}

async function resolveConnectedUserInfo(sql: Awaited<ReturnType<typeof requireTelegramSql>>, chatId: string) {
  const [conn] = await sql<Array<{ user_id: string; notifications_enabled: boolean }>>`
    SELECT user_id, notifications_enabled
    FROM telegram_connections
    WHERE telegram_chat_id = ${chatId}
  `;

  if (!conn) return null;

  await connectDB();
  const userDoc: any = await User.findById(conn.user_id).select('name status role isAccountLocked firms').lean();
  if (!userDoc) return null;

  const firmObjectIds = getEligibleUserFirmIds(userDoc)
    .filter((id) => mongoose.Types.ObjectId.isValid(id))
    .map((id) => new mongoose.Types.ObjectId(id));

  const firms = firmObjectIds.length > 0
    ? await Firm.find({ _id: { $in: firmObjectIds }, status: 'approved' }).select('name').lean()
    : [];

  return {
    name: String(userDoc.name || 'User'),
    notificationsEnabled: Boolean(conn.notifications_enabled),
    firmNames: firms.map((f: any) => String(f.name)),
  };
}

async function replyPlainStart(sql: Awaited<ReturnType<typeof requireTelegramSql>>, chatId: string) {
  const info = await resolveConnectedUserInfo(sql, chatId);
  if (info) {
    await sendTelegramMessage(
      chatId,
      `✅ You are already connected as <b>${escapeTelegramHtml(info.name)}</b>.\nType /status to view your firms and notification status.`
    );
    return;
  }

  await sendTelegramMessage(
    chatId,
    '👋 Welcome to <b>BusinessPro Suite Document Alerts</b>!\n\nTo connect your account, open <b>Documents → Telegram Alerts</b> inside the web app and click <b>Connect Telegram</b>.'
  );
}

async function replyStatus(sql: Awaited<ReturnType<typeof requireTelegramSql>>, chatId: string) {
  const info = await resolveConnectedUserInfo(sql, chatId);
  if (!info) {
    await sendTelegramMessage(
      chatId,
      'You are not connected yet. Open <b>Documents → Telegram Alerts</b> in BusinessPro Suite to link this chat.'
    );
    return;
  }

  const state = info.notificationsEnabled ? '🔔 Alerts are ON' : '🔕 Alerts are PAUSED';
  const firmsText = info.firmNames.length > 0
    ? info.firmNames.map((n) => escapeTelegramHtml(n)).join(', ')
    : 'No eligible firms assigned';

  await sendTelegramMessage(
    chatId,
    `<b>${escapeTelegramHtml(info.name)}</b>\nFirms: ${firmsText}\n${state}`
  );
}

async function setNotificationsEnabled(
  sql: Awaited<ReturnType<typeof requireTelegramSql>>,
  chatId: string,
  enabled: boolean
) {
  const updated = await sql<Array<{ user_id: string }>>`
    UPDATE telegram_connections
    SET notifications_enabled = ${enabled}, updated_at = NOW()
    WHERE telegram_chat_id = ${chatId}
    RETURNING user_id
  `;

  if (updated.length === 0) {
    await sendTelegramMessage(
      chatId,
      'You are not connected yet. Open <b>Documents → Telegram Alerts</b> in BusinessPro Suite to link this chat.'
    );
    return;
  }

  await sendTelegramMessage(
    chatId,
    enabled
      ? '🔔 Document expiry notifications resumed.'
      : '🔕 Document expiry notifications paused. Send /resume anytime to turn them back on.'
  );
}
