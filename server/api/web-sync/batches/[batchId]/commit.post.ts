import { createError, defineEventHandler, getRouterParam, readBody } from 'h3';
import { requireWebSyncFirmAdmin } from '../../../../utils/web-sync/ws-auth';
import { WS_ENTITIES, WS_TABLE_MAP, requireWebSyncSql } from '../../../../utils/web-sync/ws-pg-schema';
import { assertBatchId, badRequest } from '../../../../utils/web-sync/ws-validators';

/**
 * POST /api/web-sync/batches/:batchId/commit
 * Finalizes a verified Web Sync batch:
 * - Applies planned soft-deletes (is_deleted = TRUE) strictly scoped to firm_id (never hard-deletes!)
 * - Binds ws_firm_links (firm_id <-> company_guid) on first commit
 * - Marks batch Committed and appends an immutable ws_audit_log entry
 */
export default defineEventHandler(async (event) => {
  const batchId = assertBatchId(getRouterParam(event, 'batchId'));
  const body = (await readBody(event)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') throw badRequest('Request body is required.');

  const { actor, firm } = await requireWebSyncFirmAdmin(event, body.firmId);
  const applySoftDeletes = body.applySoftDeletes !== false;
  const sql = await requireWebSyncSql();

  const [batch] = await sql`
    SELECT batch_id, firm_id, company_guid, company_name, status, plan_json, planned_counts, uploaded_counts
    FROM ws_sync_batches
    WHERE batch_id = ${batchId} AND firm_id = ${firm.firmId}
  `;

  if (!batch) {
    throw createError({ statusCode: 404, statusMessage: 'Not Found', message: 'Sync batch not found for this firm.' });
  }
  if (batch.status === 'Committed') {
    return { success: true, batchId, status: 'Committed', alreadyCommitted: true, deletedCounts: {} };
  }
  if (batch.status !== 'Planned' && batch.status !== 'Uploading') {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: `Cannot commit batch in status '${batch.status}'.`,
    });
  }

  const deletedCounts: Record<string, number> = {};
  const planJson = (batch.plan_json || {}) as Record<string, { toDelete?: string[] }>;

  await sql.begin(async (tx: any) => {
    if (applySoftDeletes) {
      for (const entity of WS_ENTITIES) {
        const delKeys = planJson[entity]?.toDelete;
        if (!Array.isArray(delKeys) || delKeys.length === 0) continue;

        const tableName = WS_TABLE_MAP[entity];
        const res = await tx`
          UPDATE ${tx(tableName)}
          SET is_deleted = TRUE,
              sync_batch_id = ${batchId},
              synced_at = NOW()
          WHERE firm_id = ${firm.firmId}
            AND record_key = ANY(${delKeys}::text[])
            AND is_deleted = FALSE
        `;
        deletedCounts[entity] = Number(res.count || 0);
      }
    }

    await tx`
      INSERT INTO ws_firm_links (firm_id, company_guid, company_name, linked_by, linked_at, last_sync_at, last_batch_id)
      VALUES (${firm.firmId}, ${batch.company_guid}, ${batch.company_name}, ${actor.email}, NOW(), NOW(), ${batchId})
      ON CONFLICT (firm_id) DO UPDATE SET
        company_name  = EXCLUDED.company_name,
        last_sync_at  = NOW(),
        last_batch_id = ${batchId}
      WHERE ws_firm_links.company_guid = ${batch.company_guid}
    `;

    await tx`
      UPDATE ws_sync_batches
      SET status = 'Committed',
          committed_at = NOW(),
          updated_at = NOW()
      WHERE batch_id = ${batchId} AND firm_id = ${firm.firmId}
    `;

    await tx`
      INSERT INTO ws_audit_log (firm_id, batch_id, action, actor_id, actor_email, details_json)
      VALUES (
        ${firm.firmId}, ${batchId}, 'BATCH_COMMITTED', ${actor.userId}, ${actor.email},
        ${tx.json({
          companyGuid: batch.company_guid,
          companyName: batch.company_name,
          plannedCounts: batch.planned_counts,
          uploadedCounts: batch.uploaded_counts,
          deletedCounts,
          applySoftDeletes,
        })}
      )
    `;
  });

  return {
    success: true,
    batchId,
    firmId: firm.firmId,
    status: 'Committed',
    uploadedCounts: batch.uploaded_counts || {},
    deletedCounts,
  };
});
