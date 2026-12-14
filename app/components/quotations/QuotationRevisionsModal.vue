<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useConfirm } from '@/composables/useConfirm';
import QuotationEditor from '@/components/quotations/QuotationEditor.vue';
import type { QuotationRevision } from '@/composables/useQuotations';
import { formatDateTime } from '~~/shared/utils/date-format';
import {
  computeDocumentBoqSubtotal,
  formatInrNumber,
  roundQuotationMoney,
} from '~~/shared/utils/quotation-doc';

const props = defineProps<{
  open: boolean;
  revisions: QuotationRevision[];
}>();

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void;
  (e: 'restore', rev: QuotationRevision): void;
}>();

const { confirm } = useConfirm();
const selectedId = ref<string | null>(null);

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

function computeRevisionTotals(rev: QuotationRevision) {
  if (rev.computed_totals) {
    return {
      enabled: rev.computed_totals.enabled,
      currency: rev.computed_totals.currency || 'INR',
      subtotal: rev.computed_totals.subtotal || 0,
      tax: rev.computed_totals.totalTax || 0,
      grandTotal: rev.computed_totals.grandTotal || 0,
    };
  }
  const cfg = rev.summary_config;
  const boq = computeDocumentBoqSubtotal(rev.body_doc);
  const enabled = Boolean(cfg?.enabled);
  if (!enabled) {
    return {
      enabled: false,
      currency: cfg?.currency || 'INR',
      subtotal: roundQuotationMoney(boq.subtotal),
      tax: 0,
      grandTotal: roundQuotationMoney(boq.subtotal),
    };
  }

  const subtotal =
    typeof cfg?.subtotal_override === 'number' && Number.isFinite(cfg.subtotal_override)
      ? roundQuotationMoney(cfg.subtotal_override)
      : roundQuotationMoney(boq.subtotal);

  const gstMode = cfg?.gst_mode || 'none';
  const gstRate = typeof cfg?.gst_rate === 'number' && cfg.gst_rate >= 0 ? cfg.gst_rate : 18;
  const tax =
    typeof cfg?.tax_amount === 'number' && Number.isFinite(cfg.tax_amount)
      ? roundQuotationMoney(cfg.tax_amount)
      : gstMode === 'intra-state' || gstMode === 'inter-state'
        ? roundQuotationMoney((subtotal * gstRate) / 100)
        : 0;
  const grandTotal =
    typeof cfg?.grand_total === 'number' && Number.isFinite(cfg.grand_total)
      ? roundQuotationMoney(cfg.grand_total)
      : gstMode === 'intra-state' || gstMode === 'inter-state'
        ? roundQuotationMoney(subtotal + tax)
        : subtotal;

  return {
    enabled: true,
    currency: cfg?.currency || 'INR',
    subtotal,
    tax,
    grandTotal,
  };
}

function formatMoney(amount: number, currency: string): string {
  const sym = CURRENCY_SYMBOLS[currency] || currency;
  const formatted =
    currency === 'INR'
      ? formatInrNumber(amount)
      : new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `${sym} ${formatted}`;
}

const enrichedRevisions = computed(() => {
  const sorted = [...props.revisions].sort((a, b) => b.revision_no - a.revision_no);
  return sorted.map((rev, idx) => {
    const totals = computeRevisionTotals(rev);
    const prevRev = sorted[idx + 1];
    const prevTotals = prevRev ? computeRevisionTotals(prevRev) : null;
    const delta =
      prevTotals && prevTotals.currency === totals.currency
        ? roundQuotationMoney(totals.grandTotal - prevTotals.grandTotal)
        : null;
    return {
      rev,
      totals,
      delta,
    };
  });
});

const activeItem = computed(() => {
  if (enrichedRevisions.value.length === 0) return null;
  return (
    enrichedRevisions.value.find(item => item.rev.id === selectedId.value) ||
    enrichedRevisions.value[0]!
  );
});

watch(
  () => [props.open, props.revisions] as const,
  ([isOpen]) => {
    if (isOpen && enrichedRevisions.value.length > 0) {
      if (!selectedId.value || !enrichedRevisions.value.some(i => i.rev.id === selectedId.value)) {
        selectedId.value = enrichedRevisions.value[0]!.rev.id;
      }
    }
  },
  { immediate: true }
);

async function handleRestore() {
  if (!activeItem.value) return;
  const target = activeItem.value.rev;
  const ok = await confirm({
    title: `Restore Revision ${target.revision_no}?`,
    message: `This loads Rev ${target.revision_no}'s body, subject, customer details, and commercial summary into your active editor. You can review before pressing Ctrl+S to save.`,
    variant: 'warning',
    confirmLabel: `Load Rev ${target.revision_no}`,
  });
  if (!ok) return;
  emit('restore', target);
  emit('update:open', false);
}
</script>

<template>
  <USlideover
    :open="open"
    side="right"
    title="Revision History & Snapshot Inspector"
    description="Inspect previous snapshots and value deltas before restoring into the active workspace."
    :ui="{ content: 'w-full sm:max-w-5xl' }"
    @update:open="(v) => emit('update:open', v)"
  >
    <template #body>
      <div v-if="enrichedRevisions.length === 0" class="py-16 text-center space-y-2">
        <UIcon name="i-lucide-history" class="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
        <p class="text-sm font-bold text-slate-600 dark:text-zinc-300">No saved revisions yet</p>
        <p class="text-xs text-slate-400">Use Actions → Create Revision (+Rev) to snapshot milestones before sending revised quotes.</p>
      </div>

      <div v-else class="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-[65vh]">
        <!-- Left Timeline Rail -->
        <aside class="lg:col-span-4 space-y-2 lg:max-h-[72vh] lg:overflow-y-auto pr-1">
          <button
            v-for="item in enrichedRevisions"
            :key="item.rev.id"
            type="button"
            class="w-full text-left p-3 rounded-xl transition cursor-pointer inset-ring-1"
            :class="
              activeItem?.rev.id === item.rev.id
                ? 'bg-blue-50/80 dark:bg-blue-950/40 inset-ring-blue-500/70'
                : 'bg-slate-50/70 dark:bg-zinc-900/70 inset-ring-slate-200 dark:inset-ring-zinc-800 hover:bg-slate-100/80 dark:hover:bg-zinc-800/70'
            "
            @click="selectedId = item.rev.id"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5">
                <UBadge color="primary" variant="subtle" size="xs" :label="`Rev ${item.rev.revision_no}`" />
                <span class="text-[10px] font-mono text-slate-400">{{ formatDateTime(item.rev.created_at) }}</span>
              </div>

              <span
                v-if="item.delta !== null && item.delta !== 0"
                class="rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold tabular-nums"
                :class="
                  item.delta > 0
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                "
              >
                {{ item.delta > 0 ? '+' : '-' }}{{ formatMoney(Math.abs(item.delta), item.totals.currency) }}
              </span>
            </div>

            <p class="text-xs font-bold text-slate-900 dark:text-zinc-100 mt-1.5 truncate">
              {{ item.rev.subject }}
            </p>
            <p v-if="item.rev.change_note" class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
              {{ item.rev.change_note }}
            </p>

            <div class="mt-2 pt-1.5 border-t border-slate-200/70 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono tabular-nums">
              <span class="font-sans text-[10px] uppercase font-bold text-slate-400">
                {{ item.totals.enabled ? 'Grand Total' : 'BOQ Sum' }}
              </span>
              <span class="font-extrabold text-slate-800 dark:text-zinc-200">
                {{ item.totals.grandTotal > 0 ? formatMoney(item.totals.grandTotal, item.totals.currency) : 'Rate Matrix' }}
              </span>
            </div>
          </button>
        </aside>

        <!-- Right Read-Only Snapshot Preview -->
        <section v-if="activeItem" class="lg:col-span-8 flex flex-col min-h-0 space-y-3">
          <div class="rounded-xl bg-slate-50 dark:bg-zinc-900 p-3 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 flex flex-wrap items-start justify-between gap-3">
            <div class="min-w-0 space-y-0.5">
              <div class="flex items-center gap-2">
                <UBadge color="primary" size="xs" :label="`Revision ${activeItem.rev.revision_no}`" />
                <span class="text-[11px] font-mono text-slate-400">{{ formatDateTime(activeItem.rev.created_at) }}</span>
              </div>
              <h3 class="text-sm font-black text-slate-900 dark:text-white truncate">
                {{ activeItem.rev.subject }}
              </h3>
              <p v-if="activeItem.rev.customer_snapshot?.company || activeItem.rev.customer_snapshot?.name" class="text-[11px] text-slate-500 dark:text-zinc-400">
                Party: <strong class="text-slate-700 dark:text-zinc-200">{{ activeItem.rev.customer_snapshot.company || activeItem.rev.customer_snapshot.name }}</strong>
              </p>
              <p v-if="activeItem.rev.change_note" class="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                Note: {{ activeItem.rev.change_note }}
              </p>
            </div>

            <div class="text-right font-mono tabular-nums shrink-0 space-y-0.5">
              <p class="text-[10px] font-sans font-extrabold uppercase tracking-wider text-slate-400">
                {{ activeItem.totals.enabled ? 'Snapshot Grand Total' : 'Detected BOQ Sum' }}
              </p>
              <p class="text-sm font-black text-blue-600 dark:text-blue-400">
                {{ activeItem.totals.grandTotal > 0 ? formatMoney(activeItem.totals.grandTotal, activeItem.totals.currency) : 'No Total (Rate Card)' }}
              </p>
              <p v-if="activeItem.totals.tax > 0" class="text-[10px] text-emerald-600 dark:text-emerald-400">
                Incl. Tax {{ formatMoney(activeItem.totals.tax, activeItem.totals.currency) }}
              </p>
            </div>
          </div>

          <div class="flex-1 min-h-0 max-h-[54vh] overflow-y-auto rounded-xl">
            <QuotationEditor :key="activeItem.rev.id" :model-value="activeItem.rev.body_doc" readonly />
          </div>
        </section>
      </div>
    </template>

    <template #footer>
      <div class="w-full flex items-center justify-between gap-2">
        <UButton color="neutral" variant="outline" label="Close" class="cursor-pointer" @click="emit('update:open', false)" />
        <UButton
          v-if="activeItem"
          color="primary"
          icon="i-lucide-rotate-ccw"
          :label="`Restore Rev ${activeItem.rev.revision_no} into Editor`"
          class="cursor-pointer font-bold"
          @click="handleRestore"
        />
      </div>
    </template>
  </USlideover>
</template>