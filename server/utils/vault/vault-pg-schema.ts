import type postgres from 'postgres'
import { createError } from 'h3'
import { connectSupaPostgres, getSupaPgStatus } from '../supa-pg.config'

const ensuredPools = new WeakSet<object>()
const ensureInFlight = new WeakMap<object, Promise<void>>()

/**
 * Idempotently creates the personal Password Vault schema in Supabase PostgreSQL.
 * Strictly personal per `user_id` and isolated from ERP firm/auth tables.
 */
export const ensureVaultPgSchema = async (sql: postgres.Sql<any>): Promise<void> => {
  if (ensuredPools.has(sql)) return

  const existingPromise = ensureInFlight.get(sql)
  if (existingPromise) {
    await existingPromise
    return
  }

  const runEnsure = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS vault_profiles (
        user_id TEXT PRIMARY KEY,
        kdf_algorithm VARCHAR(24) NOT NULL DEFAULT 'argon2id',
        kdf_salt TEXT NOT NULL,
        kdf_memory_kib INTEGER NOT NULL,
        kdf_iterations INTEGER NOT NULL,
        kdf_parallelism INTEGER NOT NULL,
        auth_verifier_hash TEXT NOT NULL,
        wrapped_dek TEXT NOT NULL,
        recovery_wrapped_dek TEXT NOT NULL,
        recovery_verifier_hash TEXT NOT NULL,
        vault_version INTEGER NOT NULL DEFAULT 1,
        failed_attempts INTEGER NOT NULL DEFAULT 0,
        locked_until TIMESTAMPTZ,
        last_unlocked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS vault_items (
        id UUID PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES vault_profiles(user_id) ON DELETE CASCADE,
        category VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
        is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
        encrypted_payload TEXT NOT NULL,
        enc_version SMALLINT NOT NULL DEFAULT 1,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `

    await sql`
      CREATE INDEX IF NOT EXISTS idx_vault_items_user_updated
      ON vault_items (user_id, is_favorite DESC, updated_at DESC)
    `

    await sql`
      CREATE TABLE IF NOT EXISTS vault_revocations (
        jti VARCHAR(64) PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL
      )
    `

    await sql`
      CREATE INDEX IF NOT EXISTS idx_vault_revocations_expires
      ON vault_revocations (expires_at)
    `

    ensuredPools.add(sql)
  })()

  ensureInFlight.set(sql, runEnsure)
  try {
    await runEnsure
  } finally {
    ensureInFlight.delete(sql)
  }
}

/**
 * Returns an active Supabase PostgreSQL connection with the Vault schema ready,
 * or fails closed with HTTP 503 if Supabase is unconfigured or unreachable.
 */
export const requireVaultSql = async (): Promise<postgres.Sql<any>> => {
  const sql = await connectSupaPostgres()
  if (!sql) {
    const status = getSupaPgStatus()
    throw createError({
      statusCode: 503,
      statusMessage: 'Service Unavailable',
      message: status.configured
        ? 'Password Vault database (Supabase PostgreSQL) is currently unreachable.'
        : 'Password Vault database (Supabase PostgreSQL) is not configured.'
    })
  }

  await ensureVaultPgSchema(sql)
  return sql
}
