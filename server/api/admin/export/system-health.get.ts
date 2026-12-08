import { defineEventHandler, createError, getQuery } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { collectSystemHealthMetrics } from '~~/server/utils/admin-health';
import { logSecurityEvent } from '~~/server/utils/security';
import { formatIstTimestamp } from '~~/shared/utils/export-safety';
import {
  addAdminBanner,
  addSanitizedTableRows,
  autoFitWorksheetColumns,
  createAdminWorkbook,
  sendExcelResponse,
  sendJsonExportResponse,
  styleTableHeaderRow,
} from '~~/server/utils/exports/excel-kit';

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);

  try {
    const query = getQuery(event);
    const format = String(query.format || 'excel').toLowerCase();

    if (!['excel', 'json'].includes(format)) {
      throw createError({ statusCode: 400, statusMessage: `Unsupported export format: ${format}` });
    }

    const health = await collectSystemHealthMetrics();

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'low',
      metadata: {
        subAction: 'system_health_exported',
        format,
        systemStatus: health.systemStatus,
      },
    });

    const filenameBase = `superadmin_system_health_${new Date().toISOString().slice(0, 10)}`;

    if (format === 'json') {
      return sendJsonExportResponse(
        event,
        {
          exportedAt: new Date().toISOString(),
          ...health,
        },
        filenameBase,
      );
    }

    const workbook = createAdminWorkbook();
    const { metrics, systemStatus } = health;
    const dbs = metrics.databases as Record<string, any>;

    // Sheet 1: Datastores & Integrations
    const dsWs = workbook.addWorksheet('Datastores & Integrations');
    const dsHeaders = ['Category', 'Service / Backend', 'Configured', 'Status', 'Latency (ms)', 'Details / Error'];
    const dsHeaderIdx = addAdminBanner(dsWs, {
      title: `MULTI-DATASTORE HEALTH MATRIX (${systemStatus.toUpperCase()})`,
      subtitle: `7 Backends + External Integrations • Probed at ${formatIstTimestamp(new Date())}`,
      exportedBy: admin.email,
      colCount: dsHeaders.length,
    });

    const dsRows: any[][] = [
      [
        'Database',
        'PostgreSQL (Primary)',
        dbs.postgres?.configured ? 'YES' : 'NO',
        String(dbs.postgres?.status || 'unknown').toUpperCase(),
        Number(dbs.postgres?.latencyMs ?? 0),
        dbs.postgres?.error || `Size: ${dbs.postgres?.size || '0 B'}, Tables: ${dbs.postgres?.tablesCount ?? 0}`,
      ],
      [
        'Database',
        'Supabase PostgreSQL',
        dbs.supaPostgres?.configured ? 'YES' : 'NO',
        String(dbs.supaPostgres?.status || 'unknown').toUpperCase(),
        Number(dbs.supaPostgres?.latencyMs ?? 0),
        dbs.supaPostgres?.error || 'PgBouncer Pooler',
      ],
      [
        'Database',
        'MongoDB (Core ERP & Ledger)',
        dbs.mongodb?.configured ? 'YES' : 'NO',
        String(dbs.mongodb?.status || 'unknown').toUpperCase(),
        Number(dbs.mongodb?.latencyMs ?? 0),
        `Size: ${dbs.mongodb?.size || '0 B'}, Collections: ${dbs.mongodb?.collectionsCount ?? 0}`,
      ],
      [
        'Cache / Lock',
        'Upstash Redis',
        dbs.redis?.configured ? 'YES' : 'NO',
        String(dbs.redis?.status || 'unknown').toUpperCase(),
        Number(dbs.redis?.latencyMs ?? 0),
        dbs.redis?.error || 'Distributed REST Redis',
      ],
      [
        'Document DB',
        'Couchbase Capella',
        dbs.couchbase?.configured ? 'YES' : 'NO',
        String(dbs.couchbase?.status || 'unknown').toUpperCase(),
        Number(dbs.couchbase?.latencyMs ?? 0),
        dbs.couchbase?.message || '',
      ],
      [
        'Object Storage',
        'Backblaze B2',
        dbs.backblazeB2?.configured ? 'YES' : 'NO',
        String(dbs.backblazeB2?.status || 'unknown').toUpperCase(),
        Number(dbs.backblazeB2?.latencyMs ?? 0),
        dbs.backblazeB2?.error || 'Private Bucket API',
      ],
      [
        'NoSQL / Work Tracker',
        'Firebase Firestore',
        dbs.firebase?.configured ? 'YES' : 'NO',
        String(dbs.firebase?.status || 'unknown').toUpperCase(),
        Number(dbs.firebase?.latencyMs ?? 0),
        dbs.firebase?.error || `Collections: ${dbs.firebase?.collectionsCount ?? 0}`,
      ],
      [
        'Integration',
        'Telegram Bot',
        metrics.integrations.telegramBotConfigured ? 'YES' : 'NO',
        metrics.integrations.telegramBotConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
        0,
        'TELEGRAM_BOT_TOKEN & TELEGRAM_BOT_USERNAME',
      ],
      [
        'Integration',
        'GST Accelerator API',
        metrics.integrations.gstApiConfigured ? 'YES' : 'NO',
        metrics.integrations.gstApiConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
        0,
        'GST_ACCELERATOR_API_KEY',
      ],
      [
        'Integration',
        'Cron Secret Guard',
        metrics.integrations.cronSecretConfigured ? 'YES' : 'NO',
        metrics.integrations.cronSecretConfigured ? 'CONFIGURED' : 'UNCONFIGURED',
        0,
        'CRON_SECRET',
      ],
    ];

    const dsHeaderRow = dsWs.getRow(dsHeaderIdx);
    dsHeaders.forEach((h, i) => { dsHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(dsHeaderRow, dsHeaders.length);
    addSanitizedTableRows(dsWs, dsHeaderIdx + 1, dsRows);
    autoFitWorksheetColumns(dsWs, 14, 46, dsHeaderIdx);

    // Sheet 2: Host Runtime
    const hostWs = workbook.addWorksheet('Host Runtime');
    const hostHeaders = ['Runtime Metric', 'Value'];
    const hostHeaderIdx = addAdminBanner(hostWs, {
      title: 'NODE.JS & HOST INFRASTRUCTURE METRICS',
      subtitle: `Overall Status: ${systemStatus}`,
      exportedBy: admin.email,
      colCount: hostHeaders.length,
    });

    const hostRows: any[][] = [
      ['System Status', systemStatus],
      ['Node.js Version', metrics.nodeVersion],
      ['Platform / Arch', `${metrics.platform} (${metrics.arch})`],
      ['Process Uptime (Seconds)', Math.round(metrics.uptime)],
      ['CPU Model', metrics.cpuModel],
      ['CPU Cores', metrics.cpuCores],
      ['Process RSS Memory', formatBytesMb(metrics.memory.process.rss)],
      ['Process Heap Used', formatBytesMb(metrics.memory.process.heapUsed)],
      ['Process Heap Total', formatBytesMb(metrics.memory.process.heapTotal)],
      ['Process External Memory', formatBytesMb(metrics.memory.process.external)],
      ['OS Total Memory', formatBytesMb(metrics.memory.system.total)],
      ['OS Used Memory', formatBytesMb(metrics.memory.system.used)],
      ['OS Free Memory', formatBytesMb(metrics.memory.system.free)],
    ];

    const hostHeaderRow = hostWs.getRow(hostHeaderIdx);
    hostHeaders.forEach((h, i) => { hostHeaderRow.getCell(i + 1).value = h; });
    styleTableHeaderRow(hostHeaderRow, hostHeaders.length);
    addSanitizedTableRows(hostWs, hostHeaderIdx + 1, hostRows);
    autoFitWorksheetColumns(hostWs, 22, 46, hostHeaderIdx);

    return await sendExcelResponse(event, workbook, filenameBase);
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to export system health metrics',
    });
  }
});
