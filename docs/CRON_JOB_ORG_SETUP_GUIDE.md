# Cron Jobs & `cron-job.org` — Setup & Operations Guide

This guide explains the modular cron architecture in **BusinessPro Suite (Nuxt 4)** and provides step-by-step instructions for scheduling and monitoring jobs with **`cron-job.org`** on Vercel's free (Hobby) tier.

---

## 1. Architecture Overview

Vercel Hobby limits native `vercel.json` crons to once-per-day schedules with up to ~59 minutes of execution drift. To support exact-time delivery, sub-daily intervals, and monthly schedules on Vercel Hobby, this project uses a two-layer cron design:

- **Cron Scripts (`server/cron/`)**: Reusable, lock-protected job runners containing all business logic:
  - `server/cron/_shared.ts` — Shared request/method validation (`GET` or `POST`), `assertCronAuth` Bearer token check, Redis distributed locks (`withCronLock`), Redis deduplication markers, and Telegram firm-recipient resolution.
  - `server/cron/cron-pure.ts` — Pure, unit-tested helpers for query flag parsing, retainer target month/frequency resolution, and INR formatting.
  - `server/cron/check-expiries.ts` — Daily Telegram document expiry digest runner (delegating to `server/utils/telegram-expiry-checker.ts`).
  - `server/cron/cleanup-sessions.ts` — Automated housekeeping for expired MongoDB sessions, blacklisted JWT tokens, aged low/medium security logs, inactive sessions, and expired Postgres `telegram_link_tokens`.
  - `server/cron/accounting-watchdog.ts` — Read-only SL–GL reconciliation audit + pending site imprest claim digest sent via Telegram to connected `Owner`, `Admin`, and `Manager` users **only when issues or pending claims exist**.
  - `server/cron/work-tracker-retainers.ts` — Generates monthly/periodic recurring Work Tracker retainer entries in Firestore for active users with a linked `firebaseUid`.
  - `server/cron/keep-alive.ts` — Lightweight MongoDB + Upstash Redis warm-up and health probe (with optional Postgres and forex cache warm-up flags).
  - `server/cron/ping-databases.ts` — Daily parallel health & keep-alive probe across all 6 configured datastores (MongoDB, Primary PostgreSQL, Supabase PostgreSQL, Upstash Redis, Couchbase Capella, and Firebase Firestore), triggered once daily via `vercel.json`.
- **HTTP Trigger Endpoints (`server/api/cron/`)**: Thin Nitro handlers exempted from user cookie/JWT auth in `server/middleware/auth.global.ts` and protected by `Authorization: Bearer <CRON_SECRET>` (`server/utils/telegram-security.ts`).

### Safety & Idempotency Guarantees
1. **Constant-Time Auth**: Every `/api/cron/*` endpoint enforces `Authorization: Bearer <CRON_SECRET>` using `timingSafeEqual`. Requests without a valid header are rejected with `401 Unauthorized`.
2. **Distributed Locking**: Mutating/alerting cron jobs acquire an Upstash Redis lock (`withCronLock`) during live runs so concurrent or retried requests cannot overlap.
3. **Daily / Monthly Deduplication**:
   - `check-expiries` deduplicates per `(document_id, user_id, reminder_tier, target_expiry_date)` in Postgres (`telegram_notification_logs`).
   - `accounting-watchdog` sets a 26-hour per-firm daily Redis marker (`cron:accounting-watchdog:sent:<firmId>:<YYYY-MM-DD>`).
   - `work-tracker-retainers` checks existing Firestore `works` for `YYYY-MM-01` (matching `templateId` or `clientId + workType`) and records a 35-day per-user monthly Redis marker.

---

## 2. Cron Endpoints Reference

All endpoints accept both **`GET`** and **`POST`** requests and require the `Authorization: Bearer <CRON_SECRET>` header.

| Endpoint | Script | Supported Query Parameters |
| :--- | :--- | :--- |
| `/api/cron/check-expiries` | `server/cron/check-expiries.ts` | `dryRun=1` (preview only), `force=1` (ignore today's dedupe log) |
| `/api/cron/cleanup-sessions` | `server/cron/cleanup-sessions.ts` | `dryRun=1` (count only), `inactiveDays=30` (clamped `7..365`), `telegramTokens=0` (skip Postgres cleanup) |
| `/api/cron/accounting-watchdog` | `server/cron/accounting-watchdog.ts` | `dryRun=1`, `force=1`, `firmId=<objectId>`, `reconcileOnly=1`, `imprestOnly=1` |
| `/api/cron/work-tracker-retainers` | `server/cron/work-tracker-retainers.ts` | `dryRun=1`, `force=1`, `month=YYYY-MM`, `userId=<objectId>` |
| `/api/cron/keep-alive` | `server/cron/keep-alive.ts` | `pg=1` (also ping Postgres), `warmForex=1` (pre-warm USD forex cache) |
| `/api/cron/ping-databases` | `server/cron/ping-databases.ts` | `dryRun=1` (report config only), `timeoutMs=8000` (per-DB timeout `1000..25000` ms) |

---

## 3. Step 1 — Verify Vercel Environment Variables

1. Open **Vercel Dashboard → Your Project → Settings → Environment Variables**.
2. Confirm **`CRON_SECRET`** is configured for **Production** (with no leading/trailing spaces or quotes) and copy its exact value for `cron-job.org`.
3. Confirm supporting environment variables are present in Production:
   - `APP_TIMEZONE=Asia/Kolkata` (default if omitted)
   - `MONGODB_URI`
   - `POSTGRES_URL` (required for `check-expiries`, `accounting-watchdog` Telegram delivery, and optional `cleanup-sessions` / `keep-alive?pg=1`)
   - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (for distributed locks & deduplication)
   - `TELEGRAM_BOT_TOKEN` (for `check-expiries` and `accounting-watchdog`)
   - `FIREBASE_SERVICE_ACCOUNT_BASE64` (for `work-tracker-retainers`)
4. Deploy your latest commit so all `/api/cron/*` routes are live on Vercel.

---

## 4. Step 2 — Pre-Flight Verification (`dryRun=1`)

Before scheduling anything, verify each deployed endpoint manually using `dryRun=1` so no database writes or Telegram messages are triggered.

Replace `<YOUR_DOMAIN>` with your Vercel production domain (for example `https://your-app.vercel.app`) and `<CRON_SECRET>` with your Vercel secret.

### PowerShell (Windows)

```powershell
$domain = "https://<YOUR_DOMAIN>"
$headers = @{ Authorization = "Bearer <CRON_SECRET>" }

Invoke-RestMethod -Uri "$domain/api/cron/keep-alive" -Headers $headers
Invoke-RestMethod -Uri "$domain/api/cron/check-expiries?dryRun=1" -Headers $headers
Invoke-RestMethod -Uri "$domain/api/cron/cleanup-sessions?dryRun=1" -Headers $headers
Invoke-RestMethod -Uri "$domain/api/cron/accounting-watchdog?dryRun=1" -Headers $headers
Invoke-RestMethod -Uri "$domain/api/cron/work-tracker-retainers?dryRun=1" -Headers $headers
```

### curl (macOS / Linux / Git Bash)

```bash
curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/keep-alive"
curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/check-expiries?dryRun=1"
curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/cleanup-sessions?dryRun=1"
curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/accounting-watchdog?dryRun=1"
curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/work-tracker-retainers?dryRun=1"
```

### Auth Negative Check

Verify an unauthenticated request is rejected with `401`:

```bash
curl -i "https://<YOUR_DOMAIN>/api/cron/cleanup-sessions?dryRun=1"
```

Expected response: HTTP `401 Unauthorized cron request`.

---

## 5. Step 3 — Configure Jobs in `cron-job.org`

### 5.1 Account & Timezone Setup
1. Create an account or sign in at [https://cron-job.org](https://cron-job.org).
2. Open **Settings** (or configure timezone per job) and set the timezone to **`Asia/Kolkata` (IST, UTC+05:30)** so schedules match Indian business hours without manual UTC math.

### 5.2 Common Configuration for Every Job
When clicking **Create cronjob**, apply these settings to **every** job:
1. **Title**: Use a clear label from the table below.
2. **URL**: Paste the production endpoint URL **without** `?dryRun=1` and **never** put `CRON_SECRET` in the query string.
3. **Execution schedule**: Select **Custom** and enter the cron expression (or use the visual picker) in `Asia/Kolkata`.
4. **Advanced tab**:
   - **Request method**: `GET` (or `POST` — both work).
   - **Headers**: Click **Add** and set:
     - **Key**: `Authorization`
     - **Value**: `Bearer <YOUR_VERCEL_CRON_SECRET>`
   - **Request timeout**: `30` seconds (maximum on `cron-job.org` free tier).
5. **Notifications**: Enable **"When execution fails"** (email alerts) and leave **"Save responses"** enabled if you want to inspect JSON summaries in job history.
6. Click **Test run** right after saving to confirm HTTP `200` and `"ok": true`.

### 5.3 Recommended Schedule Table (`Asia/Kolkata`)

| Job Title | URL | Cron Expression | Human Schedule | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **BusinessPro — Document Expiry Alerts** | `https://<YOUR_DOMAIN>/api/cron/check-expiries` | `0 9 * * *` | Daily at 09:00 AM IST | Replaces Vercel Hobby drift with exact 09:00 AM delivery |
| **BusinessPro — Accounting Watchdog** | `https://<YOUR_DOMAIN>/api/cron/accounting-watchdog` | `30 9 * * 1-6` | Mon–Sat at 09:30 AM IST | Silent when healthy; notifies Owners/Admins/Managers on SL–GL drift or pending imprest claims |
| **BusinessPro — Session & Log Cleanup** | `https://<YOUR_DOMAIN>/api/cron/cleanup-sessions` | `0 2 * * *` | Daily at 02:00 AM IST | Off-peak cleanup of expired sessions, token blacklist, old logs, and Telegram tokens |
| **BusinessPro — Monthly Retainers** | `https://<YOUR_DOMAIN>/api/cron/work-tracker-retainers` | `10 0 1 * *` | 1st of every month at 00:10 AM IST | Creates active monthly/quarterly/yearly Firestore retainer works once per month |
| **BusinessPro — Keep-Alive (Optional)** | `https://<YOUR_DOMAIN>/api/cron/keep-alive` | `*/15 9-20 * * 1-6` | Every 15 min, 09:00–20:45 IST, Mon–Sat | Keeps MongoDB & Redis warm during office hours. Omit `?pg=1` unless you explicitly want Neon/Postgres kept awake |

> **Important (Neon / Serverless Postgres Quota):** `/api/cron/keep-alive` intentionally skips PostgreSQL by default (`pg=0`) so it does not consume Neon free-tier compute hours while idle. Only append `?pg=1` if cold-start Postgres latency during business hours is a problem and your compute quota allows it.

---

## 6. Step 4 — `vercel.json` Native Daily Cron

`vercel.json` no longer triggers `/api/cron/check-expiries` (which is scheduled in `cron-job.org` at exact `0 9 * * *` IST). Instead, `vercel.json` runs **`/api/cron/ping-databases`** once daily (`0 4 * * *` UTC = 09:30 AM IST) to keep all 6 configured databases (MongoDB, Primary PostgreSQL, Supabase PostgreSQL, Upstash Redis, Couchbase Capella, and Firebase Firestore) active and prevent free-tier auto-pauses.

- Vercel automatically attaches `Authorization: Bearer <CRON_SECRET>` when `CRON_SECRET` is configured in Production environment variables.
- You can test it anytime with:
  ```bash
  curl -i -H "Authorization: Bearer <CRON_SECRET>" "https://<YOUR_DOMAIN>/api/cron/ping-databases?dryRun=1"
  ```

---

## 7. Troubleshooting & Operations

- **`401 Unauthorized cron request`**:
  - Verify the header key in `cron-job.org` is `Authorization` and the value starts with `Bearer ` (with a single space) followed by the exact Production `CRON_SECRET`.
  - Confirm you redeployed on Vercel after setting or rotating `CRON_SECRET`.
- **`skipped: true` in response JSON**:
  - Another execution already holds the Upstash Redis lock (`cron:*`). Wait 1–2 minutes and retry if needed.
- **`cron-job.org` automatically disabled a job**:
  - `cron-job.org` pauses jobs after repeated consecutive failures (HTTP 5xx or >30s timeout).
  - Inspect **cron-job.org → Job History** and **Vercel Dashboard → Logs** to find the root cause, test with `dryRun=1` or `?firmId=...`, then re-enable the job.
- **Re-sending a daily alert manually**:
  - Append `?force=1` in a one-off `curl` call (never leave `?force=1` on the scheduled `cron-job.org` URL) to bypass the daily deduplication check.
- **Testing Cron Helpers Locally**:
  ```bash
  node --experimental-strip-types --test tests/cron/cron-utils.test.ts
  ```
