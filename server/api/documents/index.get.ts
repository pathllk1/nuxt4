import { defineEventHandler, getQuery, createError } from 'h3';
import { requireAuthSession } from '../../utils/auth';
import { fetchEnrichedDocuments, formatPgDate, requireDocumentsSql, buildAttachmentProxyUrl } from '../../utils/documents-db';
import { roundMoney } from '../../../shared/utils/documents-calc';

export default defineEventHandler(async (event) => {
  const sql = await requireDocumentsSql();

  try {
    const session = await requireAuthSession(event);
    const firmId = String(session.firm_id);

    const query = getQuery(event);
    const search = query.search ? String(query.search).trim() : '';
    const sort = query.sort ? String(query.sort).trim() : 'expiry_date';
    const order = query.order ? String(query.order).trim() : 'asc';
    const includeDetails = query.includeDetails === '1' || query.includeDetails === 'true';

    const documents = await fetchEnrichedDocuments(sql, firmId, { search, sort, order });

    if (!includeDetails) {
      return {
        success: true,
        data: documents,
      };
    }

    const docIds = documents.map((d) => d.id);
    if (docIds.length === 0) {
      return {
        success: true,
        data: documents,
        variations: [],
        runningBills: [],
        payments: [],
      };
    }

    const [variations, runningBills, payments] = await Promise.all([
      sql`
        SELECT * FROM document_variations
        WHERE firm_id = ${firmId} AND document_id = ANY(${docIds}::uuid[])
        ORDER BY variation_date ASC, created_at ASC
      `,
      sql`
        SELECT * FROM document_running_bills
        WHERE firm_id = ${firmId} AND document_id = ANY(${docIds}::uuid[])
        ORDER BY bill_date ASC, created_at ASC
      `,
      sql`
        SELECT * FROM document_payments
        WHERE firm_id = ${firmId} AND document_id = ANY(${docIds}::uuid[])
        ORDER BY payment_date ASC, created_at ASC
      `,
    ]);

    return {
      success: true,
      data: documents,
      variations: variations.map((v: any) => ({
        id: v.id,
        document_id: v.document_id,
        variation_no: v.variation_no,
        variation_date: formatPgDate(v.variation_date),
        variation_type: String(v.variation_type || 'ADDITION').toUpperCase(),
        amount: roundMoney(v.amount),
        extended_expiry_date: formatPgDate(v.extended_expiry_date),
        remarks: v.remarks || null,
        file_url: buildAttachmentProxyUrl(v.file_url, v.document_id, 'variation', v.id),
        file_name: v.file_name || null,
      })),
      runningBills: runningBills.map((b: any) => ({
        id: b.id,
        document_id: b.document_id,
        bill_no: b.bill_no,
        bill_date: formatPgDate(b.bill_date),
        bill_amount: roundMoney(b.bill_amount),
        remarks: b.remarks || null,
        file_url: buildAttachmentProxyUrl(b.file_url, b.document_id, 'bill', b.id),
        file_name: b.file_name || null,
      })),
      payments: payments.map((p: any) => ({
        id: p.id,
        document_id: p.document_id,
        running_bill_id: p.running_bill_id || null,
        payment_date: formatPgDate(p.payment_date),
        amount: roundMoney(p.amount),
        payment_mode: p.payment_mode || 'Bank / NEFT',
        reference_no: p.reference_no || null,
        remarks: p.remarks || null,
        file_url: buildAttachmentProxyUrl(p.file_url, p.document_id, 'payment', p.id),
        file_name: p.file_name || null,
      })),
    };
  } catch (err: any) {
    console.error('[DOCUMENTS_GET] Error:', err);
    throw createError({
      statusCode: err.statusCode || 500,
      statusMessage: err.statusMessage || 'Error retrieving documents',
    });
  }
});
