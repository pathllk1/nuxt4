import { createError, defineEventHandler, readBody } from 'h3'
import { isValidAesGcmEnvelopeString, isUuidV4 } from '../../../shared/utils/vault-schema'
import { requireVaultSql } from '../../utils/vault/vault-pg-schema'
import { requireVaultSession } from '../../utils/vault/vault-auth'
import {
  assertValidVaultCategory,
  mapVaultRowToItemRecord
} from '../../utils/vault/vault-validators'

export default defineEventHandler(async (event) => {
  const sql = await requireVaultSql()
  const { userId } = await requireVaultSession(event, sql, 'vault')
  const body = await readBody<Record<string, unknown>>(event)

  const id = body?.id
  if (!isUuidV4(id)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Vault item ID must be a valid UUID v4 generated prior to encryption.'
    })
  }

  const category = assertValidVaultCategory(body?.category)
  const isFavorite = typeof body?.isFavorite === 'boolean' ? body.isFavorite : false
  const encryptedPayload = body?.encryptedPayload

  if (!isValidAesGcmEnvelopeString(encryptedPayload, 128_000)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Encrypted vault payload envelope is invalid or exceeds size limit.'
    })
  }

  const inserted = await sql`
    INSERT INTO vault_items (
      id,
      user_id,
      category,
      is_favorite,
      encrypted_payload,
      enc_version
    ) VALUES (
      ${id},
      ${userId},
      ${category},
      ${isFavorite},
      ${String(encryptedPayload)},
      1
    )
    ON CONFLICT (id) DO NOTHING
    RETURNING id, category, is_favorite, encrypted_payload, enc_version, created_at, updated_at
  `

  if (inserted.length === 0) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: 'A vault entry with this ID already exists.'
    })
  }

  return {
    item: mapVaultRowToItemRecord(inserted[0]!)
  }
})
