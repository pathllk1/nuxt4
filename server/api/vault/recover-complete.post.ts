import { createError, defineEventHandler, readBody } from 'h3'
import { hashPassword } from '../../utils/crypto-hash'
import { requireVaultSql } from '../../utils/vault/vault-pg-schema'
import {
  issueVaultSessionCookie,
  requireVaultSession,
  revokeVaultSessionCookie
} from '../../utils/vault/vault-auth'
import {
  assertValidKdfSalt,
  assertValidVaultKdfParams,
  assertValidVerifier,
  assertValidWrappedDek
} from '../../utils/vault/vault-validators'

export default defineEventHandler(async (event) => {
  const sql = await requireVaultSql()
  const { userId, claims } = await requireVaultSession(event, sql, 'recovery')
  const body = await readBody<Record<string, unknown>>(event)

  const kdfSalt = assertValidKdfSalt(body?.kdfSalt)
  const kdfParams = assertValidVaultKdfParams(body?.kdfParams)
  const newAuthVerifier = assertValidVerifier(body?.newAuthVerifier, 'newAuthVerifier')
  const newWrappedDek = assertValidWrappedDek(body?.newWrappedDek, 'newWrappedDek')

  const rotateRecovery =
    body?.newRecoveryVerifier !== undefined || body?.newRecoveryWrappedDek !== undefined
  let newRecoveryVerifierHash: string | null = null
  let newRecoveryWrappedDek: string | null = null

  if (rotateRecovery) {
    const recVerifier = assertValidVerifier(body?.newRecoveryVerifier, 'newRecoveryVerifier')
    newRecoveryWrappedDek = assertValidWrappedDek(
      body?.newRecoveryWrappedDek,
      'newRecoveryWrappedDek'
    )
    if (recVerifier === newAuthVerifier) {
      throw createError({
        statusCode: 400,
        statusMessage: 'Bad Request',
        message: 'Recovery verifier must be distinct from Master Password verifier.'
      })
    }
    newRecoveryVerifierHash = await hashPassword(recVerifier)
  }

  const newAuthVerifierHash = await hashPassword(newAuthVerifier)

  const updated = await sql`
    UPDATE vault_profiles
    SET
      kdf_algorithm = ${kdfParams.algorithm},
      kdf_salt = ${kdfSalt},
      kdf_memory_kib = ${kdfParams.memoryKib},
      kdf_iterations = ${kdfParams.iterations},
      kdf_parallelism = ${kdfParams.parallelism},
      auth_verifier_hash = ${newAuthVerifierHash},
      wrapped_dek = ${newWrappedDek},
      recovery_verifier_hash = CASE
        WHEN ${rotateRecovery}::boolean THEN ${newRecoveryVerifierHash || ''}
        ELSE recovery_verifier_hash
      END,
      recovery_wrapped_dek = CASE
        WHEN ${rotateRecovery}::boolean THEN ${newRecoveryWrappedDek || ''}
        ELSE recovery_wrapped_dek
      END,
      vault_version = vault_version + 1,
      failed_attempts = 0,
      locked_until = NULL,
      last_unlocked_at = NOW(),
      updated_at = NOW()
    WHERE user_id = ${userId} AND vault_version = ${claims.ver}
    RETURNING vault_version
  `

  if (updated.length === 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: 'Vault state changed during recovery. Please try recovery again.'
    })
  }

  const newVersion = Number(updated[0]!.vault_version)
  await revokeVaultSessionCookie(event, sql)
  issueVaultSessionCookie(event, userId, newVersion, 'vault')

  return {
    recovered: true,
    unlocked: true,
    vaultVersion: newVersion
  }
})
