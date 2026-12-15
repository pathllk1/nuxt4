import { createError, defineEventHandler, readBody } from 'h3'
import { hashPassword } from '../../utils/crypto-hash'
import { requireVaultSql } from '../../utils/vault/vault-pg-schema'
import { issueVaultSessionCookie, requireVaultOwner } from '../../utils/vault/vault-auth'
import {
  assertValidKdfSalt,
  assertValidVaultKdfParams,
  assertValidVerifier,
  assertValidWrappedDek
} from '../../utils/vault/vault-validators'

export default defineEventHandler(async (event) => {
  const userId = requireVaultOwner(event)
  const sql = await requireVaultSql()
  const body = await readBody<Record<string, unknown>>(event)

  const kdfSalt = assertValidKdfSalt(body?.kdfSalt)
  const kdfParams = assertValidVaultKdfParams(body?.kdfParams)
  const authVerifier = assertValidVerifier(body?.authVerifier, 'authVerifier')
  const recoveryVerifier = assertValidVerifier(body?.recoveryVerifier, 'recoveryVerifier')
  const wrappedDek = assertValidWrappedDek(body?.wrappedDek, 'wrappedDek')
  const recoveryWrappedDek = assertValidWrappedDek(body?.recoveryWrappedDek, 'recoveryWrappedDek')

  if (authVerifier === recoveryVerifier) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Recovery verifier must be distinct from authentication verifier.'
    })
  }

  const existing = await sql`
    SELECT 1 FROM vault_profiles WHERE user_id = ${userId} LIMIT 1
  `
  if (existing.length > 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: 'Password Vault is already initialized for this account.'
    })
  }

  const [authVerifierHash, recoveryVerifierHash] = await Promise.all([
    hashPassword(authVerifier),
    hashPassword(recoveryVerifier)
  ])

  const inserted = await sql`
    INSERT INTO vault_profiles (
      user_id,
      kdf_algorithm,
      kdf_salt,
      kdf_memory_kib,
      kdf_iterations,
      kdf_parallelism,
      auth_verifier_hash,
      wrapped_dek,
      recovery_wrapped_dek,
      recovery_verifier_hash,
      vault_version,
      failed_attempts,
      last_unlocked_at
    ) VALUES (
      ${userId},
      ${kdfParams.algorithm},
      ${kdfSalt},
      ${kdfParams.memoryKib},
      ${kdfParams.iterations},
      ${kdfParams.parallelism},
      ${authVerifierHash},
      ${wrappedDek},
      ${recoveryWrappedDek},
      ${recoveryVerifierHash},
      1,
      0,
      NOW()
    )
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id, vault_version
  `

  if (inserted.length === 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: 'Password Vault is already initialized for this account.'
    })
  }

  const vaultVersion = Number(inserted[0]?.vault_version || 1)
  issueVaultSessionCookie(event, userId, vaultVersion, 'vault')

  return {
    success: true,
    initialized: true,
    unlocked: true,
    vaultVersion
  }
})
