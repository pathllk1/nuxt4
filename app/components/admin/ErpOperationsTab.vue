<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useAuth } from '../../composables/useAuth'
import { downloadSuperAdminExport } from '../../utils/admin-export'
import { useConfirm } from '../../composables/useConfirm'
import { formatDateTime as sharedFormatDateTime } from '../../utils/formatters'

const { apiFetch } = useAuth()
const toast = useToast()
const { confirm } = useConfirm()

const loading = ref(false)
const summary = ref<any>(null)
const firmIntegrity = ref<any[]>([])
const recentWageJobs = ref<any[]>([])
const telegramCronRuns = ref<any[]>([])

const runningJob = ref<string | null>(null)
const lastJobResult = ref<{ job: string; dryRun: boolean; result: any } | null>(null)

const fetchIntegrity = async () => {
  loading.value = true
  try {
    const res: any = await apiFetch('/api/admin/erp-integrity')
    if (res.success) {
      summary.value = res.summary
      firmIntegrity.value = res.firmIntegrity || []
      recentWageJobs.value = res.recentWageJobs || []
      telegramCronRuns.value = res.telegramCronRuns || []
    }
  } catch (err: any) {
    toast.add({ title: 'Integrity Load Error', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    loading.value = false
  }
}

const triggerCron = async (job: 'accounting-watchdog' | 'check-expiries' | 'cleanup-sessions', dryRun: boolean) => {
  if (!dryRun) {
    const ok = await confirm({
      title: 'Run Production Cron Job',
      message: `Execute "${job}" in LIVE mode? This may send Telegram alerts or purge expired records.`,
      variant: 'warning',
      confirmLabel: 'Run Live',
    })
    if (!ok) return
  }

  runningJob.value = `${job}:${dryRun ? 'dry' : 'live'}`
  try {
    const res: any = await apiFetch('/api/admin/cron/run', {
      method: 'POST',
      body: { job, dryRun },
    })
    if (res.success) {
      lastJobResult.value = { job, dryRun, result: res.result }
      toast.add({
        title: `${job} (${dryRun ? 'Dry Run' : 'Live'}) completed`,
        color: 'success',
      })
      fetchIntegrity()
    }
  } catch (err: any) {
    toast.add({ title: 'Cron Execution Failed', description: err?.data?.statusMessage || err.message, color: 'error' })
  } finally {
    runningJob.value = null
  }
}

const formatDateTime = (d: string) => {
  return sharedFormatDateTime(d, '—')
}

const formatINR = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(n) || 0)

onMounted(() => {
  fetchIntegrity()
})

const exportingErp = ref(false)
const exportErpIntegrity = async () => {
  exportingErp.value = true
  try {
    await downloadSuperAdminExport({
      apiFetch,
      toast,
      url: '/api/admin/export/erp-integrity',
      query: { format: 'excel' },
      filename: `superadmin_erp_integrity_${new Date().toISOString().slice(0, 10)}.xlsx`,
    })
  } finally {
    exportingErp.value = false
  }
}

defineExpose({ fetchIntegrity })
</script>

<template>
  <div class="space-y-4">
    <!-- Top Integrity KPIs -->
    <div v-if="summary" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Unbalanced GL Firms</span>
        <span class="text-xl font-black font-mono" :class="summary.unbalancedFirmsCount > 0 ? 'text-rose-600' : 'text-emerald-600'">
          {{ summary.unbalancedFirmsCount }}
        </span>
      </div>
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Active Posting Locks</span>
        <span class="text-xl font-black font-mono text-indigo-600">{{ summary.activeBarriersTotal }}</span>
      </div>
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Pending Signups</span>
        <span class="text-xl font-black font-mono" :class="summary.pendingUsersCount > 0 ? 'text-amber-600' : 'text-slate-700 dark:text-slate-200'">
          {{ summary.pendingUsersCount }}
        </span>
      </div>
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Locked Users</span>
        <span class="text-xl font-black font-mono" :class="summary.lockedUsersCount > 0 ? 'text-rose-600' : 'text-slate-700 dark:text-slate-200'">
          {{ summary.lockedUsersCount }}
        </span>
      </div>
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Expiring Docs (&le;30d)</span>
        <span class="text-xl font-black font-mono text-amber-600">{{ summary.expiringDocsCount }}</span>
      </div>
      <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shadow-2xs">
        <span class="text-[10px] font-bold uppercase text-slate-400 block">Telegram Subscribers</span>
        <span class="text-xl font-black font-mono text-teal-600">{{ summary.telegramConnectionsCount }}</span>
      </div>
    </div>

    <!-- Cron & Watchdog Runner -->
    <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
      <template #header>
        <div class="flex items-center justify-between">
          <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Automated Jobs &amp; Watchdog Runner</h3>
          <div class="flex items-center gap-2">
            <UButton @click="exportErpIntegrity" :loading="exportingErp" icon="i-heroicons-table-cells" size="xs" color="success" variant="soft" label="Export Excel" />
            <UButton @click="fetchIntegrity" :loading="loading" icon="i-heroicons-arrow-path" size="xs" variant="outline" label="Refresh Telemetry" />
          </div>
        </div>
      </template>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div>
            <div class="font-bold text-slate-800 dark:text-slate-100">Accounting Watchdog</div>
            <p class="text-[10px] text-slate-500">Runs SL-GL reconciliation &amp; pending imprest checks across all approved firms.</p>
          </div>
          <div class="flex items-center gap-2">
            <UButton size="xs" variant="soft" color="primary" :loading="runningJob === 'accounting-watchdog:dry'" @click="triggerCron('accounting-watchdog', true)">Dry Run</UButton>
            <UButton size="xs" variant="solid" color="warning" :loading="runningJob === 'accounting-watchdog:live'" @click="triggerCron('accounting-watchdog', false)">Run Live</UButton>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div>
            <div class="font-bold text-slate-800 dark:text-slate-100">Telegram Expiry Check</div>
            <p class="text-[10px] text-slate-500">Scans Work Orders &amp; Documents expiring within 30 days and dispatches digests.</p>
          </div>
          <div class="flex items-center gap-2">
            <UButton size="xs" variant="soft" color="primary" :loading="runningJob === 'check-expiries:dry'" @click="triggerCron('check-expiries', true)">Dry Run</UButton>
            <UButton size="xs" variant="solid" color="warning" :loading="runningJob === 'check-expiries:live'" @click="triggerCron('check-expiries', false)">Run Live</UButton>
          </div>
        </div>

        <div class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2.5">
          <div>
            <div class="font-bold text-slate-800 dark:text-slate-100">Session &amp; Log Cleanup</div>
            <p class="text-[10px] text-slate-500">Purges expired JWT sessions, old token blacklist entries, and stale logs.</p>
          </div>
          <div class="flex items-center gap-2">
            <UButton size="xs" variant="soft" color="primary" :loading="runningJob === 'cleanup-sessions:dry'" @click="triggerCron('cleanup-sessions', true)">Dry Run</UButton>
            <UButton size="xs" variant="solid" color="warning" :loading="runningJob === 'cleanup-sessions:live'" @click="triggerCron('cleanup-sessions', false)">Run Live</UButton>
          </div>
        </div>
      </div>

      <div v-if="lastJobResult" class="mt-3 p-3 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-56">
        <div class="flex items-center justify-between mb-1.5 text-teal-400 font-bold">
          <span>Output: {{ lastJobResult.job }} ({{ lastJobResult.dryRun ? 'DRY RUN' : 'LIVE' }})</span>
          <button @click="lastJobResult = null" class="text-slate-400 hover:text-white cursor-pointer">✕</button>
        </div>
        <pre class="whitespace-pre-wrap">{{ JSON.stringify(lastJobResult.result, null, 2) }}</pre>
      </div>
    </UCard>

    <!-- Cross-Firm GL & Compliance Integrity -->
    <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
      <template #header>
        <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Cross-Firm Ledger &amp; Period Lock Matrix</h3>
      </template>

      <div class="overflow-x-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-400">
              <th class="py-2 px-3">Firm</th>
              <th class="py-2 px-3">Status</th>
              <th class="py-2 px-3">Trial Balance (ΣDR=ΣCR)</th>
              <th class="py-2 px-3 text-right">Ledger Entries</th>
              <th class="py-2 px-3">Period Lock</th>
              <th class="py-2 px-3 text-right">Pending Imprest</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            <tr v-for="f in firmIntegrity" :key="f.firmId" class="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
              <td class="py-2.5 px-3 font-bold text-slate-800 dark:text-slate-100">
                {{ f.name }} <span class="text-[10px] font-mono text-slate-400">({{ f.code }})</span>
              </td>
              <td class="py-2.5 px-3">
                <UBadge :color="f.status === 'approved' ? 'success' : f.status === 'pending' ? 'warning' : 'error'" variant="subtle" size="xs" class="uppercase font-bold">
                  {{ f.status }}
                </UBadge>
              </td>
              <td class="py-2.5 px-3">
                <UBadge :color="f.glBalanced ? 'success' : 'error'" variant="subtle" size="xs" class="font-bold">
                  {{ f.glBalanced ? 'Balanced' : `Imbalance (${formatINR(f.glDiff)})` }}
                </UBadge>
              </td>
              <td class="py-2.5 px-3 text-right font-mono">{{ f.glEntriesCount }}</td>
              <td class="py-2.5 px-3 text-[11px]">
                <span v-if="f.periodLockFy" class="font-mono text-indigo-600 dark:text-indigo-400">
                  FY {{ f.periodLockFy }} (&le; {{ f.periodLockDate }})
                </span>
                <span v-else class="text-slate-400">Unlocked</span>
              </td>
              <td class="py-2.5 px-3 text-right font-mono">
                <span v-if="f.pendingImprestCount > 0" class="text-amber-600 font-bold">
                  {{ f.pendingImprestCount }} ({{ formatINR(f.pendingImprestAmount) }})
                </span>
                <span v-else class="text-slate-400">0</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UCard>

    <!-- Bottom 2-Col: Telegram Cron Audit & Recent Wage Jobs -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
        <template #header>
          <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Telegram Expiry Cron History</h3>
        </template>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-100 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-400">
                <th class="py-2">Date</th>
                <th class="py-2">Status</th>
                <th class="py-2 text-right">Scanned</th>
                <th class="py-2 text-right">Notified</th>
                <th class="py-2 text-right">Failed</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr v-for="r in telegramCronRuns" :key="r.id">
                <td class="py-2 font-mono">{{ r.run_date }}</td>
                <td class="py-2">
                  <UBadge :color="r.status === 'success' ? 'success' : r.status === 'partial_failure' ? 'warning' : 'error'" variant="subtle" size="xs">
                    {{ r.status }}
                  </UBadge>
                </td>
                <td class="py-2 text-right font-mono">{{ r.documents_scanned }}</td>
                <td class="py-2 text-right font-mono">{{ r.users_notified }}</td>
                <td class="py-2 text-right font-mono">{{ r.users_failed }}</td>
              </tr>
              <tr v-if="telegramCronRuns.length === 0">
                <td colspan="5" class="py-6 text-center text-slate-400">No cron runs recorded yet.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>

      <UCard class="bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-800 shadow-sm rounded-xl" :ui="{ body: 'p-4', header: 'px-4 py-3 border-b border-slate-100 dark:border-slate-800' }">
        <template #header>
          <h3 class="font-bold text-xs uppercase tracking-wider text-slate-800 dark:text-slate-200">Recent Wage Batch Jobs</h3>
        </template>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs border-collapse">
            <thead>
              <tr class="border-b border-slate-100 dark:border-slate-800 text-[10px] font-bold uppercase text-slate-400">
                <th class="py-2">Firm</th>
                <th class="py-2">Month</th>
                <th class="py-2">Status</th>
                <th class="py-2 text-right">Progress</th>
                <th class="py-2 text-right">Created</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
              <tr v-for="j in recentWageJobs" :key="j.id">
                <td class="py-2 font-semibold truncate max-w-[140px]">{{ j.firmName }}</td>
                <td class="py-2 font-mono">{{ j.salaryMonth }}</td>
                <td class="py-2">
                  <UBadge :color="j.status === 'COMPLETED' ? 'success' : j.status === 'FAILED' ? 'error' : 'warning'" variant="subtle" size="xs">
                    {{ j.status }}
                  </UBadge>
                </td>
                <td class="py-2 text-right font-mono">{{ j.processedWages }}/{{ j.totalWages }}</td>
                <td class="py-2 text-right text-[10px] text-slate-400">{{ formatDateTime(j.createdAt) }}</td>
              </tr>
              <tr v-if="recentWageJobs.length === 0">
                <td colspan="5" class="py-6 text-center text-slate-400">No wage batch jobs found.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </UCard>
    </div>
  </div>
</template>
