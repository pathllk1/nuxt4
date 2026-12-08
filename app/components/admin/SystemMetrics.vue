<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { downloadSuperAdminExport } from '../../utils/admin-export'

const emit = defineEmits<{
  (e: 'update-status', status: string): void
}>()

const { apiFetch } = useAuth()
const toast = useToast()

const metrics = ref<any>(null)
const systemStatus = ref('Healthy')
const metricsLoading = ref(false)

const fetchMetrics = async () => {
  metricsLoading.value = true
  try {
    const res: any = await apiFetch('/api/pg/database/metrics')
    if (res.success) {
      metrics.value = res.metrics
      systemStatus.value = res.systemStatus || 'Healthy'
      emit('update-status', systemStatus.value)
    }
  } catch (err: any) {
    systemStatus.value = 'Outage'
    emit('update-status', 'Outage')
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    metricsLoading.value = false
  }
}

const datastoreCards = computed(() => {
  const dbs = metrics.value?.databases || {}
  return [
    {
      name: 'MongoDB (Core ERP & Ledger)',
      status: dbs.mongodb?.status || 'disconnected',
      detail: `Size: ${dbs.mongodb?.size || '0 B'} • Collections: ${dbs.mongodb?.collectionsCount ?? 0}`,
      latencyMs: dbs.mongodb?.latencyMs,
    },
    {
      name: 'PostgreSQL (Work Orders, Labor & Telegram)',
      status: dbs.postgres?.status || 'disconnected',
      detail: `Size: ${dbs.postgres?.size || '0 B'} • Tables: ${dbs.postgres?.tablesCount ?? 0}`,
      latencyMs: dbs.postgres?.latencyMs,
    },
    {
      name: 'Supabase PostgreSQL (SUPA_POSTGRESS)',
      status: dbs.supaPostgres?.status || 'unconfigured',
      detail: dbs.supaPostgres?.error || (dbs.supaPostgres?.configured ? 'PgBouncer Pooler' : 'Not configured'),
      latencyMs: dbs.supaPostgres?.latencyMs,
    },
    {
      name: 'Upstash Redis (Locks & Cache)',
      status: dbs.redis?.status || 'fallback_memory',
      detail: dbs.redis?.configured ? 'Distributed REST Redis' : 'In-memory fallback active',
      latencyMs: dbs.redis?.latencyMs,
    },
    {
      name: 'Couchbase Capella (Chat & Mail Archive)',
      status: dbs.couchbase?.status || 'unconfigured',
      detail: dbs.couchbase?.message || 'Not configured',
      latencyMs: dbs.couchbase?.latencyMs,
    },
    {
      name: 'Backblaze B2 (Object Storage)',
      status: dbs.backblazeB2?.status || 'unconfigured',
      detail: dbs.backblazeB2?.error || (dbs.backblazeB2?.configured ? 'Private Bucket API Reachable' : 'Not configured (500 KB fallback)'),
      latencyMs: dbs.backblazeB2?.latencyMs,
    },
    {
      name: 'Firebase Firestore (Work Tracker)',
      status: dbs.firebase?.status || 'unconfigured',
      detail: dbs.firebase?.error || (dbs.firebase?.configured ? `Firestore RPC Verified • ${dbs.firebase?.collectionsCount ?? 0} root collection(s)` : 'Not configured'),
      latencyMs: dbs.firebase?.latencyMs,
    },
  ]
})

const badgeColor = (status: string): 'success' | 'warning' | 'error' | 'neutral' => {
  if (status === 'connected') return 'success'
  if (status === 'unconfigured' || status === 'fallback_memory') return 'neutral'
  if (status === 'connecting' || status === 'timeout') return 'warning'
  return 'error'
}

onMounted(() => {
  fetchMetrics()
})

const exportingHealth = ref(false)
const exportSystemHealth = async () => {
  exportingHealth.value = true
  try {
    await downloadSuperAdminExport({
      apiFetch,
      toast,
      url: '/api/admin/export/system-health',
      query: { format: 'excel' },
      filename: `superadmin_system_health_${new Date().toISOString().slice(0, 10)}.xlsx`,
    })
  } finally {
    exportingHealth.value = false
  }
}

defineExpose({ fetchMetrics })
</script>

<template>
  <div class="space-y-4">
    <div v-if="metricsLoading && !metrics" class="py-12 text-center text-xs text-slate-400">Probing all 7 datastores and runtime metrics...</div>
    <div v-else-if="metrics" class="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <!-- Node Process & Integration Flags -->
      <div class="space-y-4">
        <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
          <template #header>
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Host Runtime</h3>
              <UBadge :color="systemStatus === 'Healthy' ? 'success' : systemStatus === 'Degraded' ? 'warning' : 'error'" variant="subtle" size="xs" class="uppercase font-bold">
                {{ systemStatus }}
              </UBadge>
            </div>
          </template>
          <div class="space-y-2 text-xs">
            <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span class="text-slate-400">Node Version:</span>
              <strong class="text-slate-700 dark:text-slate-300 font-mono">{{ metrics.nodeVersion }}</strong>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span class="text-slate-400">Platform / Arch:</span>
              <strong class="text-slate-700 dark:text-slate-300 uppercase">{{ metrics.platform }} ({{ metrics.arch }})</strong>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span class="text-slate-400">CPU Cores:</span>
              <strong class="text-slate-700 dark:text-slate-300">{{ metrics.cpuCores }} Cores</strong>
            </div>
            <div class="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
              <span class="text-slate-400">Uptime:</span>
              <strong class="text-slate-700 dark:text-slate-300 font-mono">{{ Math.round(metrics.uptime / 60) }} mins</strong>
            </div>
            <div class="flex justify-between py-1">
              <span class="text-slate-400">Heap / RSS:</span>
              <strong class="text-indigo-600 font-mono">{{ (metrics.memory?.process?.heapUsed / 1024 / 1024).toFixed(1) }} / {{ (metrics.memory?.process?.rss / 1024 / 1024).toFixed(1) }} MB</strong>
            </div>
          </div>
        </UCard>

        <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
          <template #header>
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Service Integrations</h3>
          </template>
          <div class="space-y-2 text-xs">
            <div class="flex justify-between items-center py-1">
              <span class="text-slate-500">Telegram Expiry Bot</span>
              <UBadge :color="metrics.integrations?.telegramBotConfigured ? 'success' : 'neutral'" variant="subtle" size="xs">
                {{ metrics.integrations?.telegramBotConfigured ? 'Configured' : 'Unconfigured' }}
              </UBadge>
            </div>
            <div class="flex justify-between items-center py-1">
              <span class="text-slate-500">GST Accelerator API</span>
              <UBadge :color="metrics.integrations?.gstApiConfigured ? 'success' : 'neutral'" variant="subtle" size="xs">
                {{ metrics.integrations?.gstApiConfigured ? 'Live Key Set' : 'Offline Fallback' }}
              </UBadge>
            </div>
            <div class="flex justify-between items-center py-1">
              <span class="text-slate-500">Cron Auth Secret</span>
              <UBadge :color="metrics.integrations?.cronSecretConfigured ? 'success' : 'warning'" variant="subtle" size="xs">
                {{ metrics.integrations?.cronSecretConfigured ? 'Protected' : 'Missing CRON_SECRET' }}
              </UBadge>
            </div>
          </div>
        </UCard>
      </div>

      <!-- 7 Datastores Health Grid -->
      <UCard class="lg:col-span-2 bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
        <template #header>
          <div class="flex items-center justify-between">
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Multi-Datastore Health Matrix (7 Backends)</h3>
            <div class="flex items-center gap-2">
              <UButton @click="exportSystemHealth" :loading="exportingHealth" icon="i-heroicons-table-cells" size="xs" color="success" variant="soft" label="Export Health" />
              <UButton @click="fetchMetrics" :loading="metricsLoading" icon="i-heroicons-arrow-path" size="xs" variant="outline" label="Re-Probe All" />
            </div>
          </div>
        </template>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div
            v-for="ds in datastoreCards"
            :key="ds.name"
            class="p-3 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-slate-100 dark:border-slate-800 flex items-start justify-between gap-2"
          >
            <div class="min-w-0">
              <h4 class="font-bold text-xs text-slate-800 dark:text-slate-100 truncate">{{ ds.name }}</h4>
              <p class="text-[10px] text-slate-500 truncate mt-0.5">{{ ds.detail }}</p>
              <p v-if="ds.latencyMs !== undefined && ds.latencyMs > 0" class="text-[10px] font-mono text-slate-400 mt-0.5">
                Latency: {{ ds.latencyMs }} ms
              </p>
            </div>
            <UBadge :color="badgeColor(ds.status)" variant="subtle" size="xs" class="uppercase font-bold shrink-0">
              {{ ds.status.replace('_', ' ') }}
            </UBadge>
          </div>
        </div>
      </UCard>
    </div>
  </div>
</template>
