<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useQuotations, type QuotationTemplate } from '@/composables/useQuotations';
import { useConfirm } from '@/composables/useConfirm';
import QuotationEditor from '@/components/quotations/QuotationEditor.vue';
import {
  createEmptyQuotationDoc,
  createMotorWindingRatePreset,
  createPanelBoardBoqPreset,
  type ProseMirrorNode,
  type QuotationKind,
  type QuotationSummaryConfig,
} from '~~/shared/utils/quotation-doc';

useHead({ title: 'Quotation Templates & Snippets' });

const router = useRouter();
const toast = useToast();
const { confirm } = useConfirm();
const qService = useQuotations();

const loading = ref(false);
const saving = ref(false);
const deletingId = ref<string | null>(null);

const scopeFilter = ref<'ALL' | 'FULL_DOC' | 'SNIPPET'>('ALL');
const search = ref('');

const showEditorDrawer = ref(false);
const editingId = ref<string | null>(null);
const name = ref('');
const description = ref('');
const category = ref('GENERAL');
const scope = ref<'FULL_DOC' | 'SNIPPET'>('FULL_DOC');
const docKind = ref<QuotationKind>('QUOTATION');
const bodyDoc = ref<ProseMirrorNode>(createEmptyQuotationDoc());
const summaryConfig = ref<QuotationSummaryConfig | undefined>(undefined);

async function load() {
  loading.value = true;
  try {
    await qService.fetchTemplates();
  } catch (err: any) {
    toast.add({ title: 'Failed to load templates', description: err?.message, color: 'error' });
  } finally {
    loading.value = false;
  }
}

const filteredTemplates = computed(() => {
  const q = search.value.trim().toLowerCase();
  return qService.templates.value.filter((tpl) => {
    if (scopeFilter.value !== 'ALL' && tpl.scope !== scopeFilter.value) return false;
    if (!q) return true;
    return [tpl.name, tpl.description, tpl.category, tpl.doc_kind]
      .filter(Boolean)
      .some(v => String(v).toLowerCase().includes(q));
  });
});

function summarizeTemplateDoc(doc: ProseMirrorNode | undefined) {
  let tables = 0;
  let rows = 0;
  let hasBoqMath = false;
  const textParts: string[] = [];

  function walk(node: ProseMirrorNode) {
    if (node.type === 'table') {
      tables++;
      if (node.attrs?.tableMode === 'boq') hasBoqMath = true;
    }
    if (node.type === 'tableRow') rows++;
    if (node.type === 'text' && node.text && textParts.length < 30) {
      textParts.push(node.text);
    }
    for (const child of node.content || []) walk(child);
  }
  if (doc) walk(doc);

  const excerpt = textParts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 110);
  return { tables, rows, hasBoqMath, excerpt };
}

function openCreate(preset?: 'panel' | 'motor' | 'terms') {
  editingId.value = null;
  if (preset === 'panel') {
    const p = createPanelBoardBoqPreset();
    name.value = 'Panel Board Hierarchical BOQ Template';
    description.value = 'Main item header rows (blank qty/rate) with nested a/b/c line items.';
    category.value = 'PANEL_BOQ';
    scope.value = 'FULL_DOC';
    docKind.value = p.doc_kind;
    bodyDoc.value = p.body_doc;
  } else if (preset === 'motor') {
    const p = createMotorWindingRatePreset();
    name.value = 'Motor Winding RPM Rate Matrix';
    description.value = 'Multi-column RPM pricing table without Qty/Amount totals.';
    category.value = 'RATE_MATRIX';
    scope.value = 'FULL_DOC';
    docKind.value = p.doc_kind;
    bodyDoc.value = p.body_doc;
  } else if (preset === 'terms') {
    name.value = 'Standard Commercial Terms & Conditions';
    description.value = 'Reusable T&C snippet for quotations.';
    category.value = 'TERMS_SNIPPET';
    scope.value = 'SNIPPET';
    docKind.value = 'QUOTATION';
    bodyDoc.value = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Terms & Conditions' }] },
        {
          type: 'orderedList',
          content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Taxes: GST extra as applicable at the time of dispatch.' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Validity: Offer valid for 30 days from date of issue.' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Payment: 50% advance with PO, balance against delivery.' }] }] },
          ],
        },
      ],
    };
  } else {
    name.value = '';
    description.value = '';
    category.value = 'GENERAL';
    scope.value = 'FULL_DOC';
    docKind.value = 'QUOTATION';
    bodyDoc.value = createEmptyQuotationDoc();
  }
  summaryConfig.value = undefined;
  showEditorDrawer.value = true;
}

function openEdit(tpl: QuotationTemplate, asDuplicate = false) {
  editingId.value = asDuplicate ? null : tpl.id;
  name.value = asDuplicate ? `${tpl.name} (Copy)` : tpl.name;
  description.value = tpl.description || '';
  category.value = tpl.category || 'GENERAL';
  scope.value = tpl.scope || 'FULL_DOC';
  docKind.value = tpl.doc_kind || 'QUOTATION';
  bodyDoc.value = JSON.parse(JSON.stringify(tpl.body_doc || createEmptyQuotationDoc()));
  summaryConfig.value = tpl.summary_config ? JSON.parse(JSON.stringify(tpl.summary_config)) : undefined;
  showEditorDrawer.value = true;
}

async function saveTemplate() {
  if (saving.value) return;
  if (!name.value.trim()) {
    toast.add({ title: 'Template Name Required', color: 'warning' });
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: name.value.trim(),
      description: description.value.trim(),
      category: category.value,
      scope: scope.value,
      doc_kind: docKind.value,
      body_doc: bodyDoc.value,
      ...(summaryConfig.value ? { summary_config: summaryConfig.value } : {}),
    };

    if (editingId.value) {
      await qService.updateTemplate(editingId.value, payload);
      toast.add({ title: 'Template Updated', color: 'success' });
    } else {
      await qService.createTemplate(payload);
      toast.add({ title: 'Template Saved', color: 'success' });
    }

    showEditorDrawer.value = false;
    editingId.value = null;
    await load();
  } catch (err: any) {
    toast.add({
      title: editingId.value ? 'Update Failed' : 'Save Failed',
      description: err?.message || 'Could not persist template.',
      color: 'error',
    });
  } finally {
    saving.value = false;
  }
}

async function removeTemplate(tpl: QuotationTemplate) {
  const ok = await confirm({
    title: 'Delete Template',
    message: `Permanently delete "${tpl.name}"? Existing quotations created from it will not be affected.`,
    variant: 'warning',
    confirmLabel: 'Delete',
  });
  if (!ok) return;

  deletingId.value = tpl.id;
  try {
    await qService.deleteTemplate(tpl.id);
    toast.add({ title: 'Template Deleted', color: 'success' });
    await load();
  } catch (err: any) {
    toast.add({ title: 'Delete Failed', description: err?.message, color: 'error' });
  } finally {
    deletingId.value = null;
  }
}

onMounted(load);
</script>

<template>
  <div class="@container min-h-[calc(100vh-5rem)] bg-slate-50 dark:bg-zinc-950 p-4 md:p-6 space-y-5">
    <!-- Header -->
    <header class="rounded-2xl bg-white dark:bg-zinc-900 p-5 shadow-sm inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 flex flex-wrap items-center justify-between gap-4">
      <div>
        <div class="flex items-center gap-2">
          <UButton color="neutral" variant="ghost" size="xs" icon="i-lucide-arrow-left" label="Back to Quotations" class="cursor-pointer" @click="router.push('/quotations')" />
        </div>
        <h1 class="text-xl font-black text-slate-900 dark:text-white mt-1">Quotation Templates &amp; Snippet Clauses</h1>
        <p class="text-xs text-slate-500 dark:text-zinc-400">Build reusable industry BOQ layouts and commercial clause snippets for instant insertion inside any quotation.</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <UButton size="xs" variant="soft" color="info" icon="i-lucide-layers" label="+ Seed Panel BOQ" class="cursor-pointer font-bold" @click="openCreate('panel')" />
        <UButton size="xs" variant="soft" color="success" icon="i-lucide-grid-2x2" label="+ Seed Motor Matrix" class="cursor-pointer font-bold" @click="openCreate('motor')" />
        <UButton size="xs" variant="soft" color="neutral" icon="i-lucide-scroll-text" label="+ Seed T&C Snippet" class="cursor-pointer font-bold" @click="openCreate('terms')" />
        <UButton size="sm" color="primary" icon="i-lucide-plus" label="New Template" class="cursor-pointer font-bold" @click="openCreate()" />
      </div>
    </header>

    <!-- Filter & Search Bar -->
    <section class="flex flex-wrap items-center justify-between gap-3">
      <div class="inline-flex items-center gap-1.5">
        <UButton
          size="xs"
          :color="scopeFilter === 'ALL' ? 'primary' : 'neutral'"
          :variant="scopeFilter === 'ALL' ? 'solid' : 'outline'"
          :label="`All (${qService.templates.value.length})`"
          class="cursor-pointer font-bold"
          @click="scopeFilter = 'ALL'"
        />
        <UButton
          size="xs"
          :color="scopeFilter === 'FULL_DOC' ? 'primary' : 'neutral'"
          :variant="scopeFilter === 'FULL_DOC' ? 'solid' : 'outline'"
          :label="`Full Templates (${qService.templates.value.filter(t => t.scope === 'FULL_DOC').length})`"
          class="cursor-pointer font-bold"
          @click="scopeFilter = 'FULL_DOC'"
        />
        <UButton
          size="xs"
          :color="scopeFilter === 'SNIPPET' ? 'primary' : 'neutral'"
          :variant="scopeFilter === 'SNIPPET' ? 'solid' : 'outline'"
          :label="`Snippet Blocks (${qService.templates.value.filter(t => t.scope === 'SNIPPET').length})`"
          class="cursor-pointer font-bold"
          @click="scopeFilter = 'SNIPPET'"
        />
      </div>

      <UInput v-model="search" placeholder="Search template name, category..." icon="i-lucide-search" size="xs" class="w-64" />
    </section>

    <div v-if="loading" class="py-16 flex items-center justify-center gap-2 text-xs text-slate-400">
      <UIcon name="i-lucide-loader-2" class="w-4 h-4 animate-spin" />
      <span>Loading templates...</span>
    </div>

    <div
      v-else-if="filteredTemplates.length === 0"
      class="rounded-2xl border-2 border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-16 text-center space-y-2 px-4"
    >
      <UIcon name="i-lucide-layout-template" class="w-10 h-10 mx-auto text-slate-300 dark:text-zinc-700" />
      <p class="text-sm font-bold text-slate-600 dark:text-zinc-300">
        {{ qService.templates.value.length === 0 ? 'No saved templates yet' : 'No templates match your filter' }}
      </p>
      <p class="text-xs text-slate-400">Use the quick buttons above to create Panel BOQ, Motor Winding Matrix, or Terms &amp; Conditions templates.</p>
    </div>

    <!-- Template Gallery -->
    <div v-else class="grid grid-cols-1 @lg:grid-cols-2 @4xl:grid-cols-3 gap-4">
      <article
        v-for="tpl in filteredTemplates"
        :key="tpl.id"
        class="rounded-2xl bg-white dark:bg-zinc-900 p-4 shadow-sm inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 hover:inset-ring-indigo-300 dark:hover:inset-ring-indigo-700 transition flex flex-col justify-between gap-3"
      >
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <UBadge
              size="xs"
              :color="tpl.scope === 'SNIPPET' ? 'info' : 'primary'"
              variant="subtle"
              :label="tpl.scope === 'SNIPPET' ? 'Snippet Block' : 'Full Template'"
            />
            <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{{ tpl.category }}</span>
          </div>

          <div>
            <h3 class="text-sm font-black text-slate-900 dark:text-white">{{ tpl.name }}</h3>
            <p v-if="tpl.description" class="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 line-clamp-2">{{ tpl.description }}</p>
          </div>

          <!-- Structural Content Preview Box -->
          <div class="rounded-lg bg-slate-50 dark:bg-zinc-950/70 p-2.5 inset-ring-1 inset-ring-slate-200/70 dark:inset-ring-zinc-800 space-y-1.5">
            <div class="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span
                v-if="summarizeTemplateDoc(tpl.body_doc).tables > 0"
                class="rounded bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-indigo-700 dark:text-indigo-300 tabular-nums"
              >
                {{ summarizeTemplateDoc(tpl.body_doc).tables }} {{ summarizeTemplateDoc(tpl.body_doc).tables === 1 ? 'Table' : 'Tables' }} · {{ summarizeTemplateDoc(tpl.body_doc).rows }} Rows
              </span>
              <span
                v-if="summarizeTemplateDoc(tpl.body_doc).hasBoqMath"
                class="rounded bg-emerald-50 dark:bg-emerald-950/60 px-1.5 py-0.5 text-emerald-700 dark:text-emerald-300"
              >
                BOQ Math ON
              </span>
              <span class="rounded bg-slate-200/70 dark:bg-zinc-800 px-1.5 py-0.5 text-slate-600 dark:text-zinc-300 uppercase">
                {{ tpl.doc_kind }}
              </span>
            </div>
            <p v-if="summarizeTemplateDoc(tpl.body_doc).excerpt" class="text-[11px] text-slate-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
              {{ summarizeTemplateDoc(tpl.body_doc).excerpt }}
            </p>
          </div>
        </div>

        <div class="flex items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-zinc-800">
          <UButton
            v-if="tpl.scope === 'FULL_DOC'"
            size="xs"
            color="primary"
            variant="soft"
            icon="i-lucide-file-plus"
            label="Use in New Quote"
            class="cursor-pointer font-bold"
            @click="router.push(`/quotations/new?templateId=${tpl.id}`)"
          />
          <span v-else class="text-[11px] font-medium text-slate-400">Editor → Snippets</span>

          <div class="inline-flex items-center gap-1">
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" title="Edit Template" class="cursor-pointer" @click="openEdit(tpl, false)" />
            <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-copy" title="Duplicate Template" class="cursor-pointer" @click="openEdit(tpl, true)" />
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              title="Delete Template"
              :loading="deletingId === tpl.id"
              class="cursor-pointer"
              @click="removeTemplate(tpl)"
            />
          </div>
        </div>
      </article>
    </div>

    <!-- Spacious Full-Width Template Studio Drawer -->
    <USlideover
      :open="showEditorDrawer"
      side="right"
      :title="editingId ? 'Edit Quotation Template / Snippet' : 'Create Quotation Template / Snippet'"
      description="Design full BOQ layouts, RPM matrices, or reusable clauses with the full dynamic editor."
      :ui="{ content: 'w-full sm:max-w-5xl' }"
      @update:open="showEditorDrawer = $event"
    >
      <template #body>
        <div class="space-y-3 text-xs flex flex-col h-full">
          <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            <label class="flex flex-col gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Template Name *</span>
              <UInput v-model="name" placeholder="e.g. 3-Panel Board Hierarchical BOQ" size="sm" />
            </label>
            <label class="flex flex-col gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Short Description</span>
              <UInput v-model="description" placeholder="Optional usage note for estimators" size="sm" />
            </label>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <label class="flex flex-col gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Scope</span>
              <select v-model="scope" class="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-semibold">
                <option value="FULL_DOC">Full Quotation Template</option>
                <option value="SNIPPET">Reusable Snippet Block</option>
              </select>
            </label>

            <label class="flex flex-col gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Category</span>
              <select v-model="category" class="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-semibold">
                <option value="GENERAL">General</option>
                <option value="PANEL_BOQ">Panel BOQ</option>
                <option value="RATE_MATRIX">Rate Matrix</option>
                <option value="SERVICE_PROPOSAL">Service Proposal</option>
                <option value="TERMS_SNIPPET">Terms Snippet</option>
              </select>
            </label>

            <label class="flex flex-col gap-1">
              <span class="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Document Kind</span>
              <select v-model="docKind" class="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 font-semibold">
                <option value="QUOTATION">Quotation</option>
                <option value="ESTIMATE">Estimate</option>
                <option value="RATE_SCHEDULE">Rate Schedule</option>
                <option value="PROPOSAL">Proposal</option>
              </select>
            </label>
          </div>

          <div class="flex-1 min-h-[460px] flex flex-col">
            <QuotationEditor v-model="bodyDoc" />
          </div>
        </div>
      </template>

      <template #footer>
        <div class="w-full flex items-center justify-end gap-2">
          <UButton color="neutral" variant="outline" label="Cancel" class="cursor-pointer" @click="showEditorDrawer = false" />
          <UButton
            color="primary"
            :loading="saving"
            :label="editingId ? 'Save Changes' : 'Create Template'"
            class="cursor-pointer font-bold"
            @click="saveTemplate"
          />
        </div>
      </template>
    </USlideover>
  </div>
</template>