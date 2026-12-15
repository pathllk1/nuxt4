import { computed, onScopeDispose, ref, watch } from 'vue'
import {
  DEFAULT_VAULT_KDF_PARAMS,
  evaluateMasterPasswordStrength,
  type DecryptedVaultItemPayload,
  type VaultCategory,
  type VaultEncryptedItemRecord,
  type VaultStatusResponse
} from '../../shared/utils/vault-schema'
import {
  createAndWrapNewDek,
  decryptVaultItemPayload,
  deriveMasterSecrets,
  deriveRecoverySecrets,
  encryptVaultItemPayload,
  generateFormattedRecoveryKey,
  generateRandomBytesBase64,
  rewrapDekEnvelope,
  unwrapDekCryptoKey
} from '../utils/vault-crypto'
import { useAuth } from './useAuth'

export interface DecryptedVaultItemView {
  id: string
  category: VaultCategory
  is_favorite: boolean
  created_at: string
  updated_at: string
  payload: DecryptedVaultItemPayload | null
  decryptFailed: boolean
}

const VAULT_IDLE_TIMEOUT_MS = 5 * 60 * 1000 // 5 minutes inactivity lock
const CLIPBOARD_CLEAR_MS = 30 * 1000 // 30 seconds clipboard hygiene

// Runtime DEK & KEK reside strictly in JS closure memory — never localStorage/sessionStorage/cookies.
let runtimeDekKey: CryptoKey | null = null
let runtimeVaultUserId: string | null = null
let idleIntervalHandle: ReturnType<typeof setInterval> | null = null
let clipboardClearTimeout: ReturnType<typeof setTimeout> | null = null

const vaultStatus = ref<VaultStatusResponse | null>(null)
const vaultItems = ref<DecryptedVaultItemView[]>([])
const isUnlockedInRam = ref(false)
const isLoadingStatus = ref(false)
const isBusy = ref(false)
const idleDeadlineMs = ref<number>(0)
const idleRemainingSec = ref<number>(0)

const clearIdleTimer = () => {
  if (idleIntervalHandle) {
    clearInterval(idleIntervalHandle)
    idleIntervalHandle = null
  }
  idleDeadlineMs.value = 0
  idleRemainingSec.value = 0
}

const wipeClientVaultMemory = () => {
  runtimeDekKey = null
  runtimeVaultUserId = null
  isUnlockedInRam.value = false
  vaultItems.value = []
  clearIdleTimer()
}

const extractApiErrorMessage = (err: any, fallback: string): string => {
  return (
    err?.data?.message ||
    err?.response?._data?.message ||
    err?.statusMessage ||
    err?.message ||
    fallback
  )
}

export const usePasswordVault = () => {
  const { user, apiFetch } = useAuth()

  const ownerUserId = computed(() => {
    const raw = user.value?.id || (user.value as any)?._id
    return raw ? String(raw).trim() : ''
  })

  const startOrResetIdleTimer = () => {
    if (!import.meta.client || !isUnlockedInRam.value) return
    idleDeadlineMs.value = Date.now() + VAULT_IDLE_TIMEOUT_MS
    idleRemainingSec.value = Math.ceil(VAULT_IDLE_TIMEOUT_MS / 1000)

    if (!idleIntervalHandle) {
      idleIntervalHandle = setInterval(() => {
        if (!isUnlockedInRam.value) {
          clearIdleTimer()
          return
        }
        const remMs = idleDeadlineMs.value - Date.now()
        if (remMs <= 0) {
          lockVault().catch(() => {})
        } else {
          idleRemainingSec.value = Math.ceil(remMs / 1000)
        }
      }, 1000)
    }
  }

  const touchActivity = () => {
    if (isUnlockedInRam.value) {
      startOrResetIdleTimer()
    }
  }

  const lockVault = async (): Promise<void> => {
    wipeClientVaultMemory()
    if (vaultStatus.value) {
      vaultStatus.value = { ...vaultStatus.value, unlocked: false }
    }
    if (import.meta.client && ownerUserId.value) {
      await apiFetch('/api/vault/lock', { method: 'POST' }).catch(() => {})
    }
  }

  // Automatically wipe RAM secrets if the logged-in ERP user logs out or switches
  watch(
    ownerUserId,
    (nextId) => {
      if (!nextId || (runtimeVaultUserId && runtimeVaultUserId !== nextId)) {
        wipeClientVaultMemory()
        vaultStatus.value = null
      }
    },
    { immediate: true }
  )

  if (import.meta.client) {
    const onBeforeUnload = () => {
      wipeClientVaultMemory()
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    onScopeDispose(() => {
      window.removeEventListener('beforeunload', onBeforeUnload)
    })
  }

  const refreshStatus = async (): Promise<VaultStatusResponse | null> => {
    if (!ownerUserId.value) return null
    isLoadingStatus.value = true
    try {
      const res = await apiFetch<VaultStatusResponse>('/api/vault/status', { method: 'GET' })
      vaultStatus.value = res
      // Zero-Knowledge invariant: if browser RAM lost the DEK (e.g. reload), keep vault locked locally
      if (!runtimeDekKey || runtimeVaultUserId !== ownerUserId.value || !res.unlocked) {
        if (isUnlockedInRam.value) {
          wipeClientVaultMemory()
        }
      }
      return res
    } finally {
      isLoadingStatus.value = false
    }
  }

  const loadAndDecryptItems = async (): Promise<void> => {
    const uid = ownerUserId.value
    const dek = runtimeDekKey
    if (!uid || !dek || runtimeVaultUserId !== uid) {
      throw new Error('Vault key is not unlocked in browser memory.')
    }

    const res = await apiFetch<{ items: VaultEncryptedItemRecord[] }>('/api/vault/items', {
      method: 'GET'
    })

    const decrypted: DecryptedVaultItemView[] = await Promise.all(
      (res.items || []).map(async (row) => {
        try {
          const payload = await decryptVaultItemPayload(dek, uid, row.id, row.encrypted_payload)
          return {
            id: row.id,
            category: row.category,
            is_favorite: row.is_favorite,
            created_at: row.created_at,
            updated_at: row.updated_at,
            payload,
            decryptFailed: false
          }
        } catch {
          return {
            id: row.id,
            category: row.category,
            is_favorite: row.is_favorite,
            created_at: row.created_at,
            updated_at: row.updated_at,
            payload: null,
            decryptFailed: true
          }
        }
      })
    )

    vaultItems.value = decrypted
    startOrResetIdleTimer()
  }

  const setupVault = async (masterPassword: string): Promise<{ recoveryKey: string }> => {
    const uid = ownerUserId.value
    if (!uid) throw new Error('You must be signed in to initialize your Password Vault.')

    const strength = evaluateMasterPasswordStrength(masterPassword)
    if (!strength.ok) {
      throw new Error(strength.feedback || 'Master Password does not meet security policy.')
    }

    isBusy.value = true
    try {
      const kdfSalt = generateRandomBytesBase64(32)
      const kdfParams = { ...DEFAULT_VAULT_KDF_PARAMS }
      const recoveryKey = generateFormattedRecoveryKey()

      const [masterSecrets, recoverySecrets] = await Promise.all([
        deriveMasterSecrets(masterPassword, kdfSalt, kdfParams, uid),
        deriveRecoverySecrets(recoveryKey, uid)
      ])

      const { dekCryptoKey, wrappedDek, recoveryWrappedDek } = await createAndWrapNewDek(
        uid,
        masterSecrets.kekCryptoKey,
        recoverySecrets.recoveryKekCryptoKey
      )

      try {
        await apiFetch('/api/vault/setup', {
          method: 'POST',
          body: {
            kdfSalt,
            kdfParams,
            authVerifier: masterSecrets.authVerifier,
            wrappedDek,
            recoveryVerifier: recoverySecrets.recoveryVerifier,
            recoveryWrappedDek
          }
        })
      } catch (err: any) {
        throw new Error(extractApiErrorMessage(err, 'Failed to initialize Password Vault.'))
      }

      runtimeDekKey = dekCryptoKey
      runtimeVaultUserId = uid
      isUnlockedInRam.value = true
      vaultItems.value = []
      await refreshStatus()
      startOrResetIdleTimer()

      return { recoveryKey }
    } finally {
      isBusy.value = false
    }
  }

  const unlockVault = async (masterPassword: string): Promise<void> => {
    const uid = ownerUserId.value
    if (!uid) throw new Error('You must be signed in to unlock your Password Vault.')
    if (!masterPassword) throw new Error('Enter your Vault Master Password.')

    isBusy.value = true
    try {
      let status = vaultStatus.value
      if (!status || !status.initialized || !status.kdfSalt || !status.kdfParams) {
        status = await refreshStatus()
      }
      if (!status?.initialized || !status.kdfSalt || !status.kdfParams) {
        throw new Error('Password Vault has not been set up yet.')
      }

      const { authVerifier, kekCryptoKey } = await deriveMasterSecrets(
        masterPassword,
        status.kdfSalt,
        status.kdfParams,
        uid
      )

      let unlockRes: { unlocked: boolean; wrappedDek: string; vaultVersion: number }
      try {
        unlockRes = await apiFetch('/api/vault/unlock', {
          method: 'POST',
          body: { authVerifier }
        })
      } catch (err: any) {
        await refreshStatus().catch(() => {})
        throw new Error(extractApiErrorMessage(err, 'Failed to unlock Password Vault.'))
      }

      const dekCryptoKey = await unwrapDekCryptoKey(
        uid,
        kekCryptoKey,
        unlockRes.wrappedDek,
        'master'
      )

      runtimeDekKey = dekCryptoKey
      runtimeVaultUserId = uid
      isUnlockedInRam.value = true
      await refreshStatus()
      await loadAndDecryptItems()
    } finally {
      isBusy.value = false
    }
  }

  const recoverAndResetMasterPassword = async (params: {
    recoveryKey: string
    newMasterPassword: string
    rotateRecoveryKey?: boolean
  }): Promise<{ newRecoveryKey?: string }> => {
    const uid = ownerUserId.value
    if (!uid) throw new Error('You must be signed in to recover your Password Vault.')

    const strength = evaluateMasterPasswordStrength(params.newMasterPassword)
    if (!strength.ok) {
      throw new Error(strength.feedback || 'New Master Password does not meet security policy.')
    }

    isBusy.value = true
    try {
      const recoverySecrets = await deriveRecoverySecrets(params.recoveryKey, uid)

      let beginRes: { recoveryVerified: boolean; recoveryWrappedDek: string }
      try {
        beginRes = await apiFetch('/api/vault/recover-begin', {
          method: 'POST',
          body: { recoveryVerifier: recoverySecrets.recoveryVerifier }
        })
      } catch (err: any) {
        await refreshStatus().catch(() => {})
        throw new Error(extractApiErrorMessage(err, 'Recovery Key verification failed.'))
      }

      const newSalt = generateRandomBytesBase64(32)
      const newKdfParams = { ...DEFAULT_VAULT_KDF_PARAMS }
      const newMasterSecrets = await deriveMasterSecrets(
        params.newMasterPassword,
        newSalt,
        newKdfParams,
        uid
      )

      let rotatedRecoveryKey: string | undefined
      let rotatedRecoverySecrets:
        | { recoveryVerifier: string; recoveryKekCryptoKey: CryptoKey }
        | undefined

      if (params.rotateRecoveryKey) {
        rotatedRecoveryKey = generateFormattedRecoveryKey()
        rotatedRecoverySecrets = await deriveRecoverySecrets(rotatedRecoveryKey, uid)
      }

      const rewrapped = await rewrapDekEnvelope({
        userId: uid,
        sourceKek: recoverySecrets.recoveryKekCryptoKey,
        sourceMode: 'recovery',
        sourceWrappedDekJson: beginRes.recoveryWrappedDek,
        newMasterKek: newMasterSecrets.kekCryptoKey,
        newRecoveryKek: rotatedRecoverySecrets?.recoveryKekCryptoKey
      })

      try {
        await apiFetch('/api/vault/recover-complete', {
          method: 'POST',
          body: {
            kdfSalt: newSalt,
            kdfParams: newKdfParams,
            newAuthVerifier: newMasterSecrets.authVerifier,
            newWrappedDek: rewrapped.newWrappedDek,
            ...(rotatedRecoverySecrets && rewrapped.newRecoveryWrappedDek
              ? {
                  newRecoveryVerifier: rotatedRecoverySecrets.recoveryVerifier,
                  newRecoveryWrappedDek: rewrapped.newRecoveryWrappedDek
                }
              : {})
          }
        })
      } catch (err: any) {
        throw new Error(extractApiErrorMessage(err, 'Failed to complete vault recovery.'))
      }

      runtimeDekKey = rewrapped.dekCryptoKey
      runtimeVaultUserId = uid
      isUnlockedInRam.value = true
      await refreshStatus()
      await loadAndDecryptItems()

      return { newRecoveryKey: rotatedRecoveryKey }
    } finally {
      isBusy.value = false
    }
  }

  const rotateMasterPassword = async (params: {
    currentMasterPassword: string
    newMasterPassword: string
    rotateRecoveryKey?: boolean
  }): Promise<{ newRecoveryKey?: string }> => {
    const uid = ownerUserId.value
    if (!uid || !isUnlockedInRam.value) {
      throw new Error('Unlock your Password Vault before changing the Master Password.')
    }

    const strength = evaluateMasterPasswordStrength(params.newMasterPassword)
    if (!strength.ok) {
      throw new Error(strength.feedback || 'New Master Password does not meet security policy.')
    }

    isBusy.value = true
    try {
      const status = await refreshStatus()
      if (!status?.kdfSalt || !status?.kdfParams) {
        throw new Error('Unable to load vault cryptographic parameters.')
      }

      const currentSecrets = await deriveMasterSecrets(
        params.currentMasterPassword,
        status.kdfSalt,
        status.kdfParams,
        uid
      )

      let unlockCheck: { wrappedDek: string }
      try {
        unlockCheck = await apiFetch('/api/vault/unlock', {
          method: 'POST',
          body: { authVerifier: currentSecrets.authVerifier }
        })
      } catch (err: any) {
        throw new Error(extractApiErrorMessage(err, 'Current Master Password is incorrect.'))
      }

      const newSalt = generateRandomBytesBase64(32)
      const newKdfParams = { ...DEFAULT_VAULT_KDF_PARAMS }
      const newMasterSecrets = await deriveMasterSecrets(
        params.newMasterPassword,
        newSalt,
        newKdfParams,
        uid
      )

      let rotatedRecoveryKey: string | undefined
      let rotatedRecoverySecrets:
        | { recoveryVerifier: string; recoveryKekCryptoKey: CryptoKey }
        | undefined

      if (params.rotateRecoveryKey) {
        rotatedRecoveryKey = generateFormattedRecoveryKey()
        rotatedRecoverySecrets = await deriveRecoverySecrets(rotatedRecoveryKey, uid)
      }

      const rewrapped = await rewrapDekEnvelope({
        userId: uid,
        sourceKek: currentSecrets.kekCryptoKey,
        sourceMode: 'master',
        sourceWrappedDekJson: unlockCheck.wrappedDek,
        newMasterKek: newMasterSecrets.kekCryptoKey,
        newRecoveryKek: rotatedRecoverySecrets?.recoveryKekCryptoKey
      })

      try {
        await apiFetch('/api/vault/rotate-master', {
          method: 'POST',
          body: {
            currentAuthVerifier: currentSecrets.authVerifier,
            kdfSalt: newSalt,
            kdfParams: newKdfParams,
            newAuthVerifier: newMasterSecrets.authVerifier,
            newWrappedDek: rewrapped.newWrappedDek,
            ...(rotatedRecoverySecrets && rewrapped.newRecoveryWrappedDek
              ? {
                  newRecoveryVerifier: rotatedRecoverySecrets.recoveryVerifier,
                  newRecoveryWrappedDek: rewrapped.newRecoveryWrappedDek
                }
              : {})
          }
        })
      } catch (err: any) {
        throw new Error(extractApiErrorMessage(err, 'Failed to rotate Master Password.'))
      }

      runtimeDekKey = rewrapped.dekCryptoKey
      runtimeVaultUserId = uid
      isUnlockedInRam.value = true
      await refreshStatus()
      startOrResetIdleTimer()

      return { newRecoveryKey: rotatedRecoveryKey }
    } finally {
      isBusy.value = false
    }
  }

  const createItem = async (input: {
    category: VaultCategory
    isFavorite: boolean
    payload: DecryptedVaultItemPayload
  }): Promise<DecryptedVaultItemView> => {
    const uid = ownerUserId.value
    const dek = runtimeDekKey
    if (!uid || !dek || runtimeVaultUserId !== uid) {
      throw new Error('Password Vault is locked.')
    }

    isBusy.value = true
    try {
      const id = globalThis.crypto.randomUUID()
      const encryptedPayload = await encryptVaultItemPayload(dek, uid, id, input.payload)
      const res = await apiFetch<{ item: VaultEncryptedItemRecord }>('/api/vault/items', {
        method: 'POST',
        body: {
          id,
          category: input.category,
          isFavorite: input.isFavorite,
          encryptedPayload
        }
      })

      const view: DecryptedVaultItemView = {
        id: res.item.id,
        category: res.item.category,
        is_favorite: res.item.is_favorite,
        created_at: res.item.created_at,
        updated_at: res.item.updated_at,
        payload: input.payload,
        decryptFailed: false
      }

      vaultItems.value = [view, ...vaultItems.value]
      startOrResetIdleTimer()
      return view
    } catch (err: any) {
      throw new Error(extractApiErrorMessage(err, 'Failed to save encrypted entry.'))
    } finally {
      isBusy.value = false
    }
  }

  const updateItem = async (
    id: string,
    input: {
      category?: VaultCategory
      isFavorite?: boolean
      payload?: DecryptedVaultItemPayload
    }
  ): Promise<DecryptedVaultItemView> => {
    const uid = ownerUserId.value
    const dek = runtimeDekKey
    if (!uid || !dek || runtimeVaultUserId !== uid) {
      throw new Error('Password Vault is locked.')
    }

    isBusy.value = true
    try {
      const body: Record<string, unknown> = {}
      if (input.category !== undefined) body.category = input.category
      if (input.isFavorite !== undefined) body.isFavorite = input.isFavorite
      if (input.payload !== undefined) {
        body.encryptedPayload = await encryptVaultItemPayload(dek, uid, id, input.payload)
      }

      const res = await apiFetch<{ item: VaultEncryptedItemRecord }>(`/api/vault/items/${id}`, {
        method: 'PATCH',
        body
      })

      const existing = vaultItems.value.find(v => v.id === id)
      const updatedView: DecryptedVaultItemView = {
        id: res.item.id,
        category: res.item.category,
        is_favorite: res.item.is_favorite,
        created_at: res.item.created_at,
        updated_at: res.item.updated_at,
        payload: input.payload ?? existing?.payload ?? null,
        decryptFailed: false
      }

      vaultItems.value = vaultItems.value
        .map(v => (v.id === id ? updatedView : v))
        .sort((a, b) => {
          if (a.is_favorite !== b.is_favorite) return a.is_favorite ? -1 : 1
          return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
        })

      startOrResetIdleTimer()
      return updatedView
    } catch (err: any) {
      throw new Error(extractApiErrorMessage(err, 'Failed to update encrypted entry.'))
    } finally {
      isBusy.value = false
    }
  }

  const deleteItem = async (id: string): Promise<void> => {
    const uid = ownerUserId.value
    if (!uid || !isUnlockedInRam.value) {
      throw new Error('Password Vault is locked.')
    }

    isBusy.value = true
    try {
      await apiFetch(`/api/vault/items/${id}`, { method: 'DELETE' })
      vaultItems.value = vaultItems.value.filter(v => v.id !== id)
      startOrResetIdleTimer()
    } catch (err: any) {
      throw new Error(extractApiErrorMessage(err, 'Failed to delete vault entry.'))
    } finally {
      isBusy.value = false
    }
  }

  const copySecretWithAutoClear = async (value: string): Promise<void> => {
    if (!import.meta.client || !navigator?.clipboard?.writeText) {
      throw new Error('Clipboard API is unavailable in this browser context.')
    }
    await navigator.clipboard.writeText(value)
    if (clipboardClearTimeout) clearTimeout(clipboardClearTimeout)
    clipboardClearTimeout = setTimeout(() => {
      navigator.clipboard.writeText('').catch(() => {})
      clipboardClearTimeout = null
    }, CLIPBOARD_CLEAR_MS)
    startOrResetIdleTimer()
  }

  return {
    ownerUserId,
    status: vaultStatus,
    items: vaultItems,
    isUnlocked: isUnlockedInRam,
    isLoadingStatus,
    isBusy,
    idleRemainingSec,
    refreshStatus,
    loadAndDecryptItems,
    setupVault,
    unlockVault,
    lockVault,
    recoverAndResetMasterPassword,
    rotateMasterPassword,
    createItem,
    updateItem,
    deleteItem,
    copySecretWithAutoClear,
    touchActivity
  }
}
