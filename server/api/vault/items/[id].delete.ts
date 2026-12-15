import { createError, defineEventHandler, getRouterParam } from 'h3'
import { isUuidV4 } from '../../../../shared/utils/vault-schema'
import { requireVaultSql } from '../../../utils/vault/vault-pg-schema'
import { requireVaultSession } from '../../../utils/vault/vault-auth'

export default defineEventHandler(async (event) => {
  const sql = await requireVaultSql()
  const { userId } = await requireVaultSession(event, sql, 'vault')
  const id = getRouterParam(event, 'id')

  if (!isUuidV4(id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Invalid vault item ID.'
    })
  }

  const deleted = await sql`
    DELETE FROM vault_items
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id
  `

  if (deleted.length === 0) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'Vault item not found.'
    })
  }

  return {
    deleted: true,
    id: String(deleted[0]!.id)
  }
})
