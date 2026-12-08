import { createError, getHeader, readBody, readMultipartFormData, type H3Event } from 'h3';
import type postgres from 'postgres';
import { connectPostgres, getSql } from './pg.config';
import { uploadToBackblazeB2 } from './b2';
import {
  computeEffectiveStatus,
  computeWorkOrderSummary,
  getTodayYmd,
  MAX_DOCUMENT_FALLBACK_SIZE_BYTES,
  MAX_DOCUMENT_FILE_SIZE_BYTES,
  roundMoney,
  toYmdDate,
  validateAttachmentMeta,
  type DocCategory,
} from '../../shared/utils/documents-calc';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(id: unknown): id is string {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
}

export function isB2Configured(): boolean {
  return Boolean(
    process.env.B2_APPLICATION_KEY_ID &&
    process.env.B2_APPLICATION_KEY &&
    process.env.B2_BUCKET_ID &&
    process.env.B2_BUCKET_NAME
  );
}

export async function requireDocumentsSql(): Promise<postgres.Sql<any>> {
  let sql = getSql();
  if (!sql) {
    sql = await connectPostgres();
  }
  if (!sql) {
    throw createError({
      statusCode: 530,
      statusMessage: 'PostgreSQL database connection not available',
    });
  }
  return sql;
}

export async function assertFirmDocument(
  sql: postgres.Sql<any>,
  documentId: string,
  firmId: string
) {
  if (!isValidUuid(documentId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid document ID format' });
  }
  const [doc] = await sql`
    SELECT * FROM documents
    WHERE id = ${documentId} AND firm_id = ${firmId}
  `;
  if (!doc) {
    throw createError({ statusCode: 404, statusMessage: 'Document not found' });
  }
  return doc;
}

export function normalizeDocCategory(raw: unknown): DocCategory {
  const val = String(raw || 'CLIENT_WO').trim().toUpperCase();
  if (val === 'SUBCONTRACT_WO') return 'SUBCONTRACT_WO';
  if (val === 'COMPLIANCE') return 'COMPLIANCE';
  return 'CLIENT_WO';
}

export interface ParsedAttachmentResult {
  fileUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  fileType: string | null;
  hasNewFile: boolean;
}

/**
 * Validates a direct-to-B2 path or data URL submitted in JSON payloads so clients
 * cannot inject arbitrary external URLs or paths from another firm.
 */
export function validateAttachmentPayload(
  fields: Record<string, any>,
  firmId: string
): ParsedAttachmentResult {
  const rawUrl = fields.fileUrl ?? fields.file_url;
  if (rawUrl === undefined || rawUrl === null || rawUrl === '') {
    return { fileUrl: null, fileName: null, fileSize: null, fileType: null, hasNewFile: false };
  }

  const fileUrl = String(rawUrl).trim();
  const fileName = String(fields.fileName ?? fields.file_name ?? 'attachment').trim();
  const fileSize = Number(fields.fileSize ?? fields.file_size ?? 0);
  const fileType = String(fields.fileType ?? fields.file_type ?? 'application/octet-stream').trim();

  // Preserve already-stored attachment references on edits when unchanged
  if (fileUrl.startsWith('data:')) {
    if (fileUrl.length > 900_000) {
      throw createError({ statusCode: 400, statusMessage: 'Inline attachment exceeds maximum size' });
    }
    return {
      fileUrl,
      fileName: fileName || 'attachment',
      fileSize: Number.isFinite(fileSize) ? fileSize : null,
      fileType,
      hasNewFile: true,
    };
  }

  // Allow direct B2 object paths strictly scoped under this firm's prefix
  const cleanPath = fileUrl.replace(/^\/+/, '');
  const expectedPrefix = `documents/${firmId}/`;
  if (!cleanPath.includes('..') && cleanPath.startsWith(expectedPrefix)) {
    const check = validateAttachmentMeta({
      fileName: fileName || cleanPath.split('/').pop() || 'attachment',
      fileType,
      fileSize: fileSize > 0 ? fileSize : 1,
      maxBytes: MAX_DOCUMENT_FILE_SIZE_BYTES,
    });
    if (!check.ok) {
      throw createError({ statusCode: 400, statusMessage: check.error || 'Invalid attachment' });
    }
    return {
      fileUrl: cleanPath,
      fileName,
      fileSize: Number.isFinite(fileSize) ? fileSize : null,
      fileType,
      hasNewFile: true,
    };
  }

  // Allow legacy Backblaze B2 URLs already saved on the record
  if (fileUrl.startsWith('https://') && fileUrl.includes('backblazeb2.com')) {
    return {
      fileUrl,
      fileName,
      fileSize: Number.isFinite(fileSize) ? fileSize : null,
      fileType,
      hasNewFile: true,
    };
  }

  throw createError({
    statusCode: 400,
    statusMessage: 'Invalid attachment reference for this firm',
  });
}

/**
 * Unified parser supporting both JSON (with direct-to-B2 file path metadata)
 * and multipart/form-data (for <= 500 KB fallback / legacy clients).
 */
export async function parseRequestFieldsAndFile(
  event: H3Event,
  firmId: string
): Promise<{ fields: Record<string, any>; attachment: ParsedAttachmentResult }> {
  const contentType = String(getHeader(event, 'content-type') || '').toLowerCase();

  if (contentType.includes('multipart/form-data')) {
    const parts = await readMultipartFormData(event);
    const fields: Record<string, any> = {};
    let fileBuffer: Buffer | null = null;
    let originalFileName = '';
    let fileType = '';
    let fileSize = 0;

    if (parts) {
      for (const part of parts) {
        if (part.name === 'file' && part.filename) {
          fileBuffer = part.data;
          originalFileName = part.filename.split(/[/\\]/).pop() || 'attachment';
          fileType = part.type || 'application/octet-stream';
          fileSize = part.data.length;

          const check = validateAttachmentMeta({
            fileName: originalFileName,
            fileType,
            fileSize,
            maxBytes: isB2Configured() ? MAX_DOCUMENT_FILE_SIZE_BYTES : MAX_DOCUMENT_FALLBACK_SIZE_BYTES,
          });
          if (!check.ok) {
            throw createError({ statusCode: 400, statusMessage: check.error || 'Invalid file upload' });
          }
        } else if (part.name) {
          fields[part.name] = part.data.toString('utf-8');
        }
      }
    }

    if (fileBuffer && fileBuffer.length > 0) {
      if (isB2Configured()) {
        try {
          const uploaded = await uploadToBackblazeB2(fileBuffer, originalFileName, `documents/${firmId}`);
          return {
            fields,
            attachment: {
              fileUrl: uploaded.targetPath || uploaded.fileUrl,
              fileName: originalFileName,
              fileSize,
              fileType,
              hasNewFile: true,
            },
          };
        } catch (b2Err: any) {
          console.warn('[DOCUMENTS] B2 upload failed, checking fallback size:', b2Err?.message);
          if (fileSize > MAX_DOCUMENT_FALLBACK_SIZE_BYTES) {
            throw createError({
              statusCode: 502,
              statusMessage: 'Cloud storage upload failed and file exceeds 500 KB fallback limit',
            });
          }
        }
      }

      const base64Str = fileBuffer.toString('base64');
      return {
        fields,
        attachment: {
          fileUrl: `data:${fileType || 'application/octet-stream'};base64,${base64Str}`,
          fileName: originalFileName,
          fileSize,
          fileType,
          hasNewFile: true,
        },
      };
    }

    const metaAttachment = validateAttachmentPayload(fields, firmId);
    return { fields, attachment: metaAttachment };
  }

  const body = (await readBody(event).catch(() => ({}))) || {};
  const metaAttachment = validateAttachmentPayload(body, firmId);
  return { fields: body, attachment: metaAttachment };
}

export function buildAttachmentProxyUrl(fileUrl: string | null | undefined, docId: string, subType?: string, subId?: string): string | null {
  if (!fileUrl) return null;
  if (fileUrl.startsWith('data:')) return fileUrl;
  const params = new URLSearchParams({ docId });
  if (subType && subId) {
    params.set('kind', subType);
    params.set('itemId', subId);
  }
  return `/api/documents/attachment?${params.toString()}`;
}

export function formatPgDate(val: unknown): string | null {
  return toYmdDate(val as any);
}

/**
 * Fetches all documents for a firm with aggregated variation, running-bill,
 * payment, and attachment metrics computed in PostgreSQL.
 */
export async function fetchEnrichedDocuments(
  sql: postgres.Sql<any>,
  firmId: string,
  options: { search?: string; sort?: string; order?: string } = {}
) {
  const search = options.search ? String(options.search).trim() : '';
  const sort = options.sort ? String(options.sort).trim() : 'expiry_date';
  const isDesc = String(options.order || 'asc').toLowerCase() === 'desc';

  const rows = await sql`
    WITH var_agg AS (
      SELECT
        document_id,
        COALESCE(SUM(CASE WHEN UPPER(variation_type) = 'ADDITION' THEN amount ELSE 0 END), 0) AS additions,
        COALESCE(SUM(CASE WHEN UPPER(variation_type) = 'DEDUCTION' THEN amount ELSE 0 END), 0) AS deductions,
        COUNT(*)::int AS variations_count
      FROM document_variations
      WHERE firm_id = ${firmId}
      GROUP BY document_id
    ),
    bill_agg AS (
      SELECT
        document_id,
        COALESCE(SUM(bill_amount), 0) AS total_billed,
        COUNT(*)::int AS running_bills_count
      FROM document_running_bills
      WHERE firm_id = ${firmId}
      GROUP BY document_id
    ),
    pay_agg AS (
      SELECT
        document_id,
        COALESCE(SUM(amount), 0) AS total_paid,
        COUNT(*)::int AS payments_count
      FROM document_payments
      WHERE firm_id = ${firmId}
      GROUP BY document_id
    ),
    att_agg AS (
      SELECT
        document_id,
        COUNT(*)::int AS attachments_count
      FROM document_attachments
      WHERE firm_id = ${firmId}
      GROUP BY document_id
    )
    SELECT
      d.*,
      COALESCE(d.base_value, d.value, 0) AS resolved_base_value,
      COALESCE(v.additions, 0) AS addition_variations,
      COALESCE(v.deductions, 0) AS deduction_variations,
      COALESCE(v.variations_count, 0) AS variations_count,
      COALESCE(b.total_billed, 0) AS total_billed,
      COALESCE(b.running_bills_count, 0) AS running_bills_count,
      COALESCE(p.total_paid, 0) AS total_paid,
      COALESCE(p.payments_count, 0) AS payments_count,
      COALESCE(a.attachments_count, 0) AS attachments_count
    FROM documents d
    LEFT JOIN var_agg v ON v.document_id = d.id
    LEFT JOIN bill_agg b ON b.document_id = d.id
    LEFT JOIN pay_agg p ON p.document_id = d.id
    LEFT JOIN att_agg a ON a.document_id = d.id
    WHERE d.firm_id = ${firmId}
      ${search
        ? sql`AND (
            LOWER(d.name) LIKE LOWER(${`%${search}%`}) OR
            LOWER(d.reference_number) LIKE LOWER(${`%${search}%`}) OR
            LOWER(COALESCE(d.party_name, '')) LIKE LOWER(${`%${search}%`}) OR
            LOWER(COALESCE(d.project_site, '')) LIKE LOWER(${`%${search}%`}) OR
            LOWER(COALESCE(d.description, '')) LIKE LOWER(${`%${search}%`})
          )`
        : sql``}
    ORDER BY
      ${sort === 'name'
        ? sql`d.name ${isDesc ? sql`DESC` : sql`ASC`}`
        : sort === 'reference_number'
          ? sql`d.reference_number ${isDesc ? sql`DESC` : sql`ASC`}`
          : sort === 'value'
            ? sql`(COALESCE(d.base_value, d.value, 0) + COALESCE(v.additions, 0) - COALESCE(v.deductions, 0)) ${isDesc ? sql`DESC` : sql`ASC`}`
            : sql`COALESCE(d.extended_expiry_date, d.original_expiry_date) ${isDesc ? sql`DESC NULLS LAST` : sql`ASC NULLS LAST`}`},
      d.created_at DESC
  `;

  const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  const todayYmd = getTodayYmd(timeZone);

  return rows.map((row: any) => {
    const baseValue = roundMoney(row.resolved_base_value);
    const additions = roundMoney(row.addition_variations);
    const deductions = roundMoney(row.deduction_variations);
    const netVariation = roundMoney(additions - deductions);
    const finalAgreementAmount = roundMoney(baseValue + netVariation);
    const totalBilled = roundMoney(row.total_billed);
    const totalPaid = roundMoney(row.total_paid);
    const agreementBalance = roundMoney(finalAgreementAmount - totalPaid);
    const unbilledScope = roundMoney(finalAgreementAmount - totalBilled);
    const billedDue = roundMoney(totalBilled - totalPaid);

    const overBilled = totalBilled > finalAgreementAmount + 0.01;
    const overPaidVsAgreement = totalPaid > finalAgreementAmount + 0.01;
    const overPaidVsBilled = totalBilled > 0 && totalPaid > totalBilled + 0.01;

    const statusInfo = computeEffectiveStatus(
      row.status,
      row.original_expiry_date,
      row.extended_expiry_date,
      todayYmd
    );

    return {
      id: row.id,
      firm_id: row.firm_id,
      user_id: row.user_id,
      doc_category: normalizeDocCategory(row.doc_category),
      name: row.name,
      reference_number: row.reference_number,
      party_name: row.party_name || null,
      project_site: row.project_site || null,
      description: row.description || null,
      start_date: formatPgDate(row.start_date),
      original_expiry_date: formatPgDate(row.original_expiry_date),
      closed_date: formatPgDate(row.closed_date),
      extended_expiry_date: formatPgDate(row.extended_expiry_date),
      effective_expiry_date: statusInfo.effectiveExpiryDate,
      days_remaining: statusInfo.daysRemaining,
      value: baseValue,
      base_value: baseValue,
      addition_variations: additions,
      deduction_variations: deductions,
      net_variation: netVariation,
      final_agreement_amount: finalAgreementAmount,
      total_billed: totalBilled,
      total_paid: totalPaid,
      agreement_balance: agreementBalance,
      unbilled_scope: unbilledScope,
      billed_due: billedDue,
      has_warning: overBilled || overPaidVsAgreement || overPaidVsBilled,
      over_billed: overBilled,
      over_paid: overPaidVsAgreement || overPaidVsBilled,
      variations_count: Number(row.variations_count || 0),
      running_bills_count: Number(row.running_bills_count || 0),
      payments_count: Number(row.payments_count || 0),
      attachments_count: Number(row.attachments_count || 0),
      status: row.status,
      computed_status: statusInfo.computedStatus,
      file_url: buildAttachmentProxyUrl(row.file_url, row.id),
      raw_file_url: row.file_url || null,
      file_name: row.file_name || null,
      file_size: row.file_size ? Number(row.file_size) : null,
      file_type: row.file_type || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  });
}

/**
 * Fetches full Work Order / Document details including child variations,
 * running bills (with per-bill paid totals), payments, attachments, and summary.
 */
export async function fetchDocumentDetail(
  sql: postgres.Sql<any>,
  documentId: string,
  firmId: string
) {
  const doc = await assertFirmDocument(sql, documentId, firmId);

  const [variations, runningBills, payments, attachments] = await Promise.all([
    sql`
      SELECT * FROM document_variations
      WHERE document_id = ${documentId} AND firm_id = ${firmId}
      ORDER BY variation_date ASC, created_at ASC
    `,
    sql`
      SELECT * FROM document_running_bills
      WHERE document_id = ${documentId} AND firm_id = ${firmId}
      ORDER BY bill_date ASC, created_at ASC
    `,
    sql`
      SELECT * FROM document_payments
      WHERE document_id = ${documentId} AND firm_id = ${firmId}
      ORDER BY payment_date ASC, created_at ASC
    `,
    sql`
      SELECT * FROM document_attachments
      WHERE document_id = ${documentId} AND firm_id = ${firmId}
      ORDER BY created_at DESC
    `,
  ]);

  const baseValue = roundMoney(doc.base_value ?? doc.value ?? 0);
  const summary = computeWorkOrderSummary({
    baseValue,
    variations: variations as any[],
    runningBills: runningBills as any[],
    payments: payments as any[],
  });

  // Compute paid total per running bill
  const billPaidMap = new Map<string, number>();
  for (const p of payments) {
    if (p.running_bill_id) {
      const bid = String(p.running_bill_id);
      billPaidMap.set(bid, roundMoney((billPaidMap.get(bid) || 0) + roundMoney(p.amount)));
    }
  }

  const billNoMap = new Map<string, string>();
  for (const b of runningBills) {
    billNoMap.set(String(b.id), String(b.bill_no));
  }

  const timeZone = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  const statusInfo = computeEffectiveStatus(
    doc.status,
    doc.original_expiry_date,
    doc.extended_expiry_date,
    getTodayYmd(timeZone)
  );

  return {
    document: {
      id: doc.id,
      firm_id: doc.firm_id,
      user_id: doc.user_id,
      doc_category: normalizeDocCategory(doc.doc_category),
      name: doc.name,
      reference_number: doc.reference_number,
      party_name: doc.party_name || null,
      project_site: doc.project_site || null,
      description: doc.description || null,
      start_date: formatPgDate(doc.start_date),
      original_expiry_date: formatPgDate(doc.original_expiry_date),
      closed_date: formatPgDate(doc.closed_date),
      extended_expiry_date: formatPgDate(doc.extended_expiry_date),
      effective_expiry_date: statusInfo.effectiveExpiryDate,
      days_remaining: statusInfo.daysRemaining,
      value: baseValue,
      base_value: baseValue,
      status: doc.status,
      computed_status: statusInfo.computedStatus,
      file_url: buildAttachmentProxyUrl(doc.file_url, doc.id),
      file_name: doc.file_name || null,
      file_size: doc.file_size ? Number(doc.file_size) : null,
      file_type: doc.file_type || null,
      created_at: doc.created_at,
      updated_at: doc.updated_at,
    },
    summary,
    variations: variations.map((v: any) => ({
      id: v.id,
      document_id: v.document_id,
      variation_no: v.variation_no,
      variation_date: formatPgDate(v.variation_date),
      variation_type: String(v.variation_type || 'ADDITION').toUpperCase(),
      amount: roundMoney(v.amount),
      extended_expiry_date: formatPgDate(v.extended_expiry_date),
      remarks: v.remarks || null,
      file_url: buildAttachmentProxyUrl(v.file_url, doc.id, 'variation', v.id),
      file_name: v.file_name || null,
      file_size: v.file_size ? Number(v.file_size) : null,
      file_type: v.file_type || null,
      created_at: v.created_at,
    })),
    runningBills: runningBills.map((b: any) => {
      const billAmount = roundMoney(b.bill_amount);
      const paidAmount = billPaidMap.get(String(b.id)) || 0;
      const balanceAmount = roundMoney(billAmount - paidAmount);
      return {
        id: b.id,
        document_id: b.document_id,
        bill_no: b.bill_no,
        bill_date: formatPgDate(b.bill_date),
        bill_amount: billAmount,
        paid_amount: paidAmount,
        balance_amount: balanceAmount,
        remarks: b.remarks || null,
        file_url: buildAttachmentProxyUrl(b.file_url, doc.id, 'bill', b.id),
        file_name: b.file_name || null,
        file_size: b.file_size ? Number(b.file_size) : null,
        file_type: b.file_type || null,
        created_at: b.created_at,
      };
    }),
    payments: payments.map((p: any) => ({
      id: p.id,
      document_id: p.document_id,
      running_bill_id: p.running_bill_id || null,
      running_bill_no: p.running_bill_id ? billNoMap.get(String(p.running_bill_id)) || null : null,
      payment_date: formatPgDate(p.payment_date),
      amount: roundMoney(p.amount),
      payment_mode: p.payment_mode || 'Bank / NEFT',
      reference_no: p.reference_no || null,
      remarks: p.remarks || null,
      file_url: buildAttachmentProxyUrl(p.file_url, doc.id, 'payment', p.id),
      file_name: p.file_name || null,
      file_size: p.file_size ? Number(p.file_size) : null,
      file_type: p.file_type || null,
      created_at: p.created_at,
    })),
    attachments: attachments.map((a: any) => ({
      id: a.id,
      document_id: a.document_id,
      label: a.label || a.file_name,
      file_url: buildAttachmentProxyUrl(a.file_url, doc.id, 'attachment', a.id),
      file_name: a.file_name,
      file_size: a.file_size ? Number(a.file_size) : null,
      file_type: a.file_type || null,
      created_at: a.created_at,
    })),
  };
}
