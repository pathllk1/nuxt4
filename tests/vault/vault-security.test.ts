import assert from 'node:assert/strict'
import {
  DEFAULT_VAULT_KDF_PARAMS,
  evaluateMasterPasswordStrength,
  generateStrongPassword,
  isUuidV4,
  isValidAesGcmEnvelopeString,
  isValidVerifierInput,
  type DecryptedVaultItemPayload
} from '../../shared/utils/vault-schema'
import {
  createAndWrapNewDek,
  decryptVaultItemPayload,
  deriveMasterSecrets,
  deriveRecoverySecrets,
  encryptVaultItemPayload,
  generateFormattedRecoveryKey,
  generateRandomBytesBase64,
  normalizeRecoveryKey,
  rewrapDekEnvelope,
  unwrapDekCryptoKey
} from '../../app/utils/vault-crypto'
import { hashPassword, verifyPassword } from '../../server/utils/crypto-hash'

async function runTests() {
  console.log('Running Zero-Knowledge Password Vault security suite...')

  // 1. Password strength policy
  assert.equal(evaluateMasterPasswordStrength('short1!A').ok, false, 'Reject < 12 chars')
  assert.equal(evaluateMasterPasswordStrength('Password1234!@#').ok, false, 'Reject dictionary substring')
  assert.equal(evaluateMasterPasswordStrength('AAAAbbbb1111!@#').ok, false, 'Reject 4+ repeated chars')
  assert.equal(evaluateMasterPasswordStrength('alllowercase123!').ok, false, 'Reject missing uppercase')
  const strong = evaluateMasterPasswordStrength('K9$mP2x!Lq7#vN4zW8')
  assert.equal(strong.ok, true, 'Accept strong 18-char password')
  assert.equal(strong.label, 'Enterprise Grade')

  // 2. CSPRNG password generator
  const gen = generateStrongPassword({
    length: 24,
    uppercase: true,
    lowercase: true,
    digits: true,
    symbols: true,
    avoidAmbiguous: true
  })
  assert.equal(gen.length, 24)
  assert.equal(/[0O1lI]/.test(gen), false, 'Should exclude ambiguous characters')
  assert.equal(evaluateMasterPasswordStrength(gen).ok, true, 'Generated password meets strength policy')

  // 3. Recovery key formatting & canonicalization
  const rk = generateFormattedRecoveryKey()
  assert.match(rk, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){7}$/)
  const rkNorm = normalizeRecoveryKey(`  ${rk.toLowerCase()}  `)
  assert.equal(rkNorm.length, 32)

  // 4. Schema validators
  assert.equal(isUuidV4('550e8400-e29b-41d4-a716-446655440000'), true)
  assert.equal(isUuidV4('not-a-uuid'), false)
  assert.equal(isValidVerifierInput('bad'), false)

  // 5. Full Zero-Knowledge setup -> encrypt -> lock/unlock -> tamper rejection -> recovery rotation
  const userId = '67a1234567890abcdef12345'
  const otherUserId = '67a1234567890abcdef99999'
  const salt = generateRandomBytesBase64(32)
  const masterPw = 'Vau1t#Ent3rpr1s3$2026'

  const masterSecrets = await deriveMasterSecrets(
    masterPw,
    salt,
    DEFAULT_VAULT_KDF_PARAMS,
    userId
  )
  const recoverySecrets = await deriveRecoverySecrets(rk, userId)

  assert.equal(isValidVerifierInput(masterSecrets.authVerifier), true)
  assert.equal(isValidVerifierInput(recoverySecrets.recoveryVerifier), true)
  assert.notEqual(masterSecrets.authVerifier, recoverySecrets.recoveryVerifier)

  const { dekCryptoKey, wrappedDek, recoveryWrappedDek } = await createAndWrapNewDek(
    userId,
    masterSecrets.kekCryptoKey,
    recoverySecrets.recoveryKekCryptoKey
  )
  assert.equal(isValidAesGcmEnvelopeString(wrappedDek), true)
  assert.equal(isValidAesGcmEnvelopeString(recoveryWrappedDek), true)

  // Server verifies verifier without ever knowing masterPw
  const storedAuthHash = await hashPassword(masterSecrets.authVerifier)
  assert.equal(await verifyPassword(masterSecrets.authVerifier, storedAuthHash), true)
  assert.equal(await verifyPassword(recoverySecrets.recoveryVerifier, storedAuthHash), false)

  // Encrypt an entry with itemId AAD binding
  const itemId = '550e8400-e29b-41d4-a716-446655440000'
  const payload: DecryptedVaultItemPayload = {
    title: 'GST Portal Login',
    username: 'tax_admin_01',
    password: 'S3cur3!Gst#Password99',
    url: 'https://services.gst.gov.in',
    notes: 'FY 2026-27 DSC signing account',
    totpSecret: 'JBSWY3DPEHPK3PXP',
    customFields: [{ label: 'DSC PIN', value: '849201', hidden: true }]
  }

  const envelope = await encryptVaultItemPayload(dekCryptoKey, userId, itemId, payload)
  assert.equal(isValidAesGcmEnvelopeString(envelope), true)
  assert.equal(envelope.includes('GST Portal'), false, 'Ciphertext must not leak plaintext')
  assert.equal(envelope.includes('S3cur3!Gst'), false, 'Ciphertext must not leak password')

  // Decrypt via freshly unwrapped DEK
  const unwrappedDek = await unwrapDekCryptoKey(userId, masterSecrets.kekCryptoKey, wrappedDek, 'master')
  const decrypted = await decryptVaultItemPayload(unwrappedDek, userId, itemId, envelope)
  assert.deepEqual(decrypted, payload)

  // Tamper / AAD tests
  await assert.rejects(
    () => decryptVaultItemPayload(unwrappedDek, otherUserId, itemId, envelope),
    'Cross-user AAD mismatch must fail authentication'
  )
  await assert.rejects(
    () => decryptVaultItemPayload(unwrappedDek, userId, '550e8400-e29b-41d4-a716-446655440001', envelope),
    'Cross-row itemId swap must fail authentication'
  )

  const tampered = JSON.parse(envelope)
  const buf = Buffer.from(tampered.ct, 'base64')
  buf[0] = (buf[0] || 0) ^ 0xff
  tampered.ct = buf.toString('base64')
  await assert.rejects(
    () => decryptVaultItemPayload(unwrappedDek, userId, itemId, JSON.stringify(tampered)),
    'Bit-flipped ciphertext must fail AES-GCM tag check'
  )

  // Wrong password must fail unwrap
  const wrongSecrets = await deriveMasterSecrets(
    'Wr0ng!Password#9999',
    salt,
    DEFAULT_VAULT_KDF_PARAMS,
    userId
  )
  await assert.rejects(
    () => unwrapDekCryptoKey(userId, wrongSecrets.kekCryptoKey, wrappedDek, 'master'),
    'Wrong Master Password must fail DEK unwrap'
  )

  // Recovery flow resets Master Password while preserving existing encrypted item decryption
  const newSalt = generateRandomBytesBase64(32)
  const newMasterPw = 'N3w!R3cov3red#Mast3r$2026'
  const newMasterSecrets = await deriveMasterSecrets(
    newMasterPw,
    newSalt,
    DEFAULT_VAULT_KDF_PARAMS,
    userId
  )
  const rotated = await rewrapDekEnvelope({
    userId,
    sourceKek: recoverySecrets.recoveryKekCryptoKey,
    sourceMode: 'recovery',
    sourceWrappedDekJson: recoveryWrappedDek,
    newMasterKek: newMasterSecrets.kekCryptoKey
  })

  const postRecoveryDek = await unwrapDekCryptoKey(
    userId,
    newMasterSecrets.kekCryptoKey,
    rotated.newWrappedDek,
    'master'
  )
  const decryptedAfterRecovery = await decryptVaultItemPayload(
    postRecoveryDek,
    userId,
    itemId,
    envelope
  )
  assert.deepEqual(decryptedAfterRecovery, payload, 'Items remain readable after recovery rotation')

  console.log('ALL ZERO-KNOWLEDGE PASSWORD VAULT SECURITY TESTS PASSED (100%)')
}

runTests().catch((err) => {
  console.error('Vault security test failed:', err)
  process.exit(1)
})
