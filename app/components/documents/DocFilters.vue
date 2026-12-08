<template>
  <div class="bg-white dark:bg-gray-900 p-2.5 rounded-xl border border-gray-100 dark:border-gray-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 shadow-xs shrink-0">
    <!-- Category Filter Pills -->
    <div class="flex items-center gap-1 flex-wrap">
      <UButton
        v-for="opt in categoryOptions"
        :key="opt.value"
        @click="$emit('update:categoryFilter', opt.value)"
        size="xs"
        :color="categoryFilter === opt.value ? 'primary' : 'neutral'"
        :variant="categoryFilter === opt.value ? 'solid' : 'ghost'"
        class="font-bold cursor-pointer"
      >
        {{ opt.label }}
      </UButton>
    </div>

    <!-- Search, Status Filter & Excel Export -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="relative min-w-[200px] flex-1 sm:flex-initial">
        <UInput
          v-model="localSearchQuery"
          type="text"
          icon="i-lucide-search"
          placeholder="Search WO, ref, party, site..."
          size="xs"
          class="w-full font-semibold"
        />
      </div>

      <USelect
        v-model="localStatusFilter"
        :items="statusFilterOptions"
        size="xs"
        class="w-36 font-semibold cursor-pointer"
      />

      <UButton
        @click="$emit('download')"
        :loading="exporting"
        icon="i-lucide-download"
        size="xs"
        color="warning"
        variant="solid"
        class="font-bold shadow-xs cursor-pointer shrink-0"
      >
        Export Excel
      </UButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  searchQuery: string
  categoryFilter: string
  statusFilter: string
  exporting?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:searchQuery', val: string): void
  (e: 'update:categoryFilter', val: string): void
  (e: 'update:statusFilter', val: string): void
  (e: 'download'): void
}>()

const categoryOptions = [
  { label: 'All', value: 'ALL' },
  { label: 'Client WOs', value: 'CLIENT_WO' },
  { label: 'Subcontractor WOs', value: 'SUBCONTRACT_WO' },
  { label: 'Compliance Docs', value: 'COMPLIANCE' }
]

const statusFilterOptions = [
  { label: 'All Statuses', value: 'ALL' },
  { label: 'Active', value: 'Active' },
  { label: 'In Progress', value: 'In Progress' },
  { label: 'Pending', value: 'Pending' },
  { label: 'Expiring Soon', value: 'Expiring Soon' },
  { label: 'Expired', value: 'Expired' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Closed', value: 'Closed' }
]

const localSearchQuery = computed({
  get: () => props.searchQuery,
  set: (val) => emit('update:searchQuery', val)
})

const localStatusFilter = computed({
  get: () => props.statusFilter,
  set: (val) => emit('update:statusFilter', val)
})
</script>
