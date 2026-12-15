import { createError } from 'h3'
import {
  VAULT_CATEGORIES,
  isValidAesGcmEnvelopeString,
  isValidBase64String,
  isValidVerifierInput,
  type VaultCategory,
  type VaultKdfParams
} from '../../../shared/utils/vault-schema'

export const assertValidVaultKdfParams = (raw: unknown): VaultKdfParams => {
  if (!raw || typeof raw !== 'object') {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Missing or invalid KDF parameters.'
    })
  }

  const candidate = raw as Record<string, unknown>
  const algorithm = candidate.algorithm
  const memoryKib = Number(candidate.memoryKib)
  const iterations = Number(candidate.iterations)
  const parallelism = Number(candidate.parallelism)
  const hashLength = Number(candidate.hashLength)

  if (
    algorithm !== 'argon2id' ||
    !Number.isInteger(memoryKib) ||
    memoryKib < 65536 ||
    memoryKib > 262144 ||
    !Number.isInteger(iterations) ||
    iterations < 3 ||
    iterations > 10 ||
    !Number.isInteger(parallelism) ||
    parallelism < 1 ||
    parallelism > 8 ||
    hashLength !== 32
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'KDF parameters do not meet minimum Argon2id security requirements.'
    })
  }

  return {
    algorithm: 'argon2id',
    memoryKib,
    iterations,
    parallelism,
    hashLength: 32
  }
}

export const assertValidKdfSalt = (raw: unknown): string => {
  if (typeof raw !== 'string' || !isValidBase64String(raw, 32, 32)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: 'Invalid KDF salt (expected 32-byte base64 value).'
    })
  }
  return raw
}

export const assertValidVerifier = (raw: unknown, fieldName: string): string => {
  if (!isValidVerifierInput(raw)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `Invalid ${fieldName}.`
    })
  }
  return raw
}

export const assertValidWrappedDek = (raw: unknown, fieldName: string): string => {
  if (typeof raw !== 'string' || !isValidAesGcmEnvelopeString(raw, 16_384)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Bad Request',
      message: `Invalid ${fieldName} encryption envelope.`
    })
  }
  return raw
}

export const assertValidVaultCategory = (raw: unknown): VaultCategory => {
  if (raw === undefined || raw === null) return 'GENERAL'
  if (typeof raw === 'string' && (VAULT_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as VaultCategory
  }
  throw createError({
    statusCode: 400,
    statusMessage: 'Bad Request',
    message: 'Invalid vault item category.'
  })
}

export const mapVaultRowToItemRecord = (row: Record<string, any>) => ({
  id: String(row.id),
  category: (VAULT_CATEGORIES as readonly string[]).includes(String(row.category))
    ? (String(row.category) as VaultCategory)
    : ('GENERAL' as VaultCategory),
  is_favorite: Boolean(row.is_favorite),
  encrypted_payload: String(row.encrypted_payload),
  enc_version: Number(row.enc_version || 1),
  created_at: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
  updated_at: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at)
})
