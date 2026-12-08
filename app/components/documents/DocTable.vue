<template>
  <div class="bg-white dark:bg-gray-900 rounded-xl border border-gray-100 dark:border-gray-800 overflow-hidden shadow-xs flex flex-col">
    <!-- Loading State -->
    <div v-if="loading" class="flex-1 flex flex-col items-center justify-center p-12 space-y-3">
      <UIcon name="i-lucide-loader-2" class="w-8 h-8 text-teal-500 animate-spin" />
      <p class="text-xs font-semibold text-gray-500 dark:text-gray-400 animate-pulse">Loading work orders &amp; documents...</p>
    </div>

    <!-- Empty State -->
    <div v-else-if="documents.length === 0" class="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-2">
      <UIcon name="i-lucide-folder-open" class="w-10 h-10 text-gray-300 dark:text-gray-600 mx-auto" />
      <h3 class="text-sm font-bold text-gray-800 dark:text-gray-200">No records found</h3>
      <p class="text-xs text-gray-500 dark:text-gray-400 max-w-xs">No records belong to this firm or match your filters.</p>
    </div>

    <!-- Table content -->
    <div v-else class="overflow-x-auto">
      <table class="w-full text-left border-collapse min-w-[980px]">
        <thead>
          <tr class="bg-gray-50/80 dark:bg-gray-800/80 border-b border-gray-100 dark:border-gray-800 text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider">
            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[22%]">
              <button @click="$emit('sort', 'name')" class="flex items-center gap-1 hover:text-gray-700 dark:hover:text-gray-300 transition cursor-pointer border-0 bg-transparent font-bold text-left p-0 w-full">
                Work Order / Party
                <UIcon
                  :name="sortBy === 'name' ? (sortOrder === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down') : 'i-lucide-chevrons-up-down'"
                  class="w-3.5 h-3.5 shrink-0"
                  :class="sortBy === 'name' ? 'text-teal-600 dark:text-teal-400' : 'opacity-25'"
                />
              </button>
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[12%]">
              <button @click="$emit('sort', 'reference_number')" class="flex items-center gap-1 hover:text-gray-700 dark:hover:text-gray-300 transition cursor-pointer border-0 bg-transparent font-bold text-left p-0 w-full">
                WO / Ref No
                <UIcon
                  :name="sortBy === 'reference_number' ? (sortOrder === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down') : 'i-lucide-chevrons-up-down'"
                  class="w-3.5 h-3.5 shrink-0"
                  :class="sortBy === 'reference_number' ? 'text-teal-600 dark:text-teal-400' : 'opacity-25'"
                />
              </button>
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[10%] text-right">
              WO Value
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[9%] text-right">
              Variations
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[11%] text-right">
              <button @click="$emit('sort', 'value')" class="flex items-center justify-end gap-1 hover:text-gray-700 dark:hover:text-gray-300 transition cursor-pointer border-0 bg-transparent font-bold text-right p-0 w-full">
                Final Agmt
                <UIcon
                  :name="sortBy === 'value' ? (sortOrder === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down') : 'i-lucide-chevrons-up-down'"
                  class="w-3.5 h-3.5 shrink-0"
                  :class="sortBy === 'value' ? 'text-teal-600 dark:text-teal-400' : 'opacity-25'"
                />
              </button>
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[10%] text-right">
              RA Billed
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[10%] text-right">
              Received / Paid
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[10%] text-right">
              <button @click="$emit('sort', 'balance')" class="flex items-center justify-end gap-1 hover:text-gray-700 dark:hover:text-gray-300 transition cursor-pointer border-0 bg-transparent font-bold text-right p-0 w-full">
                Balance
                <UIcon
                  :name="sortBy === 'balance' ? (sortOrder === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down') : 'i-lucide-chevrons-up-down'"
                  class="w-3.5 h-3.5 shrink-0"
                  :class="sortBy === 'balance' ? 'text-teal-600 dark:text-teal-400' : 'opacity-25'"
                />
              </button>
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[10%]">
              <button @click="$emit('sort', 'expiry_date')" class="flex items-center gap-1 hover:text-gray-700 dark:hover:text-gray-300 transition cursor-pointer border-0 bg-transparent font-bold text-left p-0 w-full">
                Expiry / Status
                <UIcon
                  :name="sortBy === 'expiry_date' ? (sortOrder === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down') : 'i-lucide-chevrons-up-down'"
                  class="w-3.5 h-3.5 shrink-0"
                  :class="sortBy === 'expiry_date' ? 'text-teal-600 dark:text-teal-400' : 'opacity-25'"
                />
              </button>
            </th>

            <th class="px-3 py-2.5 sticky top-0 bg-gray-50/95 dark:bg-gray-800/95 backdrop-blur-xs z-10 w-[110px] text-right">
              Actions
            </th>
          </tr>
        </thead>

        <tbody class="divide-y divide-gray-100 dark:divide-gray-800 text-xs font-semibold text-gray-700 dark:text-gray-300">
          <tr
            v-for="doc in documents"
            :key="doc.id"
            @click="$emit('manage', doc)"
            class="hover:bg-teal-50/30 dark:hover:bg-teal-950/20 transition cursor-pointer odd:bg-white even:bg-gray-50/20 dark:odd:bg-gray-900 dark:even:bg-gray-900/30"
          >
            <!-- Document Name, Category & Party -->
            <td class="px-3 py-2.5">
              <div class="flex items-start gap-2">
                <UIcon
                  :name="getCategoryIcon(doc.doc_category)"
                  class="w-4 h-4 mt-0.5 shrink-0"
                  :class="getCategoryIconColor(doc.doc_category)"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="font-bold text-gray-900 dark:text-gray-100 truncate max-w-[200px]">{{ doc.name }}</span>
                    <UBadge
                      size="xs"
                      :color="getCategoryBadgeColor(doc.doc_category)"
                      variant="subtle"
                      class="font-bold text-[9px] uppercase"
                    >
                      {{ getCategoryLabel(doc.doc_category) }}
                    </UBadge>
                  </div>
                  <div v-if="doc.party_name || doc.project_site" class="text-[10px] text-gray-500 dark:text-gray-400 truncate max-w-[240px]">
                    <span v-if="doc.party_name">{{ doc.party_name }}</span>
                    <span v-if="doc.party_name && doc.project_site"> • </span>
                    <span v-if="doc.project_site">{{ doc.project_site }}</span>
                  </div>
                </div>
              </div>
            </td>

            <!-- Reference Number -->
            <td class="px-3 py-2.5 text-gray-500 dark:text-gray-400 font-mono text-[11px] truncate max-w-[140px]">
              {{ doc.reference_number }}
            </td>

            <!-- Original WO Value -->
            <td class="px-3 py-2.5 text-right font-mono text-gray-700 dark:text-gray-300 whitespace-nowrap">
              {{ formatCurrency(doc.base_value ?? doc.value) }}
            </td>

            <!-- Variations -->
            <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap">
              <template v-if="doc.doc_category !== 'COMPLIANCE'">
                <span
                  :class="(doc.net_variation || 0) > 0
                    ? 'text-sky-600 dark:text-sky-400'
                    : (doc.net_variation || 0) < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-gray-400'"
                >
                  {{ (doc.net_variation || 0) > 0 ? '+' : '' }}{{ formatCurrency(doc.net_variation || 0) }}
                </span>
                <span v-if="doc.variations_count" class="block text-[9px] text-gray-400">
                  {{ doc.variations_count }} var{{ doc.variations_count === 1 ? '' : 's' }}
                </span>
              </template>
              <span v-else class="text-gray-400">—</span>
            </td>

            <!-- Final Agreement Amount -->
            <td class="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
              {{ formatCurrency(doc.final_agreement_amount ?? doc.value) }}
            </td>

            <!-- Running Bills Total -->
            <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap">
              <template v-if="doc.doc_category !== 'COMPLIANCE'">
                <span class="text-indigo-700 dark:text-indigo-400 font-bold">
                  {{ formatCurrency(doc.total_billed || 0) }}
                </span>
                <span v-if="doc.running_bills_count" class="block text-[9px] text-gray-400">
                  {{ doc.running_bills_count }} RA bill{{ doc.running_bills_count === 1 ? '' : 's' }}
                </span>
              </template>
              <span v-else class="text-gray-400">—</span>
            </td>

            <!-- Received / Paid -->
            <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap">
              <template v-if="doc.doc_category !== 'COMPLIANCE'">
                <span class="text-teal-700 dark:text-teal-400 font-bold">
                  {{ formatCurrency(doc.total_paid || 0) }}
                </span>
                <span v-if="doc.payments_count" class="block text-[9px] text-gray-400">
                  {{ doc.payments_count }} pmt{{ doc.payments_count === 1 ? '' : 's' }}
                </span>
              </template>
              <span v-else class="text-gray-400">—</span>
            </td>

            <!-- Balance -->
            <td class="px-3 py-2.5 text-right font-mono whitespace-nowrap">
              <template v-if="doc.doc_category !== 'COMPLIANCE'">
                <div class="flex items-center justify-end gap-1">
                  <UIcon
                    v-if="doc.has_warning"
                    name="i-lucide-alert-triangle"
                    class="w-3.5 h-3.5 text-amber-500 shrink-0"
                    title="Over-billed or over-paid relative to Final Agreement"
                  />
                  <span
                    class="font-extrabold"
                    :class="(doc.agreement_balance || 0) < 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : (doc.agreement_balance || 0) === 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-900 dark:text-gray-100'"
                  >
                    {{ formatCurrency(doc.agreement_balance ?? (doc.final_agreement_amount ?? doc.value)) }}
                  </span>
                </div>
                <span v-if="(doc.billed_due || 0) > 0" class="block text-[9px] text-amber-600 dark:text-amber-400">
                  Billed due: {{ formatCurrency(doc.billed_due || 0) }}
                </span>
              </template>
              <span v-else class="text-gray-400">—</span>
            </td>

            <!-- Expiry & Status -->
            <td class="px-3 py-2.5 whitespace-nowrap">
              <div class="space-y-1">
                <UBadge
                  size="xs"
                  :color="getStatusBadgeColor(doc.computed_status || doc.status)"
                  variant="subtle"
                  class="font-black uppercase tracking-wider"
                >
                  {{ doc.computed_status || doc.status }}
                </UBadge>
                <div class="text-[10px] text-gray-500 dark:text-gray-400">
                  {{ formatDate(doc.extended_expiry_date || doc.original_expiry_date) }}
                </div>
              </div>
            </td>

            <!-- Actions -->
            <td class="px-3 py-2.5 text-right" @click.stop>
              <div class="flex items-center justify-end gap-1">
                <UButton
                  @click="$emit('manage', doc)"
                  icon="i-lucide-sliders-horizontal"
                  size="xs"
                  color="primary"
                  variant="soft"
                  class="cursor-pointer"
                  title="Manage Variations, RA Bills & Payments"
                />

                <a
                  v-if="doc.file_url"
                  :href="doc.file_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="p-1 text-teal-600 hover:text-teal-700 dark:text-teal-400 dark:hover:text-teal-300 rounded hover:bg-teal-50 dark:hover:bg-teal-950/40 transition"
                  title="View Main Copy"
                >
                  <UIcon name="i-lucide-paperclip" class="w-3.5 h-3.5" />
                </a>

                <UButton
                  @click="$emit('edit', doc)"
                  icon="i-lucide-pencil"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  class="cursor-pointer"
                  title="Edit Header"
                />

                <UButton
                  @click="$emit('delete', doc.id)"
                  icon="i-lucide-trash-2"
                  size="xs"
                  color="error"
                  variant="ghost"
                  class="cursor-pointer text-red-500 hover:text-red-600"
                  title="Delete Record"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { DocumentItem } from '../../composables/useDocuments'

defineProps<{
  documents: DocumentItem[]
  loading: boolean
  sortBy: string
  sortOrder: string
}>()

defineEmits<{
  (e: 'manage', doc: DocumentItem): void
  (e: 'edit', doc: DocumentItem): void
  (e: 'delete', id: string): void
  (e: 'sort', field: string): void
}>()

const getCategoryLabel = (cat?: string) => {
  if (cat === 'SUBCONTRACT_WO') return 'Subcontract'
  if (cat === 'COMPLIANCE') return 'Compliance'
  return 'Client WO'
}

const getCategoryBadgeColor = (cat?: string): 'primary' | 'warning' | 'neutral' => {
  if (cat === 'SUBCONTRACT_WO') return 'warning'
  if (cat === 'COMPLIANCE') return 'neutral'
  return 'primary'
}

const getCategoryIcon = (cat?: string) => {
  if (cat === 'SUBCONTRACT_WO') return 'i-lucide-hard-hat'
  if (cat === 'COMPLIANCE') return 'i-lucide-shield-check'
  return 'i-lucide-briefcase'
}

const getCategoryIconColor = (cat?: string) => {
  if (cat === 'SUBCONTRACT_WO') return 'text-amber-600 dark:text-amber-400'
  if (cat === 'COMPLIANCE') return 'text-slate-500 dark:text-slate-400'
  return 'text-teal-600 dark:text-teal-400'
}

const getStatusBadgeColor = (status?: string): 'error' | 'warning' | 'success' | 'info' | 'neutral' => {
  const s = (status || '').toLowerCase()
  if (s === 'expired') return 'error'
  if (s === 'expiring soon') return 'warning'
  if (s === 'in progress') return 'info'
  if (['active', 'pending', 'completed'].includes(s)) return 'success'
  return 'neutral'
}

const formatCurrency = (val: number | string) => {
  const num = parseFloat(String(val)) || 0
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2
  }).format(num)
}

const formatDate = (dateStr: string | null | undefined) => {
  if (!dateStr) return 'No expiry'
  const firstPart = dateStr.split('T')[0]
  if (!firstPart) return dateStr
  const parts = firstPart.split('-')
  if (parts.length < 3) return dateStr
  const [year, month, day] = parts
  if (!year || !month || !day) return dateStr
  const dateObj = new Date(parseInt(year), parseInt(month) - 1, parseInt(day))
  return dateObj.toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
}
</script>
