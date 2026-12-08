import postgres from 'postgres';
import { initLaborPgTables } from './pg-labor-schema';
import { initTelegramPgTables } from './pg-telegram-schema';
import { initDocumentsPgSchema } from './pg-documents-schema';

let sql: postgres.Sql<any> | null = null;
let pgReady = false;
let pgTablesInitialized = false;

/**
 * Initialize PostgreSQL connection using postgres-js
 */
export const connectPostgres = async (): Promise<postgres.Sql<any> | null> => {
  if (sql && pgReady) {
    try {
      await sql`SELECT 1`;
      return sql;
    } catch (testErr) {
      console.warn('⚠️ Existing PostgreSQL connection stale/dropped, reconnecting...', testErr);
      try { await sql.end({ timeout: 2 }); } catch (_) {}
      sql = null;
      pgReady = false;
    }
  }

  const connectionString = process.env.POSTGRES_URL || process.env.DATABASE_URL;

  if (!connectionString) {
    console.warn('⚠️ PostgreSQL connection skipped: No connection string found (POSTGRES_URL or DATABASE_URL)');
    return null;
  }

  try {
    sql = postgres(connectionString, {
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
      connect_timeout: 20,
      idle_timeout: 30,
      max_lifetime: 60 * 30,
      prepare: false,
      onnotice: () => {},
    });

    // Test connection
    await sql`SELECT 1`;
    console.log('✅ PostgreSQL (postgres-js) connected in Nuxt server');

    // Auto-migrate Documents, Labor & Telegram tables (documents must exist before Telegram FK)
    if (!pgTablesInitialized) {
      try {
        await initDocumentsPgTable(sql);
        await Promise.all([
          initLaborPgTables(sql),
          initTelegramPgTables(sql)
        ]);
        pgTablesInitialized = true;
        pgReady = true;
      } catch (migErr: any) {
        pgReady = false;
        console.error('⚠️ Critical: PostgreSQL schema verification failed:', migErr?.message);
        throw migErr;
      }
    } else {
      pgReady = true;
    }

  } catch (err: any) {
    console.error('⚠️ PostgreSQL connection or schema verification failed:', err.message);
    sql = null;
    pgReady = false;
    throw err;
  }

  return sql;
};

export const getSql = (): postgres.Sql<any> | null => sql;
export const isPgReady = (): boolean => pgReady;

/**
 * Ensures the `documents` PostgreSQL table and performance indexes exist
 */
export const initDocumentsPgTable = async (clientSql?: postgres.Sql<any> | null) => {
  const db = clientSql || sql;
  if (!db) return;

  await initDocumentsPgSchema(db);
};
