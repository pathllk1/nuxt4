// Usage:
//   node --env-file=.env scripts/set-webhook.mjs https://your-domain.com
//   node scripts/set-webhook.mjs https://your-domain.com   (auto-loads .env if present)
import { existsSync } from 'node:fs';

if ((!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_WEBHOOK_SECRET) && existsSync('.env')) {
  process.loadEnvFile?.('.env');
}

const baseUrl = process.argv[2];
const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

if (!baseUrl || !token || !secret) {
  console.error('Usage: node --env-file=.env scripts/set-webhook.mjs https://your-domain.com');
  console.error('Ensure TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET are set in .env');
  process.exit(1);
}

if (!/^https:\/\/.+/i.test(baseUrl)) {
  console.error('Error: Telegram webhooks require an HTTPS URL (e.g. https://your-domain.com).');
  process.exit(1);
}

const webhookUrl = `${baseUrl.replace(/\/$/, '')}/api/telegram/webhook`;

const setRes = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ['message', 'my_chat_member'],
    drop_pending_updates: true,
  }),
});

console.log('setWebhook ->', await setRes.json());

const infoRes = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
console.log('getWebhookInfo ->', await infoRes.json());
