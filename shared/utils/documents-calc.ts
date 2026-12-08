export type DocCategory = 'CLIENT_WO' | 'SUBCONTRACT_WO' | 'COMPLIANCE';
export type VariationType = 'ADDITION' | 'DEDUCTION';

export const DOC_CATEGORY_OPTIONS: Array<{ label: string; value: DocCategory }> = [
  { label: 'Client Work Order (Receivable)', value: 'CLIENT_WO' },
  { label: 'Subcontractor Work Order (Payable)', value: 'SUBCONTRACT_WO' },
  { label: 'Compliance / License / BG', value: 'COMPLIANCE' },
];

export const DOC_STATUS_OPTIONS = [
  { label: 'Active', value: 'Active' },
  { label: 'In Progress', value: 'In Progress' },
  { label: 'Pending', value: 'Pending' },
  { label: 'Completed', value: 'Completed' },
  { label: 'Closed', value: 'Closed' },
];

export const MAX_DOCUMENT_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB via direct B2 upload
export const MAX_DOCUMENT_FALLBACK_SIZE_BYTES = 500 * 1024; // 500 KB if B2 is unconfigured

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
]);

export const ALLOWED_DOCUMENT_MIME_PREFIXES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
];

export function roundMoney(val: unknown): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export interface WorkOrderVariationInput {
  variation_type?: string | null;
  amount: number | string;
}

export interface WorkOrderBillInput {
  bill_amount: number | string;
}

export interface WorkOrderPaymentInput {
  amount: number | string;
}

export interface WorkOrderWarnings {
  overBilled: boolean;
  overPaidVsAgreement: boolean;
  overPaidVsBilled: boolean;
  messages: string[];
}

export interface WorkOrderFinancialSummary {
  baseValue: number;
  additionVariations: number;
  deductionVariations: number;
  netVariation: number;
  finalAgreementAmount: number;
  totalBilled: number;
  totalPaid: number;
  agreementBalance: number;
  unbilledScope: number;
  billedDue: number;
  warnings: WorkOrderWarnings;
}

/**
 * Computes flat-total Work Order financials and soft UI warnings.
 */
export function computeWorkOrderSummary(input: {
  baseValue: number | string | null | undefined;
  variations: WorkOrderVariationInput[];
  runningBills: WorkOrderBillInput[];
  payments: WorkOrderPaymentInput[];
}): WorkOrderFinancialSummary {
  const baseValue = roundMoney(input.baseValue || 0);

  let additionVariations = 0;
  let deductionVariations = 0;
  for (const v of input.variations || []) {
    const amt = Math.max(0, roundMoney(v.amount));
    const kind = String(v.variation_type || 'ADDITION').toUpperCase();
    if (kind === 'DEDUCTION') {
      deductionVariations = roundMoney(deductionVariations + amt);
    } else {
      additionVariations = roundMoney(additionVariations + amt);
    }
  }

  const netVariation = roundMoney(additionVariations - deductionVariations);
  const finalAgreementAmount = roundMoney(baseValue + netVariation);

  let totalBilled = 0;
  for (const b of input.runningBills || []) {
    totalBilled = roundMoney(totalBilled + Math.max(0, roundMoney(b.bill_amount)));
  }

  let totalPaid = 0;
  for (const p of input.payments || []) {
    totalPaid = roundMoney(totalPaid + Math.max(0, roundMoney(p.amount)));
  }

  const agreementBalance = roundMoney(finalAgreementAmount - totalPaid);
  const unbilledScope = roundMoney(finalAgreementAmount - totalBilled);
  const billedDue = roundMoney(totalBilled - totalPaid);

  const overBilled = totalBilled > finalAgreementAmount + 0.01;
  const overPaidVsAgreement = totalPaid > finalAgreementAmount + 0.01;
  const overPaidVsBilled = totalBilled > 0 && totalPaid > totalBilled + 0.01;

  const messages: string[] = [];
  if (overBilled) {
    messages.push(
      `Running bills total (${totalBilled.toLocaleString('en-IN')}) exceeds Final Agreement Amount (${finalAgreementAmount.toLocaleString('en-IN')}).`
    );
  }
  if (overPaidVsAgreement) {
    messages.push(
      `Total payments (${totalPaid.toLocaleString('en-IN')}) exceed Final Agreement Amount (${finalAgreementAmount.toLocaleString('en-IN')}).`
    );
  } else if (overPaidVsBilled) {
    messages.push(
      `Total payments (${totalPaid.toLocaleString('en-IN')}) exceed total Running Bills (${totalBilled.toLocaleString('en-IN')}).`
    );
  }

  return {
    baseValue,
    additionVariations,
    deductionVariations,
    netVariation,
    finalAgreementAmount,
    totalBilled,
    totalPaid,
    agreementBalance,
    unbilledScope,
    billedDue,
    warnings: {
      overBilled,
      overPaidVsAgreement,
      overPaidVsBilled,
      messages,
    },
  };
}

/**
 * Normalizes a date value (Date or ISO/YMD string) to YYYY-MM-DD without timezone drift.
 */
export function toYmdDate(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

export function getTodayYmd(timeZone = 'Asia/Kolkata', now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * Pure UTC calendar day difference: targetYmd - baseYmd.
 */
export function diffCalendarDays(targetYmd: string, baseYmd: string): number {
  const dayMs = 24 * 60 * 60 * 1000;
  const targetMs = new Date(`${targetYmd}T00:00:00.000Z`).getTime();
  const baseMs = new Date(`${baseYmd}T00:00:00.000Z`).getTime();
  return Math.round((targetMs - baseMs) / dayMs);
}

export function computeEffectiveStatus(
  rawStatus: string | null | undefined,
  originalExpiryDate: string | Date | null | undefined,
  extendedExpiryDate: string | Date | null | undefined,
  todayYmd: string = getTodayYmd()
): { computedStatus: string; effectiveExpiryDate: string | null; daysRemaining: number | null } {
  const status = String(rawStatus || 'Active').trim() || 'Active';
  const effectiveExpiryDate = toYmdDate(extendedExpiryDate) || toYmdDate(originalExpiryDate);

  if (!effectiveExpiryDate) {
    return { computedStatus: status, effectiveExpiryDate: null, daysRemaining: null };
  }

  const daysRemaining = diffCalendarDays(effectiveExpiryDate, todayYmd);
  const lower = status.toLowerCase();

  if (lower === 'closed' || lower === 'completed') {
    return { computedStatus: status, effectiveExpiryDate, daysRemaining };
  }

  if (daysRemaining < 0) {
    return { computedStatus: 'Expired', effectiveExpiryDate, daysRemaining };
  }
  if (daysRemaining <= 30) {
    return { computedStatus: 'Expiring Soon', effectiveExpiryDate, daysRemaining };
  }

  return { computedStatus: status, effectiveExpiryDate, daysRemaining };
}

export function getFileExtension(fileName: string): string {
  const clean = String(fileName || '').trim().toLowerCase();
  const dotIdx = clean.lastIndexOf('.');
  return dotIdx >= 0 ? clean.slice(dotIdx) : '';
}

export function validateAttachmentMeta(input: {
  fileName: string;
  fileType?: string | null;
  fileSize: number;
  maxBytes?: number;
}): { ok: boolean; error?: string } {
  const fileName = String(input.fileName || '').trim();
  if (!fileName || fileName.includes('..') || fileName.includes('/') || fileName.includes('\\')) {
    return { ok: false, error: 'Invalid file name.' };
  }

  const ext = getFileExtension(fileName);
  if (!ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: 'Unsupported file type. Allowed: PDF, PNG, JPG, JPEG, DOC, DOCX, XLS, XLSX.',
    };
  }

  const maxBytes = input.maxBytes ?? MAX_DOCUMENT_FILE_SIZE_BYTES;
  if (!Number.isFinite(input.fileSize) || input.fileSize <= 0 || input.fileSize > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      error: maxBytes >= 1024 * 1024
        ? `File size must be between 1 B and ${mb} MB.`
        : `File size must be under ${Math.round(maxBytes / 1024)} KB.`,
    };
  }

  if (input.fileType) {
    const mime = String(input.fileType).toLowerCase().trim();
    if (mime && !ALLOWED_DOCUMENT_MIME_PREFIXES.includes(mime)) {
      return { ok: false, error: 'Unsupported file MIME type.' };
    }
  }

  return { ok: true };
}
