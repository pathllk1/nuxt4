<script setup lang="ts">
import { computed, reactive, ref, onMounted } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { useConfirm } from '../../composables/useConfirm'

const emit = defineEmits<{
  (e: 'open-ai-settings'): void
}>()

const { apiFetch } = useAuth()
const toast = useToast()
const { confirm } = useConfirm()

const systemConfig = reactive({
  maintenanceMode: false,
  allowNewSignups: true,
  rateLimitStrictness: 'normal',
  systemAlertMessage: '',
})

const configLoading = ref(false)
const cleanupLoading = ref(false)
const envProcess = ref<any>(null)
const envSearch = ref('')

const fetchSystemConfig = async () => {
  configLoading.value = true
  try {
    const res: any = await apiFetch('/api/pg/database/system-config')
    if (res.success && res.config) {
      Object.assign(systemConfig, res.config)
    }

    const envRes: any = await apiFetch('/api/pg/database/config')
    if (envRes.success) {
      envProcess.value = envRes.process
    }
  } catch (err: any) {
    toast.add({ title: 'Config Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    configLoading.value = false
  }
}

const updateConfigKey = async (key: string, value: any) => {
  try {
    const res: any = await apiFetch('/api/pg/database/system-config/update', {
      method: 'POST',
      body: { key, value },
    })
    if (res.success) {
      toast.add({ title: 'Setting Updated', description: `${key} saved`, color: 'success' })
    }
  } catch (err: any) {
    toast.add({ title: 'Update Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  }
}

const runSessionCleanup = async () => {
  const ok = await confirm({
    title: 'Purge Expired Sessions & Logs',
    message: 'Delete expired JWT sessions, expired blacklisted tokens, old security logs, and inactive sessions (>30 days)?',
    variant: 'warning',
    confirmLabel: 'Run Cleanup',
  })
  if (!ok) return

  cleanupLoading.value = true
  try {
    const res: any = await apiFetch('/api/admin/cleanup-sessions', { method: 'POST' })
    if (res.success) {
      const d = res.deleted || {}
      toast.add({
        title: 'Cleanup Complete',
        description: `Removed ${d.expiredSessions || 0} expired, ${d.inactiveSessions || 0} inactive sessions, ${d.expiredTokens || 0} tokens.`,
        color: 'success',
      })
    }
  } catch (err: any) {
    toast.add({ title: 'Cleanup Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    cleanupLoading.value = false
  }
}

const filteredEnvEntries = computed(() => {
  const env = envProcess.value?.env || {}
  const q = envSearch.value.trim().toLowerCase()
  return Object.entries(env)
    .filter(([k]) => !q || k.toLowerCase().includes(q))
    .sort(([a], [b]) => a.localeCompare(b))
})

onMounted(() => {
  fetchSystemConfig()
})

defineExpose({ fetchSystemConfig })
</script>

<template>
  <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
    <!-- Left Column: Feature Flags & Maintenance -->
    <div class="space-y-4">
      <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Live Platform Controls</h3>
            <UButton size="xs" variant="outline" icon="i-heroicons-cog-6-tooth" label="AI Provider Keys" @click="emit('open-ai-settings')" />
          </div>
        </template>

        <div class="space-y-3">
          <div class="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
            <div>
              <h4 class="font-bold text-xs text-slate-800 dark:text-slate-200">Maintenance Mode</h4>
              <p class="text-[10px] text-slate-400">Blocks non-superadmin logins and protected API access (503) immediately.</p>
            </div>
            <UCheckbox v-model="systemConfig.maintenanceMode" @update:model-value="(val) => updateConfigKey('maintenanceMode', val)" />
          </div>

          <div class="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800">
            <div>
              <h4 class="font-bold text-xs text-slate-800 dark:text-slate-200">Allow New User Signups</h4>
              <p class="text-[10px] text-slate-400">Enforced on the public /api/auth/signup endpoint.</p>
            </div>
            <UCheckbox v-model="systemConfig.allowNewSignups" @update:model-value="(val) => updateConfigKey('allowNewSignups', val)" />
          </div>

          <div class="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 space-y-2">
            <label class="font-bold text-xs text-slate-800 dark:text-slate-200 block">Maintenance / System Alert Message</label>
            <div class="flex gap-2">
              <UInput
                v-model="systemConfig.systemAlertMessage"
                placeholder="e.g. Scheduled database maintenance until 11:30 PM IST."
                size="xs"
                class="flex-1"
              />
              <UButton size="xs" color="primary" label="Save" @click="updateConfigKey('systemAlertMessage', systemConfig.systemAlertMessage)" />
            </div>
          </div>

          <div class="flex items-center justify-between p-3 bg-amber-50/70 dark:bg-amber-950/20 rounded-xl border border-amber-200/80 dark:border-amber-900">
            <div>
              <h4 class="font-bold text-xs text-amber-900 dark:text-amber-300">Session &amp; Security Log Housekeeping</h4>
              <p class="text-[10px] text-amber-700 dark:text-amber-400">Purge expired JWT sessions, blacklisted tokens, and >30d inactive sessions.</p>
            </div>
            <UButton size="xs" color="warning" :loading="cleanupLoading" icon="i-heroicons-trash" label="Run Cleanup" @click="runSessionCleanup" />
          </div>
        </div>
      </UCard>
    </div>

    <!-- Right Column: Masked Environment Diagnostics -->
    <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
      <template #header>
        <div class="flex items-center justify-between gap-2">
          <div>
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Masked Environment Diagnostics</h3>
            <p class="text-[10px] text-slate-400">PID {{ envProcess?.pid || '—' }} • {{ envProcess?.version || '' }}</p>
          </div>
          <UInput v-model="envSearch" placeholder="Filter env key..." icon="i-heroicons-magnifying-glass" size="xs" class="w-44" />
        </div>
      </template>

      <div class="max-h-80 overflow-y-auto border border-slate-100 dark:border-slate-800 rounded-lg">
        <table class="w-full text-left text-[11px] border-collapse">
          <thead class="bg-slate-50 dark:bg-slate-800 text-[10px] font-bold uppercase text-slate-400 sticky top-0">
            <tr>
              <th class="py-2 px-3">Variable</th>
              <th class="py-2 px-3">Value (Masked)</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
            <tr v-for="[k, v] in filteredEnvEntries" :key="k">
              <td class="py-1.5 px-3 font-bold text-slate-700 dark:text-slate-300">{{ k }}</td>
              <td class="py-1.5 px-3 text-slate-500 truncate max-w-[260px]">{{ v || '—' }}</td>
            </tr>
            <tr v-if="filteredEnvEntries.length === 0">
              <td colspan="2" class="py-6 text-center text-slate-400">No matching variables.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </UCard>
  </div>
</template>
