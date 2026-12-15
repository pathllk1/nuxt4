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
  const authVerifier = assertValidVerifier(body?.authVerifier, 'authVerifier')

  const rows = await sql`
    SELECT auth_verifier_hash, wrapped_dek, vault_version, locked_until
    FROM vault_profiles
    WHERE user_id = ${userId}
    LIMIT 1
  `

  if (rows.length === 0) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'Password Vault is not set up yet for this account.'
    })
  }

  const profile = rows[0]!
  assertVaultNotLocked(profile.locked_until)

  const verified = await verifyPassword(authVerifier, String(profile.auth_verifier_hash))
  if (!verified) {
    const lockState = await recordVaultFailedAttempt(sql, userId)
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
      message: lockState.lockedUntil
        ? 'Invalid Master Password. Vault temporarily locked due to repeated failures.'
        : 'Invalid Master Password.',
      data: lockState
    })
  }

  await clearVaultLockout(sql, userId)
  const vaultVersion = Number(profile.vault_version || 1)
  issueVaultSessionCookie(event, userId, vaultVersion, 'vault')

  return {
    unlocked: true,
    wrappedDek: String(profile.wrapped_dek),
    vaultVersion
  }
})
