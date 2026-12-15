import { defineEventHandler } from 'h3'
import { connectSupaPostgres, getSupaPgStatus } from '../../utils/supa-pg.config'
import { ensureVaultPgSchema } from '../../utils/vault/vault-pg-schema'
import { hasActiveVaultSession, requireVaultOwner } from '../../utils/vault/vault-auth'
import type { VaultStatusResponse } from '../../../shared/utils/vault-schema'

export default defineEventHandler(async (event): Promise<VaultStatusResponse> => {
  const userId = requireVaultOwner(event)
  const pgStatus = getSupaPgStatus()

  const sql = await connectSupaPostgres()
  if (!sql) {
    return {
      configured: pgStatus.configured,
      dbReady: false,
      initialized: false,
      unlocked: false
    }
  }

  await ensureVaultPgSchema(sql)

  const rows = await sql`
    SELECT
      kdf_algorithm,
      kdf_salt,
      kdf_memory_kib,
      kdf_iterations,
      kdf_parallelism,
      locked_until,
      failed_attempts,
      vault_version
    FROM vault_profiles
    WHERE user_id = ${userId}
    LIMIT 1
  `

  if (rows.length === 0) {
    return {
      configured: true,
      dbReady: true,
      initialized: false,
      unlocked: false
    }
  }

  const profile = rows[0]!
  const unlocked = await hasActiveVaultSession(event, sql, userId)

  return {
    configured: true,
    dbReady: true,
    initialized: true,
    unlocked,
    kdfSalt: String(profile.kdf_salt),
    kdfParams: {
      algorithm: profile.kdf_algorithm === 'argon2id' ? 'argon2id' : 'argon2id',
      memoryKib: Number(profile.kdf_memory_kib),
      iterations: Number(profile.kdf_iterations),
      parallelism: Number(profile.kdf_parallelism),
      hashLength: 32
    },
    lockedUntil: profile.locked_until ? new Date(profile.locked_until).toISOString() : null,
    failedAttempts: Number(profile.failed_attempts || 0),
    vaultVersion: Number(profile.vault_version || 1)
  }
})
