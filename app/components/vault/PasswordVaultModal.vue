<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  evaluateMasterPasswordStrength,
  generateStrongPassword,
  type DecryptedVaultItemPayload,
  type PasswordGeneratorOptions,
  type VaultCategory,
  type VaultCustomField
} from '../../../shared/utils/vault-schema'
import { usePasswordVault, type DecryptedVaultItemView } from '../../composables/usePasswordVault'
import { useAuth } from '../../composables/useAuth'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
}>()

const openModel = computed({
  get: () => props.open,
  set: (v: boolean) => emit('update:open', v)
})

const { user } = useAuth()
const vault = usePasswordVault()

const errorMsg = ref<string | null>(null)
const noticeMsg = ref<string | null>(null)

// Setup state
const setupMasterPassword = ref('')
const setupConfirmPassword = ref('')
const showSetupPassword = ref(false)
const generatedRecoveryKey = ref<string | null>(null)
const recoveryConfirmed = ref(false)

// Unlock & Recovery state
const lockMode = ref<'unlock' | 'recover'>('unlock')
const unlockPassword = ref('')
const showUnlockPassword = ref(false)
const recoverKeyInput = ref('')
const recoverNewPassword = ref('')
const recoverConfirmPassword = ref('')
const showRecoverPassword = ref(false)
const recoverRotateKey = ref(true)

// Rotate Master Password drawer
const showRotatePanel = ref(false)
const rotateCurrentPassword = ref('')
const rotateNewPassword = ref('')
const rotateConfirmPassword = ref('')
const rotateRecoveryAlso = ref(false)

// Workspace state
const searchQuery = ref('')
const selectedFilter = ref<'ALL' | 'FAVORITES' | VaultCategory>('ALL')
const selectedItemId = ref<string | null>(null)
const isEditing = ref(false)
const editingId = ref<string | null>(null)
const confirmDeleteId = ref<string | null>(null)

// Timed Reveal (15s auto-mask)
const revealedSecretIds = ref<Record<string, boolean>>({})
let revealTimers = new Map<string, ReturnType<typeof setTimeout>>()

// Password generator popover/drawer
const showGenerator = ref(false)
const generatorOpts = reactive<PasswordGeneratorOptions>({
  length: 20,
  uppercase: true,
  lowercase: true,
  digits: true,
  symbols: true,
  avoidAmbiguous: true
})
const generatedPreview = ref('')

// Credential editor form
const itemForm = reactive<{
  category: VaultCategory
  isFavorite: boolean
  title: string
  username: string
  password: string
  url: string
  totpSecret: string
  notes: string
  customFields: VaultCustomField[]
}>({
  category: 'GENERAL',
  isFavorite: false,
  title: '',
  username: '',
  password: '',
  url: '',
  totpSecret: '',
  notes: '',
  customFields: []
})
const showEditorPassword = ref(false)

const setupStrength = computed(() => evaluateMasterPasswordStrength(setupMasterPassword.value))
const recoverStrength = computed(() => evaluateMasterPasswordStrength(recoverNewPassword.value))
const rotateStrength = computed(() => evaluateMasterPasswordStrength(rotateNewPassword.value))

const formattedCountdown = computed(() => {
  const s = Math.max(0, vault.idleRemainingSec.value)
  const mins = Math.floor(s / 60)
  const secs = s % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
})

const activeLockoutMessage = computed(() => {
  const lockedUntil = vault.status.value?.lockedUntil
  if (!lockedUntil) return null
  const diffMs = new Date(lockedUntil).getTime() - Date.now()
  if (diffMs <= 0) return null
  const mins = Math.ceil(diffMs / 60_000)
  return `Vault temporarily locked after repeated failures. Try again in ~${mins} min.`
})

const filteredItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return vault.items.value.filter((item) => {
    if (selectedFilter.value === 'FAVORITES' && !item.is_favorite) return false
    if (
      selectedFilter.value !== 'ALL' &&
      selectedFilter.value !== 'FAVORITES' &&
      item.category !== selectedFilter.value
    ) {
      return false
    }
    if (!q) return true
    if (!item.payload) return false
    return (
      item.payload.title.toLowerCase().includes(q) ||
      item.payload.username.toLowerCase().includes(q) ||
      (item.payload.url || '').toLowerCase().includes(q) ||
      (item.payload.notes || '').toLowerCase().includes(q)
    )
  })
})

const selectedItem = computed<DecryptedVaultItemView | null>(() => {
  if (!selectedItemId.value) return filteredItems.value[0] || null
  return (
    vault.items.value.find(i => i.id === selectedItemId.value) ||
    filteredItems.value[0] ||
    null
  )
})

const isSafeExternalUrl = (raw?: string): boolean => {
  if (!raw) return false
  const trimmed = raw.trim()
  return trimmed.startsWith('https://') || trimmed.startsWith('http://')
}

const clearAllRevealTimers = () => {
  for (const t of revealTimers.values()) clearTimeout(t)
  revealTimers.clear()
  revealedSecretIds.value = {}
}

const toggleTimedReveal = (key: string) => {
  vault.touchActivity()
  const currentlyOpen = !!revealedSecretIds.value[key]
  const existing = revealTimers.get(key)
  if (existing) {
    clearTimeout(existing)
    revealTimers.delete(key)
  }

  if (currentlyOpen) {
    revealedSecretIds.value = { ...revealedSecretIds.value, [key]: false }
    return
  }

  revealedSecretIds.value = { ...revealedSecretIds.value, [key]: true }
  const timer = setTimeout(() => {
    revealedSecretIds.value = { ...revealedSecretIds.value, [key]: false }
    revealTimers.delete(key)
  }, 15_000)
  revealTimers.set(key, timer)
}

const showTempNotice = (msg: string) => {
  noticeMsg.value = msg
  setTimeout(() => {
    if (noticeMsg.value === msg) noticeMsg.value = null
  }, 3500)
}

const handleCopy = async (val: string, label: string) => {
  try {
    await vault.copySecretWithAutoClear(val)
    showTempNotice(`${label} copied (clipboard clears in 30s).`)
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to copy to clipboard.'
  }
}

const resetSensitiveLocalForms = () => {
  setupMasterPassword.value = ''
  setupConfirmPassword.value = ''
  unlockPassword.value = ''
  recoverKeyInput.value = ''
  recoverNewPassword.value = ''
  recoverConfirmPassword.value = ''
  rotateCurrentPassword.value = ''
  rotateNewPassword.value = ''
  rotateConfirmPassword.value = ''
  clearAllRevealTimers()
}

watch(
  () => props.open,
  async (isOpen) => {
    errorMsg.value = null
    noticeMsg.value = null
    if (isOpen) {
      await vault.refreshStatus().catch((err: any) => {
        errorMsg.value = err?.message || 'Failed to inspect Password Vault status.'
      })
      if (vault.isUnlocked.value) {
        await vault.loadAndDecryptItems().catch(() => {})
      }
    } else {
      resetSensitiveLocalForms()
      isEditing.value = false
      showRotatePanel.value = false
      confirmDeleteId.value = null
    }
  }
)

watch(
  () => vault.isUnlocked.value,
  (unlocked) => {
    if (!unlocked) {
      resetSensitiveLocalForms()
      isEditing.value = false
      showRotatePanel.value = false
    }
  }
)

onBeforeUnmount(() => {
  clearAllRevealTimers()
  resetSensitiveLocalForms()
})

const onSetupSubmit = async () => {
  errorMsg.value = null
  if (!setupStrength.value.ok) {
    errorMsg.value = setupStrength.value.feedback || 'Master Password is too weak.'
    return
  }
  if (setupMasterPassword.value !== setupConfirmPassword.value) {
    errorMsg.value = 'Master Passwords do not match.'
    return
  }

  try {
    const res = await vault.setupVault(setupMasterPassword.value)
    generatedRecoveryKey.value = res.recoveryKey
    recoveryConfirmed.value = false
    setupMasterPassword.value = ''
    setupConfirmPassword.value = ''
  } catch (err: any) {
    errorMsg.value = err?.message || 'Vault initialization failed.'
  }
}

const downloadRecoveryKit = () => {
  if (!generatedRecoveryKey.value) return
  const lines = [
    '============================================================',
    '  PERSONAL PASSWORD VAULT - EMERGENCY RECOVERY KIT',
    '============================================================',
    `Account User ID : ${vault.ownerUserId.value}`,
    `Account Email   : ${user.value?.email || 'N/A'}`,
    `Generated At    : ${new Date().toISOString()}`,
    '',
    'EMERGENCY RECOVERY KEY:',
    `  ${generatedRecoveryKey.value}`,
    '',
    'IMPORTANT SECURITY NOTES:',
    '1. This vault uses True Zero-Knowledge Argon2id + AES-256-GCM encryption.',
    '2. If you forget your Master Password, ONLY this Recovery Key can',
    '   unwrap your encryption key and reset your Master Password.',
    '3. Keep this document offline or in a secure physical/encrypted backup.',
    '============================================================',
    ''
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `password-vault-recovery-kit-${new Date().toISOString().slice(0, 10)}.txt`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  showTempNotice('Recovery Kit downloaded.')
}

const dismissRecoveryScreen = async () => {
  generatedRecoveryKey.value = null
  recoveryConfirmed.value = false
  await vault.loadAndDecryptItems().catch(() => {})
}

const onUnlockSubmit = async () => {
  errorMsg.value = null
  try {
    await vault.unlockVault(unlockPassword.value)
    unlockPassword.value = ''
  } catch (err: any) {
    errorMsg.value = err?.message || 'Unable to unlock vault.'
  }
}

const onRecoverSubmit = async () => {
  errorMsg.value = null
  if (!recoverStrength.value.ok) {
    errorMsg.value = recoverStrength.value.feedback || 'New Master Password does not meet policy.'
    return
  }
  if (recoverNewPassword.value !== recoverConfirmPassword.value) {
    errorMsg.value = 'New Master Passwords do not match.'
    return
  }

  try {
    const res = await vault.recoverAndResetMasterPassword({
      recoveryKey: recoverKeyInput.value,
      newMasterPassword: recoverNewPassword.value,
      rotateRecoveryKey: recoverRotateKey.value
    })
    recoverKeyInput.value = ''
    recoverNewPassword.value = ''
    recoverConfirmPassword.value = ''
    lockMode.value = 'unlock'
    if (res.newRecoveryKey) {
      generatedRecoveryKey.value = res.newRecoveryKey
      recoveryConfirmed.value = false
    } else {
      showTempNotice('Vault recovered and unlocked cleanly.')
    }
  } catch (err: any) {
    errorMsg.value = err?.message || 'Vault recovery failed.'
  }
}

const onRotateMasterSubmit = async () => {
  errorMsg.value = null
  if (!rotateStrength.value.ok) {
    errorMsg.value = rotateStrength.value.feedback || 'New Master Password does not meet policy.'
    return
  }
  if (rotateNewPassword.value !== rotateConfirmPassword.value) {
    errorMsg.value = 'New Master Passwords do not match.'
    return
  }

  try {
    const res = await vault.rotateMasterPassword({
      currentMasterPassword: rotateCurrentPassword.value,
      newMasterPassword: rotateNewPassword.value,
      rotateRecoveryKey: rotateRecoveryAlso.value
    })
    rotateCurrentPassword.value = ''
    rotateNewPassword.value = ''
    rotateConfirmPassword.value = ''
    showRotatePanel.value = false
    if (res.newRecoveryKey) {
      generatedRecoveryKey.value = res.newRecoveryKey
      recoveryConfirmed.value = false
    } else {
      showTempNotice('Master Password rotated cleanly. All records remain encrypted intact.')
    }
  } catch (err: any) {
    errorMsg.value = err?.message || 'Master Password rotation failed.'
  }
}

const refreshGeneratedPassword = () => {
  generatedPreview.value = generateStrongPassword({ ...generatorOpts })
}

const openAddForm = () => {
  vault.touchActivity()
  editingId.value = null
  itemForm.category = selectedFilter.value !== 'ALL' && selectedFilter.value !== 'FAVORITES'
    ? selectedFilter.value
    : 'GENERAL'
  itemForm.isFavorite = false
  itemForm.title = ''
  itemForm.username = ''
  itemForm.password = generateStrongPassword({ ...generatorOpts })
  itemForm.url = ''
  itemForm.totpSecret = ''
  itemForm.notes = ''
  itemForm.customFields = []
  showEditorPassword.value = false
  showGenerator.value = false
  isEditing.value = true
  errorMsg.value = null
}

const openEditForm = (item: DecryptedVaultItemView) => {
  if (!item.payload) return
  vault.touchActivity()
  editingId.value = item.id
  itemForm.category = item.category
  itemForm.isFavorite = item.is_favorite
  itemForm.title = item.payload.title
  itemForm.username = item.payload.username
  itemForm.password = item.payload.password
  itemForm.url = item.payload.url || ''
  itemForm.totpSecret = item.payload.totpSecret || ''
  itemForm.notes = item.payload.notes || ''
  itemForm.customFields = (item.payload.customFields || []).map(f => ({ ...f }))
  showEditorPassword.value = false
  showGenerator.value = false
  isEditing.value = true
  errorMsg.value = null
}

const addCustomField = () => {
  itemForm.customFields.push({ label: '', value: '', hidden: false })
}

const removeCustomField = (idx: number) => {
  itemForm.customFields.splice(idx, 1)
}

const applyGeneratedPassword = () => {
  if (!generatedPreview.value) refreshGeneratedPassword()
  itemForm.password = generatedPreview.value
  showGenerator.value = false
  vault.touchActivity()
}

const saveItemForm = async () => {
  errorMsg.value = null
  if (!itemForm.title.trim()) {
    errorMsg.value = 'Title / Service Name is required.'
    return
  }
  if (!itemForm.username.trim()) {
    errorMsg.value = 'Username / Login ID is required.'
    return
  }
  if (!itemForm.password) {
    errorMsg.value = 'Password / Secret is required.'
    return
  }

  const cleanPayload: DecryptedVaultItemPayload = {
    title: itemForm.title.trim(),
    username: itemForm.username.trim(),
    password: itemForm.password,
    url: itemForm.url.trim() || undefined,
    totpSecret: itemForm.totpSecret.trim() || undefined,
    notes: itemForm.notes.trim() || undefined,
    customFields: itemForm.customFields
      .filter(f => f.label.trim() && f.value.trim())
      .map(f => ({ label: f.label.trim(), value: f.value, hidden: !!f.hidden }))
  }

  try {
    if (editingId.value) {
      const updated = await vault.updateItem(editingId.value, {
        category: itemForm.category,
        isFavorite: itemForm.isFavorite,
        payload: cleanPayload
      })
      selectedItemId.value = updated.id
      showTempNotice('Encrypted credential updated.')
    } else {
      const created = await vault.createItem({
        category: itemForm.category,
        isFavorite: itemForm.isFavorite,
        payload: cleanPayload
      })
      selectedItemId.value = created.id
      showTempNotice('Encrypted credential stored in Supabase Vault.')
    }
    isEditing.value = false
    editingId.value = null
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to save credential.'
  }
}

const onToggleFavorite = async (item: DecryptedVaultItemView) => {
  try {
    await vault.updateItem(item.id, { isFavorite: !item.is_favorite })
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to update favorite status.'
  }
}

const onDeleteConfirmed = async (id: string) => {
  try {
    await vault.deleteItem(id)
    confirmDeleteId.value = null
    if (selectedItemId.value === id) {
      selectedItemId.value = null
    }
    showTempNotice('Credential permanently deleted.')
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to delete credential.'
  }
}
</script>

<template>
  <UModal v-model:open="openModel" :ui="{ content: 'w-full sm:max-w-5xl' }">
    <template #content>
      <div
        class="flex max-h-[88vh] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700/80 dark:bg-slate-950 dark:text-slate-100"
        @mousemove="vault.touchActivity()"
        @keydown="vault.touchActivity()"
      >
        <!-- Header -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50/90 px-5 py-3.5 dark:border-slate-800 dark:bg-slate-900/90">
          <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600/15 text-emerald-600 ring-1 ring-emerald-500/30 dark:text-emerald-400">
              <UIcon name="i-heroicons-shield-check" class="h-5 w-5" />
            </div>
            <div>
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="text-base font-extrabold tracking-tight">Personal Password Vault</h2>
                <span class="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300">
                  Zero-Knowledge AES-256-GCM
                </span>
                <span class="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Strictly Personal
                </span>
              </div>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                Argon2id key derivation • Client-side encryption • Isolated Supabase storage
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <template v-if="vault.isUnlocked.value && !generatedRecoveryKey">
              <span class="rounded-lg bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-300">
                Auto-lock {{ formattedCountdown }}
              </span>
              <UButton
                size="xs"
                variant="outline"
                color="neutral"
                icon="i-heroicons-key"
                label="Master Key"
                class="cursor-pointer font-semibold"
                @click="showRotatePanel = !showRotatePanel"
              />
              <UButton
                size="xs"
                variant="soft"
                color="warning"
                icon="i-heroicons-lock-closed"
                label="Lock Now"
                class="cursor-pointer font-semibold"
                @click="vault.lockVault()"
              />
            </template>
            <UButton
              size="xs"
              variant="ghost"
              color="neutral"
              icon="i-heroicons-x-mark"
              aria-label="Close vault modal"
              class="cursor-pointer"
              @click="openModel = false"
            />
          </div>
        </div>

        <!-- Alerts -->
        <div v-if="errorMsg || noticeMsg" class="space-y-1.5 border-b border-slate-200 px-5 py-2.5 dark:border-slate-800">
          <div
            v-if="errorMsg"
            class="flex items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300"
          >
            <span>{{ errorMsg }}</span>
            <button type="button" class="text-xs font-bold underline" @click="errorMsg = null">Dismiss</button>
          </div>
          <div
            v-if="noticeMsg"
            class="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300"
          >
            {{ noticeMsg }}
          </div>
        </div>

        <!-- Body -->
        <div class="flex-1 overflow-y-auto p-5">
          <!-- Loading State -->
          <div v-if="vault.isLoadingStatus.value && !vault.status.value" class="flex flex-col items-center justify-center py-14 text-center">
            <UIcon name="i-heroicons-arrow-path" class="h-8 w-8 animate-spin text-emerald-500" />
            <p class="mt-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              Checking personal Supabase vault status...
            </p>
          </div>

          <!-- Database Unavailable (Fail Closed) -->
          <div
            v-else-if="vault.status.value && (!vault.status.value.configured || !vault.status.value.dbReady)"
            class="mx-auto max-w-lg rounded-2xl border border-amber-500/40 bg-amber-500/5 p-6 text-center"
          >
            <UIcon name="i-heroicons-circle-stack" class="mx-auto h-10 w-10 text-amber-500" />
            <h3 class="mt-3 text-base font-bold">Supabase Vault Database Unavailable</h3>
            <p class="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {{
                vault.status.value.configured
                  ? 'Supabase PostgreSQL is configured but currently unreachable. Vault access is fail-closed to protect integrity.'
                  : 'SUPA_POSTGRESS is not configured in server environment variables.'
              }}
            </p>
            <UButton
              class="mt-4 cursor-pointer"
              color="primary"
              variant="soft"
              icon="i-heroicons-arrow-path"
              label="Retry Connection"
              :loading="vault.isLoadingStatus.value"
              @click="vault.refreshStatus()"
            />
          </div>

          <!-- Emergency Recovery Kit Screen (Post-setup or Post-rotation) -->
          <div v-else-if="generatedRecoveryKey" class="mx-auto max-w-xl space-y-4">
            <div class="rounded-2xl border border-emerald-500/40 bg-emerald-500/5 p-5">
              <div class="flex items-start gap-3">
                <UIcon name="i-heroicons-document-text" class="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h3 class="text-base font-extrabold text-emerald-800 dark:text-emerald-300">
                    Save Your Emergency Recovery Key Now
                  </h3>
                  <p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Because this vault uses True Zero-Knowledge encryption, neither your admin nor the server can reset a forgotten Master Password without this 160-bit Recovery Key.
                  </p>
                </div>
              </div>

              <div class="mt-4 rounded-xl border border-slate-300 bg-white p-4 text-center font-mono text-sm font-bold tracking-wider text-slate-900 select-all dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300">
                {{ generatedRecoveryKey }}
              </div>

              <div class="mt-3 flex flex-wrap items-center gap-2">
                <UButton
                  size="sm"
                  variant="outline"
                  color="neutral"
                  icon="i-heroicons-clipboard-document"
                  label="Copy Key"
                  class="cursor-pointer font-semibold"
                  @click="handleCopy(generatedRecoveryKey, 'Recovery Key')"
                />
                <UButton
                  size="sm"
                  variant="solid"
                  color="primary"
                  icon="i-heroicons-arrow-down-tray"
                  label="Download Recovery Kit (.txt)"
                  class="cursor-pointer font-semibold"
                  @click="downloadRecoveryKit"
                />
              </div>

              <label class="mt-4 flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white/80 p-3 text-xs font-medium dark:border-slate-800 dark:bg-slate-900/80">
                <input v-model="recoveryConfirmed" type="checkbox" class="h-4 w-4 rounded accent-emerald-600" />
                <span>I have downloaded or stored this Emergency Recovery Key in a safe place.</span>
              </label>

              <div class="mt-4 flex justify-end">
                <UButton
                  color="primary"
                  size="md"
                  :disabled="!recoveryConfirmed"
                  icon="i-heroicons-arrow-right"
                  label="Continue to Password Vault"
                  class="cursor-pointer font-bold"
                  @click="dismissRecoveryScreen"
                />
              </div>
            </div>
          </div>

          <!-- First-Time Vault Initialization -->
          <div v-else-if="vault.status.value && !vault.status.value.initialized" class="mx-auto max-w-lg space-y-4">
            <div class="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/60">
              <h3 class="text-base font-extrabold">Initialize Your Personal Vault</h3>
              <p class="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Choose a heavy, independent Master Password (separate from your ERP login password). Your browser will derive an Argon2id key locally and generate a 256-bit vault key plus an Emergency Recovery Key.
              </p>

              <form class="mt-4 space-y-3.5" @submit.prevent="onSetupSubmit">
                <UFormField label="Master Password (min 12 chars, 16+ recommended)" class="w-full">
                  <div class="flex items-center gap-2">
                    <UInput
                      v-model="setupMasterPassword"
                      :type="showSetupPassword ? 'text' : 'password'"
                      placeholder="Create a strong Master Password"
                      autocomplete="new-password"
                      class="w-full font-mono"
                    />
                    <UButton
                      type="button"
                      variant="ghost"
                      color="neutral"
                      :icon="showSetupPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
                      @click="showSetupPassword = !showSetupPassword"
                    />
                  </div>
                </UFormField>

                <!-- Strength Meter -->
                <div class="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-950">
                  <div class="flex items-center justify-between text-xs font-bold">
                    <span>Strength: {{ setupStrength.label }}</span>
                    <span>{{ setupStrength.score }}%</span>
                  </div>
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      class="h-full transition-all duration-300"
                      :class="{
                        'bg-rose-500': setupStrength.score < 45,
                        'bg-amber-500': setupStrength.score >= 45 && setupStrength.score < 75,
                        'bg-emerald-500': setupStrength.score >= 75
                      }"
                      :style="{ width: `${setupStrength.score}%` }"
                    />
                  </div>
                  <div class="grid grid-cols-2 gap-1.5 text-[11px]">
                    <span :class="setupStrength.checks.minLength ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
                      • 12+ characters
                    </span>
                    <span :class="setupStrength.checks.hasUpper && setupStrength.checks.hasLower ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
                      • Upper & lowercase
                    </span>
                    <span :class="setupStrength.checks.hasDigit ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
                      • Numeric digit (0-9)
                    </span>
                    <span :class="setupStrength.checks.hasSymbol ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
                      • Special symbol (!@#$)
                    </span>
                  </div>
                </div>

                <UFormField label="Confirm Master Password" class="w-full">
                  <UInput
                    v-model="setupConfirmPassword"
                    :type="showSetupPassword ? 'text' : 'password'"
                    placeholder="Re-enter Master Password"
                    autocomplete="new-password"
                    class="w-full font-mono"
                  />
                </UFormField>

                <UButton
                  type="submit"
                  block
                  size="md"
                  color="primary"
                  :loading="vault.isBusy.value"
                  :disabled="!setupStrength.ok || setupMasterPassword !== setupConfirmPassword"
                  icon="i-heroicons-shield-check"
                  label="Create Zero-Knowledge Vault"
                  class="cursor-pointer font-bold"
                />
              </form>
            </div>
          </div>

          <!-- Locked Screen (Unlock or Recover) -->
          <div v-else-if="!vault.isUnlocked.value" class="mx-auto max-w-lg space-y-4">
            <div class="flex rounded-xl bg-slate-100 p-1 dark:bg-slate-900">
              <button
                type="button"
                class="flex-1 cursor-pointer rounded-lg py-2 text-xs font-bold transition"
                :class="lockMode === 'unlock' ? 'bg-white text-slate-900 shadow dark:bg-slate-800 dark:text-white' : 'text-slate-500'"
                @click="lockMode = 'unlock'; errorMsg = null"
              >
                Unlock with Master Password
              </button>
              <button
                type="button"
                class="flex-1 cursor-pointer rounded-lg py-2 text-xs font-bold transition"
                :class="lockMode === 'recover' ? 'bg-white text-slate-900 shadow dark:bg-slate-800 dark:text-white' : 'text-slate-500'"
                @click="lockMode = 'recover'; errorMsg = null"
              >
                Recover via Recovery Key
              </button>
            </div>

            <div
              v-if="activeLockoutMessage"
              class="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300"
            >
              {{ activeLockoutMessage }}
            </div>

            <!-- Unlock Tab -->
            <form
              v-if="lockMode === 'unlock'"
              class="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/60"
              @submit.prevent="onUnlockSubmit"
            >
              <div class="flex items-center gap-2.5 text-sm font-bold">
                <UIcon name="i-heroicons-lock-closed" class="h-5 w-5 text-emerald-500" />
                <span>Vault is Locked in Browser Memory</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400">
                Enter your personal Vault Master Password to derive the decryption key locally via Argon2id.
              </p>

              <UFormField label="Master Password" class="w-full">
                <div class="flex items-center gap-2">
                  <UInput
                    v-model="unlockPassword"
                    :type="showUnlockPassword ? 'text' : 'password'"
                    placeholder="Enter Vault Master Password"
                    autocomplete="current-password"
                    autofocus
                    class="w-full font-mono"
                  />
                  <UButton
                    type="button"
                    variant="ghost"
                    color="neutral"
                    :icon="showUnlockPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
                    @click="showUnlockPassword = !showUnlockPassword"
                  />
                </div>
              </UFormField>

              <UButton
                type="submit"
                block
                size="md"
                color="primary"
                :loading="vault.isBusy.value"
                :disabled="!unlockPassword || !!activeLockoutMessage"
                icon="i-heroicons-lock-open"
                label="Decrypt & Unlock Vault"
                class="cursor-pointer font-bold"
              />
            </form>

            <!-- Recovery Tab -->
            <form
              v-else
              class="space-y-3.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-900/60"
              @submit.prevent="onRecoverSubmit"
            >
              <div class="flex items-center gap-2 text-sm font-bold">
                <UIcon name="i-heroicons-lifebuoy" class="h-5 w-5 text-amber-500" />
                <span>Emergency Recovery & Master Password Reset</span>
              </div>
              <p class="text-xs text-slate-600 dark:text-slate-400">
                Paste your 32-character Emergency Recovery Key to unwrap your data key and assign a new Master Password without losing any stored entries.
              </p>

              <UFormField label="Emergency Recovery Key" class="w-full">
                <UInput
                  v-model="recoverKeyInput"
                  placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
                  class="w-full font-mono uppercase"
                />
              </UFormField>

              <UFormField label="New Master Password" class="w-full">
                <div class="flex items-center gap-2">
                  <UInput
                    v-model="recoverNewPassword"
                    :type="showRecoverPassword ? 'text' : 'password'"
                    placeholder="Enter new strong Master Password"
                    autocomplete="new-password"
                    class="w-full font-mono"
                  />
                  <UButton
                    type="button"
                    variant="ghost"
                    color="neutral"
                    :icon="showRecoverPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
                    @click="showRecoverPassword = !showRecoverPassword"
                  />
                </div>
              </UFormField>

              <div v-if="recoverNewPassword" class="text-[11px] font-semibold" :class="recoverStrength.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'">
                Strength: {{ recoverStrength.label }} ({{ recoverStrength.score }}%)
                <span v-if="recoverStrength.feedback"> — {{ recoverStrength.feedback }}</span>
              </div>

              <UFormField label="Confirm New Master Password" class="w-full">
                <UInput
                  v-model="recoverConfirmPassword"
                  :type="showRecoverPassword ? 'text' : 'password'"
                  placeholder="Confirm new Master Password"
                  autocomplete="new-password"
                  class="w-full font-mono"
                />
              </UFormField>

              <label class="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input v-model="recoverRotateKey" type="checkbox" class="h-4 w-4 rounded accent-emerald-600" />
                <span>Issue a fresh Recovery Key after reset (recommended)</span>
              </label>

              <UButton
                type="submit"
                block
                color="primary"
                :loading="vault.isBusy.value"
                :disabled="!recoverKeyInput || !recoverStrength.ok || recoverNewPassword !== recoverConfirmPassword || !!activeLockoutMessage"
                icon="i-heroicons-arrow-path"
                label="Recover Vault & Set New Master Password"
                class="cursor-pointer font-bold"
              />
            </form>
          </div>

          <!-- Unlocked Vault Workspace -->
          <div v-else class="space-y-4">
            <!-- Master Key Rotation Sub-panel -->
            <form
              v-if="showRotatePanel"
              class="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4"
              @submit.prevent="onRotateMasterSubmit"
            >
              <div class="flex items-center justify-between">
                <h3 class="text-sm font-extrabold">Rotate Vault Master Password</h3>
                <button type="button" class="text-xs font-semibold text-slate-500 hover:underline" @click="showRotatePanel = false">
                  Cancel
                </button>
              </div>
              <div class="grid gap-3 sm:grid-cols-3">
                <UFormField label="Current Master Password">
                  <UInput v-model="rotateCurrentPassword" type="password" autocomplete="current-password" class="w-full font-mono" />
                </UFormField>
                <UFormField label="New Master Password">
                  <UInput v-model="rotateNewPassword" type="password" autocomplete="new-password" class="w-full font-mono" />
                </UFormField>
                <UFormField label="Confirm New Password">
                  <UInput v-model="rotateConfirmPassword" type="password" autocomplete="new-password" class="w-full font-mono" />
                </UFormField>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex flex-wrap items-center gap-3 text-xs">
                  <label class="flex cursor-pointer items-center gap-2">
                    <input v-model="rotateRecoveryAlso" type="checkbox" class="h-4 w-4 rounded accent-emerald-600" />
                    <span>Also generate a new Recovery Key</span>
                  </label>
                  <span v-if="rotateNewPassword" class="font-semibold" :class="rotateStrength.ok ? 'text-emerald-600' : 'text-amber-600'">
                    {{ rotateStrength.label }} ({{ rotateStrength.score }}%)
                  </span>
                </div>
                <UButton
                  type="submit"
                  size="sm"
                  color="primary"
                  :loading="vault.isBusy.value"
                  :disabled="!rotateCurrentPassword || !rotateStrength.ok || rotateNewPassword !== rotateConfirmPassword"
                  label="Save New Master Password"
                  class="cursor-pointer font-bold"
                />
              </div>
            </form>

            <!-- Search & Category Toolbar -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-1 flex-wrap items-center gap-2">
                <UInput
                  v-model="searchQuery"
                  icon="i-heroicons-magnifying-glass"
                  placeholder="Search decrypted entries (title, username, URL, notes)..."
                  class="w-full sm:max-w-xs"
                />
                <div class="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    class="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition"
                    :class="selectedFilter === 'ALL' ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'"
                    @click="selectedFilter = 'ALL'"
                  >
                    All ({{ vault.items.value.length }})
                  </button>
                  <button
                    type="button"
                    class="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition"
                    :class="selectedFilter === 'FAVORITES' ? 'bg-amber-500 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'"
                    @click="selectedFilter = 'FAVORITES'"
                  >
                    ★ Favorites
                  </button>
                  <button
                    v-for="cat in VAULT_CATEGORIES"
                    :key="cat"
                    type="button"
                    class="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition"
                    :class="selectedFilter === cat ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'"
                    @click="selectedFilter = cat"
                  >
                    {{ VAULT_CATEGORY_LABELS[cat] }}
                  </button>
                </div>
              </div>

              <UButton
                color="primary"
                size="sm"
                icon="i-heroicons-plus"
                label="Add Credential"
                class="cursor-pointer font-bold"
                @click="openAddForm"
              />
            </div>

            <!-- Two-Pane Credential Browser & Detail/Editor -->
            <div class="grid gap-4 lg:grid-cols-12">
              <!-- Left List -->
              <div class="max-h-[430px] space-y-2 overflow-y-auto pr-1 lg:col-span-5">
                <div
                  v-if="filteredItems.length === 0"
                  class="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500 dark:border-slate-700"
                >
                  {{ vault.items.value.length === 0 ? 'No credentials stored yet. Click "Add Credential" to create your first encrypted entry.' : 'No entries match your search or category filter.' }}
                </div>

                <button
                  v-for="item in filteredItems"
                  :key="item.id"
                  type="button"
                  class="flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl border p-3 text-left transition"
                  :class="selectedItem?.id === item.id && !isEditing
                    ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                    : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700'"
                  @click="selectedItemId = item.id; isEditing = false; confirmDeleteId = null"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <span v-if="item.is_favorite" class="text-xs text-amber-500">★</span>
                      <span class="truncate text-sm font-bold">
                        {{ item.decryptFailed ? 'Decryption Error' : (item.payload?.title || 'Untitled') }}
                      </span>
                    </div>
                    <p class="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                      {{ item.decryptFailed ? 'Invalid key or tampered ciphertext' : (item.payload?.username || '') }}
                    </p>
                  </div>
                  <span class="shrink-0 rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {{ VAULT_CATEGORY_LABELS[item.category] }}
                  </span>
                </button>
              </div>

              <!-- Right Detail / Form Pane -->
              <div class="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-900/50 lg:col-span-7">
                <!-- Editor Mode -->
                <form v-if="isEditing" class="space-y-3" @submit.prevent="saveItemForm">
                  <div class="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
                    <h3 class="text-sm font-extrabold">
                      {{ editingId ? 'Edit Encrypted Credential' : 'New Encrypted Credential' }}
                    </h3>
                    <label class="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                      <input v-model="itemForm.isFavorite" type="checkbox" class="h-4 w-4 rounded accent-amber-500" />
                      <span>Favorite</span>
                    </label>
                  </div>

                  <div class="grid gap-3 sm:grid-cols-2">
                    <UFormField label="Service / Title *">
                      <UInput v-model="itemForm.title" placeholder="e.g. GST Portal / HDFC NetBanking" class="w-full" />
                    </UFormField>
                    <UFormField label="Category">
                      <select
                        v-model="itemForm.category"
                        class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option v-for="cat in VAULT_CATEGORIES" :key="cat" :value="cat">
                          {{ VAULT_CATEGORY_LABELS[cat] }}
                        </option>
                      </select>
                    </UFormField>
                  </div>

                  <div class="grid gap-3 sm:grid-cols-2">
                    <UFormField label="Username / Email / ID *">
                      <UInput v-model="itemForm.username" placeholder="Login identifier" class="w-full font-mono" />
                    </UFormField>
                    <UFormField label="URL (optional)">
                      <UInput v-model="itemForm.url" placeholder="https://..." class="w-full font-mono" />
                    </UFormField>
                  </div>

                  <UFormField label="Password / Secret *">
                    <div class="flex items-center gap-1.5">
                      <UInput
                        v-model="itemForm.password"
                        :type="showEditorPassword ? 'text' : 'password'"
                        placeholder="Secret password"
                        class="w-full font-mono"
                      />
                      <UButton
                        type="button"
                        variant="ghost"
                        color="neutral"
                        :icon="showEditorPassword ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
                        @click="showEditorPassword = !showEditorPassword"
                      />
                      <UButton
                        type="button"
                        variant="soft"
                        color="primary"
                        size="xs"
                        icon="i-heroicons-sparkles"
                        label="Generate"
                        class="cursor-pointer shrink-0 font-bold"
                        @click="showGenerator = !showGenerator; refreshGeneratedPassword()"
                      />
                    </div>
                  </UFormField>

                  <!-- Inline CSPRNG Password Generator -->
                  <div v-if="showGenerator" class="space-y-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                    <div class="flex items-center justify-between gap-2">
                      <span class="font-mono text-xs font-bold break-all text-emerald-700 dark:text-emerald-300">
                        {{ generatedPreview }}
                      </span>
                      <div class="flex shrink-0 items-center gap-1">
                        <UButton type="button" size="xs" variant="ghost" icon="i-heroicons-arrow-path" @click="refreshGeneratedPassword" />
                        <UButton type="button" size="xs" color="primary" label="Use" class="cursor-pointer font-bold" @click="applyGeneratedPassword" />
                      </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-3 text-[11px]">
                      <label class="flex items-center gap-1.5 font-semibold">
                        <span>Len {{ generatorOpts.length }}</span>
                        <input v-model.number="generatorOpts.length" type="range" min="12" max="48" @input="refreshGeneratedPassword" />
                      </label>
                      <label class="flex items-center gap-1"><input v-model="generatorOpts.uppercase" type="checkbox" @change="refreshGeneratedPassword" /> A-Z</label>
                      <label class="flex items-center gap-1"><input v-model="generatorOpts.lowercase" type="checkbox" @change="refreshGeneratedPassword" /> a-z</label>
                      <label class="flex items-center gap-1"><input v-model="generatorOpts.digits" type="checkbox" @change="refreshGeneratedPassword" /> 0-9</label>
                      <label class="flex items-center gap-1"><input v-model="generatorOpts.symbols" type="checkbox" @change="refreshGeneratedPassword" /> !@#</label>
                      <label class="flex items-center gap-1"><input v-model="generatorOpts.avoidAmbiguous" type="checkbox" @change="refreshGeneratedPassword" /> No 0O1lI</label>
                    </div>
                  </div>

                  <UFormField label="2FA / TOTP Recovery or Seed (optional)">
                    <UInput v-model="itemForm.totpSecret" placeholder="Optional 2FA seed or backup code" class="w-full font-mono" />
                  </UFormField>

                  <UFormField label="Encrypted Notes (optional)">
                    <textarea
                      v-model="itemForm.notes"
                      rows="2"
                      placeholder="Additional private notes (encrypted client-side)..."
                      class="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </UFormField>

                  <!-- Custom Fields -->
                  <div class="space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-bold text-slate-600 dark:text-slate-300">Custom Encrypted Fields</span>
                      <UButton type="button" size="xs" variant="ghost" icon="i-heroicons-plus" label="Add Field" class="cursor-pointer" @click="addCustomField" />
                    </div>
                    <div v-for="(cf, idx) in itemForm.customFields" :key="idx" class="flex items-center gap-2">
                      <UInput v-model="cf.label" placeholder="Label (e.g. MPIN)" class="w-1/3 text-xs" />
                      <UInput v-model="cf.value" :type="cf.hidden ? 'password' : 'text'" placeholder="Value" class="flex-1 font-mono text-xs" />
                      <label class="flex items-center gap-1 text-[11px]"><input v-model="cf.hidden" type="checkbox" /> Secret</label>
                      <UButton type="button" size="xs" variant="ghost" color="error" icon="i-heroicons-trash" @click="removeCustomField(idx)" />
                    </div>
                  </div>

                  <div class="flex justify-end gap-2 pt-2">
                    <UButton
                      type="button"
                      variant="ghost"
                      color="neutral"
                      label="Cancel"
                      class="cursor-pointer"
                      @click="isEditing = false; editingId = null"
                    />
                    <UButton
                      type="submit"
                      color="primary"
                      :loading="vault.isBusy.value"
                      icon="i-heroicons-lock-closed"
                      :label="editingId ? 'Save Changes' : 'Encrypt & Save'"
                      class="cursor-pointer font-bold"
                    />
                  </div>
                </form>

                <!-- View Mode -->
                <div v-else-if="selectedItem" class="space-y-4">
                  <div v-if="selectedItem.decryptFailed" class="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
                    Unable to decrypt this record with the current Data Encryption Key or integrity tag failed.
                  </div>

                  <template v-else-if="selectedItem.payload">
                    <div class="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                      <div>
                        <div class="flex items-center gap-2">
                          <h3 class="text-base font-extrabold">{{ selectedItem.payload.title }}</h3>
                          <button
                            type="button"
                            class="cursor-pointer text-base"
                            :class="selectedItem.is_favorite ? 'text-amber-500' : 'text-slate-400 hover:text-amber-400'"
                            title="Toggle favorite"
                            @click="onToggleFavorite(selectedItem)"
                          >
                            ★
                          </button>
                        </div>
                        <span class="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {{ VAULT_CATEGORY_LABELS[selectedItem.category] }} • Updated {{ new Date(selectedItem.updated_at).toLocaleString() }}
                        </span>
                      </div>

                      <div class="flex items-center gap-1.5">
                        <UButton
                          size="xs"
                          variant="outline"
                          color="neutral"
                          icon="i-heroicons-pencil-square"
                          label="Edit"
                          class="cursor-pointer font-semibold"
                          @click="openEditForm(selectedItem)"
                        />
                        <template v-if="confirmDeleteId === selectedItem.id">
                          <UButton
                            size="xs"
                            color="error"
                            label="Confirm Delete"
                            :loading="vault.isBusy.value"
                            class="cursor-pointer font-bold"
                            @click="onDeleteConfirmed(selectedItem.id)"
                          />
                          <UButton
                            size="xs"
                            variant="ghost"
                            color="neutral"
                            label="Cancel"
                            @click="confirmDeleteId = null"
                          />
                        </template>
                        <UButton
                          v-else
                          size="xs"
                          variant="ghost"
                          color="error"
                          icon="i-heroicons-trash"
                          class="cursor-pointer"
                          @click="confirmDeleteId = selectedItem.id"
                        />
                      </div>
                    </div>

                    <!-- Fields -->
                    <div class="space-y-3">
                      <div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Username / ID</div>
                          <div class="truncate font-mono text-xs font-semibold">{{ selectedItem.payload.username }}</div>
                        </div>
                        <UButton
                          size="xs"
                          variant="soft"
                          color="neutral"
                          icon="i-heroicons-clipboard-document"
                          label="Copy"
                          class="cursor-pointer"
                          @click="handleCopy(selectedItem.payload.username, 'Username')"
                        />
                      </div>

                      <div class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950">
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Password / Secret</div>
                          <div class="truncate font-mono text-xs font-bold">
                            {{
                              revealedSecretIds[`pw:${selectedItem.id}`]
                                ? selectedItem.payload.password
                                : '••••••••••••••••'
                            }}
                          </div>
                        </div>
                        <div class="flex shrink-0 items-center gap-1.5">
                          <UButton
                            size="xs"
                            variant="ghost"
                            color="neutral"
                            :icon="revealedSecretIds[`pw:${selectedItem.id}`] ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
                            :label="revealedSecretIds[`pw:${selectedItem.id}`] ? 'Hide' : 'Reveal (15s)'"
                            class="cursor-pointer"
                            @click="toggleTimedReveal(`pw:${selectedItem.id}`)"
                          />
                          <UButton
                            size="xs"
                            variant="soft"
                            color="primary"
                            icon="i-heroicons-clipboard-document"
                            label="Copy"
                            class="cursor-pointer"
                            @click="handleCopy(selectedItem.payload.password, 'Password')"
                          />
                        </div>
                      </div>

                      <div
                        v-if="selectedItem.payload.url"
                        class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Website URL</div>
                          <a
                            v-if="isSafeExternalUrl(selectedItem.payload.url)"
                            :href="selectedItem.payload.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="block truncate font-mono text-xs font-semibold text-emerald-600 underline dark:text-emerald-400"
                          >
                            {{ selectedItem.payload.url }}
                          </a>
                          <span v-else class="block truncate font-mono text-xs text-slate-600 dark:text-slate-300">
                            {{ selectedItem.payload.url }}
                          </span>
                        </div>
                        <UButton
                          size="xs"
                          variant="soft"
                          color="neutral"
                          icon="i-heroicons-clipboard-document"
                          label="Copy"
                          class="cursor-pointer"
                          @click="handleCopy(selectedItem.payload.url, 'URL')"
                        />
                      </div>

                      <div
                        v-if="selectedItem.payload.totpSecret"
                        class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">2FA / TOTP Seed</div>
                          <div class="truncate font-mono text-xs font-semibold">
                            {{
                              revealedSecretIds[`totp:${selectedItem.id}`]
                                ? selectedItem.payload.totpSecret
                                : '••••••••••••'
                            }}
                          </div>
                        </div>
                        <div class="flex shrink-0 items-center gap-1.5">
                          <UButton
                            size="xs"
                            variant="ghost"
                            color="neutral"
                            :label="revealedSecretIds[`totp:${selectedItem.id}`] ? 'Hide' : 'Reveal'"
                            class="cursor-pointer"
                            @click="toggleTimedReveal(`totp:${selectedItem.id}`)"
                          />
                          <UButton
                            size="xs"
                            variant="soft"
                            color="neutral"
                            icon="i-heroicons-clipboard-document"
                            label="Copy"
                            class="cursor-pointer"
                            @click="handleCopy(selectedItem.payload.totpSecret, '2FA Seed')"
                          />
                        </div>
                      </div>

                      <div
                        v-for="(cf, idx) in selectedItem.payload.customFields || []"
                        :key="idx"
                        class="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div class="min-w-0">
                          <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">{{ cf.label }}</div>
                          <div class="truncate font-mono text-xs font-semibold">
                            {{ cf.hidden && !revealedSecretIds[`cf:${selectedItem.id}:${idx}`] ? '••••••••' : cf.value }}
                          </div>
                        </div>
                        <div class="flex shrink-0 items-center gap-1.5">
                          <UButton
                            v-if="cf.hidden"
                            size="xs"
                            variant="ghost"
                            color="neutral"
                            :label="revealedSecretIds[`cf:${selectedItem.id}:${idx}`] ? 'Hide' : 'Reveal'"
                            class="cursor-pointer"
                            @click="toggleTimedReveal(`cf:${selectedItem.id}:${idx}`)"
                          />
                          <UButton
                            size="xs"
                            variant="soft"
                            color="neutral"
                            icon="i-heroicons-clipboard-document"
                            label="Copy"
                            class="cursor-pointer"
                            @click="handleCopy(cf.value, cf.label)"
                          />
                        </div>
                      </div>

                      <div
                        v-if="selectedItem.payload.notes"
                        class="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950"
                      >
                        <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400">Encrypted Notes</div>
                        <p class="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                          {{ selectedItem.payload.notes }}
                        </p>
                      </div>
                    </div>
                  </template>
                </div>

                <!-- Empty selection -->
                <div v-else class="flex h-full min-h-[220px] flex-col items-center justify-center text-center">
                  <UIcon name="i-heroicons-key" class="h-8 w-8 text-slate-400" />
                  <p class="mt-2 text-xs font-medium text-slate-500">
                    Select an encrypted credential from the list or click "Add Credential".
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </UModal>
</template>
