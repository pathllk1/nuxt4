import { splitTelegramBlocks } from './telegram-pure';

export interface TelegramSendResult {
  ok: boolean;
  blocked?: boolean;
  error?: string;
}

const sleepMs = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function resolveBotToken(): string {
  try {
    const config = useRuntimeConfig();
    if (config.telegramBotToken) return String(config.telegramBotToken).trim();
  } catch {
    // Allow running in standalone scripts/tests without Nuxt runtime context
  }
  return String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

async function sendTelegramChunk(
  botToken: string,
  chatId: string,
  htmlMessage: string,
  attempt = 0
): Promise<TelegramSendResult> {
  try {
    await ($fetch as any)(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      timeout: 10_000,
      body: {
        chat_id: chatId,
        text: htmlMessage,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      },
    });

    return { ok: true };
  } catch (err: any) {
    const statusCode = err?.statusCode || err?.response?.status || err?.status;
    const description = String(err?.data?.description || err?.message || '');

    // 403 or 400 "chat not found" means the user blocked the bot or deleted their Telegram chat.
    if (statusCode === 403 || (statusCode === 400 && /chat not found|user is deactivated/i.test(description))) {
      console.warn(`[Telegram] Chat ${chatId} unreachable (blocked or deactivated).`);
      return { ok: false, blocked: true, error: 'Bot blocked by user' };
    }

    // 429 rate-limit: obey Telegram retry_after (max 2 retries)
    if (statusCode === 429 && attempt < 2) {
      const retryAfterSec = Math.min(Math.max(Number(err?.data?.parameters?.retry_after ?? 1), 1), 15);
      await sleepMs((retryAfterSec + 1) * 1000);
      return sendTelegramChunk(botToken, chatId, htmlMessage, attempt + 1);
    }

    console.error(`[Telegram] sendMessage failed for chat ${chatId}:`, description);
    return { ok: false, error: description || 'Telegram API error' };
  }
}

/**
 * Sends a single HTML message (or automatically splits multi-block messages) to a Telegram chat.
 */
export async function sendTelegramMessage(
  chatId: string,
  htmlMessage: string
): Promise<TelegramSendResult> {
  const botToken = resolveBotToken();
  if (!botToken) {
    console.error('[Telegram] Missing TELEGRAM_BOT_TOKEN');
    return { ok: false, error: 'Missing bot token' };
  }

  const chunks = htmlMessage.length <= 4000
    ? [htmlMessage]
    : splitTelegramBlocks(htmlMessage.split('\n\n'));

  for (const chunk of chunks) {
    const res = await sendTelegramChunk(botToken, chatId, chunk);
    if (!res.ok) return res;
  }

  return { ok: true };
}

/**
 * Sends an array of HTML document blocks wrapped in header/footer, cleanly split under 4000 chars.
 */
export async function sendTelegramDigest(
  chatId: string,
  blocks: string[],
  options: { header: string; footer: string }
): Promise<TelegramSendResult> {
  const botToken = resolveBotToken();
  if (!botToken) {
    console.error('[Telegram] Missing TELEGRAM_BOT_TOKEN');
    return { ok: false, error: 'Missing bot token' };
  }

  const chunks = splitTelegramBlocks(blocks, {
    header: options.header,
    footer: options.footer,
    limit: 4000,
  });

  for (const chunk of chunks) {
    const res = await sendTelegramChunk(botToken, chatId, chunk);
    if (!res.ok) return res;
  }

  return { ok: true };
}
