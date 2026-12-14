<script setup lang="ts">
import { computed } from 'vue';
import {
  computeDocumentBoqSubtotal,
  formatInrNumber,
  roundQuotationMoney,
  type ProseMirrorNode,
  type QuotationSummaryConfig,
} from '~~/shared/utils/quotation-doc';

const props = defineProps<{
  summaryConfig: QuotationSummaryConfig;
  bodyDoc: ProseMirrorNode;
  internalNotes: string;
  estimatedCost: number | null;
  estimatedMarginPct: number | null;
}>();

const emit = defineEmits<{
  (e: 'update:summaryConfig', val: QuotationSummaryConfig): void;
  (e: 'update:internalNotes', val: string): void;
  (e: 'update:estimatedCost', val: number | null): void;
  (e: 'update:estimatedMarginPct', val: number | null): void;
}>();

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
};

const currencySymbol = computed(() => CURRENCY_SYMBOLS[props.summaryConfig.currency] || props.summaryConfig.currency);

function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (props.summaryConfig.currency === 'INR') {
    return formatInrNumber(safe);
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

const boqInfo = computed(() => computeDocumentBoqSubtotal(props.bodyDoc));

const hasSubtotalOverride = computed(
  () =>
    props.summaryConfig.enabled &&
    typeof props.summaryConfig.subtotal_override === 'number' &&
    Number.isFinite(props.summaryConfig.subtotal_override)
);

const liveSubtotal = computed(() => {
  if (hasSubtotalOverride.value) {
    return roundQuotationMoney(props.summaryConfig.subtotal_override as number);
  }
  return roundQuotationMoney(boqInfo.value.subtotal);
});

const effectiveGstRate = computed(() => {
  const rate = Number(props.summaryConfig.gst_rate);
  return Number.isFinite(rate) && rate > 0 ? rate : 0;
});

const halfGstRate = computed(() => roundQuotationMoney(effectiveGstRate.value / 2));

const liveTax = computed(() => {
  if (!props.summaryConfig.enabled) return 0;
  if (props.summaryConfig.gst_mode === 'intra-state' || props.summaryConfig.gst_mode === 'inter-state') {
    return roundQuotationMoney((liveSubtotal.value * effectiveGstRate.value) / 100);
  }
  return 0;
});

const liveCgst = computed(() =>
  props.summaryConfig.gst_mode === 'intra-state' ? roundQuotationMoney(liveTax.value / 2) : 0
);

const liveSgst = computed(() =>
  props.summaryConfig.gst_mode === 'intra-state' ? roundQuotationMoney(liveTax.value - liveCgst.value) : 0
);

const liveGrandTotal = computed(() => {
  if (!props.summaryConfig.enabled) return 0;
  return roundQuotationMoney(liveSubtotal.value + liveTax.value);
});

// Live ERP Costing & Margin Intelligence (evaluated against pre-tax liveSubtotal)
const realizedProfit = computed<number | null>(() => {
  if (props.estimatedCost === null || !Number.isFinite(props.estimatedCost)) return null;
  if (liveSubtotal.value <= 0 && props.estimatedCost === 0) return null;
  return roundQuotationMoney(liveSubtotal.value - props.estimatedCost);
});

const realizedMarginPct = computed<number | null>(() => {
  if (realizedProfit.value === null || liveSubtotal.value <= 0) return null;
  return roundQuotationMoney((realizedProfit.value / liveSubtotal.value) * 100);
});

const marginHealth = computed<{ label: string; color: 'error' | 'warning' | 'info' | 'success' } | null>(() => {
  const pct = realizedMarginPct.value;
  if (pct === null) return null;
  if (pct < 0) return { label: 'Loss', color: 'error' };
  if (pct < 10) return { label: 'Thin', color: 'warning' };
  if (pct < 25) return { label: 'Standard', color: 'info' };
  return { label: 'Healthy', color: 'success' };
});

const canApplyTargetMargin = computed(() => {
  return (
    props.estimatedCost !== null &&
    Number.isFinite(props.estimatedCost) &&
    props.estimatedCost > 0 &&
    props.estimatedMarginPct !== null &&
    Number.isFinite(props.estimatedMarginPct) &&
    props.estimatedMarginPct > 0 &&
    props.estimatedMarginPct < 99
  );
});

function updateConfig(patch: Partial<QuotationSummaryConfig>) {
  const next: QuotationSummaryConfig = {
    ...props.summaryConfig,
    ...patch,
    // Always clear legacy stored tax/total snapshots so live edits recalculate accurately
    tax_amount: null,
    grand_total: null,
  };
  next.show_gst_breakdown = next.gst_mode === 'intra-state' || next.gst_mode === 'inter-state';
  emit('update:summaryConfig', next);
}

function handleNumericInput(raw: string): number | null {
  if (raw.trim() === '') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function syncActualMargin() {
  if (realizedMarginPct.value !== null) {
    emit('update:estimatedMarginPct', realizedMarginPct.value);
  }
}

function applyTargetMarginToSubtotal() {
  if (!canApplyTargetMargin.value) return;
  const cost = props.estimatedCost as number;
  const targetPct = props.estimatedMarginPct as number;
  const targetSubtotal = roundQuotationMoney(cost / (1 - targetPct / 100));
  updateConfig({ enabled: true, subtotal_override: targetSubtotal });
}
</script>

<template>
  <div class="@container divide-y divide-slate-200 dark:divide-zinc-800">
    <!-- Commercial Totals & Tax Block -->
    <section class="p-3 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500 dark:text-zinc-400">
            Totals &amp; Tax Block
          </p>
          <h2 class="text-xs font-extrabold uppercase text-slate-900 dark:text-zinc-100">
            Commercial Summary
          </h2>
        </div>

        <label
          class="inline-flex items-center gap-1.5 cursor-pointer select-none rounded-md px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide transition-colors inset-ring"
          :class="
            summaryConfig.enabled
              ? 'bg-blue-50 text-blue-700 inset-ring-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:inset-ring-blue-800/70'
              : 'bg-slate-100 text-slate-500 inset-ring-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:inset-ring-zinc-700'
          "
        >
          <input
            type="checkbox"
            class="accent-blue-600 cursor-pointer"
            :checked="summaryConfig.enabled"
            @change="updateConfig({ enabled: ($event.target as HTMLInputElement).checked })"
          />
          <span>{{ summaryConfig.enabled ? 'Shown' : 'Hidden' }}</span>
        </label>
      </div>

      <div
        v-if="!summaryConfig.enabled"
        class="rounded-lg bg-slate-50 dark:bg-zinc-800/60 p-2.5 text-[11px] text-slate-500 dark:text-zinc-400 leading-snug inset-ring inset-ring-slate-200/80 dark:inset-ring-zinc-700/60"
      >
        Summary box is <strong class="text-slate-700 dark:text-zinc-200">OFF</strong> — ideal for Rate Cards, RPM Matrices, or unit-price offers without a Grand Total.
        <div v-if="boqInfo.hasBoqTables && boqInfo.subtotal > 0" class="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-zinc-700/70 flex items-center justify-between font-mono text-[10px] tabular-nums">
          <span class="font-sans text-slate-500 dark:text-zinc-400">Detected BOQ sum:</span>
          <span class="font-bold text-slate-700 dark:text-zinc-200">{{ currencySymbol }} {{ formatMoney(boqInfo.subtotal) }}</span>
        </div>
      </div>

      <div v-else class="space-y-2.5 text-[11px]">
        <!-- Currency & GST Mode -->
        <div class="grid grid-cols-1 @2xs:grid-cols-2 gap-2">
          <label class="flex flex-col gap-0.5">
            <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Currency</span>
            <select
              :value="summaryConfig.currency"
              class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-1.5 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-blue-500/20"
              @change="updateConfig({ currency: ($event.target as HTMLSelectElement).value })"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </label>

          <label class="flex flex-col gap-0.5">
            <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">GST Mode</span>
            <select
              :value="summaryConfig.gst_mode"
              class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-1.5 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-blue-500/20"
              @change="updateConfig({ gst_mode: ($event.target as HTMLSelectElement).value as QuotationSummaryConfig['gst_mode'] })"
            >
              <option value="none">No Tax Row</option>
              <option value="intra-state">Intra-State (CGST+SGST)</option>
              <option value="inter-state">Inter-State (IGST)</option>
              <option value="inclusive">Tax Inclusive Note</option>
            </select>
          </label>
        </div>

        <!-- Subtotal Override & GST % -->
        <div class="grid grid-cols-1 @2xs:grid-cols-2 gap-2">
          <label class="flex flex-col gap-0.5">
            <span class="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              <span>Subtotal Override</span>
              <button
                v-if="hasSubtotalOverride"
                type="button"
                class="text-[9px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer normal-case"
                @click.prevent="updateConfig({ subtotal_override: null })"
              >
                Auto
              </button>
            </span>
            <input
              type="number"
              step="0.01"
              :value="summaryConfig.subtotal_override ?? ''"
              :placeholder="boqInfo.hasBoqTables ? `Auto: ${formatMoney(boqInfo.subtotal)}` : 'Lump sum'"
              class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-1.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-blue-500/20"
              @input="updateConfig({ subtotal_override: handleNumericInput(($event.target as HTMLInputElement).value) })"
            />
          </label>

          <label class="flex flex-col gap-0.5">
            <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">GST %</span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="100"
              :disabled="summaryConfig.gst_mode === 'none' || summaryConfig.gst_mode === 'inclusive'"
              :value="summaryConfig.gst_rate"
              class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-1.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-45 disabled:cursor-not-allowed"
              @input="updateConfig({ gst_rate: Math.max(0, Math.min(100, Number(($event.target as HTMLInputElement).value) || 0)) })"
            />
          </label>
        </div>

        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-semibold text-slate-600 dark:text-zinc-300">
          <input
            type="checkbox"
            class="accent-blue-600 cursor-pointer"
            :checked="summaryConfig.amount_in_words"
            @change="updateConfig({ amount_in_words: ($event.target as HTMLInputElement).checked })"
          />
          <span>Print Amount in Words on PDF/DOCX</span>
        </label>

        <!-- Live Calculated Ledger Box -->
        <div class="rounded-lg bg-slate-50/90 dark:bg-zinc-900/90 p-2.5 inset-ring inset-ring-slate-200 dark:inset-ring-zinc-800 space-y-1 font-mono text-[11px] tabular-nums">
          <div class="flex items-center justify-between text-slate-600 dark:text-zinc-400">
            <span class="font-sans text-[11px] font-semibold">
              Subtotal
              <span v-if="hasSubtotalOverride" class="ml-1 rounded bg-amber-100 dark:bg-amber-950/60 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-300">Manual</span>
              <span v-else-if="boqInfo.hasBoqTables" class="ml-1 rounded bg-emerald-100 dark:bg-emerald-950/60 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-300">BOQ</span>
            </span>
            <span class="font-bold text-slate-800 dark:text-zinc-200">{{ currencySymbol }} {{ formatMoney(liveSubtotal) }}</span>
          </div>

          <template v-if="summaryConfig.gst_mode === 'intra-state' && liveTax > 0">
            <div class="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
              <span class="font-sans text-[11px]">CGST ({{ halfGstRate }}%)</span>
              <span>{{ currencySymbol }} {{ formatMoney(liveCgst) }}</span>
            </div>
            <div class="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
              <span class="font-sans text-[11px]">SGST ({{ halfGstRate }}%)</span>
              <span>{{ currencySymbol }} {{ formatMoney(liveSgst) }}</span>
            </div>
          </template>

          <div
            v-else-if="summaryConfig.gst_mode === 'inter-state' && liveTax > 0"
            class="flex items-center justify-between text-emerald-700 dark:text-emerald-400"
          >
            <span class="font-sans text-[11px]">IGST ({{ effectiveGstRate }}%)</span>
            <span>{{ currencySymbol }} {{ formatMoney(liveTax) }}</span>
          </div>

          <div
            v-else-if="summaryConfig.gst_mode === 'inclusive'"
            class="font-sans text-[10px] font-medium text-blue-600 dark:text-blue-400"
          >
            * Prices shown are inclusive of applicable GST
          </div>

          <div class="flex items-center justify-between pt-1.5 mt-1 border-t border-slate-200 dark:border-zinc-800 text-xs font-black text-slate-900 dark:text-white">
            <span class="font-sans uppercase tracking-wide text-[11px]">Grand Total</span>
            <span class="text-blue-600 dark:text-blue-400">{{ currencySymbol }} {{ formatMoney(liveGrandTotal) }}</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Internal Cost / Margin Cockpit & Private Notes (Never Printed) -->
    <section class="p-3 bg-amber-50/45 dark:bg-amber-950/15 space-y-2.5">
      <div class="flex items-start justify-between gap-2">
        <div>
          <p class="text-[10px] font-extrabold uppercase tracking-[0.12em] text-amber-700 dark:text-amber-400">
            ERP Internal Only
          </p>
          <h2 class="text-xs font-extrabold uppercase text-slate-900 dark:text-zinc-100">
            Costing &amp; Private Notes
          </h2>
          <p class="text-[10px] text-slate-500 dark:text-zinc-400">
            Excluded from PDF, Word, Excel &amp; Email.
          </p>
        </div>

        <UBadge
          v-if="marginHealth"
          size="xs"
          variant="subtle"
          :color="marginHealth.color"
          :label="`${marginHealth.label} (${realizedMarginPct}%)`"
        />
      </div>

      <div class="grid grid-cols-1 @2xs:grid-cols-2 gap-2">
        <label class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Est. Cost</span>
          <input
            type="number"
            step="0.01"
            min="0"
            :value="estimatedCost ?? ''"
            placeholder="0.00"
            class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:text-zinc-100 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            @input="emit('update:estimatedCost', handleNumericInput(($event.target as HTMLInputElement).value))"
          />
        </label>

        <label class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Target Margin %</span>
          <input
            type="number"
            step="0.1"
            :value="estimatedMarginPct ?? ''"
            placeholder="e.g. 18"
            class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1.5 font-mono text-[11px] font-bold tabular-nums text-slate-900 dark:text-zinc-100 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
            @input="emit('update:estimatedMarginPct', handleNumericInput(($event.target as HTMLInputElement).value))"
          />
        </label>
      </div>

      <!-- Live Gross Profit & Quick Margin Actions -->
      <div
        v-if="realizedProfit !== null || canApplyTargetMargin"
        class="rounded-lg bg-white/80 dark:bg-zinc-900/70 p-2 inset-ring inset-ring-amber-200/80 dark:inset-ring-amber-900/50 space-y-1.5 text-[11px]"
      >
        <div v-if="realizedProfit !== null" class="flex items-center justify-between font-mono tabular-nums">
          <span class="font-sans text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">Gross Profit</span>
          <span
            class="font-extrabold"
            :class="realizedProfit < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'"
          >
            {{ realizedProfit < 0 ? '-' : '+' }}{{ currencySymbol }} {{ formatMoney(Math.abs(realizedProfit)) }}
          </span>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
          <button
            v-if="realizedMarginPct !== null && realizedMarginPct !== estimatedMarginPct"
            type="button"
            class="rounded bg-amber-100 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
            @click="syncActualMargin"
          >
            Sync Actual ({{ realizedMarginPct }}%)
          </button>

          <button
            v-if="canApplyTargetMargin"
            type="button"
            title="Sets Subtotal Override = Cost / (1 - Target Margin %)"
            class="rounded bg-blue-50 dark:bg-blue-950/50 px-1.5 py-0.5 text-[10px] font-bold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors cursor-pointer"
            @click="applyTargetMarginToSubtotal"
          >
            Apply Margin → Subtotal
          </button>
        </div>
      </div>

      <textarea
        rows="2"
        :value="internalNotes"
        placeholder="Vendor quotes, follow-up reminders, negotiation floor..."
        class="w-full min-h-14 max-h-40 field-sizing-content rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-slate-900 dark:text-zinc-100 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 resize-y"
        @input="emit('update:internalNotes', ($event.target as HTMLTextAreaElement).value)"
      ></textarea>
    </section>
  </div>
</template>