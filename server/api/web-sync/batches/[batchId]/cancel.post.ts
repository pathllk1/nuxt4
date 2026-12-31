import { createError, defineEventHandler, getRouterParam, readBody } from 'h3';
import { requireWebSyncFirmAdmin } from '../../../../utils/web-sync/ws-auth';
import { requireWebSyncSql } from '../../../../utils/web-sync/ws-pg-schema';
import { assertBatchId, badRequest } from '../../../../utils/web-sync/ws-validators';

export default defineEventHandler(async (event) => {
  const batchId = assertBatchId(getRouterParam(event, 'batchId'));
  const body = (await readBody(event)) as Record<string, unknown> | null;
  if (!body || typeof body !== 'object') throw badRequest('Request body is required.');

  const { actor, firm } = await requireWebSyncFirmAdmin(event, body.firmId);
  const sql = await requireWebSyncSql();

  const [updated] = await sql`
    UPDATE ws_sync_batches
    SET status = 'Cancelled',
        updated_at = NOW()
    WHERE batch_id = ${batchId}
      AND firm_id = ${firm.firmId}
      AND status IN ('Planned', 'Uploading')
    RETURNING batch_id, status
  `;

  if (!updated) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: 'Batch not found or already finalized.',
    });
  }

  await sql`
    INSERT INTO ws_audit_log (firm_id, batch_id, action, actor_id, actor_email, details_json)
    VALUES (${firm.firmId}, ${batchId}, 'BATCH_CANCELLED', ${actor.userId}, ${actor.email}, '{}'::jsonb)
  `;

  return { success: true, batchId, status: 'Cancelled' };
});
