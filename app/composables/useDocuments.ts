import { ref } from 'vue';
import { useAuth } from './useAuth';
import {
  MAX_DOCUMENT_FALLBACK_SIZE_BYTES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  validateAttachmentMeta,
  type DocCategory,
  type WorkOrderFinancialSummary,
} from '../../shared/utils/documents-calc';

export interface DocumentItem {
  id: string;
  firm_id: string;
  user_id: string;
  doc_category: DocCategory;
  name: string;
  reference_number: string;
  party_name: string | null;
  project_site: string | null;
  description: string | null;
  start_date: string | null;
  original_expiry_date: string | null;
  closed_date: string | null;
  extended_expiry_date: string | null;
  effective_expiry_date?: string | null;
  days_remaining?: number | null;
  value: number;
  base_value: number;
  addition_variations?: number;
  deduction_variations?: number;
  net_variation?: number;
  final_agreement_amount?: number;
  total_billed?: number;
  total_paid?: number;
  agreement_balance?: number;
  unbilled_scope?: number;
  billed_due?: number;
  has_warning?: boolean;
  over_billed?: boolean;
  over_paid?: boolean;
  variations_count?: number;
  running_bills_count?: number;
  payments_count?: number;
  attachments_count?: number;
  status: string;
  computed_status?: string;
  file_url: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;
  created_at: string;
  updated_at?: string;
}

export interface DocumentVariation {
  id: string;
  document_id: string;
  variation_no: string;
  variation_date: string | null;
  variation_type: 'ADDITION' | 'DEDUCTION';
  amount: number;
  extended_expiry_date: string | null;
  remarks: string | null;
  file_url: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;
  created_at: string;
}

export interface DocumentRunningBill {
  id: string;
  document_id: string;
  bill_no: string;
  bill_date: string | null;
  bill_amount: number;
  paid_amount: number;
  balance_amount: number;
  remarks: string | null;
  file_url: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;
  created_at: string;
}

export interface DocumentPayment {
  id: string;
  document_id: string;
  running_bill_id: string | null;
  running_bill_no?: string | null;
  payment_date: string | null;
  amount: number;
  payment_mode: string;
  reference_no: string | null;
  remarks: string | null;
  file_url: string | null;
  file_name: string | null;
  file_size: number | null;
  file_type: string | null;
  created_at: string;
}

export interface DocumentAttachment {
  id: string;
  document_id: string;
  label: string;
  file_url: string | null;
  file_name: string;
  file_size: number | null;
  file_type: string | null;
  created_at: string;
}

export interface DocumentDetailBundle {
  document: DocumentItem;
  summary: WorkOrderFinancialSummary;
  variations: DocumentVariation[];
  runningBills: DocumentRunningBill[];
  payments: DocumentPayment[];
  attachments: DocumentAttachment[];
}

async function computeSha1Hex(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-1', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const useDocuments = () => {
  const { apiFetch } = useAuth();
  const loading = ref(false);
  const detailLoading = ref(false);
  const documents = ref<DocumentItem[]>([]);

  const uploadFileOrPrepareMultipart = async (
    file: File | null | undefined
  ): Promise<
    | { kind: 'none' }
    | { kind: 'b2'; fileUrl: string; fileName: string; fileSize: number; fileType: string }
    | { kind: 'multipart'; file: File }
  > => {
    if (!file) return { kind: 'none' };

    const check = validateAttachmentMeta({
      fileName: file.name,
      fileType: file.type,
      fileSize: file.size,
      maxBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
    });
    if (!check.ok) {
      throw new Error(check.error || 'Invalid attachment');
    }

    const prep = await apiFetch<{
      success: boolean;
      b2Configured: boolean;
      data: {
        uploadUrl: string;
        authorizationToken: string;
        targetPath: string;
        b2FileName: string;
      } | null;
    }>('/api/documents/upload-url', {
      method: 'POST',
      body: {
        filename: file.name,
        fileType: file.type || 'application/octet-stream',
        fileSize: file.size,
      },
    });

    if (prep?.b2Configured && prep.data) {
      const sha1 = await computeSha1Hex(file);
      const uploadResp = await fetch(prep.data.uploadUrl, {
        method: 'POST',
        headers: {
          Authorization: prep.data.authorizationToken,
          'X-Bz-File-Name': prep.data.b2FileName,
          'Content-Type': file.type || 'application/octet-stream',
          'X-Bz-Content-Sha1': sha1,
        },
        body: file,
      });

      if (!uploadResp.ok) {
        const errText = await uploadResp.text().catch(() => '');
        throw new Error(`Cloud upload failed (${uploadResp.status}): ${errText.slice(0, 120)}`);
      }

      return {
        kind: 'b2',
        fileUrl: prep.data.targetPath,
        fileName: file.name,
        fileSize: file.size,
        fileType: file.type || 'application/octet-stream',
      };
    }

    if (file.size > MAX_DOCUMENT_FALLBACK_SIZE_BYTES) {
      throw new Error(
        'Cloud storage (Backblaze B2) is not configured; local fallback uploads are limited to 500 KB.'
      );
    }

    return { kind: 'multipart', file };
  };

  const submitWithOptionalFile = async <T = any>(
    url: string,
    method: 'POST' | 'PUT',
    fields: Record<string, any>,
    file?: File | null
  ): Promise<T> => {
    const prepared = await uploadFileOrPrepareMultipart(file);

    if (prepared.kind === 'multipart') {
      const formData = new FormData();
      for (const [key, val] of Object.entries(fields)) {
        if (val !== undefined && val !== null) {
          formData.append(key, String(val));
        }
      }
      formData.append('file', prepared.file);
      return await apiFetch<T>(url, { method, body: formData });
    }

    const payload: Record<string, any> = { ...fields };
    if (prepared.kind === 'b2') {
      payload.fileUrl = prepared.fileUrl;
      payload.fileName = prepared.fileName;
      payload.fileSize = prepared.fileSize;
      payload.fileType = prepared.fileType;
    }

    return await apiFetch<T>(url, { method, body: payload });
  };

  const fetchDocuments = async (search = '', sort = 'expiry_date', order = 'asc') => {
    loading.value = true;
    try {
      const queryParams = new URLSearchParams();
      if (search) queryParams.append('search', search);
      if (sort) queryParams.append('sort', sort);
      if (order) queryParams.append('order', order);

      const response = await apiFetch(`/api/documents?${queryParams.toString()}`);
      if (response.success) {
        documents.value = response.data;
      }
      return response;
    } finally {
      loading.value = false;
    }
  };

  const fetchDocumentsForExport = async (search = '', sort = 'expiry_date', order = 'asc') => {
    const queryParams = new URLSearchParams();
    if (search) queryParams.append('search', search);
    if (sort) queryParams.append('sort', sort);
    if (order) queryParams.append('order', order);
    queryParams.append('includeDetails', '1');
    return await apiFetch(`/api/documents?${queryParams.toString()}`);
  };

  const fetchDocumentDetail = async (id: string): Promise<DocumentDetailBundle> => {
    detailLoading.value = true;
    try {
      const res = await apiFetch<{ success: boolean; data: DocumentDetailBundle }>(`/api/documents/${id}`);
      return res.data;
    } finally {
      detailLoading.value = false;
    }
  };

  const createDocument = async (fields: Record<string, any>, file?: File | null) => {
    loading.value = true;
    try {
      return await submitWithOptionalFile('/api/documents', 'POST', fields, file);
    } finally {
      loading.value = false;
    }
  };

  const updateDocument = async (id: string, fields: Record<string, any>, file?: File | null) => {
    loading.value = true;
    try {
      return await submitWithOptionalFile(`/api/documents/${id}`, 'PUT', fields, file);
    } finally {
      loading.value = false;
    }
  };

  const deleteDocument = async (id: string) => {
    loading.value = true;
    try {
      return await apiFetch(`/api/documents/${id}`, { method: 'DELETE' });
    } finally {
      loading.value = false;
    }
  };

  // Variations CRUD
  const addVariation = async (docId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/variations`,
      'POST',
      fields,
      file
    );
  };

  const updateVariation = async (docId: string, varId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/variations/${varId}`,
      'PUT',
      fields,
      file
    );
  };

  const deleteVariation = async (docId: string, varId: string) => {
    return await apiFetch<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/variations/${varId}`,
      { method: 'DELETE' }
    );
  };

  // Running Bills CRUD
  const addRunningBill = async (docId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/running-bills`,
      'POST',
      fields,
      file
    );
  };

  const updateRunningBill = async (docId: string, billId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/running-bills/${billId}`,
      'PUT',
      fields,
      file
    );
  };

  const deleteRunningBill = async (docId: string, billId: string) => {
    return await apiFetch<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/running-bills/${billId}`,
      { method: 'DELETE' }
    );
  };

  // Payments CRUD
  const addPayment = async (docId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/payments`,
      'POST',
      fields,
      file
    );
  };

  const updatePayment = async (docId: string, paymentId: string, fields: Record<string, any>, file?: File | null) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/payments/${paymentId}`,
      'PUT',
      fields,
      file
    );
  };

  const deletePayment = async (docId: string, paymentId: string) => {
    return await apiFetch<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/payments/${paymentId}`,
      { method: 'DELETE' }
    );
  };

  // Extra Attachments CRUD
  const addAttachment = async (docId: string, label: string, file: File) => {
    return await submitWithOptionalFile<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/attachments`,
      'POST',
      { label },
      file
    );
  };

  const deleteAttachment = async (docId: string, attId: string) => {
    return await apiFetch<{ success: boolean; data: DocumentDetailBundle }>(
      `/api/documents/${docId}/attachments/${attId}`,
      { method: 'DELETE' }
    );
  };

  const sendNotifications = async () => {
    loading.value = true;
    try {
      return await apiFetch('/api/documents/send-notifications', { method: 'POST' });
    } finally {
      loading.value = false;
    }
  };

  return {
    loading,
    detailLoading,
    documents,
    fetchDocuments,
    fetchDocumentsForExport,
    fetchDocumentDetail,
    createDocument,
    updateDocument,
    deleteDocument,
    addVariation,
    updateVariation,
    deleteVariation,
    addRunningBill,
    updateRunningBill,
    deleteRunningBill,
    addPayment,
    updatePayment,
    deletePayment,
    addAttachment,
    deleteAttachment,
    sendNotifications,
  };
};
