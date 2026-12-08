import { defineEventHandler, createError, getQuery } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import SecurityLog from '~~/server/models/SecurityLog';
import { logSecurityEvent } from '~~/server/utils/security';
import {
  MAX_ADMIN_EXPORT_ROWS,
  formatIstTimestamp,
  serializeCsv,
} from '~~/shared/utils/export-safety';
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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  try {
    const query = getQuery(event);
    const format = String(query.format || 'csv').toLowerCase();
    const severity = String(query.severity || 'all').trim();
    const action = String(query.action || 'all').trim();
    const search = String(query.search || '').trim();
    const dateFrom = String(query.dateFrom || '').trim();
    const dateTo = String(query.dateTo || '').trim();

    if (!['csv', 'excel', 'json'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const filter: Record<string, any> = {};
    if (severity && severity !== 'all') filter.severity = severity;
    if (action && action !== 'all') filter.action = action;

    if (dateFrom || dateTo) {
      filter.timestamp = {};
      if (dateFrom) {
        const dFrom = new Date(dateFrom);
        if (!Number.isNaN(dFrom.getTime())) filter.timestamp.$gte = dFrom;
      }
      if (dateTo) {
        const dTo = new Date(dateTo);
        if (!Number.isNaN(dTo.getTime())) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
            dTo.setUTCHours(23, 59, 59, 999);
          }
          filter.timestamp.$lte = dTo;
        }
      }
      if (Object.keys(filter.timestamp).length === 0) delete filter.timestamp;
    }

    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ email: rx }, { ipAddress: rx }, { action: rx }];
    }

    const logs = await SecurityLog.find(filter)
      .sort({ timestamp: -1 })
      .limit(MAX_ADMIN_EXPORT_ROWS)
      .lean();

    const truncated = logs.length >= MAX_ADMIN_EXPORT_ROWS;

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'medium',
      metadata: {
        subAction: 'security_logs_exported',
        format,
        filters: { severity, action, search: search || null, dateFrom: dateFrom || null, dateTo: dateTo || null },
        rowCount: logs.length,
        truncated,
      },
    });

    const filenameBase = `security_audit_logs_${new Date().toISOString().slice(0, 10)}`;

    const formatted = logs.map((log: any) => ({
      timestamp: log.timestamp,
      timestampIst: formatIstTimestamp(log.timestamp),
      action: log.action || '',
      severity: String(log.severity || 'low').toUpperCase(),
      email: log.email || '',
      userId: log.userId ? String(log.userId) : '',
      ipAddress: log.ipAddress || log.ip || '',
      userAgent: log.userAgent || '',
      metadata: log.metadata ? JSON.stringify(log.metadata) : '',
    }));

    if (format === 'json') {
      return sendJsonExportResponse(
        event,
        {
          exportedAt: new Date().toISOString(),
          truncated,
          count: formatted.length,
          logs: formatted,
        },
        filenameBase,
      );
    }

    const headers = [
      'Timestamp (IST)',
      'Action',
      'Severity',
      'Email',
      'User ID',
      'IP Address',
      'User Agent',
      'Metadata',
    ];

    const matrix = formatted.map((l: any) => [
      l.timestampIst,
      l.action,
      l.severity,
      l.email,
      l.userId,
      l.ipAddress,
      l.userAgent,
      l.metadata,
    ]);

    if (format === 'csv') {
      return sendCsvResponse(event, serializeCsv(headers, matrix), filenameBase);
    }

    const workbook = createAdminWorkbook();
    const ws = workbook.addWorksheet('Security Audit Logs');
    const headerIdx = addAdminBanner(ws, {
      title: 'SUPERADMIN SECURITY AUDIT LOGS',
      subtitle: `${formatted.length} events${truncated ? ` (capped at ${MAX_ADMIN_EXPORT_ROWS})` : ''} • Filters: severity=${severity}, action=${action}`,
      exportedBy: admin.email,
      colCount: headers.length,
    });

    const headerRow = ws.getRow(headerIdx);
    headers.forEach((h, i) => { headerRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(headerRow, headers.length);
    addSanitizedTableRows(ws, headerIdx + 1, matrix);
    autoFitWorksheetColumns(ws, 14, 48, headerIdx);

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to export security logs',
    });
  }
});
