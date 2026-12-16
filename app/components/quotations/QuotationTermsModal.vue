<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  createDefaultQuotationTermsConfig,
  DEFAULT_QUOTATION_TERM_PRESETS,
  resolveActiveQuotationTerms,
  splitPresetTemplateSegments,
  type QuotationCustomTermItem,
  type QuotationPresetTermItem,
  type QuotationTermField,
  type QuotationTermsConfig,
} from '~~/shared/utils/quotation-doc';

const props = defineProps<{
  open: boolean;
  termsConfig: QuotationTermsConfig;
}>();

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void;
  (e: 'update:termsConfig', val: QuotationTermsConfig): void;
}>();

const presetsExpanded = ref(true);
const customExpanded = ref(true);
const previewExpanded = ref(false);
const editingFieldValues = ref<Record<string, string>>({});

const activeTerms = computed(() => resolveActiveQuotationTerms(props.termsConfig));
const enabledPresetCount = computed(() => props.termsConfig.presets.filter(p => p.enabled).length);
const enabledCustomCount = computed(() => props.termsConfig.custom.filter(c => c.enabled && c.text.trim()).length);

function cloneConfig(): QuotationTermsConfig {
  return {
    heading: props.termsConfig.heading || 'Terms & Conditions',
    presets: props.termsConfig.presets.map(p => ({
      ...p,
      fields: p.fields.map(f => ({ ...f })),
    })),
    custom: props.termsConfig.custom.map(c => ({ ...c })),
  };
}

function updateHeading(val: string) {
  const next = cloneConfig();
  next.heading = val.slice(0, 120);
  emit('update:termsConfig', next);
}

function togglePreset(presetId: string, enabled: boolean) {
  const next = cloneConfig();
  const target = next.presets.find(p => p.id === presetId);
  if (!target) return;
  target.enabled = enabled;
  emit('update:termsConfig', next);
}

function getFieldInputValue(presetId: string, field: QuotationTermField): string {
  const key = `${presetId}:${field.key}`;
  if (key in editingFieldValues.value) {
    return editingFieldValues.value[key]!;
  }
  return String(field.value ?? '');
}

function onFieldFocus(presetId: string, field: QuotationTermField) {
  editingFieldValues.value[`${presetId}:${field.key}`] = String(field.value ?? '');
}

function onFieldInput(presetId: string, field: QuotationTermField, event: Event) {
  const raw = (event.target as HTMLInputElement).value;
  const mapKey = `${presetId}:${field.key}`;
  editingFieldValues.value[mapKey] = raw;

  if (field.type === 'number') {
    if (raw.trim() === '') return;
    const num = Number(raw);
    if (!Number.isFinite(num)) return;
    const next = cloneConfig();
    const targetPreset = next.presets.find(p => p.id === presetId);
    const targetField = targetPreset?.fields.find(f => f.key === field.key);
    if (targetField) {
      targetField.value = num;
      emit('update:termsConfig', next);
    }
  } else {
    const next = cloneConfig();
    const targetPreset = next.presets.find(p => p.id === presetId);
    const targetField = targetPreset?.fields.find(f => f.key === field.key);
    if (targetField) {
      targetField.value = raw.slice(0, 80);
      emit('update:termsConfig', next);
    }
  }
}

function onFieldBlur(presetId: string, field: QuotationTermField) {
  const mapKey = `${presetId}:${field.key}`;
  const raw = editingFieldValues.value[mapKey];
  delete editingFieldValues.value[mapKey];
  if (raw === undefined) return;

  const canonical = DEFAULT_QUOTATION_TERM_PRESETS.find(p => p.id === presetId)?.fields.find(f => f.key === field.key);
  const fallback = canonical?.value ?? field.value;

  const next = cloneConfig();
  const targetPreset = next.presets.find(p => p.id === presetId);
  const targetField = targetPreset?.fields.find(f => f.key === field.key);
  if (!targetField) return;

  if (field.type === 'number') {
    const num = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(num)) {
      targetField.value = fallback;
    } else {
      let clamped = num;
      if (typeof field.min === 'number' && clamped < field.min) clamped = field.min;
      if (typeof field.max === 'number' && clamped > field.max) clamped = field.max;
      targetField.value = Math.round(clamped * 100) / 100;
    }
  } else {
    const trimmed = raw.trim().slice(0, 80);
    targetField.value = trimmed || fallback;
  }
  emit('update:termsConfig', next);
}

function selectStandardPresets() {
  const commonIds = new Set(['validity', 'payment', 'delivery', 'taxes', 'warranty']);
  const next = cloneConfig();
  next.presets.forEach((p) => {
    p.enabled = commonIds.has(p.id);
  });
  emit('update:termsConfig', next);
}

function toggleAllPresets(enabled: boolean) {
  const next = cloneConfig();
  next.presets.forEach((p) => {
    p.enabled = enabled;
  });
  emit('update:termsConfig', next);
}

function resetPresetDefaults() {
  const defaults = createDefaultQuotationTermsConfig();
  const next = cloneConfig();
  const enabledMap = new Map(next.presets.map(p => [p.id, p.enabled]));
  next.presets = defaults.presets.map(p => ({
    ...p,
    enabled: enabledMap.get(p.id) ?? false,
  }));
  editingFieldValues.value = {};
  emit('update:termsConfig', next);
}

function addCustomTerm() {
  customExpanded.value = true;
  const next = cloneConfig();
  const newItem: QuotationCustomTermItem = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: '',
    text: '',
    enabled: true,
  };
  next.custom.push(newItem);
  emit('update:termsConfig', next);
}

function updateCustomTerm(id: string, patch: Partial<QuotationCustomTermItem>) {
  const next = cloneConfig();
  const target = next.custom.find(c => c.id === id);
  if (!target) return;
  if (patch.enabled !== undefined) target.enabled = patch.enabled;
  if (patch.title !== undefined) target.title = patch.title.slice(0, 120);
  if (patch.text !== undefined) target.text = patch.text.slice(0, 1000);
  emit('update:termsConfig', next);
}

function moveCustomTerm(index: number, delta: -1 | 1) {
  const targetIdx = index + delta;
  const next = cloneConfig();
  if (targetIdx < 0 || targetIdx >= next.custom.length) return;
  const [item] = next.custom.splice(index, 1);
  if (item) next.custom.splice(targetIdx, 0, item);
  emit('update:termsConfig', next);
}

function removeCustomTerm(id: string) {
  const next = cloneConfig();
  next.custom = next.custom.filter(c => c.id !== id);
  emit('update:termsConfig', next);
}

function getSegments(preset: QuotationPresetTermItem) {
  return splitPresetTemplateSegments(preset);
}
</script>

<template>
  <UModal
    :open="open"
    title="Terms & Conditions"
    description="Select preset clauses, adjust values (days, %, warranty), or add custom terms. Checked items print automatically in PDF, Word & Excel."
    :ui="{ content: 'sm:max-w-3xl' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-3.5 text-xs">
        <!-- Top Bar: Section Heading & Quick Actions -->
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-zinc-900 px-3 py-2 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800">
          <label class="flex items-center gap-2 min-w-0 flex-1">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400 shrink-0">Print Heading</span>
            <input
              :value="termsConfig.heading"
              type="text"
              maxlength="120"
              placeholder="Terms & Conditions"
              class="h-7 w-full max-w-xs rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600"
              @input="updateHeading(($event.target as HTMLInputElement).value)"
            />
          </label>

          <div class="flex flex-wrap items-center gap-1.5">
            <span
              class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums"
              :class="
                activeTerms.length > 0
                  ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 inset-ring-1 inset-ring-blue-200 dark:inset-ring-blue-800'
                  : 'bg-slate-200/70 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400'
              "
            >
              {{ activeTerms.length }} checked for print
            </span>
          </div>
        </div>

        <!-- Collapsible Section 1: Standard Preset Clauses -->
        <section class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50/90 dark:bg-zinc-950/60 border-b border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 text-left font-extrabold uppercase tracking-wider text-[11px] text-slate-800 dark:text-zinc-100 cursor-pointer"
              @click="presetsExpanded = !presetsExpanded"
            >
              <UIcon :name="presetsExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="w-4 h-4 text-slate-500" />
              <span>Preset Terms &amp; Conditions</span>
              <span class="rounded bg-slate-200/80 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 tabular-nums">
                {{ enabledPresetCount }}/{{ termsConfig.presets.length }}
              </span>
            </button>

            <div class="flex flex-wrap items-center gap-1">
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                @click="selectStandardPresets"
              >
                Standard 5
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                @click="toggleAllPresets(true)"
              >
                All
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10px] font-bold text-slate-500 dark:text-zinc-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 cursor-pointer"
                @click="toggleAllPresets(false)"
              >
                None
              </button>
              <button
                type="button"
                title="Reset days, % and text values to default"
                class="rounded px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                @click="resetPresetDefaults"
              >
                Reset Values
              </button>
            </div>
          </div>

          <div v-show="presetsExpanded" class="divide-y divide-slate-100 dark:divide-zinc-800/80 max-h-72 overflow-y-auto">
            <div
              v-for="preset in termsConfig.presets"
              :key="preset.id"
              class="px-3 py-2.5 flex items-start gap-2.5 transition-colors"
              :class="preset.enabled ? 'bg-blue-50/35 dark:bg-blue-950/20' : 'hover:bg-slate-50/70 dark:hover:bg-zinc-800/40'"
            >
              <input
                :id="`term-preset-${preset.id}`"
                type="checkbox"
                :checked="preset.enabled"
                class="mt-0.5 h-4 w-4 rounded border-slate-300 accent-blue-600 cursor-pointer shrink-0"
                @change="togglePreset(preset.id, ($event.target as HTMLInputElement).checked)"
              />

              <div class="min-w-0 flex-1 space-y-1">
                <label
                  :for="`term-preset-${preset.id}`"
                  class="block text-[11px] font-extrabold text-slate-900 dark:text-zinc-100 cursor-pointer select-none"
                >
                  {{ preset.title }}
                </label>

                <div class="flex flex-wrap items-center gap-x-1 gap-y-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  <template v-for="(seg, sIdx) in getSegments(preset)" :key="`${preset.id}-seg-${sIdx}`">
                    <span v-if="seg.kind === 'text'">{{ seg.text }}</span>
                    <input
                      v-else
                      :type="seg.field.type === 'number' ? 'number' : 'text'"
                      :value="getFieldInputValue(preset.id, seg.field)"
                      :min="seg.field.min"
                      :max="seg.field.max"
                      :step="seg.field.type === 'number' ? 'any' : undefined"
                      :aria-label="seg.field.label"
                      :title="seg.field.label"
                      class="h-6 rounded border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-1.5 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300 outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-500/30"
                      :class="seg.field.type === 'number' ? 'w-14 text-center tabular-nums' : 'w-28'"
                      @focus="onFieldFocus(preset.id, seg.field)"
                      @input="onFieldInput(preset.id, seg.field, $event)"
                      @blur="onFieldBlur(preset.id, seg.field)"
                    />
                  </template>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Collapsible Section 2: Custom Terms & Conditions -->
        <section class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50/90 dark:bg-zinc-950/60 border-b border-slate-200 dark:border-zinc-800">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 text-left font-extrabold uppercase tracking-wider text-[11px] text-slate-800 dark:text-zinc-100 cursor-pointer"
              @click="customExpanded = !customExpanded"
            >
              <UIcon :name="customExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="w-4 h-4 text-slate-500" />
              <span>Custom Terms &amp; Conditions</span>
              <span class="rounded bg-slate-200/80 dark:bg-zinc-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:text-zinc-300 tabular-nums">
                {{ enabledCustomCount }}/{{ termsConfig.custom.length }}
              </span>
            </button>

            <UButton
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-plus"
              label="Add Custom Term"
              class="cursor-pointer font-bold"
              @click="addCustomTerm"
            />
          </div>

          <div v-show="customExpanded" class="p-3 space-y-2 max-h-56 overflow-y-auto">
            <p v-if="termsConfig.custom.length === 0" class="py-3 text-center text-[11px] text-slate-400">
              No custom terms added yet. Click <strong>Add Custom Term</strong> to write project-specific clauses.
            </p>

            <div
              v-for="(item, idx) in termsConfig.custom"
              :key="item.id"
              class="rounded-lg border border-slate-200 dark:border-zinc-800 p-2.5 flex items-start gap-2.5 transition-colors"
              :class="item.enabled ? 'bg-blue-50/30 dark:bg-blue-950/15' : 'bg-slate-50/50 dark:bg-zinc-950/40 opacity-80'"
            >
              <input
                type="checkbox"
                :checked="item.enabled"
                aria-label="Include custom term in print"
                class="mt-1 h-4 w-4 rounded border-slate-300 accent-blue-600 cursor-pointer shrink-0"
                @change="updateCustomTerm(item.id, { enabled: ($event.target as HTMLInputElement).checked })"
              />

              <div class="min-w-0 flex-1 space-y-1.5">
                <input
                  :value="item.title || ''"
                  type="text"
                  maxlength="120"
                  placeholder="Optional label (e.g. Inspection, Site Access, Bank Details)"
                  class="h-7 w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600"
                  @input="updateCustomTerm(item.id, { title: ($event.target as HTMLInputElement).value })"
                />
                <textarea
                  :value="item.text"
                  rows="2"
                  maxlength="1000"
                  placeholder="Write custom term or condition..."
                  class="w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 py-1.5 text-xs text-slate-800 dark:text-zinc-100 outline-none focus:border-blue-600 resize-y"
                  @input="updateCustomTerm(item.id, { text: ($event.target as HTMLTextAreaElement).value })"
                />
              </div>

              <div class="flex flex-col gap-1 shrink-0">
                <button
                  type="button"
                  title="Move up"
                  :disabled="idx === 0"
                  class="p-1 rounded text-slate-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 hover:text-slate-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  @click="moveCustomTerm(idx, -1)"
                >
                  <UIcon name="i-lucide-arrow-up" class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Move down"
                  :disabled="idx === termsConfig.custom.length - 1"
                  class="p-1 rounded text-slate-400 hover:bg-slate-200/70 dark:hover:bg-zinc-800 hover:text-slate-700 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                  @click="moveCustomTerm(idx, 1)"
                >
                  <UIcon name="i-lucide-arrow-down" class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete custom term"
                  class="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
                  @click="removeCustomTerm(item.id)"
                >
                  <UIcon name="i-lucide-trash-2" class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Collapsible Section 3: Live Print Preview -->
        <section class="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-950/60 overflow-hidden">
          <button
            type="button"
            class="w-full flex items-center justify-between gap-2 px-3 py-2 text-left font-extrabold uppercase tracking-wider text-[10px] text-slate-600 dark:text-zinc-400 hover:bg-slate-100/70 dark:hover:bg-zinc-900/80 cursor-pointer"
            @click="previewExpanded = !previewExpanded"
          >
            <span class="inline-flex items-center gap-1.5">
              <UIcon :name="previewExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="w-3.5 h-3.5" />
              <span>Export Preview (PDF / DOCX / Excel)</span>
            </span>
            <span class="tabular-nums">{{ activeTerms.length }} {{ activeTerms.length === 1 ? 'clause' : 'clauses' }}</span>
          </button>

          <div v-show="previewExpanded" class="px-3 pb-3 pt-1 border-t border-slate-200/80 dark:border-zinc-800">
            <p v-if="activeTerms.length === 0" class="text-[11px] italic text-slate-400 py-1">
              No clauses checked. The Terms &amp; Conditions block will be omitted from PDF, Word, and Excel exports.
            </p>
            <ol v-else class="space-y-1 text-[11px] text-slate-700 dark:text-zinc-300">
              <li v-for="(term, idx) in activeTerms" :key="term.id" class="flex items-start gap-1.5">
                <span class="font-bold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">{{ idx + 1 }}.</span>
                <span>
                  <strong v-if="term.title" class="text-slate-900 dark:text-zinc-100">{{ term.title }}: </strong>{{ term.text }}
                </span>
              </li>
            </ol>
          </div>
        </section>
      </div>
    </template>

    <template #footer>
      <div class="w-full flex items-center justify-between gap-2">
        <span class="text-[11px] text-slate-500 dark:text-zinc-400">
          Remember to save the quotation (<kbd class="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 font-mono text-[10px]">Ctrl+S</kbd>) to include changes in exports.
        </span>
        <UButton color="primary" label="Done" class="cursor-pointer font-bold" @click="emit('update:open', false)" />
      </div>
    </template>
  </UModal>
</template>
