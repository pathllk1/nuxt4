import { defineEventHandler, getQuery } from 'h3';
import { requireWebSyncFirmAdmin } from '../../utils/web-sync/ws-auth';
import { WS_ENTITIES, WS_TABLE_MAP, requireWebSyncSql } from '../../utils/web-sync/ws-pg-schema';

/**
 * GET /api/web-sync/status?firmId=<24-hex>
 * Returns cloud link status, active row counts per synced table, and recent batches strictly for that firm.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const { firm } = await requireWebSyncFirmAdmin(event, query.firmId);
  const sql = await requireWebSyncSql();

  const [link] = await sql`
    SELECT firm_id, company_guid, company_name, linked_by, linked_at, last_sync_at, last_batch_id
    FROM ws_firm_links
    WHERE firm_id = ${firm.firmId}
  `;

  const counts: Record<string, number> = {};
  for (const entity of WS_ENTITIES) {
    const tableName = WS_TABLE_MAP[entity];
    const [row] = await sql`
      SELECT COUNT(*)::int AS cnt
      FROM ${sql(tableName)}
      WHERE firm_id = ${firm.firmId}
        AND is_deleted = FALSE
    `;
    counts[entity] = Number(row?.cnt || 0);
  }

  const batches = await sql`
    SELECT batch_id, company_guid, company_name, status, planned_counts, uploaded_counts,
           created_by_email, created_at, committed_at
    FROM ws_sync_batches
    WHERE firm_id = ${firm.firmId}
    ORDER BY created_at DESC
    LIMIT 15
  `;

  return {
    success: true,
    firm,
    link: link
      ? {
          companyGuid: String(link.company_guid),
          companyName: String(link.company_name),
          linkedBy: String(link.linked_by),
          linkedAt: new Date(link.linked_at).toISOString(),
          lastSyncAt: link.last_sync_at ? new Date(link.last_sync_at).toISOString() : null,
          lastBatchId: link.last_batch_id ? String(link.last_batch_id) : null,
        }
      : null,
    counts,
    recentBatches: batches.map((b: any) => ({
      batchId: String(b.batch_id),
      companyGuid: String(b.company_guid),
      companyName: String(b.company_name),
      status: String(b.status),
      plannedCounts: b.planned_counts || {},
      uploadedCounts: b.uploaded_counts || {},
      createdByEmail: String(b.created_by_email),
      createdAt: new Date(b.created_at).toISOString(),
      committedAt: b.committed_at ? new Date(b.committed_at).toISOString() : null,
    })),
  };
});
