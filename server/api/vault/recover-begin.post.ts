import { createError, defineEventHandler, readBody } from 'h3'
import { verifyPassword } from '../../utils/crypto-hash'
import { requireVaultSql } from '../../utils/vault/vault-pg-schema'
import {
  assertVaultNotLocked,
  clearVaultLockout,
  issueVaultSessionCookie,
  recordVaultFailedAttempt,
  requireVaultOwner
} from '../../utils/vault/vault-auth'
import { assertValidVerifier } from '../../utils/vault/vault-validators'

export default defineEventHandler(async (event) => {
  const userId = requireVaultOwner(event)
  const sql = await requireVaultSql()
  const body = await readBody<Record<string, unknown>>(event)
  const recoveryVerifier = assertValidVerifier(body?.recoveryVerifier, 'recoveryVerifier')

  const rows = await sql`
    SELECT recovery_verifier_hash, recovery_wrapped_dek, vault_version, locked_until
    FROM vault_profiles
    WHERE user_id = ${userId}
    LIMIT 1
  `

  if (rows.length === 0) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'Password Vault is not initialized for this account.'
    })
  }

  const profile = rows[0]!
  assertVaultNotLocked(profile.locked_until)

  const verified = await verifyPassword(recoveryVerifier, String(profile.recovery_verifier_hash))
  if (!verified) {
    const lockState = await recordVaultFailedAttempt(sql, userId)
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: lockState.lockedUntil
        ? 'Invalid Recovery Key. Vault temporarily locked due to repeated failures.'
        : 'Invalid Recovery Key.',
      data: lockState
    })
  }

  await clearVaultLockout(sql, userId)
  const vaultVersion = Number(profile.vault_version || 1)
  issueVaultSessionCookie(event, userId, vaultVersion, 'recovery')

  return {
    recoveryVerified: true,
    recoveryWrappedDek: String(profile.recovery_wrapped_dek),
    vaultVersion
  }
})
