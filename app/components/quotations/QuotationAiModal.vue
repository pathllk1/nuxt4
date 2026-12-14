<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useAiKeys } from '@/composables/useAiKeys';
import { useAiChat } from '@/composables/useAiChat';
import { api } from '@/utils/api';
import QuotationEditor from '@/components/quotations/QuotationEditor.vue';
import type { ProseMirrorNode } from '~~/shared/utils/quotation-doc';

const props = defineProps<{
  open: boolean;
  docKind?: string;
}>();

const emit = defineEmits<{
  (e: 'update:open', val: boolean): void;
  (e: 'apply', payload: { doc: ProseMirrorNode; mode: 'replace' | 'append' }): void;
}>();

const aiKeys = useAiKeys();
const { getSetting, fetchModels, models, error: aiChatError } = useAiChat();

const rawNotes = ref('');
const insertMode = ref<'append' | 'replace'>('append');
const loading = ref(false);
const loadingModels = ref(false);
const errorMsg = ref<string | null>(null);
let modelReqSeq = 0;

const availableProviders = ref<string[]>([]);
const activeProvider = ref('');
const activeModel = ref('');
const previewDoc = ref<ProseMirrorNode | null>(null);

const QUICK_STARTERS = [
  {
    label: 'Panel BOQ (a/b/c)',
    icon: 'i-lucide-layers',
    sample:
      'Item 1. Main LT Distribution Panel (Header row, no rate)\n' +
      'a. 1600A 4P EDO ACB - 1 No @ 48000\n' +
      'b. 400A 3P MCCB 36kA - 4 Nos @ 12500\n' +
      'c. Digital Multifunction Meter with CTs - 1 Set @ 4200\n' +
      'Item 2. Installation, Testing & Commissioning - 1 Job @ 18500',
  },
  {
    label: 'Motor RPM Matrix',
    icon: 'i-lucide-grid-2x2',
    sample:
      '3-Phase Induction Motor Rewinding Rate Schedule (Copper Winding, Class F Insulation):\n' +
      '1 HP - 3 HP: 700 RPM = 2400, 1400 RPM = 2100, 2800 RPM = 1950\n' +
      '5 HP - 7.5 HP: 700 RPM = 4200, 1400 RPM = 3800, 2800 RPM = 3500\n' +
      '10 HP - 15 HP: 700 RPM = 7500, 1400 RPM = 6800, 2800 RPM = 6200',
  },
  {
    label: 'Commercial T&C',
    icon: 'i-lucide-scroll-text',
    sample:
      'Format as numbered Terms & Conditions:\n' +
      '- GST 18% extra as applicable\n' +
      '- Validity 30 days from quotation date\n' +
      '- Delivery 2-3 weeks from PO & advance\n' +
      '- Payment 50% advance, 50% before dispatch\n' +
      '- Warranty 12 months against manufacturing defects',
  },
];

async function loadModelsForProvider(provider: string, preferredModel?: string | null) {
  const reqId = ++modelReqSeq;
  if (!provider) {
    activeModel.value = '';
    return;
  }
  loadingModels.value = true;
  try {
    await fetchModels(provider);
    if (reqId !== modelReqSeq) return;
    if (aiChatError.value) {
      errorMsg.value = aiChatError.value;
    }
    const list = models.value || [];
    if (preferredModel && list.some(m => m.id === preferredModel)) {
      activeModel.value = preferredModel;
    } else if (list.length > 0) {
      activeModel.value = list.find(m => m.isFree)?.id || list[0]!.id;
    } else {
      activeModel.value = preferredModel || '';
    }
  } catch (err: any) {
    if (reqId !== modelReqSeq) return;
    errorMsg.value = err?.message || `Could not load models for ${provider}.`;
    activeModel.value = preferredModel || '';
  } finally {
    if (reqId === modelReqSeq) {
      loadingModels.value = false;
    }
  }
}

async function loadAiConfig() {
  errorMsg.value = null;
  try {
    const [savedProvider, savedModel, providers] = await Promise.all([
      getSetting('selectedProvider'),
      getSetting('selectedModel'),
      aiKeys.listProviders(),
    ]);
    const llmProviders = (providers || []).filter(p => p !== 'tavily');
    availableProviders.value = llmProviders;

    const matchedSavedProvider = Boolean(savedProvider && llmProviders.includes(savedProvider));
    activeProvider.value = matchedSavedProvider ? String(savedProvider) : (llmProviders[0] || '');

    if (!activeProvider.value) {
      activeModel.value = '';
      return;
    }

    // Only reuse savedModel when the provider matches; avoids cross-provider model errors
    await loadModelsForProvider(activeProvider.value, matchedSavedProvider ? savedModel : null);
  } catch (err: any) {
    errorMsg.value = err?.message || 'Failed to load AI configuration.';
  }
}

async function onProviderChange(nextProvider: string) {
  activeProvider.value = nextProvider;
  activeModel.value = '';
  errorMsg.value = null;
  await loadModelsForProvider(nextProvider, null);
}

watch(
  () => props.open,
  (val) => {
    if (val) {
      loadAiConfig();
    } else {
      previewDoc.value = null;
      errorMsg.value = null;
    }
  }
);

function inspectPreviewStats(doc: ProseMirrorNode | null) {
  let tables = 0;
  let rows = 0;
  let blocks = 0;
  function walk(node: ProseMirrorNode) {
    if (node.type === 'table') tables++;
    if (node.type === 'tableRow') rows++;
    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'listItem') blocks++;
    for (const child of node.content || []) walk(child);
  }
  if (doc) walk(doc);
  return { tables, rows, blocks };
}

const previewStats = computed(() => inspectPreviewStats(previewDoc.value));

async function generatePreview() {
  if (!rawNotes.value.trim()) {
    errorMsg.value = 'Paste rough specifications, WhatsApp notes, or Excel text first.';
    return;
  }
  if (!activeProvider.value || !activeModel.value) {
    errorMsg.value = 'Configure an AI provider & model in AI Chat Settings first.';
    return;
  }
  const apiKey = await aiKeys.getKey(activeProvider.value);
  if (!apiKey) {
    errorMsg.value = `No API key stored for ${activeProvider.value}.`;
    return;
  }

  loading.value = true;
  errorMsg.value = null;
  try {
    const res = await api.post('/quotations/ai-format', {
      provider: activeProvider.value,
      model: activeModel.value,
      apiKey,
      rawNotes: rawNotes.value,
      docKind: props.docKind,
    });
    if (res?.data?.body_doc) {
      previewDoc.value = res.data.body_doc;
    } else {
      errorMsg.value = 'AI returned an empty document. Try adding more detail to your notes.';
    }
  } catch (err: any) {
    errorMsg.value = err?.message || 'AI structuring failed';
  } finally {
    loading.value = false;
  }
}

function confirmApply(mode: 'append' | 'replace') {
  if (!previewDoc.value) return;
  emit('apply', { doc: previewDoc.value, mode });
  emit('update:open', false);
  previewDoc.value = null;
  rawNotes.value = '';
}
</script>

<template>
  <USlideover
    :open="open"
    side="right"
    title="AI Quotation Body Structurer"
    description="Convert rough specs, WhatsApp messages, or rate lists into clean BOQ tables & formatted clauses."
    :ui="{ content: 'w-full sm:max-w-2xl' }"
    @update:open="(v) => emit('update:open', v)"
  >
    <template #body>
      <div class="space-y-4 text-xs">
        <!-- Inline Provider & Model Bar -->
        <div class="rounded-xl bg-slate-50 dark:bg-zinc-900 p-3 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              AI Engine Configuration
            </span>
            <NuxtLink to="/ai-chat" class="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline">
              Manage API Keys →
            </NuxtLink>
          </div>

          <div v-if="availableProviders.length > 0" class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Provider</span>
              <select
                :value="activeProvider"
                class="h-8 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-bold uppercase text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600"
                @change="onProviderChange(($event.target as HTMLSelectElement).value)"
              >
                <option v-for="p in availableProviders" :key="p" :value="p">{{ p }}</option>
              </select>
            </label>

            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">
                Model <span v-if="loadingModels" class="text-blue-500 normal-case">(loading...)</span>
              </span>
              <select
                v-model="activeModel"
                :disabled="loadingModels"
                class="h-8 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-2 text-xs font-semibold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 disabled:opacity-50"
              >
                <option v-if="models.length === 0 && activeModel" :value="activeModel">{{ activeModel }}</option>
                <option v-for="m in models" :key="m.id" :value="m.id">
                  {{ m.name || m.id }}{{ m.isFree ? ' (Free)' : '' }}
                </option>
              </select>
            </label>
          </div>

          <p v-else class="text-xs text-amber-700 dark:text-amber-400 font-semibold">
            No LLM provider key found. Add a key in AI Settings to enable structuring.
          </p>
        </div>

        <UAlert v-if="errorMsg" color="error" variant="subtle" :title="errorMsg" />

        <!-- Step 1: Raw Notes Input -->
        <template v-if="!previewDoc">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Quick Example Templates
              </span>
              <button
                v-if="rawNotes.trim()"
                type="button"
                class="text-[10px] font-bold text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                @click="rawNotes = ''"
              >
                Clear notes
              </button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <UButton
                v-for="starter in QUICK_STARTERS"
                :key="starter.label"
                size="xs"
                color="neutral"
                variant="soft"
                :icon="starter.icon"
                :label="starter.label"
                class="cursor-pointer font-semibold"
                @click="rawNotes = starter.sample"
              />
            </div>
          </div>

          <label class="block space-y-1">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Rough Notes / Requirements (AI will not invent missing prices)
            </span>
            <textarea
              v-model="rawNotes"
              rows="10"
              placeholder="Paste rough WhatsApp/email specs, panel descriptions, or motor winding price lists here..."
              class="w-full min-h-48 max-h-[45vh] field-sizing-content p-3 rounded-xl border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-xs text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            ></textarea>
          </label>

          <div class="flex flex-wrap items-center gap-4 pt-1">
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Default Apply Mode:</span>
            <label class="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-zinc-300">
              <input v-model="insertMode" type="radio" value="append" class="accent-blue-600" />
              <span>Insert at cursor</span>
            </label>
            <label class="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-zinc-300">
              <input v-model="insertMode" type="radio" value="replace" class="accent-rose-600" />
              <span>Replace entire body</span>
            </label>
          </div>
        </template>

        <!-- Step 2: Live Read-Only Structured Preview Before Committing -->
        <template v-else>
          <div class="rounded-xl bg-emerald-50/75 dark:bg-emerald-950/35 p-3 inset-ring-1 inset-ring-emerald-200 dark:inset-ring-emerald-800/70 flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <UIcon name="i-lucide-sparkles" class="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <p class="font-extrabold text-emerald-800 dark:text-emerald-300">Structured Output Ready for Review</p>
                <p class="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 tabular-nums">
                  Detected {{ previewStats.tables }} {{ previewStats.tables === 1 ? 'table' : 'tables' }} · {{ previewStats.rows }} rows · {{ previewStats.blocks }} text blocks
                </p>
              </div>
            </div>

            <div class="flex items-center gap-1.5">
              <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-pencil" label="Edit Notes" class="cursor-pointer" @click="previewDoc = null" />
              <UButton size="xs" color="neutral" variant="soft" icon="i-lucide-refresh-cw" :loading="loading" label="Regenerate" class="cursor-pointer" @click="generatePreview" />
            </div>
          </div>

          <div class="rounded-xl overflow-hidden max-h-[55vh] flex flex-col">
            <QuotationEditor :model-value="previewDoc" readonly />
          </div>

          <p class="text-[11px] text-slate-500 dark:text-zinc-400">
            Verify all quantities, specifications, and rates above before inserting into your live quotation.
          </p>
        </template>
      </div>
    </template>

    <template #footer>
      <div class="w-full flex flex-wrap items-center justify-between gap-2">
        <UButton color="neutral" variant="outline" label="Cancel" class="cursor-pointer" @click="emit('update:open', false)" />

        <div v-if="!previewDoc" class="flex items-center gap-2">
          <UButton
            color="primary"
            icon="i-lucide-sparkles"
            :loading="loading"
            :disabled="!activeProvider || !activeModel"
            label="Generate Preview"
            class="cursor-pointer font-bold"
            @click="generatePreview"
          />
        </div>

        <div v-else class="flex flex-wrap items-center gap-2">
          <UButton
            :color="insertMode === 'replace' ? 'error' : 'neutral'"
            :variant="insertMode === 'replace' ? 'solid' : 'soft'"
            icon="i-lucide-replace"
            :label="insertMode === 'replace' ? 'Replace Entire Body (Selected)' : 'Replace Entire Body'"
            class="cursor-pointer font-bold"
            @click="confirmApply('replace')"
          />
          <UButton
            :color="insertMode === 'append' ? 'primary' : 'neutral'"
            :variant="insertMode === 'append' ? 'solid' : 'outline'"
            icon="i-lucide-between-horizontal-start"
            :label="insertMode === 'append' ? 'Insert at Cursor (Selected)' : 'Insert at Cursor'"
            class="cursor-pointer font-bold"
            @click="confirmApply('append')"
          />
        </div>
      </div>
    </template>
  </USlideover>
</template>