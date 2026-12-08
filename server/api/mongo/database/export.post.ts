import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '../../../utils/admin-guard';
import mongoose from 'mongoose';
import { connectDB } from '../../../utils/db';
import { logSecurityEvent } from '../../../utils/security';
import { redactSensitiveFields } from '../../../../shared/utils/admin-safety';
import { MAX_ADMIN_EXPORT_ROWS, serializeCsv } from '../../../../shared/utils/export-safety';
import {
  addAdminBanner,
  addSanitizedTableRows,
  autoFitWorksheetColumns,
  createAdminWorkbook,
  sendCsvResponse,
  sendExcelResponse,
  sendJsonExportResponse,
  styleTableHeaderRow,
} from '../../../utils/exports/excel-kit';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  try {
    const body = (await readBody(event).catch(() => ({}))) || {};
    const collectionName = String(body.collection || '').trim();
    const filter = body.filter && typeof body.filter === 'object' ? body.filter : {};
    const format = String(body.format || 'json').toLowerCase();

    if (!collectionName) {
      throw createError({ statusCode: 400, statusMessage: 'Collection name is required' });
    }
    if (!['json', 'excel', 'csv'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported format: ${format}` });
    }
    if (!mongoose.connection.db) {
      throw createError({ statusCode: 503, statusMessage: 'MongoDB connection not ready' });
    }

    const collection = mongoose.connection.db.collection(collectionName);
    const rawDocs = await collection
      .find(filter)
      .sort({ _id: -1 })
      .limit(MAX_ADMIN_EXPORT_ROWS)
      .toArray();
    const docs = redactSensitiveFields(rawDocs);
    const truncated = rawDocs.length >= MAX_ADMIN_EXPORT_ROWS;

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'medium',
      metadata: {
        subAction: 'mongo_export',
        collection: collectionName,
        format,
        rowCount: docs.length,
        truncated,
      },
    });

    const filenameBase = `mongo_export_${collectionName}_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(event, { exportedAt: new Date().toISOString(), truncated, count: docs.length, docs }, filenameBase);
    }

    const headersSet = new Set<string>();
    for (const d of docs) {
      Object.keys(d || {}).forEach((k) => headersSet.add(k));
    }
    const headers = Array.from(headersSet);
    const matrix = docs.map((d: any) =>
      headers.map((k) => {
        const v = d?.[k];
        if (v === null || v === undefined) return '';
        return typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
      })
    );

    if (format === 'csv') {
      const csv = serializeCsv(headers, matrix);
      return sendCsvResponse(event, csv, filenameBase);
    }

    const workbook = createAdminWorkbook();
    const ws = workbook.addWorksheet(collectionName.slice(0, 31) || 'Mongo Export');
    const headerIdx = addAdminBanner(ws, {
      title: `MONGODB EXPORT: ${collectionName.toUpperCase()}`,
      subtitle: `${docs.length} documents${truncated ? ` (capped at ${MAX_ADMIN_EXPORT_ROWS})` : ''} • PII & tokens redacted`,
      exportedBy: admin.email,
      colCount: Math.max(headers.length, 2),
    });

    if (headers.length > 0) {
      const headerRow = ws.getRow(headerIdx);
      headers.forEach((h, i) => { headerRow.getCell(i + 1).value = h; });
      styleTableHeaderRow(headerRow, headers.length);
      addSanitizedTableRows(ws, headerIdx + 1, matrix);
      autoFitWorksheetColumns(ws, 12, 42, headerIdx);
    }

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Export failed',
    });
  }
});
