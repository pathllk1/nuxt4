# Complete Beginner's Guide (Expanded Edition): Multi-Tenant Telegram Notifications in Nuxt

This guide walks you step-by-step through adding **Telegram document expiry notifications** to a Nuxt application where multiple firms (e.g., 5 firms with 3–5 users each) manage their own records.

Every user will **only ever receive alerts for documents belonging to their own firm**.

> **About this edition:** Everything from the original guide is kept. This expanded edition adds architecture diagrams, a glossary, security fixes, a more robust reminder engine, a status/disconnect UI, a seed script, a webhook helper script, Vercel deployment notes, a much larger testing checklist, troubleshooting, FAQs, and reference appendices.

---

## What Changed From the Original Guide (Read This First)

| # | Change | Why it matters |
|---|---|---|
| 1 | `link.post.ts` now reads the user from your **login session**, not from the request body | In the original, anyone could send someone else's `userId`, connect their own Telegram, and receive that firm's alerts. |
| 2 | Webhook clears a Telegram chat from any **other** user before linking | `telegramChatId` is `@unique`. Linking the same Telegram account to a second user used to crash the webhook (HTTP 500) and make Telegram retry endlessly. |
| 3 | Link token is consumed **atomically** inside a transaction | Prevents a token being used twice if Telegram delivers the same update twice. |
| 4 | Reminder engine uses **catch-up logic** instead of exact-day matching | If your cron job fails or is late on the 7-day mark, the original would never send the 7-day reminder. The new one still sends it the next day. |
| 5 | `expiryDate` is stored as a **date-only** column (`@db.Date`) and "today" is calculated in **your timezone** | Avoids off-by-one-day bugs for India (IST, UTC+5:30). |
| 6 | Cron schedule examples are given in **IST and UTC** | The original `0 9 * * *` ran at 2:30 PM IST, not 9:00 AM. |
| 7 | Added **GET** cron route + `vercel.json` example | Vercel Cron calls your route with GET, and Nitro scheduled tasks do not work on serverless hosting. |
| 8 | Added **dry-run mode** for the cron endpoint | Lets you see what *would* be sent without messaging anyone. |
| 9 | Added `/status`, `/resume`, `/help` bot commands and block detection (`my_chat_member`) | Better user experience and cleaner data. |
| 10 | Added status polling, pause/resume and disconnect to the UI | The button now flips to "Connected" automatically after the user taps Start. |
| 11 | Added timing-safe secret comparison, empty-secret guard, message-length splitting and 429 retry handling | Production hardening. |
| 12 | Pinned **Prisma 6** and documented the Prisma 7 difference | Prisma 7 changed setup (driver adapters, `prisma.config.ts`, required client output path), so the original code would not work as-is on Prisma 7. |
| 13 | Added a **seed script**, **webhook script**, **GitHub Actions** workflow, Vercel checklist, security checklist, FAQ and appendices | Everything you need in one place. |

---

## Table of Contents

1. [How It Works (In Plain English)](#how-it-works-in-plain-english)
2. [Architecture Diagrams](#architecture-diagrams)
3. [Glossary](#glossary)
4. [Prerequisites](#prerequisites)
5. [Step 1: Create Your Telegram Bot](#step-1-create-your-telegram-bot)
6. [Step 2: Project Folder Structure](#step-2-project-folder-structure)
7. [Step 3: Set Up `.env` and `nuxt.config.ts`](#step-3-set-up-env-and-nuxtconfigts)
8. [Step 4: Set Up Your Database Schema](#step-4-set-up-your-database-schema)
9. [Step 5: Create the Helper Utilities](#step-5-create-the-helper-utilities)
10. [Step 6: Build the "Connect Telegram" Flow](#step-6-build-the-connect-telegram-flow)
11. [Step 7: Register Your Webhook with Telegram](#step-7-register-your-webhook-with-telegram)
12. [Step 8: Build the Firm-Isolated Daily Expiry Checker](#step-8-build-the-firm-isolated-daily-expiry-checker)
13. [Step 9: Automate the Daily Run](#step-9-automate-the-daily-run-choose-one-option)
14. [Step 10: Complete Testing Checklist](#step-10-complete-testing-checklist)
15. [Deploying to Production (Vercel Checklist)](#deploying-to-production-vercel-checklist)
16. [Security Checklist](#security-checklist)
17. [Common Beginner Troubleshooting](#common-beginner-troubleshooting)
18. [FAQ](#faq)
19. [Optional Enhancements](#optional-enhancements)
20. [Appendices](#appendices)

---

## How It Works (In Plain English)

You only need **ONE Telegram Bot** for your entire Nuxt app—even if you have 5 firms or 500 firms. Here is how the two parts work together:

1. **Connecting an Account (One-Time Setup per User):**
   - A logged-in user clicks **"Connect Telegram"** inside your Nuxt app.
   - Your Nuxt server creates a secret, temporary 10-minute code linked to that user and opens Telegram.
   - The user taps **Start** in Telegram.
   - Telegram notifies your Nuxt server, which saves the user's unique `telegramChatId` in your database.
2. **Sending Daily Expiry Alerts (Automated):**
   - Once a day (e.g., 9:00 AM), a scheduled job checks for documents expiring in 30 days, 7 days, 1 day, or today.
   - For each expiring document, your server looks up **only active users with the exact same `firmId`**.
   - Your bot sends each user a clean summary message and logs it in the database so the same alert is never sent twice.

### Why a bot cannot just message people by phone number

Telegram does **not** let a bot message a person first. The person must open a chat with your bot and press **Start**. That is why the "Connect Telegram" step exists. The one-time code in the link is how your server knows *which of your users* just pressed Start.

### How firm isolation is guaranteed

Isolation is not a feature you switch on. It is the result of three simple rules that this guide follows everywhere:

1. **Every document and every user stores a `firmId`.**
2. **Recipients are always found through the document's own firm** (`document → firm → users`). The code never searches "all users" and then filters.
3. **The link between a Telegram chat and a user is created only through a one-time token tied to a logged-in session.** Nobody can attach a Telegram account to someone else's user record.

---

## Architecture Diagrams

### Diagram A: Connecting a Telegram account (one time per user)

```text
 Browser (Nuxt page)          Nuxt server                    Telegram                 Database
        |                          |                            |                       |
        | 1. click "Connect"       |                            |                       |
        |------------------------->| POST /api/telegram/link    |                       |
        |                          | 2. read userId from session|                       |
        |                          | 3. create 10-min token ----------------------------->| TelegramLinkToken
        |<-------------------------| 4. return t.me deep link   |                       |
        |                          |                            |                       |
        | 5. open link ------------------------------------->  | user taps START       |
        |                          |<---------------------------| 6. POST /webhook      |
        |                          |    "/start <token>"        |    (with secret header)
        |                          | 7. verify secret header    |                       |
        |                          | 8. find token, check expiry<-------------------------| TelegramLinkToken
        |                          | 9. save chat_id ------------------------------------>| User.telegramChatId
        |                          | 10. delete token --------------------------------->  |
        |                          | 11. sendMessage "Connected!"-->                       |
        |                          |                            |--> message on user's phone
        | 12. poll /api/telegram/status every 3s                |                       |
        |<-------------------------| { connected: true }        |                       |
```

### Diagram B: Daily expiry alerts (automatic)

```text
 Scheduler (cron-job.org /     Nuxt server                         Database            Telegram
 GitHub Actions / Vercel)
        |                           |                                  |                   |
        | 1. POST/GET /api/cron/check-expiries                         |                   |
        |-------------------------->| 2. verify CRON_SECRET            |                   |
        |                           | 3. find documents expiring soon->| Document          |
        |                           |    (include document.firm.users, | Firm, User        |
        |                           |     only active + connected)     |                   |
        |                           | 4. skip alerts already logged -->| NotificationLog   |
        |                           | 5. group alerts per user         |                   |
        |                           | 6. send ONE digest per user ----------------------->| sendMessage
        |                           | 7. log successful alerts ------->| NotificationLog   |
        |                           | 8. if user blocked bot: disable->| User              |
        |<--------------------------| 9. return summary JSON           |                   |
```

### Diagram C: Data model (multi-tenant)

```text
 Firm 1 ──── * User ──── * NotificationLog * ──── 1 Document * ──── 1 Firm
                 |
                 └──── * TelegramLinkToken
```

Read it as: *a firm has many users and many documents; a user has many link tokens and many notification logs; each log points to exactly one user and one document.*

---

## Glossary

| Term | Meaning |
|---|---|
| **Bot token** | The password for your bot, issued by BotFather. Anyone with it can send messages as your bot. |
| **Chat ID (`chat_id`)** | A number that identifies one person's private chat with your bot. This is what you store and send messages to. |
| **Deep link** | A URL like `https://t.me/your_bot?start=abc123`. When opened, Telegram shows your bot and, after **Start**, sends `/start abc123` to it. |
| **Webhook** | A URL on your server that Telegram calls whenever someone messages your bot. |
| **Secret token (webhook)** | A password you give Telegram. It sends it back in a header on every webhook call so you can reject fakes. |
| **Tenant / Firm** | One company using your app. "Multi-tenant" means many firms share one app and database but never see each other's data. |
| **Tier** | A reminder milestone: `30d`, `7d`, `1d`, `0d`. |
| **Cron job** | A scheduled task that runs at a set time, such as every day at 9:00 AM. |
| **Nitro** | The server engine inside Nuxt. Files in `server/` run on Nitro. |
| **Runtime config** | Nuxt's safe way to read secrets on the server without exposing them to the browser. |
| **Idempotent** | Safe to run twice with the same result (for example, the daily check never double-sends). |

---

## Prerequisites

Before you start, make sure you have:
- A Nuxt 3 (or Nuxt 4) project created (`npx nuxi@latest init my-app`)
- Node.js installed (v18 or higher; **v20 or newer is recommended**, and the helper scripts below use the `--env-file` flag that needs Node 20.6+)
- A database (this guide uses **Prisma + PostgreSQL**, which works identically with Supabase, Neon, Railway, or local Postgres—and can easily be switched to MySQL or SQLite)
- A Telegram account on your phone or desktop
- A way to log users in (any auth library). The guide shows where to plug it in, in `server/utils/auth.ts`
- `curl` in your terminal (built into macOS and Linux, and available in Windows 10/11)
- A free **ngrok** account (only for local testing; see Step 7)

### Important: Prisma version

This guide's code uses **Prisma 6** syntax (`provider = "prisma-client-js"`, `new PrismaClient()`).

Prisma 7 introduced breaking changes: a required custom client `output` path, mandatory driver adapters, and URLs moving into `prisma.config.ts`. If you choose Prisma 7, follow Prisma's official upgrade guide and adjust `schema.prisma`, `server/utils/prisma.ts` and your imports. To follow this guide exactly, install the pinned versions in Step 4.

### Hosting note (Vercel Hobby)

Vercel's Hobby plan is restricted to personal, non-commercial use. If this is a commercial ERP used by paying firms, plan to use the Pro plan or another host.

---

## Step 1: Create Your Telegram Bot

Telegram provides an official bot called **BotFather** to create new bots.

1. Open Telegram and search for **`@BotFather`** (look for the blue verified checkmark).
2. Click **Start** and send the message:
   ```text
   /newbot
   ```
3. BotFather will ask for a **Display Name** (users see this in their chat list). Example:
   ```text
   DocGuard Expiry Alerts
   ```
4. BotFather will ask for a **Username** (must be unique and end with `bot`). Example:
   ```text
   docguard_alerts_bot
   ```
5. BotFather will reply with your **HTTP API Token**. It looks like this:
   ```text
   7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
   ```

> **Important:** Treat this token like a password. Never paste it directly in frontend code or commit it to GitHub.

### 1.1 Polish the bot (recommended, two minutes)

Send these to **@BotFather** to make the bot look professional and to show a command menu to users:

| Command to BotFather | What to send when asked |
|---|---|
| `/setdescription` | `Get automatic document expiry alerts for your firm.` (shown on the empty chat screen before Start) |
| `/setabouttext` | `Document expiry alerts from DocGuard.` (shown on the bot's profile) |
| `/setuserpic` | Upload a square logo image |
| `/setcommands` | Paste the block below |

Commands block for `/setcommands`:

```text
start - Connect your account
status - Check your connection
stop - Pause notifications
resume - Resume notifications
help - Show help
```

### 1.2 Use two bots: one for development, one for production

Create a second bot (for example `docguard_dev_bot`) for local testing. A bot can have **only one webhook at a time**, so if you test locally with your production bot you will break production alerts. Use the dev bot token in your local `.env` and the production bot token in your hosting provider's environment variables.

### 1.3 If your token leaks

Open **@BotFather → `/mybots` → choose your bot → API Token → Revoke current token**. Then update `TELEGRAM_BOT_TOKEN` everywhere and run the webhook setup again (Step 7), because the old token's webhook stops working.

---

## Step 2: Project Folder Structure

By the end of this guide, your Nuxt project will include these files:

```text
my-nuxt-app/
├── .env                                    # Secret keys (NEVER commit to Git)
├── .gitignore                              # Ensures .env is ignored
├── nuxt.config.ts                          # Loads .env into Nuxt runtimeConfig
├── package.json                            # Build scripts (prisma generate)
├── vercel.json                             # (Vercel only) cron schedule
├── .github/
│   └── workflows/
│       └── daily-expiry-check.yml          # (Optional) GitHub Actions scheduler
├── prisma/
│   ├── schema.prisma                       # Database tables
│   └── seed.ts                             # Test firms, users and documents
├── scripts/
│   └── set-webhook.mjs                     # One command to register the webhook
├── pages/
│   └── settings/
│       └── notifications.vue               # Settings page that hosts the button
├── components/
│   └── ConnectTelegramButton.vue           # UI to connect, pause, resume, disconnect
└── server/
    ├── utils/
    │   ├── prisma.ts                       # Database connection helper
    │   ├── auth.ts                         # Gets the logged-in user's id (YOU edit this)
    │   ├── security.ts                     # Safe secret comparison + cron auth check
    │   ├── telegram.ts                     # Helper to send Telegram messages
    │   └── expiry-checker.ts               # The reminder engine (shared by routes + task)
    ├── api/
    │   ├── telegram/
    │   │   ├── link.post.ts                # Generates one-time Telegram link
    │   │   ├── status.get.ts               # Tells the UI if Telegram is connected
    │   │   ├── preferences.post.ts         # Pause / resume notifications
    │   │   ├── unlink.post.ts              # Disconnect Telegram
    │   │   └── webhook.post.ts             # Receives /start messages from Telegram
    │   └── cron/
    │       ├── check-expiries.post.ts      # Daily expiry check (POST: cron-job.org, GitHub)
    │       └── check-expiries.get.ts       # Daily expiry check (GET: Vercel Cron)
    └── tasks/
        └── check-expiries.ts               # Optional built-in Nitro scheduled task
```

> **How Nuxt finds these files:** Anything under `server/api/` becomes a URL automatically. `check-expiries.post.ts` means "answers POST requests at `/api/cron/check-expiries`". Anything exported from `server/utils/` is auto-imported into every server file, so you can call `prisma`, `sendTelegramMessage`, `runExpiryCheck` and the others without writing `import` lines.

---

## Step 3: Set Up `.env` and `nuxt.config.ts`

### 3.1 Generate Two Random Secret Keys

Open your terminal and run this command twice to generate two strong random passwords (one for Telegram webhooks, one for your daily cron job):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Each run prints a 64-character string of letters and digits. That format is accepted by Telegram's `secret_token` rule (1–256 characters; only `A-Z`, `a-z`, `0-9`, `_` and `-`).

### 3.2 Create Your `.env` File

Create a file named `.env` in the root folder of your Nuxt project and paste the following, replacing the placeholder values with your own:

```env
# 1. Your Database Connection URL (Example: PostgreSQL)
DATABASE_URL="postgresql://postgres:password@localhost:5432/mydb?schema=public"

# 2. The Bot Token you received from @BotFather (Keep secret!)
TELEGRAM_BOT_TOKEN="7123456789:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"

# 3. Your Bot's Username WITHOUT the "@" symbol
TELEGRAM_BOT_USERNAME="docguard_alerts_bot"

# 4. Random secret key #1 (verifies incoming webhook requests really come from Telegram)
TELEGRAM_WEBHOOK_SECRET="paste_first_random_hex_string_here"

# 5. Random secret key #2 (protects your cron URL so strangers cannot trigger alerts)
CRON_SECRET="paste_second_random_hex_string_here"

# 6. Your public app URL (use your ngrok URL locally, or your real domain in production)
NUXT_PUBLIC_APP_URL="https://your-domain.com"

# 7. Timezone used to decide what "today" means for expiry dates
APP_TIMEZONE="Asia/Kolkata"

# 8. DEVELOPMENT ONLY: lets you test without a login system.
#    Paste a User id from `npx prisma studio`. It is IGNORED in production builds.
DEV_USER_ID=""
```

> **Using a pooled database (Supabase, Neon, Vercel Postgres)?** Use the **pooled** connection string for `DATABASE_URL` on serverless hosting, and keep a second **direct** URL for running migrations from your laptop. See the note in Step 4.

### 3.3 Check `.gitignore`

Open `.gitignore` in your project root and make sure `.env` is listed so your tokens are never uploaded to GitHub:

```gitignore
.env
.env.*
```

If you already committed `.env` by mistake, deleting it is not enough because it stays in Git history. Treat the secrets as leaked: revoke the bot token (Step 1.3), generate new secrets, and update everything.

### 3.4 Expose Variables in `nuxt.config.ts`

Nuxt uses `runtimeConfig` to safely keep secrets on the server side only. Open `nuxt.config.ts` and update it:

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  compatibilityDate: '2025-01-01',

  runtimeConfig: {
    // Keys here are ONLY accessible inside the /server folder (SAFE for secrets)
    telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
    telegramBotUsername: process.env.TELEGRAM_BOT_USERNAME || '',
    telegramWebhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET || '',
    cronSecret: process.env.CRON_SECRET || '',
    appTimezone: process.env.APP_TIMEZONE || 'Asia/Kolkata',
    devUserId: process.env.DEV_USER_ID || '',

    // Keys inside "public" are visible to the browser (NEVER put tokens here)
    public: {
      appUrl: process.env.NUXT_PUBLIC_APP_URL || 'http://localhost:3000',
    },
  },
})
```

**Why `|| ''`?** Nuxt only lets environment variables override keys that exist in `runtimeConfig`. Giving every key a default (even an empty string) guarantees the key exists.

**How values are read:**

- `process.env.X` inside `nuxt.config.ts` is read **when you build**. On Vercel, make sure the variables are defined in the project settings *before* the build runs.
- Alternatively, you can set runtime-only overrides with Nuxt's `NUXT_` naming, for example `NUXT_TELEGRAM_BOT_TOKEN` maps to `runtimeConfig.telegramBotToken`, and `NUXT_PUBLIC_APP_URL` maps to `runtimeConfig.public.appUrl`.
- After editing `.env`, **restart `npm run dev`**. The server does not pick up changes while running.

---
## Step 4: Set Up Your Database Schema

Install Prisma in your Nuxt project if you haven't already. These commands pin **version 6**, which matches the code in this guide:

```bash
npm install @prisma/client@6
npm install -D prisma@6 tsx
npx prisma init
```

(`tsx` lets you run the TypeScript seed script later.)

Open `prisma/schema.prisma` and define the 5 tables needed for multi-tenant isolation:

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql" // You can change to "mysql" or "sqlite" if needed
  url      = env("DATABASE_URL")
  // Using a pooled database on serverless (Supabase / Neon)?
  // Add a second, DIRECT connection string for migrations:
  // directUrl = env("DIRECT_URL")
}

// 1. Each company / firm
model Firm {
  id        String     @id @default(cuid())
  name      String
  createdAt DateTime   @default(now())

  users     User[]
  documents Document[]
}

// 2. Users belonging to a specific firm
model User {
  id                           String   @id @default(cuid())
  email                        String   @unique
  name                         String
  isActive                     Boolean  @default(true)

  // Multi-tenant link: ties this user strictly to one firm
  firmId                       String
  firm                         Firm     @relation(fields: [firmId], references: [id], onDelete: Cascade)

  // Telegram fields
  telegramChatId               String?  @unique // Filled automatically when user connects
  telegramNotificationsEnabled Boolean  @default(true)
  telegramLinkedAt             DateTime? // When the user last connected (used by the UI)

  linkTokens                   TelegramLinkToken[]
  notificationLogs             NotificationLog[]

  @@index([firmId])
}

// 3. Expiring documents belonging to a specific firm
model Document {
  id         String   @id @default(cuid())
  title      String
  expiryDate DateTime @db.Date // Date only (e.g., 2026-12-31). No time, so no timezone surprises.
  createdAt  DateTime @default(now())

  // Multi-tenant link: ties this document strictly to one firm
  firmId     String
  firm       Firm     @relation(fields: [firmId], references: [id], onDelete: Cascade)

  notificationLogs NotificationLog[]

  @@index([firmId, expiryDate])
  @@index([expiryDate])
}

// 4. Temporary 10-minute tokens used to securely link Telegram accounts
model TelegramLinkToken {
  id        String   @id @default(cuid())
  token     String   @unique
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  expiresAt DateTime
  createdAt DateTime @default(now())

  @@index([expiresAt])
}

// 5. Tracks sent alerts so users never receive duplicate notifications
model NotificationLog {
  id           String   @id @default(cuid())
  documentId   String
  userId       String
  reminderTier String   // Example: "30d", "7d", "1d", "0d"
  sentAt       DateTime @default(now())

  document     Document @relation(fields: [documentId], references: [id], onDelete: Cascade)
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)

  // Prevents the exact same reminder from ever being logged twice
  @@unique([documentId, userId, reminderTier])
}
```

### What the schema changes mean (compared with the original)

- `expiryDate @db.Date` stores only the calendar date. A document that expires on 31 December stays 31 December no matter which timezone your server runs in. If you keep a full `DateTime`, an IST midnight is stored as the *previous day* in UTC and reminders fire a day early.
- `telegramLinkedAt` lets the UI detect "the user just connected" even when they were already connected before (a reconnect).
- The extra `@@index` lines make the daily scan fast as the table grows.

If you already have a `Document` table with a normal `DateTime` column, change it to `@db.Date` in a new migration. Prisma will warn that data may be altered; back up first.

Apply the schema to your database:

```bash
npx prisma migrate dev --name add_telegram_notifications
```

Useful Prisma commands you will use throughout this guide:

| Command | What it does |
|---|---|
| `npx prisma studio` | Opens a web UI to view and edit table rows |
| `npx prisma generate` | Rebuilds the typed client after schema changes |
| `npx prisma migrate dev --name something` | Creates and applies a migration (development) |
| `npx prisma migrate deploy` | Applies existing migrations (production) |

### Build scripts for deployment

Prisma's client must be generated during install/build, otherwise your deployed app fails with "Cannot find module '.prisma/client'". Update `package.json`:

```json
{
  "scripts": {
    "dev": "nuxt dev",
    "build": "prisma generate && nuxt build",
    "postinstall": "nuxt prepare && prisma generate",
    "generate": "nuxt generate",
    "preview": "nuxt preview"
  }
}
```

### Prisma helper

Now create a reusable Prisma helper at `server/utils/prisma.ts`:

```ts
// server/utils/prisma.ts
import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

export const prisma = globalForPrisma.prisma ?? new PrismaClient()

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma
}
```

Why the `globalThis` trick? In development Nuxt reloads server code constantly. Without it, every reload opens a new database connection until your database refuses more.

### Serverless database connections (Vercel, Netlify)

Every serverless function can open its own connection. Use your database provider's **pooled** connection string (Supabase "pooler", Neon "pooled connection") for `DATABASE_URL`. If your provider also supplies a direct (non-pooled) URL, uncomment `directUrl` in the schema and set `DIRECT_URL` so `prisma migrate` talks to the database directly.

### Seed script for testing

Create `prisma/seed.ts`. It wipes the tables and creates two firms, three users and four documents so that you can test isolation immediately.

> **Warning:** this script **deletes all rows**. Run it only on a development database.

```ts
// prisma/seed.ts
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

// "Today" in your configured timezone, as a date-only value (UTC midnight)
function todayInTimezone(): Date {
  const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata'
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date()) // "YYYY-MM-DD"
  return new Date(`${ymd}T00:00:00.000Z`)
}

function daysFromToday(days: number): Date {
  const d = todayInTimezone()
  d.setUTCDate(d.getUTCDate() + days)
  return d
}

async function main() {
  await prisma.notificationLog.deleteMany()
  await prisma.telegramLinkToken.deleteMany()
  await prisma.document.deleteMany()
  await prisma.user.deleteMany()
  await prisma.firm.deleteMany()

  const acme = await prisma.firm.create({ data: { name: 'Acme Corp' } })
  const beta = await prisma.firm.create({ data: { name: 'Beta LLC' } })

  await prisma.user.createMany({
    data: [
      { email: 'asha@acme.test', name: 'Asha', firmId: acme.id },
      { email: 'ravi@acme.test', name: 'Ravi', firmId: acme.id },
      { email: 'bina@beta.test', name: 'Bina', firmId: beta.id },
    ],
  })

  await prisma.document.createMany({
    data: [
      { title: 'Fire License', expiryDate: daysFromToday(7), firmId: acme.id },
      { title: 'Trade License', expiryDate: daysFromToday(3), firmId: acme.id },
      { title: 'Tax Permit', expiryDate: daysFromToday(7), firmId: beta.id },
      { title: 'Old Contract', expiryDate: daysFromToday(90), firmId: beta.id },
    ],
  })

  console.log('Seeded: 2 firms, 3 users, 4 documents')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
```

Run it:

```bash
npx tsx --env-file=.env prisma/seed.ts
```

Then open `npx prisma studio`, copy **Asha's** `id`, and paste it into `DEV_USER_ID` in `.env` (restart `npm run dev`).

---

## Step 5: Create the Helper Utilities

Three small helper files keep the route files short and safe.

### 5.1 Security helper (`server/utils/security.ts`)

This file does two things: compares secrets in constant time (so attackers cannot guess them character by character from response timing), and protects the cron endpoints.

```ts
// server/utils/security.ts
import { timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

/**
 * Compares two strings without leaking, through timing, how many characters matched.
 * Returns false if either value is empty.
 */
export function safeEqual(a?: string | null, b?: string | null): boolean {
  if (!a || !b) return false
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Throws 401 unless the request carries "Authorization: Bearer <CRON_SECRET>".
 * Vercel Cron sends this header automatically when a CRON_SECRET env var exists.
 */
export function assertCronAuth(event: H3Event) {
  const config = useRuntimeConfig()
  const authHeader = getHeader(event, 'authorization') || ''

  // If CRON_SECRET is empty, "Bearer " would equal "Bearer " and let everyone in.
  // So an empty secret must always be rejected.
  if (!config.cronSecret || !safeEqual(authHeader, `Bearer ${config.cronSecret}`)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized cron request' })
  }
}
```

### 5.2 Telegram messaging helper (`server/utils/telegram.ts`)

Create `server/utils/telegram.ts`. Any server API route in Nuxt can call these helper functions automatically.

We use `parse_mode: 'HTML'` because it is much easier and less error-prone than Telegram's Markdown format.

This version adds three protections the original did not have:

1. **Message splitting**, because Telegram rejects messages over 4096 characters.
2. **Automatic retry on HTTP 429** ("too many requests"), waiting for the time Telegram asks for.
3. **Request timeout**, so a slow Telegram response cannot hang your cron job forever.

```ts
// server/utils/telegram.ts

type TelegramResult = { ok: boolean; blocked?: boolean; error?: string }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Safely escapes special HTML characters in document titles or firm names
 * so Telegram never rejects a message containing "<", ">", or "&".
 */
export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Telegram allows at most 4096 characters per message.
 * This splits long text at line breaks into chunks under a safe limit.
 * (Each line is expected to be self-contained, with its own balanced HTML tags.)
 */
export function splitTelegramMessage(text: string, limit = 4000): string[] {
  if (text.length <= limit) return [text]

  const chunks: string[] = []
  let current = ''

  for (const line of text.split('\n')) {
    const candidate = current ? `${current}\n${line}` : line
    if (candidate.length > limit) {
      if (current) chunks.push(current)
      current = line.slice(0, limit)
    } else {
      current = candidate
    }
  }
  if (current) chunks.push(current)
  return chunks
}

/** Sends ONE chunk (<= 4096 chars). Handles block detection and rate limiting. */
async function sendChunk(
  botToken: string,
  chatId: string,
  htmlMessage: string,
  attempt = 0
): Promise<TelegramResult> {
  try {
    await $fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      timeout: 10_000,
      body: {
        chat_id: chatId,
        text: htmlMessage,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      },
    })

    return { ok: true }
  } catch (err: any) {
    const statusCode = err?.statusCode || err?.response?.status
    const description = String(err?.data?.description || '')

    // HTTP 403 means the user blocked your bot or deleted their Telegram account.
    // HTTP 400 "chat not found" means the same thing for a chat that no longer exists.
    if (statusCode === 403 || (statusCode === 400 && /chat not found/i.test(description))) {
      console.warn(`[Telegram] Chat ${chatId} is unreachable (blocked or deleted).`)
      return { ok: false, blocked: true, error: 'Bot blocked by user' }
    }

    // HTTP 429 means "slow down". Telegram tells us how many seconds to wait.
    if (statusCode === 429 && attempt < 2) {
      const retryAfter = Number(err?.data?.parameters?.retry_after ?? 1)
      await sleep((retryAfter + 1) * 1000)
      return sendChunk(botToken, chatId, htmlMessage, attempt + 1)
    }

    console.error(`[Telegram] Failed to send message to ${chatId}:`, err?.data || err)
    return { ok: false, error: err?.message || 'Unknown error' }
  }
}

/**
 * Sends a message to a specific Telegram chat ID.
 * Returns { ok: true } on success, or { ok: false, blocked: true } if the user blocked the bot.
 */
export async function sendTelegramMessage(
  chatId: string,
  htmlMessage: string
): Promise<TelegramResult> {
  const config = useRuntimeConfig()
  const botToken = config.telegramBotToken

  if (!botToken) {
    console.error('[Telegram] Missing TELEGRAM_BOT_TOKEN in .env')
    return { ok: false, error: 'Missing bot token' }
  }

  for (const chunk of splitTelegramMessage(htmlMessage)) {
    const result = await sendChunk(botToken, chatId, chunk)
    if (!result.ok) return result // stop at the first failure
  }

  return { ok: true }
}
```

### 5.3 Authentication helper (`server/utils/auth.ts`)

Every endpoint that acts on a user needs to know **who is logged in**, and that answer must come from your login system, never from data the browser sends in the request body.

This one small file is the *only* place you need to connect to your authentication library. Pick the option that matches your project:

```ts
// server/utils/auth.ts
import type { H3Event } from 'h3'

/**
 * Returns the id of the currently logged-in user (the id used in your `User` table).
 * Throws 401 if nobody is logged in.
 */
export async function requireCurrentUserId(event: H3Event): Promise<string> {
  // ---------------------------------------------------------------
  // DEVELOPMENT SHORTCUT (ignored in production builds)
  // Set DEV_USER_ID in .env to test without a login system.
  // ---------------------------------------------------------------
  if (import.meta.dev) {
    const config = useRuntimeConfig()
    if (config.devUserId) return config.devUserId
  }

  // ---------------------------------------------------------------
  // OPTION 1: nuxt-auth-utils (uncomment)
  // const session = await requireUserSession(event)
  // return String(session.user.id)
  // ---------------------------------------------------------------

  // ---------------------------------------------------------------
  // OPTION 2: Supabase auth with @nuxtjs/supabase (uncomment)
  // const authUser = await serverSupabaseUser(event)
  // if (!authUser) throw createError({ statusCode: 401, statusMessage: 'Not logged in' })
  // const dbUser = await prisma.user.findUnique({ where: { email: authUser.email! } })
  // if (!dbUser) throw createError({ statusCode: 403, statusMessage: 'No matching user' })
  // return dbUser.id
  // ---------------------------------------------------------------

  // ---------------------------------------------------------------
  // OPTION 3: your own cookie / JWT
  // Read the cookie with getCookie(event, 'session'), verify it, and return the user id.
  // ---------------------------------------------------------------

  throw createError({
    statusCode: 401,
    statusMessage: 'Not logged in (connect your auth library in server/utils/auth.ts)',
  })
}
```

> **Why this matters:** if an endpoint trusted a `userId` from the request body, any logged-in user (or a stranger with `curl`) could connect *their* Telegram to *someone else's* account. They would then silently receive that person's firm alerts. Reading the id from the server-side session closes that hole.

---
## Step 6: Build the "Connect Telegram" Flow

Telegram bots are not allowed to message a user first. The user must click a deep link from your Nuxt dashboard to start the chat.

This step has five server routes and one UI component:

| File | Purpose |
|---|---|
| `link.post.ts` | Creates the one-time link for the **logged-in** user |
| `webhook.post.ts` | Receives everything users type or tap in Telegram |
| `status.get.ts` | Lets the UI show "Connected / Not connected" |
| `preferences.post.ts` | Pause or resume notifications from the web app |
| `unlink.post.ts` | Disconnect Telegram from the web app |

### 6.1 Endpoint to Generate the Link (`server/api/telegram/link.post.ts`)

Create `server/api/telegram/link.post.ts`:

```ts
// server/api/telegram/link.post.ts
import crypto from 'node:crypto'

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()

  // SECURITY: the user id comes from the logged-in session (server/utils/auth.ts),
  // NEVER from the request body. Otherwise anyone could connect Telegram to
  // someone else's account and receive that firm's alerts.
  const loggedInUserId = await requireCurrentUserId(event)

  if (!config.telegramBotUsername) {
    throw createError({
      statusCode: 500,
      statusMessage: 'TELEGRAM_BOT_USERNAME is not configured on the server.',
    })
  }

  // Verify the user exists and is active
  const user = await prisma.user.findUnique({
    where: { id: loggedInUserId },
    select: { id: true, isActive: true },
  })

  if (!user || !user.isActive) {
    throw createError({ statusCode: 403, statusMessage: 'User account is inactive.' })
  }

  // Delete any old unused tokens for this user
  await prisma.telegramLinkToken.deleteMany({
    where: { userId: user.id },
  })

  // Create a secure random token valid for 10 minutes
  // Note: Telegram deep-link start payloads must be 1–64 chars (A-Z, a-z, 0-9, _, -)
  const token = crypto.randomBytes(24).toString('hex') // 48 safe hex characters
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

  await prisma.telegramLinkToken.create({
    data: {
      token,
      userId: user.id,
      expiresAt,
    },
  })

  // Return the official Telegram deep link
  const deepLink = `https://t.me/${config.telegramBotUsername}?start=${token}`

  return {
    url: deepLink,
    expiresInMinutes: 10,
  }
})
```

**Why the token is 48 random hex characters:** it must be impossible to guess (so nobody can link themselves to your user), and Telegram only allows up to 64 characters from `A-Z a-z 0-9 _ -` in a start parameter.

### 6.2 Webhook Endpoint to Receive Telegram Messages (`server/api/telegram/webhook.post.ts`)

When the user clicks **Start** in Telegram, Telegram automatically sends a POST request to this endpoint with `/start <token>`.

This endpoint handles:

- `/start <token>` → links the account (the main flow)
- `/start` (no token) → explains how to connect, or confirms they are already connected
- `/status` → shows the connection and firm
- `/stop` and `/resume` → pause and resume alerts
- `/help` → lists commands
- `my_chat_member` updates → Telegram tells you when a user **blocks** your bot, so alerts are switched off automatically

Create `server/api/telegram/webhook.post.ts`:

```ts
// server/api/telegram/webhook.post.ts

// Matches "/start", "/start TOKEN" and "/start@YourBot TOKEN"
const START_PATTERN = /^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{1,64}))?\s*$/i

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()

  // 1. Security Check: Verify the secret header matches your .env
  //    (rejects fake requests from anyone who is not Telegram)
  const secretHeader = getHeader(event, 'x-telegram-bot-api-secret-token')
  if (!safeEqual(secretHeader, config.telegramWebhookSecret)) {
    throw createError({ statusCode: 401, statusMessage: 'Unauthorized webhook' })
  }

  const update = await readBody(event)

  // 2. Always answer 200 OK, even if our own logic fails.
  //    If we answered 500, Telegram would retry the same update again and again.
  //    Errors are logged so you can fix them.
  try {
    await handleUpdate(update)
  } catch (err) {
    console.error('[Telegram webhook] Error while handling update:', err)
  }

  return { ok: true }
})

async function handleUpdate(update: any) {
  // A) The user blocked (or left) the bot: switch alerts off automatically
  const memberUpdate = update?.my_chat_member
  if (memberUpdate?.chat?.type === 'private') {
    const newStatus = memberUpdate.new_chat_member?.status
    if (newStatus === 'kicked' || newStatus === 'left') {
      await prisma.user.updateMany({
        where: { telegramChatId: String(memberUpdate.chat.id) },
        data: { telegramNotificationsEnabled: false },
      })
    }
    return
  }

  // B) A normal text message sent to the bot (private chats only)
  const message = update?.message

  // Ignore anything that isn't a private text message.
  // (We still return 200 above, otherwise Telegram keeps retrying the webhook!)
  if (!message?.text || !message.chat?.id || message.chat.type !== 'private') return

  const chatId = String(message.chat.id)
  const text = String(message.text).trim()

  // C) "/start" or "/start <token>"
  const startMatch = text.match(START_PATTERN)
  if (startMatch) {
    const token = startMatch[1]
    if (token) return linkAccount(chatId, token)
    return replyToPlainStart(chatId)
  }

  // D) Other commands
  const command = text.split(/\s+/)[0].toLowerCase().replace(/@\w+$/, '')

  switch (command) {
    case '/status':
      return replyStatus(chatId)
    case '/stop':
      return setNotifications(chatId, false)
    case '/resume':
      return setNotifications(chatId, true)
    case '/help':
      return replyHelp(chatId)
    default:
      return sendTelegramMessage(
        chatId,
        '👋 Please connect your account using the <b>Connect Telegram</b> button inside your web dashboard.\n\nType /help to see commands.'
      )
  }
}

/** Handles "/start <token>": validates the token and links this chat to the user. */
async function linkAccount(chatId: string, token: string) {
  const linkRecord = await prisma.telegramLinkToken.findUnique({
    where: { token },
    include: {
      user: {
        include: { firm: true },
      },
    },
  })

  // Invalid or expired token (or the user was deactivated meanwhile)
  if (!linkRecord || linkRecord.expiresAt < new Date() || !linkRecord.user.isActive) {
    await sendTelegramMessage(
      chatId,
      '❌ <b>Link expired or invalid.</b>\nPlease go back to your dashboard and click "Connect Telegram" again.'
    )
    return
  }

  try {
    // Do everything in ONE transaction so it either fully succeeds or fully rolls back
    await prisma.$transaction(async (tx) => {
      // 1) Consume the one-time token. If a duplicate webhook delivery already used it,
      //    deleteMany removes 0 rows and we stop.
      const consumed = await tx.telegramLinkToken.deleteMany({
        where: { id: linkRecord.id },
      })
      if (consumed.count === 0) throw new Error('TOKEN_ALREADY_USED')

      // 2) telegramChatId is UNIQUE. If this Telegram account was linked to a
      //    DIFFERENT user before, release it first (otherwise the update below would crash).
      await tx.user.updateMany({
        where: { telegramChatId: chatId, id: { not: linkRecord.userId } },
        data: {
          telegramChatId: null,
          telegramNotificationsEnabled: false,
          telegramLinkedAt: null,
        },
      })

      // 3) Save the Telegram Chat ID onto the user's database record
      await tx.user.update({
        where: { id: linkRecord.userId },
        data: {
          telegramChatId: chatId,
          telegramNotificationsEnabled: true,
          telegramLinkedAt: new Date(),
        },
      })
    })
  } catch (err: any) {
    if (err?.message === 'TOKEN_ALREADY_USED') {
      await sendTelegramMessage(
        chatId,
        '⚠️ This link was already used. If you are not connected yet, generate a new link from your dashboard.'
      )
      return
    }
    throw err
  }

  const userName = escapeTelegramHtml(linkRecord.user.name)
  const firmName = escapeTelegramHtml(linkRecord.user.firm.name)

  await sendTelegramMessage(
    chatId,
    `✅ <b>Connected successfully!</b>\n\nHi ${userName}, you will now receive document expiry alerts exclusively for <b>${firmName}</b>.\n\nType /help to see commands.`
  )
}

/** "/start" with no token. */
async function replyToPlainStart(chatId: string) {
  const user = await prisma.user.findUnique({
    where: { telegramChatId: chatId },
    select: { name: true },
  })

  if (user) {
    return sendTelegramMessage(
      chatId,
      `✅ You are already connected, ${escapeTelegramHtml(user.name)}.\nType /status to see details.`
    )
  }

  return sendTelegramMessage(
    chatId,
    '👋 Welcome! To receive alerts, open your web dashboard and click <b>Connect Telegram</b>. That link connects this chat to your account.'
  )
}

/** "/status" */
async function replyStatus(chatId: string) {
  const user = await prisma.user.findUnique({
    where: { telegramChatId: chatId },
    include: { firm: { select: { name: true } } },
  })

  if (!user) {
    return sendTelegramMessage(
      chatId,
      'You are not connected yet. Use the <b>Connect Telegram</b> button in your web dashboard.'
    )
  }

  const state = user.telegramNotificationsEnabled ? '🔔 Alerts are ON' : '🔕 Alerts are PAUSED'
  return sendTelegramMessage(
    chatId,
    `<b>${escapeTelegramHtml(user.name)}</b> — ${escapeTelegramHtml(user.firm.name)}\n${state}`
  )
}

/** "/stop" and "/resume" */
async function setNotifications(chatId: string, enabled: boolean) {
  const result = await prisma.user.updateMany({
    where: { telegramChatId: chatId },
    data: { telegramNotificationsEnabled: enabled },
  })

  if (result.count === 0) {
    return sendTelegramMessage(
      chatId,
      'You are not connected yet. Use the <b>Connect Telegram</b> button in your web dashboard.'
    )
  }

  return sendTelegramMessage(
    chatId,
    enabled
      ? '🔔 Notifications resumed.'
      : '🔕 Notifications paused. Type /resume to turn them back on, or manage them from your dashboard.'
  )
}

/** "/help" */
async function replyHelp(chatId: string) {
  return sendTelegramMessage(
    chatId,
    [
      '<b>Commands</b>',
      '/status — show your connection',
      '/stop — pause notifications',
      '/resume — resume notifications',
      '/help — show this message',
    ].join('\n')
  )
}
```

**Things worth understanding in this file:**

- **Secret header check.** Anyone can send a POST to a public URL. Only Telegram knows `TELEGRAM_WEBHOOK_SECRET`, so a missing or wrong header is rejected with 401.
- **Return 200 even on errors.** A 500 makes Telegram re-send the same update repeatedly. We log the error instead.
- **Transaction.** The three database changes succeed or fail together, so you never end up with a deleted token but no saved chat.
- **Releasing the chat from another user.** Without step 2 in the transaction, connecting the same Telegram account to a second user would hit the `@unique` rule and fail.
- **Private chats only.** The bot ignores group messages, so nobody can link a group by accident.

### 6.3 Status, Pause/Resume and Disconnect Endpoints

These three small routes power the UI. None of them ever returns the raw `telegramChatId` to the browser.

**`server/api/telegram/status.get.ts`**

```ts
// server/api/telegram/status.get.ts
export default defineEventHandler(async (event) => {
  const userId = await requireCurrentUserId(event)

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      telegramChatId: true,
      telegramNotificationsEnabled: true,
      telegramLinkedAt: true,
      firm: { select: { name: true } },
    },
  })

  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  return {
    connected: !!user.telegramChatId,
    notificationsEnabled: user.telegramNotificationsEnabled,
    linkedAt: user.telegramLinkedAt, // changes every time the user (re)connects
    firmName: user.firm.name,
  }
})
```

**`server/api/telegram/preferences.post.ts`**

```ts
// server/api/telegram/preferences.post.ts
export default defineEventHandler(async (event) => {
  const userId = await requireCurrentUserId(event)
  const body = await readBody(event).catch(() => ({}))

  if (typeof body?.enabled !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: '"enabled" must be true or false' })
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true },
  })

  if (!user?.telegramChatId) {
    throw createError({ statusCode: 409, statusMessage: 'Telegram is not connected.' })
  }

  await prisma.user.update({
    where: { id: userId },
    data: { telegramNotificationsEnabled: body.enabled },
  })

  return { ok: true, notificationsEnabled: body.enabled }
})
```

**`server/api/telegram/unlink.post.ts`**

```ts
// server/api/telegram/unlink.post.ts
export default defineEventHandler(async (event) => {
  const userId = await requireCurrentUserId(event)

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { telegramChatId: true },
  })

  if (!user) {
    throw createError({ statusCode: 404, statusMessage: 'User not found' })
  }

  const chatId = user.telegramChatId

  await prisma.user.update({
    where: { id: userId },
    data: {
      telegramChatId: null,
      telegramNotificationsEnabled: false,
      telegramLinkedAt: null,
    },
  })

  // Best-effort goodbye message (ignore failures)
  if (chatId) {
    await sendTelegramMessage(
      chatId,
      '🔌 This chat was disconnected from your account. You will no longer receive alerts here.'
    )
  }

  return { ok: true }
})
```

### 6.4 Frontend Component (`components/ConnectTelegramButton.vue`)

Add this button to your user settings page. Compared with the original it:

- No longer needs a `userId` prop (the server knows who you are).
- Automatically **detects the connection** by checking the status every 3 seconds after you click (up to 10 minutes).
- Shows **Pause / Resume** and **Disconnect** buttons.
- Handles **popup blockers**: it opens the new tab immediately on click, then fills in the link. If the browser still blocks it, a visible fallback link appears.

```vue
<!-- components/ConnectTelegramButton.vue -->
<script setup lang="ts">
type TelegramStatus = {
  connected: boolean
  notificationsEnabled: boolean
  linkedAt: string | null
  firmName: string
}

const { data: status, refresh } = await useFetch<TelegramStatus>('/api/telegram/status')

const loading = ref(false)
const waiting = ref(false) // true while we wait for the user to press Start in Telegram
const errorMessage = ref('')
const fallbackUrl = ref('') // visible link if the browser blocked the popup

let pollTimer: ReturnType<typeof setInterval> | null = null

function stopPolling() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
  waiting.value = false
}

// Check the status every 3 seconds (for up to 10 minutes) until "linkedAt" changes.
function startPolling() {
  stopPolling()
  const linkedAtBefore = status.value?.linkedAt ?? null
  const stopAt = Date.now() + 10 * 60 * 1000
  waiting.value = true

  pollTimer = setInterval(async () => {
    await refresh()
    const changed = (status.value?.linkedAt ?? null) !== linkedAtBefore
    if (changed || Date.now() > stopAt) {
      stopPolling()
      if (changed) fallbackUrl.value = ''
    }
  }, 3000)
}

onBeforeUnmount(stopPolling)

async function connectTelegram() {
  loading.value = true
  errorMessage.value = ''
  fallbackUrl.value = ''

  // Open the tab right away (inside the click) so popup blockers allow it,
  // then point it at the Telegram link once the server replies.
  const popup = window.open('', '_blank')

  try {
    const response = await $fetch<{ url: string }>('/api/telegram/link', { method: 'POST' })
    fallbackUrl.value = response.url

    if (popup) {
      popup.opener = null
      popup.location.href = response.url
    }

    startPolling()
  } catch (err: any) {
    popup?.close()
    errorMessage.value = err?.data?.statusMessage || 'Failed to generate Telegram link.'
  } finally {
    loading.value = false
  }
}

async function setEnabled(enabled: boolean) {
  errorMessage.value = ''
  try {
    await $fetch('/api/telegram/preferences', { method: 'POST', body: { enabled } })
    await refresh()
  } catch (err: any) {
    errorMessage.value = err?.data?.statusMessage || 'Could not update notifications.'
  }
}

async function disconnect() {
  if (!confirm('Disconnect Telegram? You will stop receiving alerts there.')) return
  errorMessage.value = ''
  try {
    await $fetch('/api/telegram/unlink', { method: 'POST' })
    await refresh()
  } catch (err: any) {
    errorMessage.value = err?.data?.statusMessage || 'Could not disconnect.'
  }
}
</script>

<template>
  <div class="p-4 border rounded-lg max-w-md">
    <h3 class="font-semibold text-lg mb-1">Telegram Notifications</h3>

    <!-- Connected state -->
    <template v-if="status?.connected">
      <p class="text-sm text-green-600 mb-1">
        ✅ Connected. You will receive expiry alerts for <b>{{ status.firmName }}</b>.
      </p>
      <p class="text-sm mb-3" :class="status.notificationsEnabled ? 'text-gray-600' : 'text-amber-600'">
        {{ status.notificationsEnabled ? '🔔 Alerts are on.' : '🔕 Alerts are paused.' }}
      </p>

      <div class="flex flex-wrap gap-2">
        <button
          v-if="status.notificationsEnabled"
          class="px-3 py-2 border rounded-md text-sm"
          @click="setEnabled(false)"
        >
          Pause alerts
        </button>
        <button
          v-else
          class="px-3 py-2 border rounded-md text-sm"
          @click="setEnabled(true)"
        >
          Resume alerts
        </button>

        <button
          :disabled="loading"
          class="px-3 py-2 border rounded-md text-sm disabled:opacity-50"
          @click="connectTelegram"
        >
          Reconnect
        </button>

        <button class="px-3 py-2 border border-red-300 text-red-600 rounded-md text-sm" @click="disconnect">
          Disconnect
        </button>
      </div>
    </template>

    <!-- Not connected state -->
    <template v-else>
      <p class="text-sm text-gray-600 mb-3">
        Connect your Telegram account to receive automatic reminders before your firm's documents expire.
      </p>

      <button
        :disabled="loading"
        class="px-4 py-2 bg-sky-500 hover:bg-sky-600 text-white rounded-md font-medium disabled:opacity-50"
        @click="connectTelegram"
      >
        {{ loading ? 'Generating Link...' : 'Connect Telegram' }}
      </button>
    </template>

    <p v-if="waiting" class="text-sm text-gray-600 mt-3">
      ⏳ Waiting for you to press <b>Start</b> in Telegram…
    </p>

    <p v-if="fallbackUrl && waiting" class="text-sm mt-2">
      Nothing opened?
      <a :href="fallbackUrl" target="_blank" rel="noopener noreferrer" class="text-sky-600 underline">
        Open Telegram manually
      </a>
    </p>

    <p v-if="errorMessage" class="text-sm text-red-600 mt-2">
      {{ errorMessage }}
    </p>
  </div>
</template>
```

### 6.5 Settings Page (`pages/settings/notifications.vue`)

```vue
<!-- pages/settings/notifications.vue -->
<script setup lang="ts">
useHead({ title: 'Notification settings' })
</script>

<template>
  <main class="p-6">
    <h1 class="text-2xl font-bold mb-4">Notification settings</h1>
    <ConnectTelegramButton />
  </main>
</template>
```

Visit `http://localhost:3000/settings/notifications` to see it. (The page path is only an example; place the component wherever your settings live.)

---
## Step 7: Register Your Webhook with Telegram

Telegram needs to know **which HTTPS URL** to send messages to.

### 7.1 Testing on Localhost (Important for Beginners!)

Telegram **cannot** send webhooks to `http://localhost:3000`. When developing on your laptop, use a free tunnel like **ngrok**:

1. Start your Nuxt app in Terminal 1:
   ```bash
   npm run dev
   ```
2. Install and run ngrok in Terminal 2:
   ```bash
   npx ngrok http 3000
   ```
3. ngrok will give you a temporary public HTTPS URL like:
   ```text
   https://a1b2-103-45-67-89.ngrok-free.app
   ```

*(When you deploy to production, simply use your real domain like `https://app.yourcompany.com` instead of the ngrok URL.)*

> **Reminder:** the free ngrok URL changes every time you restart ngrok. Each time it changes, run the webhook registration again (7.2). Also update `NUXT_PUBLIC_APP_URL` if you use it for links.

Telegram only calls webhooks on HTTPS, on ports 443, 80, 88 or 8443. A normal domain or an ngrok URL already satisfies this.

### 7.2 Tell Telegram Your Webhook URL

Run this `curl` command in your terminal (replace the 3 uppercase placeholders with your actual values from `.env` and your HTTPS URL):

```bash
curl -X POST "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://YOUR_HTTPS_DOMAIN/api/telegram/webhook",
    "secret_token": "YOUR_TELEGRAM_WEBHOOK_SECRET",
    "allowed_updates": ["message", "my_chat_member"]
  }'
```

You should see:
```json
{"ok":true,"result":true,"description":"Webhook was set"}
```

What the options mean:

| Field | Meaning |
|---|---|
| `url` | Where Telegram sends updates. Must be HTTPS. |
| `secret_token` | Telegram sends this back in the `X-Telegram-Bot-Api-Secret-Token` header. Your webhook compares it to `TELEGRAM_WEBHOOK_SECRET`. |
| `allowed_updates` | Only send the update types you use: normal messages and "user blocked/unblocked the bot" events. |

### 7.3 Verify the Webhook Status Anytime

```bash
curl "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/getWebhookInfo"
```

How to read the answer:

| Field | What it tells you |
|---|---|
| `url` | The webhook currently registered. Empty means none is set. |
| `pending_update_count` | Messages waiting because your server did not accept them. A growing number means your endpoint is failing. |
| `last_error_message` | The most recent delivery failure, for example `Wrong response from the webhook: 401 Unauthorized`. |
| `last_error_date` | When that failure happened (Unix time). |

### 7.4 One-Command Helper Script (optional but handy)

Typing that `curl` command with long secrets is error-prone. Create `scripts/set-webhook.mjs`:

```js
// scripts/set-webhook.mjs
// Usage:  node --env-file=.env scripts/set-webhook.mjs https://your-domain.com
const baseUrl = process.argv[2]
const token = process.env.TELEGRAM_BOT_TOKEN
const secret = process.env.TELEGRAM_WEBHOOK_SECRET

if (!baseUrl || !token || !secret) {
  console.error('Usage: node --env-file=.env scripts/set-webhook.mjs https://your-domain.com')
  console.error('Make sure TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET are set in .env')
  process.exit(1)
}

const webhookUrl = `${baseUrl.replace(/\/$/, '')}/api/telegram/webhook`

const setRes = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ['message', 'my_chat_member'],
    drop_pending_updates: true, // discard old queued messages
  }),
})
console.log('setWebhook ->', await setRes.json())

const infoRes = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`)
console.log('getWebhookInfo ->', await infoRes.json())
```

Run it with your ngrok or production URL:

```bash
node --env-file=.env scripts/set-webhook.mjs https://a1b2-103-45-67-89.ngrok-free.app
```

### 7.5 Removing or Switching a Webhook

A bot can have only **one** webhook at a time. To remove it (for example, to stop receiving updates):

```bash
curl "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/deleteWebhook"
```

---

## Step 8: Build the Firm-Isolated Daily Expiry Checker

Now we create the backend engine that finds expiring documents and notifies **only the users belonging to that document's firm**.

The logic lives in one shared file, `server/utils/expiry-checker.ts`. Two thin route files (POST for most schedulers, GET for Vercel Cron) and the optional Nitro task all call the same function, so there is only one place to maintain.

### 8.1 How the reminder engine decides what to send

The original guide only matched documents expiring on **exactly** 30, 7, 1 or 0 days from today. If the job did not run that day, the reminder was lost forever.

This version uses **catch-up logic**:

1. Find every document expiring from today up to 30 days ahead.
2. For each one, work out `daysLeft` (e.g., 6).
3. Pick the **most urgent tier that applies**: the smallest tier number that is greater than or equal to `daysLeft`.
   - `daysLeft = 29` → tier `30d`
   - `daysLeft = 6` → tier `7d` (even if the 7-day run was missed)
   - `daysLeft = 3` → tier `7d`
   - `daysLeft = 1` → tier `1d`
   - `daysLeft = 0` → tier `0d`
4. If that user has **not yet been sent** that tier for that document, queue it.
5. The message always shows the **real** number of days left ("Expires in 6 days"), not the tier name.

| Situation | Original behaviour | Expanded behaviour |
|---|---|---|
| Cron failed on the 7-day mark | Reminder lost | Sent next day as "Expires in 6 days" |
| Document added with 3 days left | No reminder until tomorrow's 1-day mark | Reminder sent immediately |
| Cron runs twice in one day | No duplicate (log table) | No duplicate (log table) |

### 8.2 The engine (`server/utils/expiry-checker.ts`)

```ts
// server/utils/expiry-checker.ts

const DAY_MS = 24 * 60 * 60 * 1000
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Customize when reminders should be sent.
// IMPORTANT: keep this list sorted from SMALLEST to LARGEST daysBefore.
export const REMINDER_TIERS = [
  { daysBefore: 0, tier: '0d' },
  { daysBefore: 1, tier: '1d' },
  { daysBefore: 7, tier: '7d' },
  { daysBefore: 30, tier: '30d' },
] as const

/**
 * Returns "today" as a date-only value (UTC midnight) in the given timezone.
 * Example: at 02:00 IST on 5 March, this returns 2026-03-05T00:00:00.000Z
 * even though it is still 4 March in UTC.
 */
export function getTodayStart(timeZone: string): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date()) // "YYYY-MM-DD"
  return new Date(`${ymd}T00:00:00.000Z`)
}

/** The most urgent tier that applies: the smallest tier >= daysLeft. */
function pickTier(daysLeft: number) {
  return REMINDER_TIERS.find((t) => t.daysBefore >= daysLeft)
}

function labelFor(daysLeft: number): string {
  if (daysLeft <= 0) return 'Expires TODAY'
  if (daysLeft === 1) return 'Expires TOMORROW'
  return `Expires in ${daysLeft} days`
}

type PendingAlert = {
  documentId: string
  documentTitle: string
  expiryDate: Date
  tier: string
  label: string
  daysLeft: number
}

type QueuedUser = {
  userId: string
  chatId: string
  firmName: string
  alerts: PendingAlert[]
}

export async function runExpiryCheck(options: { dryRun?: boolean } = {}) {
  const config = useRuntimeConfig()
  const timeZone = config.appTimezone || 'Asia/Kolkata'
  const todayStart = getTodayStart(timeZone)

  const largestTier = REMINDER_TIERS[REMINDER_TIERS.length - 1].daysBefore
  const windowEnd = new Date(todayStart.getTime() + (largestTier + 1) * DAY_MS)

  // Housekeeping: remove expired, never-used link tokens
  await prisma.telegramLinkToken.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  })

  // 1. Fetch documents expiring between today and the largest tier,
  //    along with ONLY active, connected users from the SAME firm!
  const expiringDocs = await prisma.document.findMany({
    where: {
      expiryDate: {
        gte: todayStart,
        lt: windowEnd,
      },
    },
    include: {
      firm: {
        include: {
          users: {
            where: {
              isActive: true,
              telegramNotificationsEnabled: true,
              telegramChatId: { not: null },
            },
            select: {
              id: true,
              telegramChatId: true,
            },
          },
        },
      },
      // Logs already sent for this document so we don't send duplicates
      notificationLogs: {
        select: { userId: true, reminderTier: true },
      },
    },
  })

  // 2. Group alerts by user so each user receives ONE clean summary message per run
  const userQueue = new Map<string, QueuedUser>()

  for (const doc of expiringDocs) {
    const daysLeft = Math.round((doc.expiryDate.getTime() - todayStart.getTime()) / DAY_MS)
    const tier = pickTier(daysLeft)
    if (!tier) continue

    const alreadySent = new Set(doc.notificationLogs.map((l) => `${l.userId}:${l.reminderTier}`))

    // Loop ONLY through users of doc.firm (strict multi-tenant isolation)
    for (const user of doc.firm.users) {
      if (!user.telegramChatId) continue
      if (alreadySent.has(`${user.id}:${tier.tier}`)) continue

      if (!userQueue.has(user.id)) {
        userQueue.set(user.id, {
          userId: user.id,
          chatId: user.telegramChatId,
          firmName: doc.firm.name,
          alerts: [],
        })
      }

      userQueue.get(user.id)!.alerts.push({
        documentId: doc.id,
        documentTitle: doc.title,
        expiryDate: doc.expiryDate,
        tier: tier.tier,
        label: labelFor(daysLeft),
        daysLeft,
      })
    }
  }

  // Most urgent documents first inside each message
  for (const entry of userQueue.values()) {
    entry.alerts.sort((a, b) => a.daysLeft - b.daysLeft)
  }

  // DRY RUN: report what WOULD be sent, but message nobody and log nothing
  if (options.dryRun) {
    return {
      ok: true,
      dryRun: true,
      today: todayStart.toISOString().split('T')[0],
      documentsScanned: expiringDocs.length,
      wouldNotify: Array.from(userQueue.values()).map((entry) => ({
        userId: entry.userId,
        firm: entry.firmName,
        alerts: entry.alerts.map((a) => `${a.documentTitle} (${a.label}, tier ${a.tier})`),
      })),
    }
  }

  // 3. Send one grouped digest message per user and log success
  let messagesSent = 0
  let usersBlocked = 0
  let usersFailed = 0

  for (const entry of userQueue.values()) {
    const firmNameSafe = escapeTelegramHtml(entry.firmName)
    const lines = entry.alerts.map((alert) => {
      const titleSafe = escapeTelegramHtml(alert.documentTitle)
      const dateStr = alert.expiryDate.toISOString().split('T')[0]
      return `• <b>${titleSafe}</b>\n  ⏳ ${alert.label} (${dateStr})`
    })

    const message = [
      `🔔 <b>Document Expiry Alert — ${firmNameSafe}</b>`,
      '',
      ...lines,
      '',
      `Log in to your dashboard to renew or update these records.`,
    ].join('\n')

    const result = await sendTelegramMessage(entry.chatId, message)

    if (result.ok) {
      messagesSent++

      // Record each alert so it won't be sent again
      await prisma.notificationLog.createMany({
        data: entry.alerts.map((alert) => ({
          documentId: alert.documentId,
          userId: entry.userId,
          reminderTier: alert.tier,
        })),
        skipDuplicates: true,
      })
    } else if (result.blocked) {
      usersBlocked++

      // Automatically disable alerts if the user blocked the bot
      await prisma.user.update({
        where: { id: entry.userId },
        data: { telegramNotificationsEnabled: false },
      })
    } else {
      // Temporary failure (network, Telegram outage...). Nothing is logged,
      // so the next run will try this user again automatically.
      usersFailed++
    }

    // Small pause: Telegram allows roughly 30 messages per second overall.
    await sleep(60)
  }

  return {
    ok: true,
    usersNotified: messagesSent,
    usersBlocked,
    usersFailed,
    documentsScanned: expiringDocs.length,
    checkedAt: new Date().toISOString(),
  }
}
```

**Key points to notice:**

- `doc.firm.users` is the **only** source of recipients, so a user of Firm B can never appear for a Firm A document.
- Alerts are only logged **after** Telegram accepted the message. A failed send is retried on the next run.
- A blocked user is switched off automatically so you do not keep retrying forever.
- If you want to remind about already-**expired** documents too, see "Optional Enhancements" at the end.

### 8.3 The Two Cron Routes

Both routes do exactly the same thing. Two files exist only because different schedulers use different HTTP methods.

**`server/api/cron/check-expiries.post.ts`** (cron-job.org, GitHub Actions, curl)

```ts
// server/api/cron/check-expiries.post.ts
export default defineEventHandler(async (event) => {
  // Protect this endpoint so only your scheduler can run it
  assertCronAuth(event)

  // Add ?dryRun=1 to the URL to preview without sending anything
  const dryRun = getQuery(event).dryRun === '1'

  return runExpiryCheck({ dryRun })
})
```

**`server/api/cron/check-expiries.get.ts`** (Vercel Cron, which always uses GET)

```ts
// server/api/cron/check-expiries.get.ts
export default defineEventHandler(async (event) => {
  assertCronAuth(event)

  const dryRun = getQuery(event).dryRun === '1'

  return runExpiryCheck({ dryRun })
})
```

> **Security note:** a GET route that sends messages can be triggered by anything that can issue a GET request. It is protected by the secret `Authorization` header, and `assertCronAuth` rejects every request without it, including requests when `CRON_SECRET` is empty.

---

## Step 9: Automate the Daily Run (Choose One Option)

Pick **one** option. Running two schedulers at the same time can send the same alert twice if both fire within the same second.

### Timezone cheat sheet (important!)

Schedulers such as GitHub Actions, Vercel Cron and Nitro tasks use **UTC**. India is UTC+5:30, so subtract 5 hours 30 minutes.

| You want (IST) | Cron expression in UTC |
|---|---|
| 09:00 AM | `30 3 * * *` |
| 08:00 AM | `30 2 * * *` |
| 10:00 AM | `30 4 * * *` |
| 06:00 PM | `30 12 * * *` |

The original `0 9 * * *` is 09:00 **UTC**, which is **2:30 PM IST**.

### Option A: Free External Cron Service (Easiest for Beginners / Serverless)

Works great if you host Nuxt on Vercel, Netlify, Render, Railway, or a VPS.

1. Create a free account on **[cron-job.org](https://cron-job.org)** (or use **GitHub Actions**, below).
2. Create a new Cronjob:
   - **URL:** `https://YOUR_HTTPS_DOMAIN/api/cron/check-expiries`
   - **Schedule:** Every day at `09:00` (pick your local timezone, e.g., `Asia/Kolkata`)
   - **Request Method:** `POST`
   - **Headers:** Add a custom header:
     - Key: `Authorization`
     - Value: `Bearer YOUR_CRON_SECRET`
3. Use the service's **"Test run"** button and confirm the response shows `"ok": true`.
4. Turn on failure notifications so you hear about errors.

#### Option A2: GitHub Actions (free, no extra account)

Create `.github/workflows/daily-expiry-check.yml`:

```yaml
name: Daily expiry check

on:
  schedule:
    - cron: '30 3 * * *'   # 09:00 AM IST (03:30 UTC)
  workflow_dispatch:        # lets you run it manually from the Actions tab

jobs:
  trigger:
    runs-on: ubuntu-latest
    steps:
      - name: Call the expiry endpoint
        run: |
          curl --fail --show-error --silent -X POST "${{ secrets.APP_URL }}/api/cron/check-expiries" \
            -H "Authorization: Bearer ${{ secrets.CRON_SECRET }}"
```

Then in your GitHub repo go to **Settings → Secrets and variables → Actions** and add two secrets: `APP_URL` (for example `https://app.yourcompany.com`) and `CRON_SECRET`.

GitHub scheduled workflows can start a few minutes late, which is fine for a daily reminder.

#### Option A3: Vercel Cron (if you deploy on Vercel)

Vercel triggers cron jobs with an **HTTP GET** request to your production URL, and it sends `Authorization: Bearer <CRON_SECRET>` automatically when your project has an environment variable named `CRON_SECRET`. That is why the guide includes the GET route.

Create `vercel.json` in the project root:

```json
{
  "crons": [
    {
      "path": "/api/cron/check-expiries",
      "schedule": "30 3 * * *"
    }
  ]
}
```

Vercel limits to know about:

- **Hobby plan:** cron jobs can run **once per day**, and the exact time is only guaranteed within the scheduled hour (a `30 3 * * *` job may start any time from 03:00 to 03:59 UTC, i.e. up to about 9:29 AM IST). More frequent expressions fail to deploy.
- **Pro plan:** per-minute scheduling with precise timing.
- Cron runs only against your **production** deployment, not preview deployments.
- Hobby is for non-commercial use only; check Vercel's current plan terms before using it for a business app.

### Option B: Built-in Nitro Scheduled Tasks (Best for VPS / Docker / Node Server)

If your Nuxt app runs continuously on a Node.js server (a VPS, Docker container, Railway, Render):

> **Does not work on Vercel or other serverless hosting.** A serverless function only exists while handling a request, so an in-process timer never fires. Use Option A there.

1. Enable experimental tasks in `nuxt.config.ts`:
   ```ts
   // nuxt.config.ts
   export default defineNuxtConfig({
     nitro: {
       experimental: {
         tasks: true,
       },
       scheduledTasks: {
         // 03:30 UTC = 09:00 AM IST
         '30 3 * * *': ['check-expiries'],
       },
     },
   })
   ```
   (Keep your existing `compatibilityDate` and `runtimeConfig` keys in the same file; this snippet shows only the new `nitro` block.)
2. Create `server/tasks/check-expiries.ts` (recommended: call the engine directly):
   ```ts
   // server/tasks/check-expiries.ts
   export default defineTask({
     meta: {
       name: 'check-expiries',
       description: 'Trigger daily firm-isolated Telegram document expiry alerts',
     },
     async run() {
       const result = await runExpiryCheck()
       return { result }
     },
   })
   ```
   If you prefer to keep everything flowing through the protected HTTP route (the original approach), this version works too:
   ```ts
   // server/tasks/check-expiries.ts  (alternative: via the HTTP endpoint)
   export default defineTask({
     meta: {
       name: 'check-expiries',
       description: 'Trigger daily firm-isolated Telegram document expiry alerts',
     },
     async run() {
       const config = useRuntimeConfig()
       const res = await $fetch('/api/cron/check-expiries', {
         method: 'POST',
         headers: {
           authorization: `Bearer ${config.cronSecret}`,
         },
       })
       return { result: res }
     },
   })
   ```
3. If you run more than one copy of your app (for example 2 containers), **each** copy will fire the task. Run the scheduler on only one instance, or use Option A instead.

---
## Step 10: Complete Testing Checklist

Follow these tests to be 100% confident your firms cannot see each other's alerts and that every edge case behaves. The first four tests are the original ones; the rest are new.

### Test 0: Prepare

1. Run the seed script (development database only!):
   ```bash
   npx tsx --env-file=.env prisma/seed.ts
   ```
2. Open `npx prisma studio`, copy **Asha's** `id`, and set `DEV_USER_ID` in `.env`.
3. Restart `npm run dev`, start ngrok, and register the webhook (Step 7).

Seeded data (dates are relative to *today*):

| Firm | User | Document | Expires in |
|---|---|---|---|
| Acme Corp | Asha, Ravi | Fire License | 7 days |
| Acme Corp | Asha, Ravi | Trade License | 3 days |
| Beta LLC | Bina | Tax Permit | 7 days |
| Beta LLC | Bina | Old Contract | 90 days (never alerts) |

### Test 1: Seed 2 Test Firms
In your database (or via `npx prisma studio`), create:
- **Firm A** (`Acme Corp`) → **User A** (linked to Firm A) → **Document A** (`Fire License`, `expiryDate` = **7 days from today**)
- **Firm B** (`Beta LLC`) → **User B** (linked to Firm B) → **Document B** (`Tax Permit`, `expiryDate` = **7 days from today**)

*(The seed script from Test 0 already did this for you, plus extra users and documents.)*

### Test 2: Connect User A's Telegram
1. Click the **Connect Telegram** button while logged in as **User A**.
2. Tap **Start** in Telegram.
3. Verify your bot replies: *"Connected successfully! ... exclusively for Acme Corp."*
4. Open `npx prisma studio` and confirm `telegramChatId` is now filled on **User A** (and still empty on **User B**).
5. Back in the browser, confirm the card flips to "✅ Connected" by itself within a few seconds.

### Test 3: Manually Trigger the Expiry Cron Job

First do a **dry run**. It reports who would be messaged and sends nothing:

```bash
curl -X POST "http://localhost:3000/api/cron/check-expiries?dryRun=1" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

Expected: `wouldNotify` lists only Asha, with the two Acme documents. Nobody from Beta LLC appears.

Now run it for real:

```bash
curl -X POST "http://localhost:3000/api/cron/check-expiries" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

**Expected Result:**
- Your Telegram receives **one** message for **Acme Corp** listing **Trade License (Expires in 3 days)** and **Fire License (Expires in 7 days)**.
- You do **NOT** see **Beta LLC — Tax Permit**.
- The response contains `"usersNotified": 1`.

### Test 4: Test Duplicate Prevention
Run the exact same `curl` command a second time right away.

**Expected Result:**
- Response returns `{"ok": true, "usersNotified": 0, ...}`.
- No duplicate message is sent because `NotificationLog` already recorded the `7d` reminder.

### Test 5: Two Users in the Same Firm Both Get Alerts
You need a second Telegram account (a friend's phone or a second account of your own).

1. Change `DEV_USER_ID` to **Ravi's** id and restart `npm run dev`.
2. Connect Telegram from the **second** Telegram account.
3. Clear the sent-alert log (see "Resetting between tests" below).
4. Trigger the cron job.

**Expected Result:** Both Asha's and Ravi's Telegram accounts receive the Acme message. Bina (Beta LLC) receives nothing.

### Test 6: Expired Link Token
1. Click **Connect Telegram** but do **not** press Start yet.
2. In `npx prisma studio`, open `TelegramLinkToken` and set `expiresAt` to a time in the past.
3. Now tap **Start** in Telegram.

**Expected Result:** The bot replies "Link expired or invalid." and no `telegramChatId` is saved.

### Test 7: Pause, Resume and Status Commands
In the bot chat, send `/status`, then `/stop`, then `/status`, then `/resume`.

**Expected Result:** The bot confirms each step. In `npx prisma studio`, `telegramNotificationsEnabled` flips `false` then `true`. While it is `false`, trigger the cron job and confirm that user is **not** messaged.

### Test 8: User Blocks the Bot
1. In Telegram, open the bot chat, tap the bot's name, and choose **Block**.
2. Check `npx prisma studio`.

**Expected Result:** `telegramNotificationsEnabled` becomes `false` almost immediately (via the `my_chat_member` update). Unblock the bot later and send `/resume`.

### Test 9: Same Telegram Account, Different User (the crash from the original)
1. Keep Asha connected.
2. Change `DEV_USER_ID` to **Ravi's** id, restart, and click **Connect Telegram** using the **same** Telegram account.
3. Tap **Start**.

**Expected Result:** No error. In Prisma Studio, Ravi now has the `telegramChatId` and Asha's is empty.

### Test 10: Missed-Run Catch-Up
1. In Prisma Studio, add a document to Acme Corp with `expiryDate` = **6 days from today**.
2. Trigger the cron job.

**Expected Result:** Connected Acme users receive "Expires in **6** days" even though 6 is not one of your tier numbers.

### Test 11: Security Checks

Wrong or missing credentials must all fail:

```bash
# Cron without the secret -> 401
curl -i -X POST "http://localhost:3000/api/cron/check-expiries"

# Webhook without Telegram's secret header -> 401
curl -i -X POST "http://localhost:3000/api/telegram/webhook" \
  -H "Content-Type: application/json" -d '{}'

# Link endpoint with a user id in the body -> the body is IGNORED.
# In production (no session) this is 401; in dev it uses DEV_USER_ID, not the body.
curl -i -X POST "http://localhost:3000/api/telegram/link" \
  -H "Content-Type: application/json" -d '{"userId":"someone-elses-id"}'
```

### Resetting between tests

To make the cron job send the same alerts again, clear the log table. Either open `npx prisma studio` → `NotificationLog` → select all → delete, or run this SQL in any Postgres client:

```sql
DELETE FROM "NotificationLog";
```

---

## Deploying to Production (Vercel Checklist)

Work through this in order the first time you deploy.

1. **Create a separate production bot** (Step 1.2) and keep the development bot for local testing.
2. **Add environment variables** in Vercel (Project → Settings → Environment Variables), set for **Production**:
   `DATABASE_URL` (pooled), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `CRON_SECRET`, `NUXT_PUBLIC_APP_URL`, `APP_TIMEZONE`.
   - Do **not** set `DEV_USER_ID` in production.
   - Define variables **before** the build, because `nuxt.config.ts` reads them at build time.
3. **Run migrations against the production database** from your laptop or CI:
   ```bash
   npx prisma migrate deploy
   ```
4. **Confirm the build runs `prisma generate`** (the `build` and `postinstall` scripts from Step 4).
5. **Deploy**, then register the webhook with your real domain:
   ```bash
   node --env-file=.env.production scripts/set-webhook.mjs https://app.yourcompany.com
   ```
   (Create a local `.env.production` containing the **production** bot token and webhook secret, and never commit it.)
6. **Check the webhook**: `getWebhookInfo` should show your URL, `pending_update_count` near 0 and no `last_error_message`.
7. **Choose a scheduler** (Step 9). On Vercel use Vercel Cron (`vercel.json`) or an external service.
8. **Test end to end on production** with a real user: connect, then trigger a dry run, then a real run.
9. **Watch the logs** (Vercel → Deployments → Functions/Logs) for `[Telegram]` messages after the first scheduled run.
10. **Know the pitfalls:**
    - Vercel **Deployment Protection** can block requests to preview URLs, so Telegram's webhook calls get a login page instead of reaching your code. Register the webhook only against your production domain.
    - Serverless functions have a maximum run time. If you ever have thousands of recipients, move to a queue instead of one long loop.
    - Cron runs only on the production deployment.

---

## Security Checklist

- [ ] `.env` is in `.gitignore` and was never committed.
- [ ] Bot token and secrets exist only in `.env` / hosting environment variables, never in frontend code.
- [ ] `requireCurrentUserId` is connected to your **real** login system.
- [ ] `DEV_USER_ID` is **not** set in production.
- [ ] The webhook rejects requests without the correct `X-Telegram-Bot-Api-Secret-Token`.
- [ ] Cron endpoints reject requests without `Authorization: Bearer <CRON_SECRET>`.
- [ ] Secrets are at least 32 random bytes, generated with a secure generator.
- [ ] No endpoint returns `telegramChatId` to the browser.
- [ ] Every recipient lookup goes through `document.firm.users`.
- [ ] Users who leave a firm are set to `isActive = false` (or their `firmId` changes) so they stop receiving alerts.
- [ ] You have a plan to revoke and rotate the bot token if it leaks.
- [ ] Optional: add rate limiting to `POST /api/telegram/link` (for example 5 requests per minute per user).

---

## Common Beginner Troubleshooting

| Problem | Likely Cause & Fix |
|---|---|
| **Bot does nothing when I click Start** | Your webhook isn't set, or ngrok restarted and gave you a new URL. Run `setWebhook` again with the new ngrok URL. Check `getWebhookInfo` for `last_error_message`. |
| **`401 Unauthorized` on webhook** | The `secret_token` you passed to `setWebhook` does not match `TELEGRAM_WEBHOOK_SECRET` in `.env`. Restart `npm run dev` after editing `.env`. |
| **No alerts sent when running cron** | Check the `expiryDate` in your database. Make sure it is within 30 days (and not in the past), and confirm `user.isActive` and `user.telegramNotificationsEnabled` are `true` and `telegramChatId` is filled. Use `?dryRun=1` to see what the engine finds. |
| **User switched firms or left the company** | As soon as you set `isActive = false` (or update `firmId`) in your database, the user immediately stops getting the old firm's alerts on the very next scan. |
| **Telegram API error `can't parse entities`** | A document title contained `<` or `&`. Always wrap dynamic text with `escapeTelegramHtml()` before sending. |
| **`Cannot find module '.prisma/client'`** | Prisma's client was not generated. Run `npx prisma generate` and make sure your `build` and `postinstall` scripts include it. |
| **Prisma errors about `output`, adapters or `prisma.config.ts`** | You installed Prisma 7. Either install `prisma@6` and `@prisma/client@6` as in Step 4, or migrate your setup using Prisma's v7 upgrade guide. |
| **Cron returns 401 Unauthorized** | The `Authorization` header must be exactly `Bearer YOUR_CRON_SECRET`. On Vercel, the project needs an environment variable named `CRON_SECRET`; redeploy after adding it. |
| **Reminders arrive a day early or late** | `expiryDate` is not a date-only column, or `APP_TIMEZONE` is wrong. Use `@db.Date` and `APP_TIMEZONE="Asia/Kolkata"`. |
| **Reminders arrive at the wrong time of day** | Cron schedules use UTC. 9:00 AM IST is `30 3 * * *`. On Vercel Hobby the run can start anywhere within the scheduled hour. |
| **The same alert arrived twice** | Two schedulers are active (for example Nitro task **and** cron-job.org), or the app runs on two servers with Option B. Keep only one. |
| **`Unique constraint failed on telegramChatId`** | You are on the original webhook code. Use the transaction in Step 6.2 that releases the chat from other users first. |
| **Webhook works locally, not on Vercel** | Environment variables missing at build time, webhook still pointing at an old ngrok URL, or Deployment Protection is blocking the URL. Re-run the webhook script with the production domain. |
| **"Connect Telegram" opens nothing** | The popup was blocked. Use the "Open Telegram manually" link that appears under the button. |
| **Bot says "Link expired or invalid" immediately** | The token is older than 10 minutes, was already used, or the user was deactivated. Click Connect again for a fresh link. |
| **`403 Forbidden: bot was blocked by the user`** | The user blocked the bot. The system disables their alerts automatically. They can unblock and send `/resume`. |
| **`getWebhookInfo` shows growing `pending_update_count`** | Your endpoint is returning errors or timing out. Read `last_error_message` and your server logs. |
| **UI never flips to "Connected"** | Check that `status.get.ts` works (open `/api/telegram/status` in the browser while logged in) and that the webhook is receiving `/start <token>`. |
| **After editing `.env`, nothing changes** | Restart `npm run dev`. On Vercel, redeploy. `nuxt.config.ts` reads variables when the app starts or builds. |

---

## FAQ

**Do I need one bot per firm?**
No. One bot serves every firm. Isolation comes from your database (`firmId`), not from separate bots.

**Is Telegram really free?**
Yes. The Bot API has no per-message fee. For 50 notifications a day you are far inside Telegram's limits.

**What are Telegram's sending limits?**
Roughly: messages up to 4096 characters, about 1 message per second to the same chat, and about 30 messages per second across all chats. This guide sends one digest per user and pauses 60 ms between users, so a firm group of dozens of users is no problem.

**Can a user belong to two firms?**
Not with this schema: a user has one `firmId`, and a Telegram chat links to one user (`@unique`). If you need multi-firm membership, create a `Membership` table (`userId`, `firmId`) and a `TelegramLink` table keyed by user. Then change the checker to loop over memberships. That is a bigger design change, so confirm the requirement first.

**Can I send alerts to a Telegram group per firm instead of individuals?**
Yes: add the bot to a group and store the group's chat id on the `Firm`. It is simpler but loses per-person control (pause, blocked users), and anyone in the group sees every alert. Per-user private chats are the better default for confidential records.

**What if a user gets a new phone or number?**
Nothing changes. A `chat_id` belongs to the Telegram account, not the phone number.

**How is this different from the WhatsApp option we discussed?**
WhatsApp's business API charges per message and requires approved templates, a verified business and a dedicated number. Telegram needs none of that. If you later add WhatsApp or email, keep `sendTelegramMessage` as one "channel" and add similar functions beside it.

**Can users reply to the bot?**
Yes, with the commands in the webhook (`/status`, `/stop`, `/resume`, `/help`). You can add more, or buttons (see enhancements).

**Where should I show a "pending data entries" alert?**
Your first requirement mentioned pending data entries as well. Add a table such as `PendingEntry` (with `firmId`, `assignedUserId`, `status`) and a second query in `expiry-checker.ts` that builds a digest line for each pending item per user. The delivery pipeline (link, webhook, send, dedupe) stays identical.

**Is `chat_id` sensitive?**
Treat it as personal data. Don't show it in the UI, don't log it unnecessarily, and delete it when a user disconnects (this guide does).

---

## Optional Enhancements

1. **Overdue alerts.** Add a second query for documents with `expiryDate` before today and within the last 30 days, and send a weekly reminder using a tier such as `overdue-2026-W45` so it repeats once per week.
2. **Pending data-entry reminders.** See the FAQ; reuse the same digest and logging approach with its own `reminderTier` values.
3. **Inline buttons.** Add `reply_markup` with an inline keyboard (for example "Snooze 7 days" or "Mark renewed"), allow the `callback_query` update in `allowed_updates`, handle it in the webhook, and verify the clicking user owns the document's firm before changing anything.
4. **Per-firm or per-user reminder settings.** Move `REMINDER_TIERS` into a table so each firm can choose its own milestones.
5. **Firm admin summary.** Send firm admins a weekly roll-up of everything expiring in the next 30 days.
6. **Email fallback.** If a user has not connected Telegram, send the same digest by email so nothing is missed.
7. **Retry queue.** For large volumes, push messages onto a queue (for example a job table processed in batches) instead of sending in one request.
8. **Observability.** Send errors to a tool like Sentry and add a daily "cron ran, X users notified" log line or heartbeat check.
9. **Localization.** Store a `language` on `User` and choose message text accordingly.
10. **Rate-limit the link endpoint** to stop someone creating thousands of tokens.

---

## Appendices

### Appendix A: Environment Variable Reference

| Variable | Required | Example | Purpose |
|---|---|---|---|
| `DATABASE_URL` | Yes | `postgresql://...` | Database connection (use pooled URL on serverless) |
| `DIRECT_URL` | Only with pooled DB + `directUrl` | `postgresql://...` | Direct connection for migrations |
| `TELEGRAM_BOT_TOKEN` | Yes | `7123456789:AAH...` | Bot password from BotFather |
| `TELEGRAM_BOT_USERNAME` | Yes | `docguard_alerts_bot` | Used to build the `t.me` deep link (no `@`) |
| `TELEGRAM_WEBHOOK_SECRET` | Yes | 64 hex characters | Proves webhook calls come from Telegram |
| `CRON_SECRET` | Yes | 64 hex characters | Protects the cron endpoints |
| `NUXT_PUBLIC_APP_URL` | Yes | `https://app.example.com` | Public URL of your app |
| `APP_TIMEZONE` | Recommended | `Asia/Kolkata` | Decides what "today" means |
| `DEV_USER_ID` | Dev only | a `User.id` | Test without login; ignored in production |

### Appendix B: Endpoint Reference

| Method | Path | Who calls it | Auth | Purpose |
|---|---|---|---|---|
| POST | `/api/telegram/link` | Browser | Login session | Create a 10-minute deep link |
| GET | `/api/telegram/status` | Browser | Login session | Connected? Paused? Firm name |
| POST | `/api/telegram/preferences` | Browser | Login session | Pause / resume alerts |
| POST | `/api/telegram/unlink` | Browser | Login session | Disconnect Telegram |
| POST | `/api/telegram/webhook` | Telegram | Secret header | Receive `/start`, commands, block events |
| POST | `/api/cron/check-expiries` | cron-job.org / GitHub / curl | Bearer `CRON_SECRET` | Run the daily check |
| GET | `/api/cron/check-expiries` | Vercel Cron | Bearer `CRON_SECRET` | Same, via GET |

Add `?dryRun=1` to either cron route to preview without sending.

### Appendix C: Telegram Bot API Methods Used

| Method | Where | Purpose |
|---|---|---|
| `sendMessage` | `telegram.ts` | Send text (HTML formatted) to a chat |
| `setWebhook` | Step 7 | Tell Telegram your webhook URL, secret and allowed updates |
| `getWebhookInfo` | Step 7 | Inspect webhook health and errors |
| `deleteWebhook` | Step 7.5 | Remove the webhook |

Update types the webhook uses: `message` (text and commands) and `my_chat_member` (user blocked or unblocked the bot).

### Appendix D: curl Cheat Sheet

```bash
# Generate a secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Register the webhook
node --env-file=.env scripts/set-webhook.mjs https://YOUR_HTTPS_DOMAIN

# Webhook health
curl "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/getWebhookInfo"

# Remove the webhook
curl "https://api.telegram.org/botYOUR_TELEGRAM_BOT_TOKEN/deleteWebhook"

# Preview alerts (sends nothing)
curl -X POST "https://YOUR_HTTPS_DOMAIN/api/cron/check-expiries?dryRun=1" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"

# Run alerts for real
curl -X POST "https://YOUR_HTTPS_DOMAIN/api/cron/check-expiries" \
  -H "Authorization: Bearer YOUR_CRON_SECRET"
```

### Appendix E: Definition of Done

You are finished when all of these are true:

- [ ] A user can click **Connect Telegram**, press **Start**, and see "Connected" in the UI without refreshing.
- [ ] `telegramChatId` is saved only for that user.
- [ ] A dry run lists only the right firm's documents for the right users.
- [ ] A real run sends one digest per user and a second run sends nothing.
- [ ] A user from another firm never appears in any alert.
- [ ] Pause, resume, disconnect, `/stop` and blocking the bot all stop alerts.
- [ ] The webhook and cron endpoints reject requests without their secrets.
- [ ] The scheduler runs at 9:00 AM IST and you confirmed it in the logs.
- [ ] All secrets exist only in environment variables.

### Appendix F: Rolling Back / Removing the Feature

1. Remove the scheduler (cron-job.org entry, GitHub workflow, `vercel.json` cron, or Nitro task).
2. Delete the webhook: `curl "https://api.telegram.org/botTOKEN/deleteWebhook"`.
3. Remove the `ConnectTelegramButton` from your pages.
4. (Optional) Drop the tables and columns with a Prisma migration: `NotificationLog`, `TelegramLinkToken`, and the three `telegram*` columns on `User`.
5. Revoke the bot token in BotFather (`/mybots` → API Token → Revoke).

### Appendix G: Official References

- Telegram Bot API: `core.telegram.org/bots/api`
- Telegram bot features (deep linking, commands): `core.telegram.org/bots/features`
- Telegram bot FAQ (limits): `core.telegram.org/bots/faq`
- Nuxt server directory and runtime config: `nuxt.com/docs`
- Nitro scheduled tasks: `nitro.build`
- Prisma documentation: `prisma.io/docs`
- Vercel Cron Jobs: `vercel.com/docs/cron-jobs`

*End of guide.*
