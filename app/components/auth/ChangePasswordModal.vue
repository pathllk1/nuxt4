<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useAuth } from '../../composables/useAuth'

const props = defineProps<{
  open: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void
  (e: 'changed', payload: { loggedOutAllDevices: boolean }): void
}>()

const openModel = computed({
  get: () => props.open,
  set: (v: boolean) => emit('update:open', v)
})

const { user, apiFetch, logout } = useAuth()
const toast = useToast()

const currentPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const logoutAllDevices = ref(false)

const showCurrent = ref(false)
const showNew = ref(false)
const showConfirm = ref(false)
const submitting = ref(false)
const errorMsg = ref<string | null>(null)

const resetForm = () => {
  currentPassword.value = ''
  newPassword.value = ''
  confirmPassword.value = ''
  logoutAllDevices.value = false
  showCurrent.value = false
  showNew.value = false
  showConfirm.value = false
  errorMsg.value = null
}

watch(() => props.open, (isOpen) => {
  if (!isOpen) {
    resetForm()
  }
})

const passwordStrength = computed(() => {
  const pwd = newPassword.value
  const checks = {
    minLength: pwd.length >= 8,
    recommendedLength: pwd.length >= 12,
    hasMixedCase: /[a-z]/.test(pwd) && /[A-Z]/.test(pwd),
    hasDigit: /[0-9]/.test(pwd),
    hasSymbol: /[^A-Za-z0-9]/.test(pwd)
  }

  let score = 0
  if (checks.minLength) score += 30
  if (checks.recommendedLength) score += 25
  if (checks.hasMixedCase) score += 15
  if (checks.hasDigit) score += 15
  if (checks.hasSymbol) score += 15

  let label = 'Too short'
  if (pwd.length === 0) label = 'Enter password'
  else if (score >= 85) label = 'Strong'
  else if (score >= 55) label = 'Good'
  else if (checks.minLength) label = 'Fair'

  return { score, label, checks }
})

const isMismatch = computed(() => {
  return confirmPassword.value.length > 0 && newPassword.value !== confirmPassword.value
})

const canSubmit = computed(() => {
  return (
    !submitting.value &&
    currentPassword.value.length > 0 &&
    newPassword.value.length >= 8 &&
    newPassword.value.length <= 128 &&
    confirmPassword.value === newPassword.value &&
    newPassword.value !== currentPassword.value
  )
})

const extractErrorMessage = (err: any): string => {
  return (
    err?.data?.data?.errors?.[0]?.message ||
    err?.data?.statusMessage ||
    err?.data?.message ||
    err?.statusMessage ||
    err?.message ||
    'Unable to update password. Please try again.'
  )
}

const onSubmit = async () => {
  errorMsg.value = null

  if (!currentPassword.value) {
    errorMsg.value = 'Please enter your current password.'
    return
  }
  if (newPassword.value.length < 8) {
    errorMsg.value = 'New password must be at least 8 characters.'
    return
  }
  if (newPassword.value === currentPassword.value) {
    errorMsg.value = 'New password must be different from your current password.'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    errorMsg.value = 'New password and confirmation do not match.'
    return
  }

  submitting.value = true
  try {
    const res = await apiFetch<{
      success: boolean
      loggedOutAllDevices: boolean
      message?: string
    }>('/api/auth/change-password', {
      method: 'POST',
      body: {
        currentPassword: currentPassword.value,
        newPassword: newPassword.value,
        logoutAllDevices: logoutAllDevices.value
      }
    })

    const loggedOutAll = Boolean(res?.loggedOutAllDevices)

    toast.add({
      title: 'Password Updated',
      description: res?.message || 'Your account password has been changed.',
      color: 'success'
    })

    resetForm()
    openModel.value = false
    emit('changed', { loggedOutAllDevices: loggedOutAll })

    if (loggedOutAll) {
      logout({ redirect: true, reason: 'password_changed' })
    }
  } catch (err: any) {
    errorMsg.value = extractErrorMessage(err)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="openModel"
    title="Change Account Password"
    description="Update your BusinessPro Suite login password"
    :ui="{ content: 'sm:max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl' }"
  >
    <template #body>
      <form class="space-y-4" @submit.prevent="onSubmit">
        <div class="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
          <div class="flex items-start gap-2.5">
            <UIcon name="i-heroicons-information-circle" class="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
            <div>
              <p class="font-semibold text-slate-800 dark:text-slate-100">
                Account: {{ user?.email || user?.name }}
              </p>
              <p class="mt-0.5 leading-relaxed">
                This changes your <strong>ERP login password</strong>. Your personal Password Vault master password remains separate and unchanged.
              </p>
            </div>
          </div>
        </div>

        <UFormField label="Current Password" required class="w-full">
          <div class="flex items-center gap-2">
            <UInput
              v-model="currentPassword"
              :type="showCurrent ? 'text' : 'password'"
              placeholder="Enter current password"
              autocomplete="current-password"
              required
              class="flex-1"
            />
            <UButton
              type="button"
              variant="ghost"
              color="neutral"
              :icon="showCurrent ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
              :aria-label="showCurrent ? 'Hide current password' : 'Show current password'"
              @click="showCurrent = !showCurrent"
            />
          </div>
        </UFormField>

        <UFormField label="New Password (min 8 chars, 12+ recommended)" required class="w-full">
          <div class="flex items-center gap-2">
            <UInput
              v-model="newPassword"
              :type="showNew ? 'text' : 'password'"
              placeholder="Enter new password"
              autocomplete="new-password"
              required
              class="flex-1"
            />
            <UButton
              type="button"
              variant="ghost"
              color="neutral"
              :icon="showNew ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
              :aria-label="showNew ? 'Hide new password' : 'Show new password'"
              @click="showNew = !showNew"
            />
          </div>
        </UFormField>

        <!-- Password Strength Indicator -->
        <div
          v-if="newPassword.length > 0"
          class="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
        >
          <div class="flex items-center justify-between text-xs font-bold">
            <span class="text-slate-700 dark:text-slate-200">Strength: {{ passwordStrength.label }}</span>
            <span class="text-slate-500 dark:text-slate-400">{{ passwordStrength.score }}%</span>
          </div>
          <div class="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              class="h-full transition-all duration-300"
              :class="{
                'bg-rose-500': passwordStrength.score < 55,
                'bg-amber-500': passwordStrength.score >= 55 && passwordStrength.score < 85,
                'bg-emerald-500': passwordStrength.score >= 85
              }"
              :style="{ width: `${passwordStrength.score}%` }"
            />
          </div>
          <div class="grid grid-cols-2 gap-1 text-[11px]">
            <span :class="passwordStrength.checks.minLength ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
              • 8+ characters (required)
            </span>
            <span :class="passwordStrength.checks.recommendedLength ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
              • 12+ chars (recommended)
            </span>
            <span :class="passwordStrength.checks.hasMixedCase ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
              • Upper &amp; lowercase
            </span>
            <span :class="passwordStrength.checks.hasDigit || passwordStrength.checks.hasSymbol ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'">
              • Numbers or symbols
            </span>
          </div>
        </div>

        <UFormField label="Confirm New Password" required class="w-full">
          <div class="flex items-center gap-2">
            <UInput
              v-model="confirmPassword"
              :type="showConfirm ? 'text' : 'password'"
              placeholder="Re-enter new password"
              autocomplete="new-password"
              required
              class="flex-1"
            />
            <UButton
              type="button"
              variant="ghost"
              color="neutral"
              :icon="showConfirm ? 'i-heroicons-eye-slash' : 'i-heroicons-eye'"
              :aria-label="showConfirm ? 'Hide confirm password' : 'Show confirm password'"
              @click="showConfirm = !showConfirm"
            />
          </div>
          <p v-if="isMismatch" class="mt-1 text-xs font-medium text-rose-500">
            Passwords do not match.
          </p>
          <p
            v-else-if="newPassword.length > 0 && newPassword === currentPassword"
            class="mt-1 text-xs font-medium text-amber-600 dark:text-amber-400"
          >
            New password must be different from your current password.
          </p>
        </UFormField>

        <!-- Logout All Devices Toggle -->
        <div class="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-800 dark:text-slate-100">
              Log out of all devices (including this one)
            </p>
            <p class="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
              {{
                logoutAllDevices
                  ? 'All active sessions including this browser will be signed out immediately.'
                  : 'All other browsers/devices will be signed out; this session stays active.'
              }}
            </p>
          </div>
          <USwitch v-model="logoutAllDevices" aria-label="Log out of all devices including this browser" />
        </div>

        <div
          v-if="errorMsg"
          role="alert"
          class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {{ errorMsg }}
        </div>

        <div class="flex items-center justify-end gap-2 pt-2">
          <UButton
            type="button"
            variant="ghost"
            color="neutral"
            label="Cancel"
            :disabled="submitting"
            @click="openModel = false"
          />
          <UButton
            type="submit"
            color="primary"
            icon="i-heroicons-key"
            label="Update Password"
            :loading="submitting"
            :disabled="!canSubmit"
            class="cursor-pointer font-bold"
          />
        </div>
      </form>
    </template>
  </UModal>
</template>
