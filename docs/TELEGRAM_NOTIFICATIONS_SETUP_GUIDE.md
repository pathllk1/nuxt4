# Telegram Document Expiry Notifications — Setup & Operations Guide

This guide explains how to configure, test, and operate the multi-tenant Telegram document expiry notification system in **BusinessPro Suite (Nuxt 4)**.

---

## 1. Architecture Overview

This implementation uses a **hybrid MongoDB + PostgreSQL + Upstash Redis** architecture (no Prisma required):

- **MongoDB (`User`, `Firm`)**: Source of truth for authentication, account status (`active`), account lock state (`isAccountLocked`), approved firms (`status: 'approved'`), and multi-firm memberships (`User.firms[]` + `grade`).
- **PostgreSQL (`postgres-js`)**: Holds `documents` alongside three dedicated tables automatically created on startup by `server/utils/pg-telegram-schema.ts`:
  - `telegram_connections` — 1-to-1 link between `user_id` and `telegram_chat_id` (`UNIQUE`), plus `notifications_enabled` and `linked_at`.
  - `telegram_link_tokens` — 10-minute single-use deep-link tokens consumed atomically via `DELETE ... RETURNING`.
  - `telegram_notification_logs` — Deduplication & audit log with `UNIQUE (document_id, user_id, reminder_tier, target_expiry_date)` so extending a document (`extended_expiry_date`) automatically resets future alerts.
- **Upstash Redis (`server/utils/redis.ts`)**: Provides a distributed lock (`cron:telegram-expiries:*`) for cron runs and rate limiting for `/api/telegram/link`, `/preferences`, and `/unlink`.

### Multi-Tenant & Role Isolation Guarantees
1. **Session-Derived Linking**: `POST /api/telegram/link` reads the user strictly from your JWT middleware (`event.context.user` / `event.context.userDoc`), never from request bodies.
2. **Back-Office Grade Enforcement**: Only active, unlocked users holding `Owner`, `Admin`, `Manager`, or `Staff` grades on an approved `Firm` receive alerts for that firm's documents. `Supervisor` and `Subcontractor` assignments are excluded.
3. **Middleware Protection**:
   - `/api/telegram/link`, `/status`, `/preferences`, `/unlink` require valid JWT authentication via `server/middleware/auth.global.ts`.
   - `/api/telegram/webhook` is exempted from JWT auth and verified via `X-Telegram-Bot-Api-Secret-Token` (`TELEGRAM_WEBHOOK_SECRET`).
   - `/api/cron/check-expiries` is exempted from JWT auth and verified via `Authorization: Bearer <CRON_SECRET>`.

---

## 2. Step 1 — Create Your Telegram Bot(s)

Create **two** bots in Telegram using **`@BotFather`** (one for local development, one for production, because a bot can only have one active webhook URL at a time):

1. Open Telegram and message **`@BotFather`**.
2. Send `/newbot`.
3. Choose a display name (e.g. `BusinessPro Expiry Alerts`) and a username ending in `bot` (e.g. `businesspro_alerts_bot`).
4. Copy the HTTP API token (`7123456789:AAH...`).
5. Recommended polish in `@BotFather`:
   - `/setdescription` → `Receive automated document expiry reminders for your firms in BusinessPro Suite.`
   - `/setcommands` → paste:
     ```text
     start - Connect your BusinessPro account
     status - Check your linked firms & alert status
     stop - Pause expiry notifications
     resume - Resume expiry notifications
     help - Show available commands
     ```

---

## 3. Step 2 — Configure Environment Variables

Your `.env` file already includes pre-generated 64-hex secrets for `TELEGRAM_WEBHOOK_SECRET` and `CRON_SECRET`. Fill in your bot details:

```env
TELEGRAM_BOT_TOKEN="YOUR_BOTFATHER_TOKEN"
TELEGRAM_BOT_USERNAME="your_bot_username_without_at"
TELEGRAM_WEBHOOK_SECRET="already_generated_in_env"
CRON_SECRET="already_generated_in_env"
NUXT_PUBLIC_APP_URL="http://localhost:3000"
APP_TIMEZONE="Asia/Kolkata"
```

> **Important:** After editing `.env`, restart `npm run dev` (and in production on Vercel, add all six variables in **Project Settings → Environment Variables** before deploying).

---

## 4. Step 3 — Register the Telegram Webhook

Telegram only delivers webhooks to public **HTTPS** URLs.

### Local Testing (using ngrok)
1. Start the Nuxt dev server:
   ```bash
   npm run dev
   ```
2. Start an HTTPS tunnel in a second terminal:
   ```bash
   npx ngrok http 3000
   ```
3. Register the webhook using the helper script:
   ```bash
   node --env-file=.env scripts/set-webhook.mjs https://YOUR-SUBDOMAIN.ngrok-free.app
   ```
   Confirm the output prints `{"ok":true,"result":true,"description":"Webhook was set"}` and `getWebhookInfo` shows your URL with `pending_update_count: 0`.

### Production Deployment (Vercel)
Run the webhook script once after deploying to your production domain (using `.env`, or create a separate `.env.production` if you use a dedicated production bot):
```bash
node --env-file=.env scripts/set-webhook.mjs https://app.yourdomain.com
```
> **Note:** Make sure the same `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `NUXT_PUBLIC_APP_URL`, and `APP_TIMEZONE` values exist in your Vercel Project Settings → Environment Variables.

---

## 5. Step 4 — Connect & Test in the App

### Connect a User Account
1. Log in to **BusinessPro Suite** as a Back-Office user (`Owner`, `Admin`, `Manager`, or `Staff`).
2. Open **Documents** (`/documents`) and click **Telegram Alerts** in the header (or open **System Settings → Telegram Alerts**).
3. Click **Connect Telegram**, tap **Start** inside Telegram, and watch the card automatically switch to **Active** within ~3 seconds.

### Dry-Run & Live Test of the Expiry Checker
Preview who would be notified (sends **0** messages):
```bash
curl -X POST "http://localhost:3000/api/cron/check-expiries?dryRun=1" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

Trigger a real run:
```bash
curl -X POST "http://localhost:3000/api/cron/check-expiries" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

Run the same command a second time immediately — `usersNotified` will be `0` because `telegram_notification_logs` prevents duplicate alerts for the same `(document_id, user_id, reminder_tier, target_expiry_date)`.

---

## 6. Step 5 — Daily Automation (Vercel Cron or External Scheduler)

`vercel.json` is pre-configured with:
```json
"crons": [
  {
    "path": "/api/cron/check-expiries",
    "schedule": "30 3 * * *"
  }
]
```
- `30 3 * * *` in UTC = **09:00 AM IST** (`Asia/Kolkata`).
- Make sure `CRON_SECRET` is set in Vercel Environment Variables; Vercel automatically sends `Authorization: Bearer <CRON_SECRET>` on cron invocations.
- If you do **not** deploy on Vercel (or want exact minute-level timing on a non-Pro plan), remove `crons` from `vercel.json` and schedule a daily `POST` to `https://your-domain.com/api/cron/check-expiries` with header `Authorization: Bearer <CRON_SECRET>` via **cron-job.org** or **GitHub Actions** (only use **one** scheduler).

---

## 7. Reminder Engine Rules & Troubleshooting

- **Catch-up Tiers**: `0d` (today), `1d` (tomorrow), `7d` (2–7 days left), `30d` (8–30 days left), plus **weekly overdue reminders** (`ovd-YYYY-Www`, e.g., `ovd-2026-W48`) for open documents that have already passed their expiry date until they are marked `Closed` or extended.
- **Database Audit Script**: Run `node --env-file=.env scripts/audit-telegram-documents.mjs` anytime for a read-only breakdown of PostgreSQL `documents`, `telegram_connections`, `telegram_notification_logs`, and MongoDB firms/users.
- **Effective Expiry Date**: Uses `COALESCE(extended_expiry_date, original_expiry_date)` and ignores records where `status = 'Closed'`.
- **Extending a Document**: Updating `extended_expiry_date` sets a new `target_expiry_date`, so all tiers automatically reset for the renewed date.
- **Bot Blocked by User**: Either Telegram's `my_chat_member` webhook or a `403 Forbidden` send response immediately sets `notifications_enabled = false`.
- **Inspect Webhook Health Anytime**:
  ```bash
  curl "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/getWebhookInfo"
  ```
- **API Endpoints Reference**:
  - `POST /api/telegram/link` — Generate 10-min deep link (authenticated session)
  - `GET /api/telegram/status` — Connection & firm summary (authenticated session)
  - `POST /api/telegram/preferences` — Pause/resume `{ enabled: boolean }` (authenticated session)
  - `POST /api/telegram/unlink` — Disconnect Telegram chat (authenticated session)
  - `POST /api/telegram/webhook` — Telegram bot updates (`X-Telegram-Bot-Api-Secret-Token`)
  - `GET` / `POST /api/cron/check-expiries` — Daily checker (`Authorization: Bearer <CRON_SECRET>`)
  - `POST /api/documents/send-notifications` — Existing summary endpoint (pass `{ dispatchTelegram: true }` as `Owner`/`Admin`/`Manager` to dispatch firm-scoped Telegram alerts on demand)
