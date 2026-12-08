<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { downloadSuperAdminExport } from '../../utils/admin-export'

const { apiFetch } = useAuth()
const toast = useToast()

const logs = ref<any[]>([])
const logsLoading = ref(false)
const logSeverityFilter = ref('all')
const logActionFilter = ref('all')
const searchQuery = ref('')
const dateFrom = ref('')
const dateTo = ref('')
const page = ref(1)
const limit = ref(50)
const total = ref(0)
const totalPages = ref(1)

const fetchLogs = async () => {
  logsLoading.value = true
  try {
    const params = new URLSearchParams({
      page: String(page.value),
      limit: String(limit.value),
    })
    if (logSeverityFilter.value !== 'all') params.set('severity', logSeverityFilter.value)
    if (logActionFilter.value !== 'all') params.set('action', logActionFilter.value)
    if (searchQuery.value.trim()) params.set('search', searchQuery.value.trim())
    if (dateFrom.value) params.set('dateFrom', dateFrom.value)
    if (dateTo.value) params.set('dateTo', dateTo.value)

    const res: any = await apiFetch(`/api/auth/security-logs?${params.toString()}`)
    logs.value = res.logs || []
    total.value = res.total ?? logs.value.length
    totalPages.value = res.totalPages || 1
  } catch (err: any) {
    toast.add({ title: 'Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    logsLoading.value = false
  }
}

watch([logSeverityFilter, logActionFilter, dateFrom, dateTo], () => {
  page.value = 1
  fetchLogs()
})

const exportingLogs = ref(false)
const exportLogs = async (format: 'csv' | 'excel') => {
  exportingLogs.value = true
  try {
    const ext = format === 'excel' ? 'xlsx' : 'csv'
    await downloadSuperAdminExport({
      apiFetch,
      toast,
      url: '/api/admin/export/security-logs',
      query: {
        format,
        severity: logSeverityFilter.value,
        action: logActionFilter.value,
        search: searchQuery.value,
        dateFrom: dateFrom.value,
        dateTo: dateTo.value,
      },
      filename: `security_audit_logs_${new Date().toISOString().slice(0, 10)}.${ext}`,
    })
  } finally {
    exportingLogs.value = false
  }
}

const logColumns = [
  { accessorKey: 'action', header: 'Action' },
  { accessorKey: 'severity', header: 'Severity' },
  { accessorKey: 'email', header: 'User Email' },
  { accessorKey: 'ip', header: 'IP Address' },
  { accessorKey: 'metadata', header: 'Context' },
  { accessorKey: 'timestamp', header: 'Timestamp' },
]

const actionOptions = [
  { label: 'All Actions', value: 'all' },
  { label: 'Admin Action', value: 'admin_action' },
  { label: 'Login Success', value: 'login_success' },
  { label: 'Login Failed', value: 'login_failed' },
  { label: 'Session Terminated', value: 'session_terminated' },
  { label: 'Suspicious Activity', value: 'suspicious_activity' },
  { label: 'Invalid Token', value: 'invalid_token' },
  { label: 'Anomaly Detected', value: 'anomaly_detected' },
  { label: 'Signup', value: 'signup' },
]

const formatDate = (d: string) => {
  if (!d) return ''
  try { return new Date(d).toLocaleString('en-IN') } catch { return d }
}

onMounted(() => {
  fetchLogs()
})

defineExpose({ fetchLogs })
</script>

<template>
  <div class="space-y-4">
    <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
      <template #header>
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div>
            <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">System Security &amp; Admin Audit Logs</h3>
            <p class="text-[10px] text-slate-400">Showing {{ logs.length }} of {{ total }} events (Page {{ page }} / {{ totalPages }})</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UInput v-model="searchQuery" placeholder="Email, IP, action..." icon="i-heroicons-magnifying-glass" size="xs" class="w-44" @keyup.enter="page = 1; fetchLogs()" />
            <USelect v-model="logActionFilter" :items="actionOptions" size="xs" class="w-40" />
            <USelect v-model="logSeverityFilter" :items="[{ label: 'All Severities', value: 'all' }, { label: 'Critical', value: 'critical' }, { label: 'High', value: 'high' }, { label: 'Medium', value: 'medium' }, { label: 'Low', value: 'low' }]" size="xs" class="w-36" />
            <UInput v-model="dateFrom" type="date" size="xs" class="w-32" />
            <UInput v-model="dateTo" type="date" size="xs" class="w-32" />
            <UButton size="xs" color="primary" variant="soft" label="Search" @click="page = 1; fetchLogs()" />
            <UButton size="xs" color="success" variant="soft" icon="i-heroicons-table-cells" label="Excel" :loading="exportingLogs" @click="exportLogs('excel')" />
            <UButton size="xs" color="warning" variant="solid" icon="i-heroicons-arrow-down-tray" label="CSV" :loading="exportingLogs" @click="exportLogs('csv')" />
          </div>
        </div>
      </template>

      <UTable :data="logs" :columns="logColumns" :loading="logsLoading">
        <template #action-cell="{ row }">
          <span class="font-bold text-xs text-slate-700 dark:text-slate-300 capitalize">{{ row.original.action?.replace(/_/g, ' ') }}</span>
        </template>
        <template #severity-cell="{ row }">
          <UBadge :color="row.original.severity === 'high' || row.original.severity === 'critical' ? 'error' : row.original.severity === 'medium' ? 'warning' : 'primary'" variant="subtle" size="xs" class="uppercase font-bold">
            {{ row.original.severity }}
          </UBadge>
        </template>
        <template #email-cell="{ row }">
          <span class="text-xs font-mono text-slate-600 dark:text-slate-400">{{ row.original.email || 'System' }}</span>
        </template>
        <template #ip-cell="{ row }">
          <span class="text-xs font-mono text-slate-500">{{ row.original.ip || row.original.ipAddress || '127.0.0.1' }}</span>
        </template>
        <template #metadata-cell="{ row }">
          <span class="text-[10px] font-mono text-slate-400 truncate max-w-[240px] block">
            {{ row.original.metadata ? JSON.stringify(row.original.metadata) : '—' }}
          </span>
        </template>
        <template #timestamp-cell="{ row }">
          <span class="text-xs text-slate-400 whitespace-nowrap">{{ formatDate(row.original.timestamp) }}</span>
        </template>
      </UTable>

      <div v-if="totalPages > 1" class="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 mt-3">
        <UButton size="xs" variant="outline" :disabled="page <= 1" label="Previous" @click="page--; fetchLogs()" />
        <span class="text-xs font-mono text-slate-500">{{ page }} / {{ totalPages }}</span>
        <UButton size="xs" variant="outline" :disabled="page >= totalPages" label="Next" @click="page++; fetchLogs()" />
      </div>
    </UCard>
  </div>
</template>
