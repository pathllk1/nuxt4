import { defineEventHandler, createError, getQuery } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getErpIntegritySnapshot } from '~~/server/utils/admin-telemetry';
import { logSecurityEvent } from '~~/server/utils/security';
import { MAX_ADMIN_EXPORT_ROWS, formatIstTimestamp } from '~~/shared/utils/export-safety';
import {
  addAdminBanner,
  addSanitizedTableRows,
  autoFitWorksheetColumns,
  createAdminWorkbook,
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

    if (!['excel', 'json'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const snapshot = await getErpIntegritySnapshot();

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'low',
      metadata: {
        subAction: 'erp_integrity_exported',
        format,
      },
    });

    const filenameBase = `superadmin_erp_integrity_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(
        event,
        {
          exportedAt: new Date().toISOString(),
          ...snapshot,
        },
        filenameBase,
      );
    }

    const workbook = createAdminWorkbook();
    const summary = snapshot.summary;
    const firmIntegrity = snapshot.firmIntegrity || [];
    const telegramCronRuns = snapshot.telegramCronRuns || [];
    const recentWageJobs = snapshot.recentWageJobs || [];

    // Sheet 1: Summary KPIs
    const kpiWs = workbook.addWorksheet('Summary KPIs');
    const kpiHeaders = ['Metric', 'Value'];
    const kpiHeaderIdx = addAdminBanner(kpiWs, {
      title: 'SUPERADMIN ERP & GL INTEGRITY REPORT',
      subtitle: 'Cross-firm double-entry balance check, Telegram cron logs & wage batch telemetry',
      exportedBy: admin.email,
      colCount: kpiHeaders.length,
    });
    const kpiRows: any[][] = [
      ['Total Firms Audited', Number(summary.totalFirms ?? firmIntegrity.length)],
      ['Unbalanced Firms (GL Diff >= 0.05)', Number(summary.unbalancedFirmsCount ?? 0)],
      ['Active Posting Barriers', Number(summary.activeBarriersTotal ?? 0)],
      ['Pending Approval Users', Number(summary.pendingUsersCount ?? 0)],
      ['Locked User Accounts', Number(summary.lockedUsersCount ?? 0)],
      ['Active Telegram Connections', Number(summary.telegramConnectionsCount ?? 0)],
      ['Documents Expiring <= 30 Days', Number(summary.expiringDocsCount ?? 0)],
      ['Telegram Cron Logs (Recent)', telegramCronRuns.length],
      ['Wage Batch Jobs (Recent)', recentWageJobs.length],
      ['Report Generated (IST)', formatIstTimestamp(new Date())],
    ];
    const kpiHeaderRow = kpiWs.getRow(kpiHeaderIdx);
    kpiHeaders.forEach((h, i) => { kpiHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(kpiHeaderRow, kpiHeaders.length);
    addSanitizedTableRows(kpiWs, kpiHeaderIdx + 1, kpiRows);
    autoFitWorksheetColumns(kpiWs, 24, 45, kpiHeaderIdx);

    // Sheet 2: Cross-Firm GL Integrity
    const glWs = workbook.addWorksheet('Cross-Firm GL Integrity');
    const glHeaders = [
      'Firm Code',
      'Firm Name',
      'Status',
      'GL Entries',
      'Total Debit',
      'Total Credit',
      'Diff |Dr - Cr|',
      'GL Status',
      'Period Lock FY',
      'Lock Date',
      'Closing Status',
      'Active Barriers',
      'Pending Imprest Count',
      'Pending Imprest Amount',
    ];
    const glRows = firmIntegrity.slice(0, MAX_ADMIN_EXPORT_ROWS).map((f) => [
      f.code || '—',
      f.name || '',
      String(f.status || 'approved').toUpperCase(),
      Number(f.glEntriesCount ?? 0),
      Number(f.sumDr ?? 0),
      Number(f.sumCr ?? 0),
      Number(f.glDiff ?? 0),
      f.glBalanced ? 'BALANCED' : 'IMBALANCED',
      f.periodLockFy || '—',
      f.periodLockDate || '—',
      f.closingStatus || 'Open',
      Number(f.activeBarriersCount ?? 0),
      Number(f.pendingImprestCount ?? 0),
      Number(f.pendingImprestAmount ?? 0),
    ]);
    const glHeaderIdx = addAdminBanner(glWs, {
      title: 'CROSS-FIRM GENERAL LEDGER INTEGRITY',
      subtitle: `${glRows.length} tenant firms audited`,
      exportedBy: admin.email,
      colCount: glHeaders.length,
    });
    const glHeaderRow = glWs.getRow(glHeaderIdx);
    glHeaders.forEach((h, i) => { glHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(glHeaderRow, glHeaders.length);
    addSanitizedTableRows(glWs, glHeaderIdx + 1, glRows);
    autoFitWorksheetColumns(glWs, 12, 36, glHeaderIdx);

    // Sheet 3: Telegram Cron Runs
    const tgWs = workbook.addWorksheet('Telegram Cron Runs');
    const tgHeaders = [
      'Run Date',
      'Status',
      'Docs Scanned',
      'Users Notified',
      'Users Blocked',
      'Users Failed',
      'Error Message',
      'Executed At (IST)',
    ];
    const tgRows = telegramCronRuns.slice(0, MAX_ADMIN_EXPORT_ROWS).map((r: any) => [
      r.run_date ?? '—',
      String(r.status || 'unknown').toUpperCase(),
      Number(r.documents_scanned ?? 0),
      Number(r.users_notified ?? 0),
      Number(r.users_blocked ?? 0),
      Number(r.users_failed ?? 0),
      r.error_message ?? '',
      formatIstTimestamp(r.ran_at ?? null),
    ]);
    const tgHeaderIdx = addAdminBanner(tgWs, {
      title: 'TELEGRAM AUTOMATED CRON TELEMETRY',
      subtitle: `${tgRows.length} recent job records`,
      exportedBy: admin.email,
      colCount: tgHeaders.length,
    });
    const tgHeaderRow = tgWs.getRow(tgHeaderIdx);
    tgHeaders.forEach((h, i) => { tgHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(tgHeaderRow, tgHeaders.length);
    addSanitizedTableRows(tgWs, tgHeaderIdx + 1, tgRows);
    autoFitWorksheetColumns(tgWs, 14, 48, tgHeaderIdx);

    // Sheet 4: Wage Batch Jobs
    const wageWs = workbook.addWorksheet('Wage Batch Jobs');
    const wageHeaders = [
      'Job ID',
      'Firm Name',
      'Salary Month',
      'Status',
      'Total Wages',
      'Processed',
      'Failed',
      'Error Message',
      'Created At (IST)',
    ];
    const wageRows = recentWageJobs.slice(0, MAX_ADMIN_EXPORT_ROWS).map((w) => [
      w.id ?? '',
      w.firmName ?? '',
      w.salaryMonth ?? '',
      String(w.status || '').toUpperCase(),
      Number(w.totalWages ?? 0),
      Number(w.processedWages ?? 0),
      Number(w.failedWages ?? 0),
      w.errorMessage ?? '',
      formatIstTimestamp(w.createdAt ?? null),
    ]);
    const wageHeaderIdx = addAdminBanner(wageWs, {
      title: 'LABOR & WAGE BATCH PROCESSING LOG',
      subtitle: `${wageRows.length} batch records`,
      exportedBy: admin.email,
      colCount: wageHeaders.length,
    });
    const wageHeaderRow = wageWs.getRow(wageHeaderIdx);
    wageHeaders.forEach((h, i) => { wageHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(wageHeaderRow, wageHeaders.length);
    addSanitizedTableRows(wageWs, wageHeaderIdx + 1, wageRows);
    autoFitWorksheetColumns(wageWs, 14, 40, wageHeaderIdx);

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to export ERP integrity report',
    });
  }
});
