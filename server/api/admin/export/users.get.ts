import { defineEventHandler, createError, getQuery } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getEnrichedAdminUsers } from '~~/server/utils/admin-telemetry';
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
    const roleFilter = String(query.role || 'all').toLowerCase();
    const statusFilter = String(query.status || 'all').toLowerCase();
    const search = String(query.search || '').trim().toLowerCase();

    if (!['excel', 'csv', 'json'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const allUsers = await getEnrichedAdminUsers();
    const filtered = allUsers.filter((u: any) => {
      const normalizedRole = String(u.role || 'standard').toLowerCase();
      if (roleFilter === 'superadmin' && normalizedRole !== 'superadmin') return false;
      if (roleFilter === 'standard' && normalizedRole !== 'standard') return false;

      const isLocked = Boolean(u.isAccountLocked);
      if (statusFilter === 'locked') {
        if (!isLocked) return false;
      } else if (statusFilter !== 'all' && String(u.status || '').toLowerCase() !== statusFilter) {
        return false;
      }

      if (search) {
        const firmNames = Array.isArray(u.firms)
          ? u.firms.map((f: any) => f.firmName).filter(Boolean).join(' ')
          : '';
        const haystack = [u.name, u.email, u.role, firmNames].filter(Boolean).join(' ').toLowerCase();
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
        subAction: 'users_exported',
        format,
        roleFilter,
        statusFilter,
        search: search || null,
        rowCount: capped.length,
        truncated,
      },
    });

    const sanitizedUsers = capped.map((u: any) => {
      const firmsList = Array.isArray(u.firms) ? u.firms : [];
      const firmsDisplay = firmsList
        .map((f: any) => (f.grade ? `${f.firmName} (${f.grade})` : f.firmName))
        .filter(Boolean)
        .join(', ');
      return {
        id: u._id || u.id || '',
        name: u.name || '',
        email: u.email || '',
        role: String(u.role || '').toLowerCase() === 'superadmin' ? 'Superadmin' : 'Standard',
        status: String(u.status || 'pending').toUpperCase(),
        isLocked: Boolean(u.isAccountLocked),
        failedLoginAttempts: Number(u.failedLoginAttempts || 0),
        activeSessionsCount: Number(u.activeSessionsCount || 0),
        firmsCount: firmsList.length,
        firms: firmsDisplay,
        lastLogin: u.lastLogin ?? null,
        lastSessionActivity: u.lastSessionActivity ?? null,
        createdAt: u.createdAt ?? null,
      };
    });

    const filenameBase = `superadmin_users_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(
        event,
        {
          exportedAt: new Date().toISOString(),
          filters: { role: roleFilter, status: statusFilter, search: search || null },
          totalMatched: filtered.length,
          truncated,
          data: sanitizedUsers,
        },
        filenameBase,
      );
    }

    const headers = [
      'Name',
      'Email',
      'Role',
      'Status',
      'Locked',
      'Failed Logins',
      'Active Sessions',
      'Assigned Firms Count',
      'Assigned Firms & Roles',
      'Last Login (IST)',
      'Last Session Activity (IST)',
      'Created At (IST)',
    ];

    const matrix = sanitizedUsers.map((u) => [
      u.name,
      u.email,
      u.role,
      u.status,
      u.isLocked ? 'YES' : 'NO',
      u.failedLoginAttempts,
      u.activeSessionsCount,
      u.firmsCount,
      u.firms || '—',
      u.lastLogin ? formatIstTimestamp(u.lastLogin) : 'Never',
      u.lastSessionActivity ? formatIstTimestamp(u.lastSessionActivity) : '—',
      formatIstTimestamp(u.createdAt),
    ]);

    if (format === 'csv') {
      return sendCsvResponse(event, serializeCsv(headers, matrix), filenameBase);
    }

    const workbook = createAdminWorkbook();
    const ws = workbook.addWorksheet('User Directory');
    const headerIdx = addAdminBanner(ws, {
      title: 'SUPERADMIN GLOBAL USER DIRECTORY',
      subtitle: `${sanitizedUsers.length} users • Filters: role=${roleFilter}, status=${statusFilter}${search ? `, search="${search}"` : ''}${truncated ? ` (capped at ${MAX_ADMIN_EXPORT_ROWS})` : ''}`,
      exportedBy: admin.email,
      colCount: headers.length,
    });

    const headerRow = ws.getRow(headerIdx);
    headers.forEach((h, idx) => { headerRow.getCell(idx + 1).value = h; });
    styleTableHeaderRow(headerRow, headers.length);
    addSanitizedTableRows(ws, headerIdx + 1, matrix);
    autoFitWorksheetColumns(ws, 12, 42, headerIdx);

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to export user directory',
    });
  }
});
