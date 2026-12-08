import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { getSql } from '~~/server/utils/pg.config';
import { logSecurityEvent } from '~~/server/utils/security';
import { isReadOnlySqlQuery, redactSensitiveFields } from '~~/shared/utils/admin-safety';
import { MAX_ADMIN_EXPORT_ROWS, serializeCsv } from '~~/shared/utils/export-safety';
import {
  addAdminBanner,
  addSanitizedTableRows,
  autoFitWorksheetColumns,
  createAdminWorkbook,
  sendCsvResponse,
  sendExcelResponse,
  sendJsonExportResponse,
  styleTableHeaderRow,
} from '~~/server/utils/exports/excel-kit';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);

  try {
    const body = (await readBody(event).catch(() => ({}))) || {};
    const table = body.table ? String(body.table).trim() : '';
    const query = body.query ? String(body.query).trim() : '';
    const format = String(body.format || 'json').toLowerCase();

    if (!table && !query) {
      throw createError({ statusCode: 400, statusMessage: 'Table name or read-only query is required' });
    }
    if (!['json', 'excel', 'csv'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const sql = getSql();
    if (!sql) {
      throw createError({ statusCode: 503, statusMessage: 'PostgreSQL connection not ready' });
    }

    let rawRows: any[] = [];
    let exportLabel = table || 'custom_query';

    if (table) {
      if (!/^[a-zA-Z0-9_-]+$/.test(table)) {
        throw createError({ statusCode: 400, statusMessage: 'Invalid table name' });
      }
      rawRows = await sql.unsafe(`SELECT * FROM "${table}" LIMIT ${MAX_ADMIN_EXPORT_ROWS}`);
    } else {
      const roCheck = isReadOnlySqlQuery(query);
      if (!roCheck.allowed) {
        throw createError({
          statusCode: 403,
          statusMessage: roCheck.reason || 'Exports only allow single read-only SELECT queries.',
        });
      }
      const cleanQuery = query.replace(/;\s*$/, '').trim();
      const firstKeyword = cleanQuery
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/--[^\r\n]*/g, ' ')
        .trim()
        .split(/\s+/)[0]
        ?.toUpperCase() || '';

      if (firstKeyword === 'SELECT' || firstKeyword === 'WITH') {
        rawRows = await sql.unsafe(`SELECT * FROM (${cleanQuery}) AS _export_sub LIMIT ${MAX_ADMIN_EXPORT_ROWS}`);
      } else {
        const directRows = await sql.unsafe(cleanQuery);
        rawRows = Array.isArray(directRows) ? directRows.slice(0, MAX_ADMIN_EXPORT_ROWS) : [];
      }
    }

    const rows = redactSensitiveFields(rawRows);
    const truncated = rawRows.length >= MAX_ADMIN_EXPORT_ROWS;

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'medium',
      metadata: {
        subAction: 'pg_export',
        target: exportLabel,
        format,
        rowCount: rows.length,
        truncated,
      },
    });

    const filenameBase = `pg_export_${exportLabel}_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(event, { exportedAt: new Date().toISOString(), truncated, count: rows.length, rows }, filenameBase);
    }

    const headers = rows.length > 0 ? Object.keys(rows[0]!) : [];
    const matrix = rows.map((r) => headers.map((h) => r[h]));

    if (format === 'csv') {
      const csv = serializeCsv(headers, matrix);
      return sendCsvResponse(event, csv, filenameBase);
    }

    const workbook = createAdminWorkbook();
    const ws = workbook.addWorksheet('PG Export');
    const headerIdx = addAdminBanner(ws, {
      title: `POSTGRESQL EXPORT: ${exportLabel.toUpperCase()}`,
      subtitle: `${rows.length} rows${truncated ? ` (capped at ${MAX_ADMIN_EXPORT_ROWS})` : ''} • Sensitive fields redacted`,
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
