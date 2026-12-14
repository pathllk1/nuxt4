<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQuotations, type QuotationRecord } from '@/composables/useQuotations';
import { useConfirm } from '@/composables/useConfirm';
import { formatDate } from '~~/shared/utils/date-format';
import { formatInrNumber } from '~~/shared/utils/quotation-doc';

useHead({ title: 'Quotations & Rate Estimates' });

const router = useRouter();
const toast = useToast();
const { confirm } = useConfirm();
const qService = useQuotations();

const search = ref('');
const statusFilter = ref('ALL');
const kindFilter = ref('ALL');
const sortBy = ref<'issue_date' | 'quotation_no' | 'customer' | 'total'>('issue_date');
const sortDir = ref<'asc' | 'desc'>('desc');
const openMenuKey = ref<string | null>(null);

const statuses = ['ALL', 'DRAFT', 'SENT', 'REVISED', 'ACCEPTED', 'CONVERTED', 'REJECTED', 'EXPIRED'];

let searchTimer: ReturnType<typeof setTimeout> | null = null;

async function refresh() {
  try {
    await qService.fetchQuotations({
      search: search.value.trim() || undefined,
      status: statusFilter.value,
      docKind: kindFilter.value,
    });
  } catch (err: any) {
    toast.add({ title: 'Failed to load quotations', description: err?.message, color: 'error' });
  }
}

watch([statusFilter, kindFilter], refresh);

watch(search, () => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    refresh();
  }, 300);
});

function getDaysUntilValidity(q: QuotationRecord): number | null {
  if (!q.valid_until) return null;
  const target = new Date(`${q.valid_until}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function isOpenPipeline(status: string): boolean {
  return status === 'DRAFT' || status === 'SENT' || status === 'REVISED';
}

function summarizeCurrencyTotals(rows: QuotationRecord[]): string {
  const sums = new Map<string, number>();
  for (const q of rows) {
    if (!q.computed_totals?.enabled) continue;
    const cur = q.computed_totals.currency || 'INR';
    sums.set(cur, (sums.get(cur) || 0) + (q.computed_totals.grandTotal || 0));
  }
  if (sums.size === 0) return '₹ 0.00';
  if (sums.size === 1) {
    const [cur, val] = Array.from(sums.entries())[0]!;
    const sym = cur === 'INR' ? '₹' : cur === 'USD' ? '$' : cur === 'EUR' ? '€' : cur;
    return `${sym} ${formatInrNumber(val)}`;
  }
  return Array.from(sums.entries())
    .map(([cur, val]) => `${cur} ${formatInrNumber(val)}`)
    .join(' + ');
}

// KPI Strip Metrics (computed consistently over loaded/visible rows + global draft count when unfiltered)
const kpis = computed(() => {
  const list = qService.quotations.value;
  const counts = qService.statusCounts.value || {};
  const isFiltered = Boolean(search.value.trim()) || statusFilter.value !== 'ALL' || kindFilter.value !== 'ALL';

  const draftVisible = list.filter(q => q.status === 'DRAFT' || q.status === 'REVISED').length;
  const draftCount = isFiltered ? draftVisible : (counts.DRAFT || 0) + (counts.REVISED || 0);
  const sentList = list.filter(q => q.status === 'SENT');
  const wonList = list.filter(q => q.status === 'ACCEPTED' || q.status === 'CONVERTED');

  const expiringSoonCount = list.filter((q) => {
    if (!isOpenPipeline(q.status)) return false;
    const days = getDaysUntilValidity(q);
    return days !== null && days <= 7;
  }).length;

  return {
    draftCount,
    sentCount: sentList.length,
    sentDisplay: summarizeCurrencyTotals(sentList),
    wonCount: wonList.length,
    wonDisplay: summarizeCurrencyTotals(wonList),
    expiringSoonCount,
  };
});

const sortedQuotations = computed(() => {
  const list = [...qService.quotations.value];
  const factor = sortDir.value === 'asc' ? 1 : -1;

  return list.sort((a, b) => {
    if (sortBy.value === 'quotation_no') {
      return a.quotation_no.localeCompare(b.quotation_no) * factor;
    }
    if (sortBy.value === 'customer') {
      const aName = (a.customer_snapshot?.company || a.customer_snapshot?.name || '').toLowerCase();
      const bName = (b.customer_snapshot?.company || b.customer_snapshot?.name || '').toLowerCase();
      return aName.localeCompare(bName) * factor;
    }
    if (sortBy.value === 'total') {
      const aVal = a.computed_totals?.enabled ? a.computed_totals.grandTotal || 0 : -1;
      const bVal = b.computed_totals?.enabled ? b.computed_totals.grandTotal || 0 : -1;
      return (aVal - bVal) * factor;
    }
    return String(a.issue_date || '').localeCompare(String(b.issue_date || '')) * factor;
  });
});

function toggleSort(col: 'issue_date' | 'quotation_no' | 'customer' | 'total') {
  if (sortBy.value === col) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc';
  } else {
    sortBy.value = col;
    sortDir.value = col === 'customer' || col === 'quotation_no' ? 'asc' : 'desc';
  }
}

function getStatusColor(status: string): 'success' | 'error' | 'info' | 'warning' | 'neutral' {
  if (status === 'ACCEPTED' || status === 'CONVERTED') return 'success';
  if (status === 'REJECTED' || status === 'EXPIRED') return 'error';
  if (status === 'SENT') return 'info';
  if (status === 'REVISED') return 'warning';
  return 'neutral';
}

async function handleExport(q: QuotationRecord, kind: 'pdf' | 'docx' | 'xlsx') {
  openMenuKey.value = null;
  try {
    if (kind === 'pdf') await qService.downloadPdf(q);
    else if (kind === 'docx') await qService.downloadDocx(q);
    else await qService.downloadExcel(q);
  } catch (err: any) {
    toast.add({
      title: `${kind.toUpperCase()} Download Failed`,
      description: err?.message || 'Could not generate file.',
      color: 'error',
    });
  }
}

async function handleDelete(q: QuotationRecord) {
  openMenuKey.value = null;
  const ok = await confirm({
    title: 'Delete Quotation',
    message: `Delete ${q.quotation_no}? This removes the draft and all its revisions permanently.`,
    variant: 'warning',
    confirmLabel: 'Delete',
  });
  if (!ok) return;
  try {
    await qService.deleteQuotation(q.id);
    toast.add({ title: 'Quotation Deleted', color: 'success' });
    await refresh();
  } catch (err: any) {
    toast.add({ title: 'Delete Failed', description: err?.message, color: 'error' });
  }
}

function toggleRowMenu(key: string) {
  openMenuKey.value = openMenuKey.value === key ? null : key;
}

function handleDocumentClick(e: MouseEvent) {
  if (!openMenuKey.value) return;
  const target = e.target as HTMLElement | null;
  if (!target?.closest('[data-row-menu]')) {
    openMenuKey.value = null;
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && openMenuKey.value) {
    openMenuKey.value = null;
  }
}

onMounted(() => {
  document.addEventListener('mousedown', handleDocumentClick);
  window.addEventListener('keydown', handleKeydown);
  refresh();
});

onBeforeUnmount(() => {
  document.removeEventListener('mousedown', handleDocumentClick);
  window.removeEventListener('keydown', handleKeydown);
  if (searchTimer) clearTimeout(searchTimer);
});
</script>

<template>
  <div class="@container min-h-[calc(100vh-5rem)] bg-slate-50 dark:bg-zinc-950 p-4 md:p-6 space-y-5">
    <!-- Page Header -->
    <header class="rounded-2xl bg-white dark:bg-zinc-900 p-5 shadow-sm inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 flex flex-wrap items-center justify-between gap-4">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-arrow-left" label="Inventory Dashboard" class="cursor-pointer" @click="router.push('/inventory')" />
          <span class="text-xs text-slate-300 dark:text-zinc-700">|</span>
          <span class="text-[10px] font-black uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Pre-Sales &amp; Estimation</span>
        </div>
        <h1 class="text-2xl font-black tracking-tight text-slate-900 dark:text-white">Dynamic Quotations &amp; Rate Estimates</h1>
        <p class="text-xs text-slate-500 dark:text-zinc-400">Flexible Word/Excel-style proposals, hierarchical BOQs, and custom rate schedules without touching accounting ledgers.</p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-layout-template" label="Templates & Snippets" class="cursor-pointer font-bold" @click="router.push('/quotations/templates')" />
        <UButton color="neutral" variant="soft" size="sm" icon="i-lucide-grid-2x2" label="Motor Rate Matrix" class="cursor-pointer font-bold" @click="router.push('/quotations/new?preset=motor')" />
        <UButton color="info" variant="soft" size="sm" icon="i-lucide-layers" label="Panel BOQ Quote" class="cursor-pointer font-bold" @click="router.push('/quotations/new?preset=panel')" />
        <UButton color="primary" size="sm" icon="i-lucide-plus" label="New Blank Quotation" class="cursor-pointer font-bold" @click="router.push('/quotations/new')" />
      </div>
    </header>

    <!-- 4-Card Responsive KPI Strip -->
    <section class="grid grid-cols-1 @sm:grid-cols-2 @3xl:grid-cols-4 gap-3">
      <div class="rounded-xl bg-white dark:bg-zinc-900 p-4 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800 shadow-xs space-y-1">
        <div class="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          <span>Active Drafts / Revised</span>
          <UIcon name="i-lucide-file-edit" class="w-4 h-4 text-slate-400" />
        </div>
        <p class="text-xl font-black text-slate-900 dark:text-white tabular-nums">{{ kpis.draftCount }}</p>
        <p class="text-[11px] text-slate-400">Working estimates not yet sent</p>
      </div>

      <div class="rounded-xl bg-white dark:bg-zinc-900 p-4 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800 shadow-xs space-y-1">
        <div class="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          <span>Sent Pipeline ({{ kpis.sentCount }})</span>
          <UIcon name="i-lucide-send" class="w-4 h-4 text-blue-500" />
        </div>
        <p class="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums">{{ kpis.sentDisplay }}</p>
        <p class="text-[11px] text-slate-400">Visible sent quotes with totals</p>
      </div>

      <div class="rounded-xl bg-white dark:bg-zinc-900 p-4 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800 shadow-xs space-y-1">
        <div class="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
          <span>Accepted / Won ({{ kpis.wonCount }})</span>
          <UIcon name="i-lucide-badge-check" class="w-4 h-4 text-emerald-500" />
        </div>
        <p class="text-xl font-black text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">{{ kpis.wonDisplay }}</p>
        <p class="text-[11px] text-slate-400">Approved &amp; converted orders</p>
      </div>

      <div class="rounded-xl bg-white dark:bg-zinc-900 p-4 inset-ring-1 inset-ring-slate-200/90 dark:inset-ring-zinc-800 shadow-xs space-y-1">
        <div class="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          <span>Expiring ≤ 7 Days</span>
          <UIcon name="i-lucide-clock-alert" class="w-4 h-4 text-amber-500" />
        </div>
        <p class="text-xl font-black tabular-nums" :class="kpis.expiringSoonCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'">
          {{ kpis.expiringSoonCount }}
        </p>
        <p class="text-[11px] text-slate-400">Open offers needing follow-up</p>
      </div>
    </section>

    <!-- Status Strip & Filters -->
    <section class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-1.5">
        <UButton
          v-for="st in statuses"
          :key="st"
          size="xs"
          :color="statusFilter === st ? 'primary' : 'neutral'"
          :variant="statusFilter === st ? 'solid' : 'outline'"
          class="cursor-pointer font-bold"
          @click="statusFilter = st"
        >
          {{ st }}
          <span v-if="st !== 'ALL' && qService.statusCounts.value[st]" class="ml-1 opacity-75 tabular-nums">
            ({{ qService.statusCounts.value[st] }})
          </span>
        </UButton>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <select
          v-model="kindFilter"
          class="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-slate-800 dark:text-zinc-200 outline-none focus:border-blue-600"
        >
          <option value="ALL">All Types</option>
          <option value="QUOTATION">Quotation</option>
          <option value="ESTIMATE">Estimate</option>
          <option value="RATE_SCHEDULE">Rate Schedule</option>
          <option value="PROPOSAL">Proposal</option>
        </select>

        <div class="relative">
          <UInput
            v-model="search"
            placeholder="Search #, subject, customer..."
            icon="i-lucide-search"
            size="xs"
            class="w-60"
            @keydown.enter="refresh"
          />
          <button
            v-if="search"
            type="button"
            title="Clear search"
            class="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
            @click="search = ''"
          >
            <UIcon name="i-lucide-x" class="w-3.5 h-3.5" />
          </button>
        </div>

        <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-refresh-cw" :loading="qService.loading.value" class="cursor-pointer" @click="refresh" />
      </div>
    </section>

    <!-- Registry Table -->
    <section class="rounded-2xl bg-white dark:bg-zinc-900 shadow-sm inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800">
      <div v-if="qService.loading.value" class="py-16 flex items-center justify-center gap-2 text-xs text-slate-400">
        <UIcon name="i-lucide-loader-2" class="w-4 h-4 animate-spin" />
        <span>Loading quotations...</span>
      </div>

      <div v-else-if="sortedQuotations.length === 0" class="py-16 text-center space-y-3 px-4">
        <UIcon name="i-lucide-file-spreadsheet" class="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
        <p class="text-sm font-bold text-slate-600 dark:text-zinc-300">No quotations found</p>
        <p class="text-xs text-slate-400">Create a blank quotation or start from the Panel BOQ / Motor Winding Rate Matrix presets.</p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-xs border-collapse">
          <thead>
            <tr class="bg-slate-50 dark:bg-zinc-800/80 border-b border-slate-200 dark:border-zinc-800 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              <th class="px-4 py-3">
                <button type="button" class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer" @click="toggleSort('quotation_no')">
                  <span>Quotation #</span>
                  <UIcon v-if="sortBy === 'quotation_no'" :name="sortDir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'" class="w-3 h-3" />
                </button>
              </th>
              <th class="px-4 py-3">
                <button type="button" class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer" @click="toggleSort('issue_date')">
                  <span>Date &amp; Validity</span>
                  <UIcon v-if="sortBy === 'issue_date'" :name="sortDir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'" class="w-3 h-3" />
                </button>
              </th>
              <th class="px-4 py-3">
                <button type="button" class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer" @click="toggleSort('customer')">
                  <span>Customer / Prospect</span>
                  <UIcon v-if="sortBy === 'customer'" :name="sortDir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'" class="w-3 h-3" />
                </button>
              </th>
              <th class="px-4 py-3">Subject</th>
              <th class="px-4 py-3">Status</th>
              <th class="px-4 py-3 text-right">
                <button type="button" class="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer ml-auto" @click="toggleSort('total')">
                  <span>Total</span>
                  <UIcon v-if="sortBy === 'total'" :name="sortDir === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'" class="w-3 h-3" />
                </button>
              </th>
              <th class="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-slate-100 dark:divide-zinc-800">
            <tr
              v-for="(q, rowIdx) in sortedQuotations"
              :key="q.id"
              class="hover:bg-slate-50/75 dark:hover:bg-zinc-800/40 transition-colors"
            >
              <td class="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 whitespace-nowrap">
                <NuxtLink :to="`/quotations/${q.id}`" class="hover:underline">
                  {{ q.quotation_no }}
                </NuxtLink>
                <span v-if="q.revision_no > 0" class="ml-1 rounded bg-blue-50 dark:bg-blue-950/60 px-1 py-0.5 text-[9px] text-blue-700 dark:text-blue-300">R{{ q.revision_no }}</span>
                <div class="text-[10px] font-sans font-semibold text-slate-400 uppercase mt-0.5">{{ q.doc_kind }}</div>
              </td>

              <td class="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-zinc-400 tabular-nums">
                <div>{{ formatDate(q.issue_date, q.issue_date) }}</div>
                <div v-if="q.valid_until" class="flex items-center gap-1.5 mt-0.5 text-[10px]">
                  <span class="text-slate-400">Valid: {{ formatDate(q.valid_until, q.valid_until) }}</span>
                  <span
                    v-if="isOpenPipeline(q.status) && getDaysUntilValidity(q) !== null && getDaysUntilValidity(q)! < 0"
                    class="rounded bg-rose-100 dark:bg-rose-950/60 px-1 py-0.5 text-[9px] font-extrabold text-rose-700 dark:text-rose-300"
                  >
                    Overdue
                  </span>
                  <span
                    v-else-if="isOpenPipeline(q.status) && getDaysUntilValidity(q) !== null && getDaysUntilValidity(q)! <= 7"
                    class="rounded bg-amber-100 dark:bg-amber-950/60 px-1 py-0.5 text-[9px] font-extrabold text-amber-700 dark:text-amber-300"
                  >
                    {{ getDaysUntilValidity(q) === 0 ? 'Today' : `${getDaysUntilValidity(q)}d left` }}
                  </span>
                </div>
              </td>

              <td class="px-4 py-3">
                <div class="font-bold text-slate-900 dark:text-white">{{ q.customer_snapshot?.company || q.customer_snapshot?.name }}</div>
                <div v-if="q.customer_snapshot?.email || q.customer_snapshot?.phone" class="text-[10px] text-slate-400">
                  {{ q.customer_snapshot.email || q.customer_snapshot.phone }}
                </div>
              </td>

              <td class="px-4 py-3 max-w-xs">
                <div class="font-medium text-slate-800 dark:text-zinc-200 truncate" :title="q.subject">{{ q.subject }}</div>
                <div v-if="q.body_mode === 'EXTERNAL_FILE'" class="inline-flex items-center gap-1 text-[10px] text-indigo-500 font-semibold mt-0.5">
                  <UIcon name="i-lucide-paperclip" class="w-3 h-3" />
                  <span>External file mode</span>
                </div>
              </td>

              <td class="px-4 py-3 whitespace-nowrap">
                <UBadge size="xs" variant="subtle" :color="getStatusColor(q.status)" :label="q.status" />
              </td>

              <td class="px-4 py-3 text-right font-mono font-bold whitespace-nowrap tabular-nums">
                <span v-if="q.computed_totals?.enabled" class="text-slate-900 dark:text-white">
                  {{ q.computed_totals.currency }} {{ formatInrNumber(q.computed_totals.grandTotal) }}
                </span>
                <span v-else class="text-[10px] text-slate-400 font-sans font-semibold uppercase">Rate / Dynamic</span>
              </td>

              <td class="px-4 py-3 text-right whitespace-nowrap">
                <div class="inline-flex items-center gap-1" data-row-menu>
                  <UButton
                    size="xs"
                    variant="soft"
                    color="primary"
                    icon="i-lucide-edit"
                    label="Open"
                    class="cursor-pointer font-bold"
                    @click="router.push(`/quotations/${q.id}`)"
                  />

                  <!-- Safe Export Dropdown -->
                  <div class="relative">
                    <UButton
                      size="xs"
                      variant="outline"
                      color="neutral"
                      icon="i-lucide-download"
                      :loading="qService.isDownloading(q.id)"
                      title="Export PDF / Word / Excel"
                      class="cursor-pointer"
                      @click="toggleRowMenu(`export:${q.id}`)"
                    />
                    <div
                      v-if="openMenuKey === `export:${q.id}`"
                      :class="rowIdx >= sortedQuotations.length - 2 && sortedQuotations.length > 2 ? 'bottom-full mb-1.5' : 'mt-1.5'"
                      class="absolute right-0 w-44 rounded-xl bg-white dark:bg-zinc-900 p-1 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-40 text-left space-y-0.5"
                    >
                      <button
                        type="button"
                        class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                        @click="handleExport(q, 'pdf')"
                      >
                        <UIcon name="i-lucide-file-text" class="w-3.5 h-3.5 text-rose-500" />
                        <span>Download PDF</span>
                      </button>
                      <button
                        type="button"
                        class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                        @click="handleExport(q, 'docx')"
                      >
                        <UIcon name="i-lucide-file-type-2" class="w-3.5 h-3.5 text-blue-600" />
                        <span>Download Word</span>
                      </button>
                      <button
                        type="button"
                        class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                        @click="handleExport(q, 'xlsx')"
                      >
                        <UIcon name="i-lucide-sheet" class="w-3.5 h-3.5 text-emerald-600" />
                        <span>Download Excel</span>
                      </button>
                    </div>
                  </div>

                  <!-- More Actions Menu (Isolates Delete from Exports) -->
                  <div class="relative">
                    <UButton
                      size="xs"
                      variant="ghost"
                      color="neutral"
                      icon="i-lucide-ellipsis-vertical"
                      title="More actions"
                      class="cursor-pointer"
                      @click="toggleRowMenu(`more:${q.id}`)"
                    />
                    <div
                      v-if="openMenuKey === `more:${q.id}`"
                      :class="rowIdx >= sortedQuotations.length - 2 && sortedQuotations.length > 2 ? 'bottom-full mb-1.5' : 'mt-1.5'"
                      class="absolute right-0 w-44 rounded-xl bg-white dark:bg-zinc-900 p-1 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-40 text-left space-y-0.5"
                    >
                      <button
                        type="button"
                        class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                        @click="openMenuKey = null; router.push(`/quotations/new?cloneFrom=${q.id}`)"
                      >
                        <UIcon name="i-lucide-copy" class="w-3.5 h-3.5 text-slate-500" />
                        <span>Clone Quotation</span>
                      </button>
                      <template v-if="q.status !== 'ACCEPTED' && q.status !== 'CONVERTED'">
                        <div class="my-1 border-t border-slate-100 dark:border-zinc-800" />
                        <button
                          type="button"
                          class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          @click="handleDelete(q)"
                        >
                          <UIcon name="i-lucide-trash-2" class="w-3.5 h-3.5" />
                          <span>Delete Draft</span>
                        </button>
                      </template>
                    </div>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>