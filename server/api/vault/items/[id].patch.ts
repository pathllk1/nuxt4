import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { isValidAesGcmEnvelopeString, isUuidV4 } from '../../../../shared/utils/vault-schema'
import { requireVaultSql } from '../../../utils/vault/vault-pg-schema'
import { requireVaultSession } from '../../../utils/vault/vault-auth'
import {
  assertValidVaultCategory,
  mapVaultRowToItemRecord
} from '../../../utils/vault/vault-validators'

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

  const body = await readBody<Record<string, unknown>>(event)

  const hasCategory = body?.category !== undefined
  const categoryVal = hasCategory ? assertValidVaultCategory(body.category) : 'GENERAL'

  const hasFavorite = body?.isFavorite !== undefined
  if (hasFavorite && typeof body.isFavorite !== 'boolean') {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'isFavorite must be a boolean.'
    })
  }
  const favoriteVal = hasFavorite ? (body.isFavorite as boolean) : false

  const hasPayload = body?.encryptedPayload !== undefined
  if (hasPayload && !isValidAesGcmEnvelopeString(body.encryptedPayload, 128_000)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Invalid encrypted vault payload envelope.'
    })
  }
  const payloadVal = hasPayload ? String(body.encryptedPayload) : ''

  if (!hasCategory && !hasFavorite && !hasPayload) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'No valid update fields supplied.'
    })
  }

  const updated = await sql`
    UPDATE vault_items
    SET
      category = CASE WHEN ${hasCategory}::boolean THEN ${categoryVal} ELSE category END,
      is_favorite = CASE WHEN ${hasFavorite}::boolean THEN ${favoriteVal} ELSE is_favorite END,
      encrypted_payload = CASE WHEN ${hasPayload}::boolean THEN ${payloadVal} ELSE encrypted_payload END,
      updated_at = NOW()
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING id, category, is_favorite, encrypted_payload, enc_version, created_at, updated_at
  `

  if (updated.length === 0) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Not Found',
      message: 'Vault item not found.'
    })
  }

  return {
    item: mapVaultRowToItemRecord(updated[0]!)
  }
})
