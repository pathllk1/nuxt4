import { argon2id } from 'hash-wasm'
import {
  DEFAULT_VAULT_KDF_PARAMS,
  type AesGcmEnvelope,
  type DecryptedVaultItemPayload,
  type VaultKdfParams
} from '../../shared/utils/vault-schema'

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // 32 chars (5 bits/char), no 0/O/1/I
const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

const getSubtleCrypto = (): SubtleCrypto => {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) is unavailable. Password Vault requires HTTPS or localhost.'
    )
  }
  return subtle
}

const getCsprng = (): Crypto => {
  const c = globalThis.crypto
  if (!c?.getRandomValues) {
    throw new Error('Cryptographically secure random generator is unavailable.')
  }
  return c
}

const toExactArrayBuffer = (bytes: Uint8Array): ArrayBuffer => {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

export const zeroBytes = (bytes: Uint8Array | null | undefined): void => {
  if (bytes) {
    bytes.fill(0)
  }
}

export const bytesToBase64 = (bytes: Uint8Array): string => {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64')
  }
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode.apply(null, Array.from(slice))
  }
  return btoa(binary)
}

export const base64ToBytes = (b64: string): Uint8Array => {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'))
  }
  const binary = atob(b64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export const generateRandomBytesBase64 = (length = 32): string => {
  const bytes = new Uint8Array(length)
  getCsprng().getRandomValues(bytes)
  const b64 = bytesToBase64(bytes)
  zeroBytes(bytes)
  return b64
}

/**
 * Generates a 160-bit formatted Emergency Recovery Key (`XXXX-XXXX-...`, 32 chars).
 */
export const generateFormattedRecoveryKey = (): string => {
  const randomBytes = new Uint8Array(32)
  getCsprng().getRandomValues(randomBytes)
  const chars: string[] = []
  for (let i = 0; i < 32; i++) {
    chars.push(RECOVERY_ALPHABET[randomBytes[i]! & 31]!)
  }
  zeroBytes(randomBytes)

  const groups: string[] = []
  for (let i = 0; i < chars.length; i += 4) {
    groups.push(chars.slice(i, i + 4).join(''))
  }
  return groups.join('-')
}

/**
 * Validates and canonicalizes a pasted or typed Emergency Recovery Key.
 */
export const normalizeRecoveryKey = (raw: string): string => {
  const compact = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '')

  if (compact.length !== 32) {
    throw new Error('Recovery Key must contain 32 characters (8 groups of 4).')
  }

  for (let i = 0; i < compact.length; i++) {
    if (!RECOVERY_ALPHABET.includes(compact[i]!)) {
      throw new Error(`Invalid character "${compact[i]}" in Recovery Key.`)
    }
  }

  return compact
}

const hkdfExpandKeyMaterial = async (
  rawSecret: Uint8Array,
  authSaltLabel: string,
  authInfoLabel: string,
  kekSaltLabel: string,
  kekInfoLabel: string
): Promise<{ verifierBase64: string; kekCryptoKey: CryptoKey }> => {
  const subtle = getSubtleCrypto()
  const baseKey = await subtle.importKey(
    'raw',
    toExactArrayBuffer(rawSecret),
    'HKDF',
    false,
    ['deriveBits', 'deriveKey']
  )

  const verifierBits = await subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toExactArrayBuffer(textEncoder.encode(authSaltLabel)),
      info: toExactArrayBuffer(textEncoder.encode(authInfoLabel))
    },
    baseKey,
    256
  )

  const kekCryptoKey = await subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: toExactArrayBuffer(textEncoder.encode(kekSaltLabel)),
      info: toExactArrayBuffer(textEncoder.encode(kekInfoLabel))
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )

  const verifierBytes = new Uint8Array(verifierBits)
  const verifierBase64 = bytesToBase64(verifierBytes)
  zeroBytes(verifierBytes)

  return { verifierBase64, kekCryptoKey }
}

/**
 * Derives the server authentication verifier AND the non-extractable client Key Encryption Key (KEK)
 * from the user's Master Password using Argon2id + HKDF-SHA256.
 * The server only ever sees `authVerifier`; it never receives the password or `kekCryptoKey`.
 */
export const deriveMasterSecrets = async (
  masterPassword: string,
  saltBase64: string,
  params: VaultKdfParams,
  userId: string
): Promise<{ authVerifier: string; kekCryptoKey: CryptoKey }> => {
  const saltBytes = base64ToBytes(saltBase64)
  let argonOutput: Uint8Array | null = null

  try {
    argonOutput = await argon2id({
      password: masterPassword,
      salt: saltBytes,
      parallelism: params.parallelism,
      iterations: params.iterations,
      memorySize: params.memoryKib,
      hashLength: params.hashLength,
      outputType: 'binary'
    })

    const { verifierBase64, kekCryptoKey } = await hkdfExpandKeyMaterial(
      argonOutput,
      'personal-vault-auth-verifier-v1',
      `user:${userId}`,
      'personal-vault-kek-v1',
      `user:${userId}`
    )

    return {
      authVerifier: verifierBase64,
      kekCryptoKey
    }
  } finally {
    zeroBytes(argonOutput)
    zeroBytes(saltBytes)
  }
}

/**
 * Derives the Recovery verifier and Recovery KEK from the user's Emergency Recovery Key.
 */
export const deriveRecoverySecrets = async (
  recoveryKeyInput: string,
  userId: string
): Promise<{ recoveryVerifier: string; recoveryKekCryptoKey: CryptoKey }> => {
  const subtle = getSubtleCrypto()
  const canonicalKey = normalizeRecoveryKey(recoveryKeyInput)
  const domainDigest = await subtle.digest(
    'SHA-256',
    toExactArrayBuffer(textEncoder.encode(`personal-vault-recovery-salt-v1:${userId}`))
  )
  const domainSalt = new Uint8Array(domainDigest)
  let argonOutput: Uint8Array | null = null

  try {
    argonOutput = await argon2id({
      password: canonicalKey,
      salt: domainSalt,
      parallelism: DEFAULT_VAULT_KDF_PARAMS.parallelism,
      iterations: DEFAULT_VAULT_KDF_PARAMS.iterations,
      memorySize: DEFAULT_VAULT_KDF_PARAMS.memoryKib,
      hashLength: DEFAULT_VAULT_KDF_PARAMS.hashLength,
      outputType: 'binary'
    })

    const { verifierBase64, kekCryptoKey } = await hkdfExpandKeyMaterial(
      argonOutput,
      'personal-vault-recovery-verifier-v1',
      `user:${userId}`,
      'personal-vault-recovery-kek-v1',
      `user:${userId}`
    )

    return {
      recoveryVerifier: verifierBase64,
      recoveryKekCryptoKey: kekCryptoKey
    }
  } finally {
    zeroBytes(argonOutput)
    zeroBytes(domainSalt)
  }
}

const aesGcmEncryptBytes = async (
  key: CryptoKey,
  plaintextBytes: Uint8Array,
  aadLabel: string
): Promise<string> => {
  const subtle = getSubtleCrypto()
  const iv = new Uint8Array(12)
  getCsprng().getRandomValues(iv)

  const ciphertextBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toExactArrayBuffer(iv),
      additionalData: toExactArrayBuffer(textEncoder.encode(aadLabel)),
      tagLength: 128
    },
    key,
    toExactArrayBuffer(plaintextBytes)
  )

  const envelope: AesGcmEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ciphertextBuf))
  }
  return JSON.stringify(envelope)
}

const aesGcmDecryptBytes = async (
  key: CryptoKey,
  envelopeJson: string,
  aadLabel: string
): Promise<Uint8Array> => {
  const subtle = getSubtleCrypto()
  let parsed: AesGcmEnvelope
  try {
    parsed = JSON.parse(envelopeJson) as AesGcmEnvelope
  } catch {
    throw new Error('Corrupted encrypted envelope JSON.')
  }

  if (!parsed || parsed.v !== 1 || parsed.alg !== 'AES-256-GCM') {
    throw new Error('Unsupported encryption envelope format.')
  }

  const iv = base64ToBytes(parsed.iv)
  const ct = base64ToBytes(parsed.ct)

  const plainBuf = await subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: toExactArrayBuffer(iv),
      additionalData: toExactArrayBuffer(textEncoder.encode(aadLabel)),
      tagLength: 128
    },
    key,
    toExactArrayBuffer(ct)
  )

  return new Uint8Array(plainBuf)
}

const importNonExtractableDek = async (rawDek: Uint8Array): Promise<CryptoKey> => {
  const subtle = getSubtleCrypto()
  return subtle.importKey(
    'raw',
    toExactArrayBuffer(rawDek),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

export const getDekWrapAad = (userId: string) => `${userId}:dek-wrap:v1`
export const getRecoveryDekWrapAad = (userId: string) => `${userId}:dek-recovery-wrap:v1`
export const getItemAad = (userId: string, itemId: string) => `${userId}:${itemId}:v1`

/**
 * Generates a fresh 256-bit Data Encryption Key (DEK), wraps it separately under
 * both the Master KEK and the Recovery KEK, returns the non-extractable runtime DEK,
 * and zeroes the raw DEK bytes immediately.
 */
export const createAndWrapNewDek = async (
  userId: string,
  masterKek: CryptoKey,
  recoveryKek: CryptoKey
): Promise<{
  dekCryptoKey: CryptoKey
  wrappedDek: string
  recoveryWrappedDek: string
}> => {
  const rawDek = new Uint8Array(32)
  getCsprng().getRandomValues(rawDek)

  try {
    const [wrappedDek, recoveryWrappedDek, dekCryptoKey] = await Promise.all([
      aesGcmEncryptBytes(masterKek, rawDek, getDekWrapAad(userId)),
      aesGcmEncryptBytes(recoveryKek, rawDek, getRecoveryDekWrapAad(userId)),
      importNonExtractableDek(rawDek)
    ])

    return { dekCryptoKey, wrappedDek, recoveryWrappedDek }
  } finally {
    zeroBytes(rawDek)
  }
}

/**
 * Unwraps a wrapped DEK envelope into a non-extractable runtime AES-GCM CryptoKey.
 */
export const unwrapDekCryptoKey = async (
  userId: string,
  kekCryptoKey: CryptoKey,
  wrappedDekJson: string,
  mode: 'master' | 'recovery' = 'master'
): Promise<CryptoKey> => {
  const aad = mode === 'recovery' ? getRecoveryDekWrapAad(userId) : getDekWrapAad(userId)
  const rawDek = await aesGcmDecryptBytes(kekCryptoKey, wrappedDekJson, aad)
  try {
    if (rawDek.byteLength !== 32) {
      throw new Error('Invalid unwrapped DEK length.')
    }
    return await importNonExtractableDek(rawDek)
  } finally {
    zeroBytes(rawDek)
  }
}

/**
 * Unwraps DEK with an authorized KEK (either old Master KEK or Recovery KEK) and immediately
 * re-wraps the same DEK under a new Master KEK (and optionally a rotated Recovery KEK).
 * Existing vault items remain intact without re-encrypting every record.
 */
export const rewrapDekEnvelope = async (params: {
  userId: string
  sourceKek: CryptoKey
  sourceMode: 'master' | 'recovery'
  sourceWrappedDekJson: string
  newMasterKek: CryptoKey
  newRecoveryKek?: CryptoKey
}): Promise<{
  dekCryptoKey: CryptoKey
  newWrappedDek: string
  newRecoveryWrappedDek?: string
}> => {
  const sourceAad = params.sourceMode === 'recovery'
    ? getRecoveryDekWrapAad(params.userId)
    : getDekWrapAad(params.userId)

  const rawDek = await aesGcmDecryptBytes(
    params.sourceKek,
    params.sourceWrappedDekJson,
    sourceAad
  )

  try {
    if (rawDek.byteLength !== 32) {
      throw new Error('Invalid unwrapped DEK length.')
    }

    const [newWrappedDek, newRecoveryWrappedDek, dekCryptoKey] = await Promise.all([
      aesGcmEncryptBytes(params.newMasterKek, rawDek, getDekWrapAad(params.userId)),
      params.newRecoveryKek
        ? aesGcmEncryptBytes(
            params.newRecoveryKek,
            rawDek,
            getRecoveryDekWrapAad(params.userId)
          )
        : Promise.resolve(undefined),
      importNonExtractableDek(rawDek)
    ])

    return {
      dekCryptoKey,
      newWrappedDek,
      newRecoveryWrappedDek
    }
  } finally {
    zeroBytes(rawDek)
  }
}

/**
 * Encrypts a full credential payload under the user's DEK with strict row+user AAD binding.
 */
export const encryptVaultItemPayload = async (
  dekCryptoKey: CryptoKey,
  userId: string,
  itemId: string,
  payload: DecryptedVaultItemPayload
): Promise<string> => {
  const encoded = textEncoder.encode(JSON.stringify(payload))
  try {
    return await aesGcmEncryptBytes(dekCryptoKey, encoded, getItemAad(userId, itemId))
  } finally {
    zeroBytes(encoded)
  }
}

/**
 * Decrypts and authenticates an item payload envelope; throws if AAD or GCM tag fails.
 */
export const decryptVaultItemPayload = async (
  dekCryptoKey: CryptoKey,
  userId: string,
  itemId: string,
  envelopeJson: string
): Promise<DecryptedVaultItemPayload> => {
  const plainBytes = await aesGcmDecryptBytes(
    dekCryptoKey,
    envelopeJson,
    getItemAad(userId, itemId)
  )
  try {
    const parsed = JSON.parse(textDecoder.decode(plainBytes)) as DecryptedVaultItemPayload
    return {
      title: String(parsed?.title || ''),
      username: String(parsed?.username || ''),
      password: String(parsed?.password || ''),
      url: parsed?.url ? String(parsed.url) : '',
      notes: parsed?.notes ? String(parsed.notes) : '',
      totpSecret: parsed?.totpSecret ? String(parsed.totpSecret) : '',
      customFields: Array.isArray(parsed?.customFields) ? parsed.customFields : []
    }
  } finally {
    zeroBytes(plainBytes)
  }
}
