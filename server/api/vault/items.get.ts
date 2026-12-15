import { defineEventHandler } from 'h3'
import { requireVaultSql } from '../../utils/vault/vault-pg-schema'
import { requireVaultSession } from '../../utils/vault/vault-auth'
import { mapVaultRowToItemRecord } from '../../utils/vault/vault-validators'

export default defineEventHandler(async (event) => {
  const sql = await requireVaultSql()
  const { userId } = await requireVaultSession(event, sql, 'vault')

  const rows = await sql`
    SELECT id, category, is_favorite, encrypted_payload, enc_version, created_at, updated_at
    FROM vault_items
    WHERE user_id = ${userId}
    ORDER BY is_favorite DESC, updated_at DESC
  `

  return {
    items: rows.map(row => mapVaultRowToItemRecord(row))
  }
})
