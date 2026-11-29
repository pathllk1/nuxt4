import type postgres from 'postgres';

let telegramTablesVerified = false;

/**
 * Ensures PostgreSQL tables and indexes exist for multi-tenant Telegram document expiry notifications.
 * Must run after `initDocumentsPgTable` because `telegram_notification_logs` references `documents(id)`.
 */
export const initTelegramPgTables = async (clientSql: postgres.Sql<any> | null): Promise<void> => {
  if (!clientSql) return;

  try {
    // 1. One-to-one mapping between an ERP User (MongoDB _id) and a private Telegram chat
    await clientSql`
      CREATE TABLE IF NOT EXISTS telegram_connections (
        user_id VARCHAR(24) PRIMARY KEY,
        telegram_chat_id VARCHAR(64) NOT NULL UNIQUE,
        notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
        linked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `;

    // 2. Short-lived (10-minute) single-use deep-link tokens
    await clientSql`
      CREATE TABLE IF NOT EXISTS telegram_link_tokens (
        token VARCHAR(64) PRIMARY KEY,
        user_id VARCHAR(24) NOT NULL,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_telegram_link_tokens_user ON telegram_link_tokens(user_id);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_telegram_link_tokens_expires ON telegram_link_tokens(expires_at);
    `;

    // 3. Deduplication & audit log keyed by (document_id, user_id, reminder_tier, target_expiry_date)
    // Including target_expiry_date ensures extended/renewed documents automatically get fresh alerts.
    await clientSql`
      CREATE TABLE IF NOT EXISTS telegram_notification_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
        firm_id VARCHAR(24) NOT NULL,
        user_id VARCHAR(24) NOT NULL,
        reminder_tier VARCHAR(32) NOT NULL,
        target_expiry_date DATE NOT NULL,
        sent_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT uq_telegram_notification_dedupe
          UNIQUE (document_id, user_id, reminder_tier, target_expiry_date)
      );
    `;

    await clientSql`
      ALTER TABLE telegram_notification_logs
      ALTER COLUMN reminder_tier TYPE VARCHAR(32);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_telegram_notif_logs_lookup
      ON telegram_notification_logs(document_id, user_id, target_expiry_date);
    `;

    await clientSql`
      CREATE INDEX IF NOT EXISTS idx_telegram_notif_logs_firm
      ON telegram_notification_logs(firm_id, sent_at DESC);
    `;

    telegramTablesVerified = true;
    console.log('✅ PostgreSQL Telegram notification tables verified/initialized');
  } catch (err: any) {
    console.error('⚠️ Failed to initialize Telegram PostgreSQL tables:', err?.message || err);
    throw err;
  }
};

/**
 * Lazy schema guard for routes that run before Nitro plugin completes or in cold serverless starts.
 */
export const ensureTelegramPgTables = async (clientSql: postgres.Sql<any> | null): Promise<void> => {
  if (!clientSql || telegramTablesVerified) return;
  await initTelegramPgTables(clientSql);
};
