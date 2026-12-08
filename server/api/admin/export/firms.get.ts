import { defineEventHandler, createError, getQuery } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getEnrichedAdminFirms } from '~~/server/utils/admin-telemetry';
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

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  try {
    const query = getQuery(event);
    const format = String(query.format || 'excel').toLowerCase();
    const statusFilter = String(query.status || 'all').toLowerCase();
    const search = String(query.search || '').trim().toLowerCase();

    if (!['excel', 'csv', 'json'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const allFirms = await getEnrichedAdminFirms();
    const filtered = allFirms.filter((firm: any) => {
      const normalizedStatus = String(firm.status || (firm.is_active ? 'approved' : 'pending')).toLowerCase();
      if (statusFilter !== 'all' && normalizedStatus !== statusFilter) {
        return false;
      }
      if (search) {
        const haystack = [
          firm.name,
          firm.legal_name,
          firm.code,
          firm.gst_number,
          firm.pan_number,
          firm.business_type,
          firm.industry_type,
          firm.city,
          firm.state,
          firm.email,
          firm.owner?.name,
          firm.owner?.email,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    const capped = filtered.slice(0, MAX_ADMIN_EXPORT_ROWS);
    const truncated = filtered.length > MAX_ADMIN_EXPORT_ROWS;

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'low',
      metadata: {
        subAction: 'firms_exported',
        format,
        statusFilter,
        search: search || null,
        rowCount: capped.length,
        truncated,
      },
    });

    const filenameBase = `superadmin_firms_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(
        event,
        {
          exportedAt: new Date().toISOString(),
          filters: { status: statusFilter, search: search || null },
          totalMatched: filtered.length,
          truncated,
          data: capped,
        },
        filenameBase,
      );
    }

    const headers = [
      'Firm Code',
      'Firm Name',
      'Legal Name',
      'Status',
      'Entity Type',
      'Industry',
      'GSTIN',
      'GST Locations',
      'PAN',
      'Owner',
      'Email',
      'Phone',
      'City',
      'State',
      'Pincode',
      'Members',
      'Bills',
      'PG Documents',
      'Labor Leaders',
      'Period Lock',
      'Created At (IST)',
    ];

    const matrix = capped.map((f: any) => {
      const primaryGst = f.gst_number || f.locations?.[0]?.gst_number || '';
      const locCount = Array.isArray(f.locations) ? f.locations.length : 0;
      const ownerLabel = f.owner
        ? (f.owner.email ? `${f.owner.name} (${f.owner.email})` : f.owner.name)
        : '';
      const statusLabel = String(f.status || (f.is_active ? 'approved' : 'pending')).toUpperCase();
      const lockLabel = f.periodLock
        ? `${f.periodLock.financialYear} (${f.periodLock.closingStatus})`
        : 'Unlocked';

      return [
        f.code || '—',
        f.name ?? '',
        f.legal_name ?? '',
        statusLabel,
        f.business_type ?? '',
        f.industry_type ?? '',
        primaryGst,
        locCount,
        f.pan_number ?? '',
        ownerLabel,
        f.email ?? '',
        f.phone_number ?? '',
        f.city ?? '',
        f.state ?? '',
        f.pincode ?? '',
        Number(f.memberCount ?? 0),
        Number(f.billsCount ?? 0),
        Number(f.documentsCount ?? 0),
        Number(f.laborLeadersCount ?? 0),
        lockLabel,
        formatIstTimestamp(f.createdAt ?? f.created_at ?? null),
      ];
    });

    if (format === 'csv') {
      return sendCsvResponse(event, serializeCsv(headers, matrix), filenameBase);
    }

    const workbook = createAdminWorkbook();
    const ws = workbook.addWorksheet('Tenant Firms');
    const headerIdx = addAdminBanner(ws, {
      title: 'SUPERADMIN TENANT FIRMS REGISTRY',
      subtitle: `${capped.length} firms exported • Filter: status=${statusFilter}${search ? `, search="${search}"` : ''}${truncated ? ` (capped at ${MAX_ADMIN_EXPORT_ROWS})` : ''}`,
      exportedBy: admin.email,
      colCount: headers.length,
    });

    const headerRow = ws.getRow(headerIdx);
    headers.forEach((h, idx) => { headerRow.getCell(idx + 1).value = h; });
    styleTableHeaderRow(headerRow, headers.length);
    addSanitizedTableRows(ws, headerIdx + 1, matrix);
    autoFitWorksheetColumns(ws, 12, 38, headerIdx);

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to export tenant firms',
    });
  }
});
