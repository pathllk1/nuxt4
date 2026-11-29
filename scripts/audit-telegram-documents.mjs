// Read-only diagnostic audit for Telegram Document Expiry Notifications
// Usage: node --env-file=.env scripts/audit-telegram-documents.mjs
import { existsSync } from 'node:fs';
import mongoose from 'mongoose';
import postgres from 'postgres';

if ((!process.env.POSTGRES_URL || !process.env.MONGODB_URI) && existsSync('.env')) {
  process.loadEnvFile?.('.env');
}

const pgUrl = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const mongoUri = process.env.MONGODB_URI;
const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata';

if (!pgUrl || !mongoUri) {
  console.error('Missing POSTGRES_URL/DATABASE_URL or MONGODB_URI in environment.');
  process.exit(1);
}

const todayYmd = new Intl.DateTimeFormat('en-CA', {
  timeZone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const d30 = new Date(`${todayYmd}T00:00:00.000Z`);
d30.setUTCDate(d30.getUTCDate() + 30);
const windowEndYmd = d30.toISOString().slice(0, 10);

const sql = postgres(pgUrl, {
  ssl: pgUrl.includes('localhost') || pgUrl.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
  prepare: false,
});

try {
  await mongoose.connect(mongoUri);
  const db = mongoose.connection.db;

  console.log(`\n=== AUDIT CONTEXT ===`);
  console.log(`Timezone: ${timeZone} | Today: ${todayYmd} | +30d Window End: ${windowEndYmd}`);

  const [docTotals] = await sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'Closed')::int AS closed_count,
      COUNT(*) FILTER (WHERE status != 'Closed')::int AS open_count,
      COUNT(*) FILTER (
        WHERE status != 'Closed'
          AND COALESCE(extended_expiry_date, original_expiry_date) < ${todayYmd}::DATE
      )::int AS already_expired_open,
      COUNT(*) FILTER (
        WHERE status != 'Closed'
          AND COALESCE(extended_expiry_date, original_expiry_date) >= ${todayYmd}::DATE
          AND COALESCE(extended_expiry_date, original_expiry_date) <= ${windowEndYmd}::DATE
      )::int AS expiring_0_to_30d_open,
      COUNT(*) FILTER (
        WHERE status != 'Closed'
          AND COALESCE(extended_expiry_date, original_expiry_date) > ${windowEndYmd}::DATE
      )::int AS expiring_gt_30d_open
    FROM documents
  `;
  console.log('\n=== POSTGRESQL: DOCUMENTS SUMMARY ===');
  console.table([docTotals]);

  const statusBreakdown = await sql`
    SELECT status, COUNT(*)::int AS count
    FROM documents
    GROUP BY status
    ORDER BY count DESC
  `;
  console.log('\n=== POSTGRESQL: DOCUMENTS BY STATUS ===');
  console.table(statusBreakdown);

  const sampleExpiredAndSoon = await sql`
    SELECT
      id,
      firm_id,
      name,
      reference_number,
      status,
      TO_CHAR(original_expiry_date, 'YYYY-MM-DD') AS original_expiry,
      TO_CHAR(extended_expiry_date, 'YYYY-MM-DD') AS extended_expiry,
      TO_CHAR(COALESCE(extended_expiry_date, original_expiry_date), 'YYYY-MM-DD') AS effective_expiry,
      (COALESCE(extended_expiry_date, original_expiry_date) - ${todayYmd}::DATE) AS days_diff
    FROM documents
    WHERE status != 'Closed'
      AND COALESCE(extended_expiry_date, original_expiry_date) <= ${windowEndYmd}::DATE
    ORDER BY effective_expiry ASC
    LIMIT 30
  `;
  console.log(`\n=== POSTGRESQL: SAMPLE OPEN DOCS <= ${windowEndYmd} (max 30) ===`);
  console.table(sampleExpiredAndSoon);

  const firmIdsInDocs = await sql`
    SELECT firm_id, COUNT(*)::int AS doc_count
    FROM documents
    GROUP BY firm_id
  `;
  console.log('\n=== POSTGRESQL: DOCUMENTS PER FIRM_ID ===');
  console.table(firmIdsInDocs);

  const tgConnections = await sql`
    SELECT user_id, notifications_enabled, linked_at, updated_at
    FROM telegram_connections
    ORDER BY linked_at DESC
  `;
  console.log('\n=== POSTGRESQL: TELEGRAM_CONNECTIONS (chat_id redacted) ===');
  console.table(tgConnections);

  const tgLogs = await sql`
    SELECT firm_id, user_id, reminder_tier, TO_CHAR(target_expiry_date, 'YYYY-MM-DD') AS target_expiry_date, sent_at
    FROM telegram_notification_logs
    ORDER BY sent_at DESC
    LIMIT 20
  `;
  console.log('\n=== POSTGRESQL: TELEGRAM_NOTIFICATION_LOGS (last 20) ===');
  console.table(tgLogs);

  const firms = await db.collection('firms').find({}).project({ name: 1, status: 1 }).toArray();
  console.log('\n=== MONGODB: FIRMS ===');
  console.table(firms.map((f) => ({ id: String(f._id), name: f.name, status: f.status })));

  const connectedUserIds = tgConnections.map((c) => c.user_id).filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (connectedUserIds.length > 0) {
    const users = await db
      .collection('users')
      .find({ _id: { $in: connectedUserIds.map((id) => new mongoose.Types.ObjectId(id)) } })
      .project({ name: 1, email: 1, role: 1, status: 1, isAccountLocked: 1, firms: 1 })
      .toArray();
    console.log('\n=== MONGODB: CONNECTED TELEGRAM USERS ===');
    console.table(
      users.map((u) => ({
        id: String(u._id),
        name: u.name,
        role: u.role,
        status: u.status,
        locked: Boolean(u.isAccountLocked),
        firms: (u.firms || []).map((f) => `${String(f.firm)}:${f.grade}`).join(', '),
      }))
    );
  }
} finally {
  await sql.end({ timeout: 2 }).catch(() => {});
  await mongoose.disconnect().catch(() => {});
}
