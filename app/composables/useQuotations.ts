import { ref } from 'vue';
import { api, useApi } from '@/utils/api';
import type {
  ProseMirrorNode,
  QuotationKind,
  QuotationStatus,
  QuotationSummaryConfig,
  QuotationTermsConfig,
} from '~~/shared/utils/quotation-doc';

export interface QuotationCustomerSnapshot {
  name: string;
  company?: string;
  attention?: string;
  email?: string;
  phone?: string;
  gstin?: string;
  address?: string;
  state?: string;
}

export interface QuotationExternalAttachment {
  filename: string;
  mime_type: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface QuotationRevision {
  id: string;
  revision_no: number;
  subject: string;
  change_note?: string;
  customer_snapshot?: QuotationCustomerSnapshot;
  body_doc: ProseMirrorNode;
  summary_config: QuotationSummaryConfig;
  terms_config?: QuotationTermsConfig;
  computed_totals?: QuotationRecord['computed_totals'];
  created_at: string;
}

export interface QuotationConvertedRef {
  target_type: 'PROFORMA' | 'SALES' | 'WORK_ORDER' | string;
  target_id?: string;
  target_no?: string;
  converted_at?: string;
}

export interface QuotationTemplate {
  id: string;
  name: string;
  description?: string;
  category: string;
  scope: 'FULL_DOC' | 'SNIPPET';
  doc_kind: QuotationKind;
  body_doc: ProseMirrorNode;
  summary_config?: Partial<QuotationSummaryConfig>;
  terms_config?: QuotationTermsConfig;
  created_at?: string;
  updated_at?: string;
}

export interface QuotationRecord {
  id: string;
  quotation_no: string;
  revision_no: number;
  doc_kind: QuotationKind;
  status: QuotationStatus;
  issue_date: string;
  valid_until?: string;
  subject: string;
  reference?: string;
  party_id?: string | null;
  customer_snapshot: QuotationCustomerSnapshot;
  firm_gstin?: string;
  body_mode: 'DYNAMIC_DOC' | 'EXTERNAL_FILE';
  body_doc: ProseMirrorNode;
  summary_config: QuotationSummaryConfig;
  terms_config?: QuotationTermsConfig;
  external_attachment?: QuotationExternalAttachment | null;
  internal_notes?: string;
  estimated_cost?: number | null;
  estimated_margin_pct?: number | null;
  computed_totals?: {
    enabled: boolean;
    currency: string;
    subtotal: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
    grandTotal: number;
    amountInWords: string;
  };
  revisions?: QuotationRevision[];
  converted_refs?: QuotationConvertedRef[];
  created_at: string;
  updated_at: string;
}

export type QuotationDownloadTarget = {
  id: string;
  quotation_no: string;
  revision_no?: number;
};

const MAX_EXTERNAL_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3 MB

function buildExportFilename(q: QuotationDownloadTarget, ext: 'pdf' | 'docx' | 'xlsx'): string {
  const safeNo = (q.quotation_no || 'quotation').replace(/[^a-zA-Z0-9._-]/g, '_');
  const rev = q.revision_no && q.revision_no > 0 ? `_Rev${q.revision_no}` : '';
  return `${safeNo}${rev}.${ext}`;
}

export function useQuotations() {
  const apiUtils = useApi();
  const loading = ref(false);
  const quotations = ref<QuotationRecord[]>([]);
  const templates = ref<QuotationTemplate[]>([]);
  const statusCounts = ref<Record<string, number>>({});
  const downloadingKey = ref<string | null>(null);

  let listRequestSeq = 0;

  function isDownloading(id: string, kind?: 'pdf' | 'docx' | 'xlsx' | 'attachment'): boolean {
    if (!downloadingKey.value) return false;
    return kind ? downloadingKey.value === `${id}:${kind}` : downloadingKey.value.startsWith(`${id}:`);
  }

  async function fetchQuotations(params?: { search?: string; status?: string; docKind?: string }) {
    const seq = ++listRequestSeq;
    loading.value = true;
    try {
      const res = await api.get('/quotations', { params });
      if (seq !== listRequestSeq) return;
      quotations.value = res?.data || [];
      statusCounts.value = res?.statusCounts || {};
    } finally {
      if (seq === listRequestSeq) {
        loading.value = false;
      }
    }
  }

  async function fetchQuotation(id: string): Promise<QuotationRecord> {
    const res = await api.get(`/quotations/${id}`);
    return res.data;
  }

  async function createQuotation(payload: Record<string, any>): Promise<QuotationRecord> {
    const res = await api.post('/quotations', payload);
    return res.data;
  }

  async function updateQuotation(id: string, payload: Record<string, any>): Promise<QuotationRecord> {
    const res = await api.patch(`/quotations/${id}`, payload);
    return res.data;
  }

  async function reviseQuotation(id: string, payload: Record<string, any>) {
    const res = await api.post(`/quotations/${id}/revise`, payload);
    return res.data;
  }

  async function deleteQuotation(id: string) {
    return api.delete(`/quotations/${id}`);
  }

  async function fetchTemplates(scope?: 'FULL_DOC' | 'SNIPPET'): Promise<QuotationTemplate[]> {
    const res = await api.get('/quotation-templates', {
      params: scope ? { scope } : undefined,
    });
    templates.value = res?.data || [];
    return templates.value;
  }

  async function createTemplate(payload: Record<string, any>): Promise<QuotationTemplate> {
    const res = await api.post('/quotation-templates', payload);
    return res.data;
  }

  async function updateTemplate(id: string, payload: Record<string, any>): Promise<QuotationTemplate> {
    const res = await api.patch(`/quotation-templates/${id}`, payload);
    return res.data;
  }

  async function deleteTemplate(id: string) {
    return api.delete(`/quotation-templates/${id}`);
  }

  async function uploadExternalAttachment(
    id: string,
    file: File
  ): Promise<{ data: QuotationExternalAttachment; message?: string }> {
    if (file.size > MAX_EXTERNAL_ATTACHMENT_BYTES) {
      throw new Error('File exceeds the 3 MB limit. Please compress or optimize the document first.');
    }
    const fd = new FormData();
    fd.append('file', file);
    const res = await api.upload(`/quotations/${id}/attachment`, fd);
    return { data: res.data, message: res.message };
  }

  async function runDownload(
    id: string,
    kind: 'pdf' | 'docx' | 'xlsx' | 'attachment',
    endpoint: string,
    filename: string
  ) {
    const key = `${id}:${kind}`;
    downloadingKey.value = key;
    try {
      await apiUtils.download(endpoint, filename, 'GET');
    } finally {
      if (downloadingKey.value === key) {
        downloadingKey.value = null;
      }
    }
  }

  async function downloadPdf(q: QuotationDownloadTarget) {
    return runDownload(q.id, 'pdf', `/quotations/${q.id}/pdf`, buildExportFilename(q, 'pdf'));
  }

  async function downloadDocx(q: QuotationDownloadTarget) {
    return runDownload(q.id, 'docx', `/quotations/${q.id}/docx`, buildExportFilename(q, 'docx'));
  }

  async function downloadExcel(q: QuotationDownloadTarget) {
    return runDownload(q.id, 'xlsx', `/quotations/${q.id}/xlsx`, buildExportFilename(q, 'xlsx'));
  }

  async function downloadExternalAttachment(id: string, filename?: string) {
    return runDownload(id, 'attachment', `/quotations/${id}/attachment`, filename || 'quotation-attachment');
  }

  return {
    loading,
    quotations,
    templates,
    statusCounts,
    downloadingKey,
    isDownloading,
    fetchQuotations,
    fetchQuotation,
    createQuotation,
    updateQuotation,
    reviseQuotation,
    deleteQuotation,
    fetchTemplates,
    createTemplate,
    updateTemplate,
    deleteTemplate,
    uploadExternalAttachment,
    downloadPdf,
    downloadDocx,
    downloadExcel,
    downloadExternalAttachment,
  };
}