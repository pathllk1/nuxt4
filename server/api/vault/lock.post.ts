import { defineEventHandler } from 'h3'
import { connectSupaPostgres } from '../../utils/supa-pg.config'
import { ensureVaultPgSchema } from '../../utils/vault/vault-pg-schema'
import { requireVaultOwner, revokeVaultSessionCookie } from '../../utils/vault/vault-auth'

export default defineEventHandler(async (event) => {
  requireVaultOwner(event)
  const sql = await connectSupaPostgres().catch(() => null)
  if (sql) {
    await ensureVaultPgSchema(sql).catch(() => {})
  }
  await revokeVaultSessionCookie(event, sql || undefined)
  return { locked: true }
})
