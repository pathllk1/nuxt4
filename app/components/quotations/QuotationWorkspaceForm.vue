<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router';
import { api } from '@/utils/api';
import { useConfirm } from '@/composables/useConfirm';
import {
  useQuotations,
  type QuotationConvertedRef,
  type QuotationExternalAttachment,
  type QuotationRecord,
  type QuotationRevision,
  type QuotationTemplate,
} from '@/composables/useQuotations';
import QuotationEditor from '@/components/quotations/QuotationEditor.vue';
import QuotationSummaryPanel from '@/components/quotations/QuotationSummaryPanel.vue';
import QuotationAiModal from '@/components/quotations/QuotationAiModal.vue';
import QuotationRevisionsModal from '@/components/quotations/QuotationRevisionsModal.vue';
import QuotationTermsModal from '@/components/quotations/QuotationTermsModal.vue';
import StockModal from '@/components/inventory/StockModal.vue';
import EmailDocumentModal, { type EmailDocumentSendContext } from '@/components/accounting/EmailDocumentModal.vue';
import { getTodayIstDate } from '~~/shared/utils/tax-calc';
import {
  createDefaultQuotationTermsConfig,
  createEmptyQuotationDoc,
  createMotorWindingRatePreset,
  createPanelBoardBoqPreset,
  normalizeQuotationTermsConfig,
  resolveActiveQuotationTerms,
  type ProseMirrorNode,
  type QuotationKind,
  type QuotationStatus,
  type QuotationSummaryConfig,
  type QuotationTermsConfig,
} from '~~/shared/utils/quotation-doc';

const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra and Nagar Haveli and Daman and Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman and Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const props = defineProps<{
  quotationId?: string;
}>();

const router = useRouter();
const route = useRoute();
const toast = useToast();
const { confirm } = useConfirm();
const qService = useQuotations();

const editorRef = ref<InstanceType<typeof QuotationEditor> | null>(null);
const extFileInputRef = ref<HTMLInputElement | null>(null);
const headerMenusRef = ref<HTMLElement | null>(null);

const loadingPage = ref(false);
const saving = ref(false);
const revising = ref(false);
const savingTemplate = ref(false);
const uploadingAttachment = ref(false);
const sidebarCollapsed = ref(false);
const zenMode = ref(false);
const openHeaderMenu = ref<'export' | 'more' | null>(null);

const currentId = ref<string | null>(props.quotationId || null);
const quotationNo = ref('AUTO');
const revisionNo = ref(0);
const status = ref<QuotationStatus>('DRAFT');
const docKind = ref<QuotationKind>('QUOTATION');
const issueDate = ref(getTodayIstDate());
const validUntil = ref('');
const subject = ref('');
const reference = ref('');
const firmGstin = ref('');

const partyId = ref<string | null>(null);
const customer = ref({
  name: '',
  company: '',
  attention: '',
  email: '',
  phone: '',
  gstin: '',
  address: '',
  state: '',
});

const bodyMode = ref<'DYNAMIC_DOC' | 'EXTERNAL_FILE'>('DYNAMIC_DOC');
const bodyDoc = ref<ProseMirrorNode>(createEmptyQuotationDoc());
const summaryConfig = ref<QuotationSummaryConfig>({
  enabled: false,
  currency: 'INR',
  show_gst_breakdown: false,
  gst_mode: 'none',
  gst_rate: 18,
  subtotal_override: null,
  tax_amount: null,
  grand_total: null,
  amount_in_words: true,
});
const termsConfig = ref<QuotationTermsConfig>(createDefaultQuotationTermsConfig());

const externalAttachment = ref<QuotationExternalAttachment | null>(null);
const internalNotes = ref('');
const estimatedCost = ref<number | null>(null);
const estimatedMarginPct = ref<number | null>(null);
const revisions = ref<QuotationRevision[]>([]);
const convertedRefs = ref<QuotationConvertedRef[]>([]);

const parties = ref<any[]>([]);
const stocks = ref<any[]>([]);
const firmLocations = ref<any[]>([]);
const templates = ref<QuotationTemplate[]>([]);

const showPartyPicker = ref(false);
const partySearch = ref('');
const showStockModal = ref(false);
const showAiModal = ref(false);
const showRevisionsModal = ref(false);
const showEmailModal = ref(false);
const showSaveTemplateModal = ref(false);
const showReviseModal = ref(false);
const showTermsModal = ref(false);
const reviseNote = ref('');

const newTemplateName = ref('');
const newTemplateCategory = ref('GENERAL');
const newTemplateScope = ref<'FULL_DOC' | 'SNIPPET'>('FULL_DOC');

// Dirty-State Tracking
const savedSnapshot = ref<string | null>(null);
let bypassRouteGuard = false;

function computeDraftSnapshot(): string {
  return JSON.stringify({
    docKind: docKind.value,
    status: status.value,
    issueDate: issueDate.value,
    validUntil: validUntil.value,
    subject: subject.value,
    reference: reference.value,
    firmGstin: firmGstin.value,
    partyId: partyId.value,
    customer: customer.value,
    bodyMode: bodyMode.value,
    bodyDoc: bodyDoc.value,
    summaryConfig: summaryConfig.value,
    termsConfig: termsConfig.value,
    internalNotes: internalNotes.value,
    estimatedCost: estimatedCost.value,
    estimatedMarginPct: estimatedMarginPct.value,
  });
}

function markClean() {
  savedSnapshot.value = computeDraftSnapshot();
}

const isDirty = computed(() => Boolean(savedSnapshot.value) && computeDraftSnapshot() !== savedSnapshot.value);

const docKindTitle = computed(() => {
  if (docKind.value === 'ESTIMATE') return 'Estimate';
  if (docKind.value === 'RATE_SCHEDULE') return 'Rate Schedule';
  if (docKind.value === 'PROPOSAL') return 'Commercial Proposal';
  return 'Dynamic Quotation';
});

const statusBadgeColor = computed<'success' | 'error' | 'info' | 'warning' | 'neutral'>(() => {
  if (status.value === 'ACCEPTED' || status.value === 'CONVERTED') return 'success';
  if (status.value === 'REJECTED' || status.value === 'EXPIRED') return 'error';
  if (status.value === 'SENT') return 'info';
  if (status.value === 'REVISED') return 'warning';
  return 'neutral';
});

useHead(() => ({
  title: `${isDirty.value ? '• ' : ''}${quotationNo.value} · ${subject.value || docKindTitle.value}`,
}));

const anyModalOpen = computed(
  () =>
    showPartyPicker.value ||
    showStockModal.value ||
    showAiModal.value ||
    showRevisionsModal.value ||
    showEmailModal.value ||
    showSaveTemplateModal.value ||
    showReviseModal.value ||
    showTermsModal.value
);

const activeTermsCount = computed(() => resolveActiveQuotationTerms(termsConfig.value).length);

const filteredParties = computed(() => {
  const q = partySearch.value.trim().toLowerCase();
  if (!q) return parties.value;
  return parties.value.filter(p =>
    [p.name, p.firm, p.gstin, p.phone, p.contact, p.email, p.state]
      .filter(Boolean)
      .some(v => String(v).toLowerCase().includes(q))
  );
});

// Automatic GST Intra-State vs Inter-State detection from 2-digit GSTIN state prefix
const detectedGstMode = computed<'intra-state' | 'inter-state' | null>(() => {
  const firmCode = firmGstin.value.trim().slice(0, 2);
  const custCode = customer.value.gstin.trim().slice(0, 2);
  if (/^\d{2}$/.test(firmCode) && /^\d{2}$/.test(custCode)) {
    return firmCode === custCode ? 'intra-state' : 'inter-state';
  }
  return null;
});

watch(
  () => customer.value.gstin,
  (gstin) => {
    const code = gstin.trim().slice(0, 2);
    const matchedState = GST_STATE_CODES[code];
    if (matchedState && !customer.value.state.trim()) {
      customer.value.state = matchedState;
    }
  }
);

function applyDetectedGstMode() {
  if (!detectedGstMode.value) return;
  summaryConfig.value = {
    ...summaryConfig.value,
    enabled: true,
    gst_mode: detectedGstMode.value,
    show_gst_breakdown: true,
    tax_amount: null,
    grand_total: null,
  };
  toast.add({
    title: `Applied ${detectedGstMode.value === 'intra-state' ? 'Intra-State (CGST+SGST)' : 'Inter-State (IGST)'}`,
    color: 'info',
  });
}

function setValidityOffset(days: number) {
  const base = issueDate.value ? new Date(`${issueDate.value}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return;
  base.setDate(base.getDate() + days);
  const yyyy = base.getFullYear();
  const mm = String(base.getMonth() + 1).padStart(2, '0');
  const dd = String(base.getDate()).padStart(2, '0');
  validUntil.value = `${yyyy}-${mm}-${dd}`;
}

function hasMeaningfulBodyContent(): boolean {
  const nodes = bodyDoc.value?.content || [];
  if (nodes.length === 0) return false;
  if (nodes.length > 1) return true;
  const first = nodes[0];
  if (first?.type !== 'paragraph') return true;
  return Boolean(first.content && first.content.length > 0);
}

async function refreshPreviewNumber() {
  if (currentId.value) return;
  try {
    const res = await api.get('/quotations/next-number', {
      params: { docKind: docKind.value, issueDate: issueDate.value },
    });
    if (res?.data?.quotationNo) {
      quotationNo.value = res.data.quotationNo;
    }
  } catch {}
}

async function applyPreset(presetKey: 'panel' | 'motor' | 'blank', skipConfirm = false) {
  openHeaderMenu.value = null;
  if (!skipConfirm && hasMeaningfulBodyContent()) {
    const ok = await confirm({
      title: 'Replace Current Body?',
      message: 'Loading a preset will replace the current quotation body. Continue?',
      variant: 'warning',
      confirmLabel: 'Replace Body',
    });
    if (!ok) return;
  }

  if (presetKey === 'panel') {
    const p = createPanelBoardBoqPreset();
    docKind.value = p.doc_kind;
    subject.value = p.subject;
    bodyDoc.value = p.body_doc;
    summaryConfig.value = { ...p.summary_config, tax_amount: null, grand_total: null };
  } else if (presetKey === 'motor') {
    const p = createMotorWindingRatePreset();
    docKind.value = p.doc_kind;
    subject.value = p.subject;
    bodyDoc.value = p.body_doc;
    summaryConfig.value = { ...p.summary_config, tax_amount: null, grand_total: null };
  } else {
    bodyDoc.value = createEmptyQuotationDoc();
  }
  await refreshPreviewNumber();
}

function applyLoadedRecord(q: QuotationRecord, asClone = false) {
  if (!asClone) {
    currentId.value = q.id;
    quotationNo.value = q.quotation_no;
    revisionNo.value = q.revision_no || 0;
    status.value = q.status;
    revisions.value = q.revisions || [];
    convertedRefs.value = q.converted_refs || [];
    externalAttachment.value = q.external_attachment || null;
    bodyMode.value = q.body_mode || 'DYNAMIC_DOC';
  } else {
    currentId.value = null;
    revisionNo.value = 0;
    status.value = 'DRAFT';
    issueDate.value = getTodayIstDate();
    revisions.value = [];
    convertedRefs.value = [];
    externalAttachment.value = null;
    // Prevent stranding a cloned quote on an empty EXTERNAL_FILE screen
    bodyMode.value = 'DYNAMIC_DOC';
    if (q.body_mode === 'EXTERNAL_FILE') {
      toast.add({
        title: 'Cloned as Dynamic Document',
        description: 'External files are not copied automatically; attach a new file if needed.',
        color: 'info',
      });
    }
  }

  docKind.value = q.doc_kind;
  if (!asClone) issueDate.value = q.issue_date;
  validUntil.value = q.valid_until || '';
  subject.value = q.subject || '';
  reference.value = q.reference || '';
  firmGstin.value = q.firm_gstin || '';
  partyId.value = q.party_id || null;
  customer.value = {
    name: q.customer_snapshot?.name || '',
    company: q.customer_snapshot?.company || '',
    attention: q.customer_snapshot?.attention || '',
    email: q.customer_snapshot?.email || '',
    phone: q.customer_snapshot?.phone || '',
    gstin: q.customer_snapshot?.gstin || '',
    address: q.customer_snapshot?.address || '',
    state: q.customer_snapshot?.state || '',
  };
  bodyDoc.value = q.body_doc || createEmptyQuotationDoc();
  summaryConfig.value = {
    enabled: Boolean(q.summary_config?.enabled),
    currency: q.summary_config?.currency || 'INR',
    show_gst_breakdown: Boolean(q.summary_config?.show_gst_breakdown),
    gst_mode: q.summary_config?.gst_mode || 'none',
    gst_rate: q.summary_config?.gst_rate ?? 18,
    subtotal_override: q.summary_config?.subtotal_override ?? null,
    tax_amount: null,
    grand_total: null,
    amount_in_words: q.summary_config?.amount_in_words !== false,
  };
  termsConfig.value = normalizeQuotationTermsConfig(q.terms_config);
  internalNotes.value = q.internal_notes || '';
  estimatedCost.value = q.estimated_cost ?? null;
  estimatedMarginPct.value = q.estimated_margin_pct ?? null;
}

async function initData() {
  loadingPage.value = true;
  try {
    // Use Promise.allSettled so an auxiliary endpoint hiccup never blocks viewing/editing a quotation
    const [partyRes, stockRes, firmRes, tplRes] = await Promise.allSettled([
      api.get('/accounting/parties'),
      api.get('/inventory/stock'),
      api.get('/firms/current'),
      qService.fetchTemplates(),
    ]);

    if (partyRes.status === 'fulfilled') parties.value = partyRes.value?.data || [];
    if (stockRes.status === 'fulfilled') stocks.value = stockRes.value?.data || [];
    if (firmRes.status === 'fulfilled') firmLocations.value = firmRes.value?.data?.locations || [];
    if (tplRes.status === 'fulfilled') templates.value = tplRes.value || [];

    if (!firmGstin.value && firmLocations.value.length > 0) {
      const defLoc = firmLocations.value.find((l: any) => l.is_default) || firmLocations.value[0];
      firmGstin.value = defLoc?.gst_number || '';
    }

    if (props.quotationId) {
      const rec = await qService.fetchQuotation(props.quotationId);
      applyLoadedRecord(rec, false);
    } else if (route.query.cloneFrom) {
      const rec = await qService.fetchQuotation(String(route.query.cloneFrom));
      applyLoadedRecord(rec, true);
      await refreshPreviewNumber();
    } else if (route.query.templateId) {
      const tpl = templates.value.find(t => t.id === String(route.query.templateId));
      if (tpl) {
        docKind.value = tpl.doc_kind || 'QUOTATION';
        bodyDoc.value = tpl.body_doc;
        if (tpl.summary_config) {
          summaryConfig.value = { ...summaryConfig.value, ...tpl.summary_config, tax_amount: null, grand_total: null };
        }
        if (tpl.terms_config) {
          termsConfig.value = normalizeQuotationTermsConfig(tpl.terms_config);
        }
        subject.value = tpl.name;
      }
      await refreshPreviewNumber();
    } else if (route.query.preset === 'panel') {
      await applyPreset('panel', true);
    } else if (route.query.preset === 'motor') {
      await applyPreset('motor', true);
    } else {
      await refreshPreviewNumber();
    }

    await nextTick();
    markClean();
  } catch (err: any) {
    toast.add({ title: 'Failed to load quotation data', description: err?.message, color: 'error' });
  } finally {
    loadingPage.value = false;
  }
}

function selectParty(p: any) {
  partyId.value = p._id || p.id || null;
  const gstin = p.gstin || '';
  const stateFromCode = GST_STATE_CODES[gstin.trim().slice(0, 2)] || '';
  customer.value = {
    name: p.name || p.firm || '',
    company: p.firm || p.name || '',
    attention: '',
    email: p.email || '',
    phone: p.phone || p.contact || '',
    gstin,
    address: p.address || '',
    state: p.state || stateFromCode,
  };
  showPartyPicker.value = false;

  if (summaryConfig.value.enabled && detectedGstMode.value && summaryConfig.value.gst_mode !== detectedGstMode.value) {
    summaryConfig.value = {
      ...summaryConfig.value,
      gst_mode: detectedGstMode.value,
      show_gst_breakdown: true,
      tax_amount: null,
      grand_total: null,
    };
  }
}

function onStockSelect(stock: any) {
  showStockModal.value = false;
  editorRef.value?.insertStockItemIntoEditor(stock);
}

async function saveQuotation(): Promise<boolean> {
  if (saving.value) return false;
  if (!subject.value.trim()) {
    toast.add({ title: 'Subject Required', description: 'Enter a subject/title for this quotation.', color: 'warning' });
    return false;
  }
  if (!customer.value.name.trim() && !customer.value.company.trim()) {
    toast.add({ title: 'Customer Required', description: 'Select an existing Party or type a customer/prospect name.', color: 'warning' });
    return false;
  }

  saving.value = true;
  try {
    const payload = {
      doc_kind: docKind.value,
      status: status.value,
      issue_date: issueDate.value,
      valid_until: validUntil.value || undefined,
      subject: subject.value.trim(),
      reference: reference.value.trim() || undefined,
      party_id: partyId.value || null,
      customer_snapshot: customer.value,
      firm_gstin: firmGstin.value || undefined,
      body_mode: bodyMode.value,
      body_doc: bodyDoc.value,
      summary_config: summaryConfig.value,
      terms_config: termsConfig.value,
      internal_notes: internalNotes.value,
      estimated_cost: estimatedCost.value,
      estimated_margin_pct: estimatedMarginPct.value,
    };

    if (currentId.value) {
      const updated = await qService.updateQuotation(currentId.value, payload);
      applyLoadedRecord(updated, false);
      await nextTick();
      markClean();
      toast.add({ title: 'Quotation Saved', description: `${updated.quotation_no} updated.`, color: 'success' });
      return true;
    } else {
      const created = await qService.createQuotation(payload);
      toast.add({ title: 'Quotation Created', description: `${created.quotation_no} created.`, color: 'success' });
      bypassRouteGuard = true;
      await router.replace(`/quotations/${created.id}`);
      return true;
    }
  } catch (err: any) {
    toast.add({ title: 'Save Failed', description: err?.message || 'Could not save quotation', color: 'error' });
    return false;
  } finally {
    saving.value = false;
  }
}

/**
 * Prevents exporting, emailing, or converting a stale server snapshot when unsaved edits exist.
 */
async function ensureSavedBeforeAction(actionLabel: string): Promise<boolean> {
  if (!currentId.value) {
    toast.add({ title: 'Save Draft First', description: `Save this quotation before ${actionLabel}.`, color: 'warning' });
    return false;
  }
  if (!isDirty.value) return true;

  const ok = await confirm({
    title: 'Unsaved Changes Detected',
    message: `You have unsaved edits. Save ${quotationNo.value} now before ${actionLabel} so the latest rates and terms are included?`,
    confirmLabel: 'Save & Continue',
  });
  if (!ok) return false;
  return await saveQuotation();
}

async function handleExport(kind: 'pdf' | 'docx' | 'xlsx') {
  openHeaderMenu.value = null;
  const label = kind === 'pdf' ? 'downloading PDF' : kind === 'docx' ? 'downloading Word' : 'downloading Excel';
  if (!(await ensureSavedBeforeAction(label))) return;
  if (!currentId.value) return;

  const target = { id: currentId.value, quotation_no: quotationNo.value, revision_no: revisionNo.value };
  try {
    if (kind === 'pdf') await qService.downloadPdf(target);
    else if (kind === 'docx') await qService.downloadDocx(target);
    else await qService.downloadExcel(target);
  } catch (err: any) {
    toast.add({ title: 'Export Failed', description: err?.message || `Could not generate ${kind.toUpperCase()}`, color: 'error' });
  }
}

async function openEmailWithGuard() {
  openHeaderMenu.value = null;
  if (!(await ensureSavedBeforeAction('emailing the customer'))) return;
  showEmailModal.value = true;
}

async function createRevisionSnapshot() {
  if (revising.value) return;
  if (!currentId.value) {
    toast.add({ title: 'Save First', description: 'Save the draft before creating a new revision.', color: 'warning' });
    return;
  }
  revising.value = true;
  try {
    const res = await qService.reviseQuotation(currentId.value, {
      subject: subject.value,
      customer_snapshot: customer.value,
      body_doc: bodyDoc.value,
      summary_config: summaryConfig.value,
      terms_config: termsConfig.value,
      change_note: reviseNote.value,
    });
    if (res?.quotation) {
      revisionNo.value = res.quotation.revision_no;
      status.value = res.quotation.status;
    }
    if (res?.revision) {
      revisions.value = [res.revision, ...revisions.value];
    }
    reviseNote.value = '';
    showReviseModal.value = false;
    await nextTick();
    markClean();
    toast.add({ title: `Revision ${revisionNo.value} Created`, color: 'success' });
  } catch (err: any) {
    toast.add({ title: 'Revision Failed', description: err?.message, color: 'error' });
  } finally {
    revising.value = false;
  }
}

function handleRestoreRevision(rev: QuotationRevision) {
  bodyDoc.value = rev.body_doc;
  subject.value = rev.subject;
  if (rev.customer_snapshot) {
    customer.value = {
      name: rev.customer_snapshot.name || '',
      company: rev.customer_snapshot.company || '',
      attention: rev.customer_snapshot.attention || '',
      email: rev.customer_snapshot.email || '',
      phone: rev.customer_snapshot.phone || '',
      gstin: rev.customer_snapshot.gstin || '',
      address: rev.customer_snapshot.address || '',
      state: rev.customer_snapshot.state || '',
    };
  }
  if (rev.summary_config) {
    summaryConfig.value = {
      ...summaryConfig.value,
      ...rev.summary_config,
      tax_amount: null,
      grand_total: null,
    };
  }
  termsConfig.value = normalizeQuotationTermsConfig(rev.terms_config);
  toast.add({
    title: `Loaded Rev ${rev.revision_no} into Editor`,
    description: 'Review changes and click Update (Ctrl+S) to persist.',
    color: 'info',
  });
}

async function handleExternalAttachmentUpload(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file || uploadingAttachment.value) return;
  if (!currentId.value) {
    toast.add({ title: 'Save Quotation First', description: 'Save the quotation record before uploading an external file.', color: 'warning' });
    return;
  }

  uploadingAttachment.value = true;
  try {
    const res = await qService.uploadExternalAttachment(currentId.value, file);
    externalAttachment.value = res.data;
    bodyMode.value = 'EXTERNAL_FILE';
    await nextTick();
    markClean();
    toast.add({ title: 'External File Attached', description: res.message || file.name, color: 'success' });
  } catch (err: any) {
    toast.add({ title: 'Upload Failed', description: err?.message, color: 'error' });
  } finally {
    uploadingAttachment.value = false;
  }
}

async function handleDownloadExternalAttachment() {
  if (!currentId.value || !externalAttachment.value) return;
  try {
    await qService.downloadExternalAttachment(currentId.value, externalAttachment.value.filename);
  } catch (err: any) {
    toast.add({ title: 'Download Failed', description: err?.message, color: 'error' });
  }
}

async function saveAsTemplate() {
  if (savingTemplate.value) return;
  if (!newTemplateName.value.trim()) {
    toast.add({ title: 'Template Name Required', color: 'warning' });
    return;
  }
  savingTemplate.value = true;
  try {
    const created = await qService.createTemplate({
      name: newTemplateName.value.trim(),
      category: newTemplateCategory.value,
      scope: newTemplateScope.value,
      doc_kind: docKind.value,
      body_doc: bodyDoc.value,
      summary_config: summaryConfig.value,
      terms_config: termsConfig.value,
    });
    templates.value = [created, ...templates.value];
    showSaveTemplateModal.value = false;
    newTemplateName.value = '';
    toast.add({ title: 'Template Saved', color: 'success' });
  } catch (err: any) {
    toast.add({ title: 'Template Save Failed', description: err?.message, color: 'error' });
  } finally {
    savingTemplate.value = false;
  }
}

async function sendQuotationEmail(ctx: EmailDocumentSendContext) {
  if (!currentId.value) throw new Error('Save quotation before emailing');
  const res = await api.post(`/quotations/${currentId.value}/email`, {
    ...ctx.smtp,
    to: ctx.to,
    cc: ctx.cc,
    subject: ctx.subject,
    message: ctx.message,
  });
  if (status.value === 'DRAFT' || status.value === 'REVISED') {
    status.value = 'SENT';
    markClean();
  }
  return res;
}

async function convertQuotation(targetType: 'PROFORMA' | 'SALES' | 'WORK_ORDER') {
  if (!(await ensureSavedBeforeAction('converting this quotation'))) return;
  if (!currentId.value) return;

  const targetName =
    targetType === 'WORK_ORDER'
      ? 'Client Work Order'
      : targetType === 'PROFORMA'
        ? 'Proforma Invoice'
        : 'Sales Invoice';

  const ok = await confirm({
    title: `Convert to ${targetName}`,
    message: `Mark ${quotationNo.value} as Converted and pre-fill the ${targetName} form? No accounting entries are posted until you save the target form.`,
    confirmLabel: 'Continue',
  });
  if (!ok) return;

  bypassRouteGuard = true;
  if (targetType === 'WORK_ORDER') {
    router.push({ path: '/documents', query: { fromQuotation: currentId.value } });
  } else {
    router.push({
      path: '/accounting/sales/new',
      query: { fromQuotation: currentId.value, targetType },
    });
  }
}

function getConvertedRefRoute(refItem: QuotationConvertedRef): string | null {
  if (!refItem.target_id) return null;
  if (refItem.target_type === 'WORK_ORDER') return `/documents`;
  if (refItem.target_type === 'PROFORMA' || refItem.target_type === 'SALES') {
    return `/accounting/sales/${refItem.target_id}`;
  }
  return null;
}

function handlePageKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (openHeaderMenu.value) {
      openHeaderMenu.value = null;
      return;
    }
    if (zenMode.value && !anyModalOpen.value) {
      zenMode.value = false;
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    zenMode.value = !zenMode.value;
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (!saving.value) saveQuotation();
  } else if ((e.ctrlKey || e.metaKey) && e.key === '\\') {
    e.preventDefault();
    sidebarCollapsed.value = !sidebarCollapsed.value;
  } else if (e.key === 'F2' && !anyModalOpen.value) {
    e.preventDefault();
    showStockModal.value = true;
  } else if (e.key === 'F3' && !anyModalOpen.value) {
    e.preventDefault();
    showPartyPicker.value = true;
  }
}

function handleDocumentClick(e: MouseEvent) {
  if (!openHeaderMenu.value) return;
  const target = e.target as HTMLElement | null;
  if (headerMenusRef.value && target && !headerMenusRef.value.contains(target)) {
    openHeaderMenu.value = null;
  }
}

function handleBeforeUnload(e: BeforeUnloadEvent) {
  if (isDirty.value) {
    e.preventDefault();
    e.returnValue = '';
  }
}

onBeforeRouteLeave(async () => {
  if (bypassRouteGuard || !isDirty.value) return true;
  const ok = await confirm({
    title: 'Leave With Unsaved Changes?',
    message: `You have unsaved edits on ${quotationNo.value}. Discard changes and leave this page?`,
    variant: 'warning',
    confirmLabel: 'Discard & Leave',
  });
  return ok;
});

onMounted(() => {
  window.addEventListener('keydown', handlePageKeydown);
  window.addEventListener('beforeunload', handleBeforeUnload);
  document.addEventListener('mousedown', handleDocumentClick);
  initData();
});

onUnmounted(() => {
  window.removeEventListener('keydown', handlePageKeydown);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  document.removeEventListener('mousedown', handleDocumentClick);
});
</script>

<template>
  <div
    class="flex flex-col bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-zinc-100 border border-slate-300 dark:border-zinc-800 lg:overflow-hidden"
    :class="zenMode ? 'fixed inset-0 z-[9000] h-screen border-0' : 'h-auto lg:h-[calc(100vh-84px)] min-h-[calc(100vh-84px)]'"
  >
    <!-- Top Workspace Command Header -->
    <header v-show="!zenMode" class="relative z-40 shrink-0 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 px-3 py-2 flex flex-wrap items-center gap-3">
      <!-- Title & Identity Block -->
      <div class="w-full lg:w-[328px] lg:shrink-0 lg:pr-3 lg:border-r border-slate-200 dark:border-zinc-800 space-y-0.5">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              title="Back to Quotations"
              class="inline-flex items-center justify-center w-6 h-6 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
              @click="router.push('/quotations')"
            >
              <UIcon name="i-lucide-arrow-left" class="w-3.5 h-3.5" />
            </button>
            <span class="font-mono text-[11px] font-black tracking-wider uppercase text-slate-600 dark:text-zinc-300 truncate">
              {{ quotationNo }}
            </span>
            <UBadge v-if="revisionNo > 0" size="xs" color="info" variant="soft" :label="`R${revisionNo}`" />
          </div>

          <div class="flex items-center gap-1.5 shrink-0">
            <span
              v-if="savedSnapshot"
              class="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider"
              :class="
                isDirty
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
              "
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="isDirty ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'" />
              {{ isDirty ? 'Unsaved' : 'Saved' }}
            </span>
            <UBadge size="xs" variant="subtle" :color="statusBadgeColor" :label="status" />
          </div>
        </div>

        <h1 class="text-base font-black tracking-tight text-slate-900 dark:text-white truncate">
          {{ docKindTitle }}
        </h1>
      </div>

      <!-- Inline Metadata Strip -->
      <div class="flex-1 flex flex-wrap items-end gap-2">
        <label class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Doc Kind</span>
          <select
            v-model="docKind"
            :disabled="Boolean(currentId)"
            class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 disabled:opacity-60 disabled:cursor-not-allowed"
            @change="refreshPreviewNumber"
          >
            <option value="QUOTATION">Quotation</option>
            <option value="ESTIMATE">Estimate</option>
            <option value="RATE_SCHEDULE">Rate Schedule</option>
            <option value="PROPOSAL">Commercial Proposal</option>
          </select>
        </label>

        <label class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Status</span>
          <select
            v-model="status"
            class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
          >
            <option value="DRAFT">Draft</option>
            <option value="SENT">Sent</option>
            <option value="REVISED">Revised</option>
            <option value="ACCEPTED">Accepted</option>
            <option value="REJECTED">Rejected</option>
            <option value="EXPIRED">Expired</option>
            <option value="CONVERTED">Converted</option>
          </select>
        </label>

        <label class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Issue Date</span>
          <input
            v-model="issueDate"
            type="date"
            class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
            @change="refreshPreviewNumber"
          />
        </label>

        <label class="flex flex-col gap-0.5">
          <span class="flex items-center justify-between gap-2 text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span>Valid Until</span>
            <span class="inline-flex items-center gap-1 normal-case">
              <button type="button" class="text-[9px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer" @click.prevent="setValidityOffset(15)">+15d</button>
              <button type="button" class="text-[9px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer" @click.prevent="setValidityOffset(30)">+30d</button>
            </span>
          </span>
          <input
            v-model="validUntil"
            type="date"
            class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
          />
        </label>

        <label v-if="firmLocations.length > 0" class="flex flex-col gap-0.5">
          <span class="text-[9px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-zinc-400">Branch / GSTIN</span>
          <select
            v-model="firmGstin"
            class="h-7 max-w-48 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20"
          >
            <option v-for="loc in firmLocations" :key="loc.gst_number || loc.state_code" :value="loc.gst_number || ''">
              {{ loc.gst_number || 'Default' }} - {{ loc.state || '' }}
            </option>
          </select>
        </label>
      </div>

      <!-- Streamlined Command Actions -->
      <div ref="headerMenusRef" class="ml-auto flex items-center gap-1.5">
        <!-- Collapse / Expand Sidebar -->
        <UButton
          size="xs"
          color="neutral"
          variant="outline"
          :icon="sidebarCollapsed ? 'i-lucide-panel-left-open' : 'i-lucide-panel-left-close'"
          :title="sidebarCollapsed ? 'Show Sidebar (Ctrl+\\)' : 'Maximize Editor Canvas (Ctrl+\\)'"
          class="hidden lg:inline-flex cursor-pointer"
          @click="sidebarCollapsed = !sidebarCollapsed"
        />

        <!-- Export & Share Menu -->
        <div v-if="currentId" class="relative">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-download"
            trailing-icon="i-lucide-chevron-down"
            label="Export"
            :loading="qService.isDownloading(currentId)"
            class="cursor-pointer font-bold"
            @click="openHeaderMenu = openHeaderMenu === 'export' ? null : 'export'"
          />

          <div
            v-if="openHeaderMenu === 'export'"
            class="absolute right-0 mt-1.5 w-52 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 text-xs"
          >
            <button
              type="button"
              class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="handleExport('pdf')"
            >
              <UIcon name="i-lucide-file-text" class="w-4 h-4 text-rose-500" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="handleExport('docx')"
            >
              <UIcon name="i-lucide-file-type-2" class="w-4 h-4 text-blue-600" />
              <span>Download Word (.docx)</span>
            </button>
            <button
              type="button"
              class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="handleExport('xlsx')"
            >
              <UIcon name="i-lucide-sheet" class="w-4 h-4 text-emerald-600" />
              <span>Download Excel (.xlsx)</span>
            </button>
            <div class="my-1 border-t border-slate-100 dark:border-zinc-800" />
            <button
              type="button"
              class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 cursor-pointer"
              @click="openEmailWithGuard"
            >
              <UIcon name="i-lucide-mail" class="w-4 h-4" />
              <span>Email Quotation</span>
            </button>
          </div>
        </div>

        <!-- More Actions Menu (Revisions, Templates, Presets) -->
        <div class="relative">
          <UButton
            size="xs"
            color="neutral"
            variant="outline"
            icon="i-lucide-ellipsis-vertical"
            label="Actions"
            class="cursor-pointer font-bold"
            @click="openHeaderMenu = openHeaderMenu === 'more' ? null : 'more'"
          />

          <div
            v-if="openHeaderMenu === 'more'"
            class="absolute right-0 mt-1.5 w-56 rounded-xl bg-white dark:bg-zinc-900 p-1.5 shadow-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 z-50 space-y-0.5 text-xs"
          >
            <template v-if="currentId">
              <button
                type="button"
                class="w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                @click="openHeaderMenu = null; showRevisionsModal = true"
              >
                <span class="inline-flex items-center gap-2">
                  <UIcon name="i-lucide-history" class="w-4 h-4 text-slate-500" />
                  <span>Revision History</span>
                </span>
                <UBadge size="xs" color="neutral" variant="subtle" :label="String(revisions.length)" />
              </button>
              <button
                type="button"
                class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                @click="openHeaderMenu = null; showReviseModal = true"
              >
                <UIcon name="i-lucide-git-branch-plus" class="w-4 h-4 text-blue-600" />
                <span>Create Revision (+Rev)</span>
              </button>
              <div class="my-1 border-t border-slate-100 dark:border-zinc-800" />
            </template>

            <button
              type="button"
              class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
              @click="openHeaderMenu = null; showSaveTemplateModal = true"
            >
              <UIcon name="i-lucide-layout-template" class="w-4 h-4 text-indigo-500" />
              <span>Save as Template / Snippet</span>
            </button>

            <template v-if="!currentId">
              <div class="my-1 border-t border-slate-100 dark:border-zinc-800" />
              <p class="px-2.5 pt-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Load Starter Preset</p>
              <button
                type="button"
                class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                @click="applyPreset('panel')"
              >
                <UIcon name="i-lucide-layers" class="w-4 h-4 text-blue-500" />
                <span>Panel Board BOQ</span>
              </button>
              <button
                type="button"
                class="w-full flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-semibold text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 cursor-pointer"
                @click="applyPreset('motor')"
              >
                <UIcon name="i-lucide-grid-2x2" class="w-4 h-4 text-emerald-500" />
                <span>Motor Winding RPM Matrix</span>
              </button>
            </template>
          </div>
        </div>

        <!-- Primary Save CTA -->
        <button
          type="button"
          :disabled="saving"
          class="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-2 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :class="{ 'ring-2 ring-blue-400 ring-offset-1 dark:ring-offset-zinc-900': isDirty }"
          @click="saveQuotation"
        >
          <UIcon v-if="saving" name="i-lucide-loader-2" class="w-3.5 h-3.5 animate-spin" />
          <span>{{ saving ? 'Saving...' : (currentId ? 'Update' : 'Save Draft') }}</span>
          <kbd class="px-1 py-0.5 rounded bg-white/20 text-[9px] font-mono">Ctrl+S</kbd>
        </button>
      </div>
    </header>

    <!-- Initial Loader -->
    <div v-if="loadingPage" class="flex-1 flex items-center justify-center gap-2 text-xs font-bold text-slate-400 py-16">
      <UIcon name="i-lucide-loader-2" class="w-4 h-4 animate-spin" />
      <span>Loading quotation workspace...</span>
    </div>

    <!-- Workspace Body -->
    <main v-else class="flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden">
      <!-- Collapsible Left Sidebar -->
      <aside
        v-show="!zenMode && !sidebarCollapsed"
        class="@container w-full lg:w-[340px] lg:shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-zinc-800 flex flex-col lg:overflow-y-auto divide-y divide-slate-200 dark:divide-zinc-800"
      >
        <!-- Quote To / Party Section -->
        <section class="p-3 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div>
              <p class="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500 dark:text-zinc-400">Party</p>
              <h2 class="text-xs font-extrabold uppercase text-slate-900 dark:text-zinc-100">Quote To</h2>
            </div>
            <div class="flex items-center gap-1.5">
              <button
                v-if="partyId"
                type="button"
                class="rounded px-2 py-0.5 text-[10px] font-extrabold bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-700 hover:bg-slate-200 dark:hover:bg-zinc-700 cursor-pointer"
                @click="partyId = null"
              >
                Unlink
              </button>
              <button
                type="button"
                class="rounded px-2 py-0.5 text-[10px] font-extrabold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 inset-ring-1 inset-ring-blue-200 dark:inset-ring-blue-800/70 hover:bg-blue-100 dark:hover:bg-blue-900/60 cursor-pointer"
                @click="showPartyPicker = true"
              >
                Pick (F3)
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 @2xs:grid-cols-2 gap-2">
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Contact / Name *</span>
              <input v-model="customer.name" type="text" placeholder="Customer name *" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Company / Org</span>
              <input v-model="customer.company" type="text" placeholder="Organization" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Email</span>
              <input v-model="customer.email" type="email" placeholder="Dispatch email" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Phone / WhatsApp</span>
              <input v-model="customer.phone" type="text" placeholder="Phone number" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Kind Attn</span>
              <input v-model="customer.attention" type="text" placeholder="Optional" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">GSTIN</span>
              <input v-model="customer.gstin" type="text" placeholder="15-digit GSTIN" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 font-mono text-[11px] font-bold uppercase text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="@2xs:col-span-2 flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">State</span>
              <input v-model="customer.state" type="text" placeholder="Auto from GSTIN" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="@2xs:col-span-2 flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Address (Multi-line)</span>
              <textarea
                v-model="customer.address"
                rows="2"
                placeholder="Street / Area&#10;City - PIN, State"
                class="w-full rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 py-1 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900 resize-y"
              />
            </label>
          </div>

          <!-- Smart GST Jurisdiction Hint -->
          <div
            v-if="detectedGstMode && summaryConfig.gst_mode !== detectedGstMode"
            class="flex items-center justify-between gap-2 rounded-lg bg-indigo-50/75 dark:bg-indigo-950/40 px-2.5 py-1.5 text-[10px] inset-ring-1 inset-ring-indigo-200/80 dark:inset-ring-indigo-800/60"
          >
            <span class="font-semibold text-indigo-700 dark:text-indigo-300">
              GSTIN Match: <strong>{{ detectedGstMode === 'intra-state' ? 'Intra-State (CGST+SGST)' : 'Inter-State (IGST)' }}</strong>
            </span>
            <button
              type="button"
              class="shrink-0 rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-white hover:bg-indigo-700 cursor-pointer"
              @click="applyDetectedGstMode"
            >
              Apply
            </button>
          </div>
        </section>

        <!-- Details: Subject & Reference -->
        <section class="p-3 space-y-2">
          <div>
            <p class="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500 dark:text-zinc-400">Details</p>
            <h2 class="text-xs font-extrabold uppercase text-slate-900 dark:text-zinc-100">Subject &amp; Reference</h2>
          </div>

          <div class="space-y-2">
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">Subject / Title *</span>
              <input v-model="subject" type="text" placeholder="e.g. Quotation for 3 Types of Panel Boards" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
            <label class="flex flex-col gap-0.5">
              <span class="text-[9px] font-extrabold uppercase text-slate-500 dark:text-zinc-400">RFQ / Reference</span>
              <input v-model="reference" type="text" placeholder="Enquiry / Email reference" class="h-7 rounded-md border border-slate-300 dark:border-zinc-700 bg-slate-50 dark:bg-zinc-800 px-2 text-[11px] font-bold text-slate-900 dark:text-zinc-100 outline-none focus:border-blue-600 focus:bg-white dark:focus:bg-zinc-900" />
            </label>
          </div>
        </section>

        <!-- Commercial Summary & Margin Cockpit -->
        <QuotationSummaryPanel
          :summary-config="summaryConfig"
          :body-doc="bodyDoc"
          :internal-notes="internalNotes"
          :estimated-cost="estimatedCost"
          :estimated-margin-pct="estimatedMarginPct"
          @update:summary-config="summaryConfig = $event"
          @update:internal-notes="internalNotes = $event"
          @update:estimated-cost="estimatedCost = $event"
          @update:estimated-margin-pct="estimatedMarginPct = $event"
        />

        <!-- Convert Accepted Quote -->
        <section v-if="currentId" class="p-3 space-y-2">
          <div>
            <p class="text-[10px] font-extrabold uppercase tracking-[0.12em] text-slate-500 dark:text-zinc-400">Next Step</p>
            <h2 class="text-xs font-extrabold uppercase text-slate-900 dark:text-zinc-100">Convert Quotation</h2>
          </div>

          <div class="space-y-1.5">
            <UButton block size="xs" color="primary" variant="soft" icon="i-lucide-file-spreadsheet" label="Convert to Proforma Invoice" class="justify-start cursor-pointer" @click="convertQuotation('PROFORMA')" />
            <UButton block size="xs" color="success" variant="soft" icon="i-lucide-receipt" label="Convert to Sales Invoice" class="justify-start cursor-pointer" @click="convertQuotation('SALES')" />
            <UButton block size="xs" color="info" variant="soft" icon="i-lucide-briefcase" label="Convert to Client Work Order" class="justify-start cursor-pointer" @click="convertQuotation('WORK_ORDER')" />
          </div>

          <div v-if="convertedRefs.length > 0" class="pt-2 border-t border-slate-100 dark:border-zinc-800 space-y-1">
            <span class="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Converted Links</span>
            <div v-for="(c, idx) in convertedRefs" :key="idx" class="text-[11px]">
              <NuxtLink
                v-if="getConvertedRefRoute(c)"
                :to="getConvertedRefRoute(c)!"
                class="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <UIcon name="i-lucide-arrow-up-right" class="w-3 h-3" />
                <span>{{ c.target_type }} {{ c.target_no || c.target_id }}</span>
              </NuxtLink>
              <span v-else class="text-slate-600 dark:text-zinc-400">• {{ c.target_type }} {{ c.target_no || c.target_id }}</span>
            </div>
          </div>
        </section>
      </aside>

      <!-- Main Panel: Full-Height Dynamic Body Editor or External File -->
      <section class="flex-1 min-w-0 min-h-[75vh] lg:min-h-0 flex flex-col overflow-hidden">
        <div class="h-9 shrink-0 px-3 bg-white dark:bg-zinc-900 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-3">
          <div class="inline-flex items-center gap-1">
            <button
              type="button"
              class="h-6.5 px-2.5 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              :class="
                bodyMode === 'DYNAMIC_DOC'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100'
              "
              @click="bodyMode = 'DYNAMIC_DOC'"
            >
              <UIcon name="i-lucide-file-edit" class="w-3.5 h-3.5" />
              <span>Dynamic Body Editor</span>
            </button>

            <button
              type="button"
              class="h-6.5 px-2.5 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              :class="
                bodyMode === 'EXTERNAL_FILE'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100'
              "
              @click="bodyMode = 'EXTERNAL_FILE'"
            >
              <UIcon name="i-lucide-paperclip" class="w-3.5 h-3.5" />
              <span>External Word / Excel / PDF</span>
            </button>
          </div>

          <div class="hidden sm:flex items-center gap-2.5 text-[10px] font-bold text-slate-500 dark:text-zinc-400">
            <span v-if="subject" class="truncate max-w-xs text-slate-700 dark:text-zinc-300">{{ subject }}</span>
            <span><kbd class="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-mono">F2</kbd> Stock</span>
            <span><kbd class="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-mono">F3</kbd> Party</span>
            <span class="hidden xl:inline"><kbd class="px-1 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 font-mono">Ctrl+\</kbd> Focus</span>
          </div>
        </div>

        <!-- Enterprise Dynamic Rich Document & Table Editor -->
        <QuotationEditor
          v-if="bodyMode === 'DYNAMIC_DOC'"
          ref="editorRef"
          v-model="bodyDoc"
          full-height
          :currency="summaryConfig.currency"
          :show-terms-button="true"
          :active-terms-count="activeTermsCount"
          :zen-mode="zenMode"
          :templates="templates"
          @open-stock-picker="showStockModal = true"
          @open-ai-modal="showAiModal = true"
          @open-terms="showTermsModal = !showTermsModal"
          @toggle-zen="zenMode = !zenMode"
        />

        <!-- External Attachment Mode -->
        <div v-else class="flex-1 min-h-0 flex items-center justify-center p-8 overflow-y-auto bg-slate-100/80 dark:bg-zinc-950/60">
          <div class="max-w-lg w-full rounded-2xl border-2 border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-8 text-center space-y-4 shadow-sm">
            <UIcon name="i-lucide-file-up" class="w-10 h-10 mx-auto text-blue-600 dark:text-blue-400" />
            <div>
              <h3 class="text-sm font-black text-slate-800 dark:text-zinc-100">External Quotation Document Mode</h3>
              <p class="text-xs text-slate-500 dark:text-zinc-400 mt-1">
                Attach a quotation prepared externally in MS Word, Excel, or PDF (max 3 MB) while keeping ERP numbering, revisions &amp; email tracking.
              </p>
            </div>

            <div
              v-if="externalAttachment"
              class="inline-flex flex-wrap items-center justify-center gap-2.5 px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 inset-ring-1 inset-ring-emerald-200 dark:inset-ring-emerald-800 text-xs"
            >
              <span class="font-bold text-emerald-700 dark:text-emerald-300">{{ externalAttachment.filename }}</span>
              <span class="text-slate-500 dark:text-zinc-400 tabular-nums">({{ Math.round((externalAttachment.size_bytes || 0) / 1024) }} KB)</span>
              <button
                v-if="currentId"
                type="button"
                class="text-blue-600 dark:text-blue-400 font-bold underline cursor-pointer"
                @click="handleDownloadExternalAttachment"
              >
                Download
              </button>
            </div>

            <div>
              <input ref="extFileInputRef" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" class="hidden" @change="handleExternalAttachmentUpload" />
              <UButton
                color="primary"
                icon="i-lucide-upload"
                :loading="uploadingAttachment"
                :label="externalAttachment ? 'Replace Attached File' : 'Upload File (.pdf / .docx / .xlsx)'"
                class="cursor-pointer font-bold"
                @click="extFileInputRef?.click()"
              />
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- Party Picker Modal -->
    <UModal :open="showPartyPicker" title="Select ERP Party" @update:open="showPartyPicker = $event">
      <template #body>
        <div class="space-y-3">
          <UInput v-model="partySearch" placeholder="Search name, company, GSTIN, phone, email, state..." icon="i-lucide-search" size="sm" autofocus />
          <div class="max-h-72 overflow-y-auto space-y-1.5 pr-0.5">
            <div v-if="filteredParties.length === 0" class="py-8 text-center text-xs text-slate-400">
              No matching parties found.
            </div>
            <button
              v-for="p in filteredParties"
              :key="p._id || p.id || p.name"
              type="button"
              class="w-full text-left p-2.5 rounded-xl inset-ring-1 inset-ring-slate-200 dark:inset-ring-zinc-800 hover:bg-indigo-50/70 dark:hover:bg-zinc-800 transition cursor-pointer"
              @click="selectParty(p)"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-bold text-xs text-slate-900 dark:text-white truncate">{{ p.firm || p.name }}</span>
                <span v-if="p.state" class="text-[10px] font-semibold text-slate-400 shrink-0">{{ p.state }}</span>
              </div>
              <div class="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 truncate">
                <span class="font-mono">{{ p.gstin || 'Unregistered' }}</span> • {{ p.phone || p.contact || 'No phone' }} • {{ p.email || 'No email' }}
              </div>
            </button>
          </div>
        </div>
      </template>
    </UModal>

    <!-- Stock Picker Modal (F2) -->
    <StockModal v-model="showStockModal" :stocks="stocks" @select="onStockSelect" />

    <!-- AI Structurer Modal -->
    <QuotationAiModal
      v-model:open="showAiModal"
      :doc-kind="docKind"
      @apply="(res) => editorRef?.replaceOrInsertContent(res.doc, res.mode)"
    />

    <!-- Revisions Modal -->
    <QuotationRevisionsModal
      v-model:open="showRevisionsModal"
      :revisions="revisions"
      @restore="handleRestoreRevision"
    />

    <!-- Terms & Conditions Modal -->
    <QuotationTermsModal
      v-model:open="showTermsModal"
      :terms-config="termsConfig"
      @update:terms-config="termsConfig = $event"
    />

    <!-- New Revision Modal -->
    <UModal :open="showReviseModal" title="Create New Revision Snapshot" @update:open="showReviseModal = $event">
      <template #body>
        <div class="space-y-3 text-xs">
          <p class="text-slate-500 dark:text-zinc-400">
            Snapshots the current quotation body and increments to <strong class="text-slate-800 dark:text-zinc-100">Rev {{ revisionNo + 1 }}</strong>.
          </p>
          <UInput v-model="reviseNote" placeholder="What changed in this revision? (e.g. Revised motor rates)" @keydown.enter="createRevisionSnapshot" />
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="outline" label="Cancel" @click="showReviseModal = false" />
          <UButton color="primary" :loading="revising" label="Create Revision" @click="createRevisionSnapshot" />
        </div>
      </template>
    </UModal>

    <!-- Save Template / Snippet Modal -->
    <UModal :open="showSaveTemplateModal" title="Save as Template or Snippet" @update:open="showSaveTemplateModal = $event">
      <template #body>
        <div class="space-y-3 text-xs">
          <UInput v-model="newTemplateName" placeholder="Template name (e.g. 3-Panel Board BOQ or Motor RPM Matrix)" />
          <div class="grid grid-cols-2 gap-2">
            <select v-model="newTemplateScope" class="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800">
              <option value="FULL_DOC">Full Quotation Template</option>
              <option value="SNIPPET">Reusable Body Snippet</option>
            </select>
            <select v-model="newTemplateCategory" class="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800">
              <option value="GENERAL">General</option>
              <option value="PANEL_BOQ">Panel / Assembly BOQ</option>
              <option value="RATE_MATRIX">Rate Matrix</option>
              <option value="SERVICE_PROPOSAL">Service Proposal</option>
              <option value="TERMS_SNIPPET">Terms &amp; Conditions</option>
            </select>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2">
          <UButton color="neutral" variant="outline" label="Cancel" @click="showSaveTemplateModal = false" />
          <UButton color="primary" :loading="savingTemplate" label="Save Template" @click="saveAsTemplate" />
        </div>
      </template>
    </UModal>

    <!-- Email Quotation Modal -->
    <EmailDocumentModal
      v-if="currentId"
      v-model="showEmailModal"
      :title="`Email ${docKind}`"
      :subtitle="`${quotationNo}${revisionNo > 0 ? ` (Rev ${revisionNo})` : ''} • ${customer.company || customer.name}`"
      :attachment-name="`${quotationNo.replace(/[^a-zA-Z0-9._-]/g, '_')}.pdf`"
      :default-to="customer.email || ''"
      :lock-recipient="false"
      :default-subject="`${docKind} ${quotationNo}${revisionNo > 0 ? ` (Rev ${revisionNo})` : ''} - ${subject}`"
      :default-message="`Dear ${customer.attention || customer.name || 'Sir/Madam'},\n\nPlease find attached ${quotationNo} regarding: ${subject}.\n\nRegards`"
      :send-handler="sendQuotationEmail"
    />
  </div>
</template>