import { createError, defineEventHandler, getRouterParam } from 'h3';
import { requireWebSyncFirmAdmin } from '../../../../utils/web-sync/ws-auth';
import { requireWebSyncSql } from '../../../../utils/web-sync/ws-pg-schema';

/**
 * DELETE /api/web-sync/firms/:firmId/link
 * Explicitly unlinks a firm from its current Tally company_guid (superadmin or Owner only).
 * Does NOT delete synced history tables — logs to ws_audit_log.
 */
export default defineEventHandler(async (event) => {
  const rawFirmId = getRouterParam(event, 'firmId');
  const { actor, firm } = await requireWebSyncFirmAdmin(event, rawFirmId);

  if (actor.role !== 'superadmin' && firm.accessGrade !== 'Owner') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Forbidden',
      message: 'Only superadmin or firm Owner may unlink a Tally company.',
    });
  }

  const sql = await requireWebSyncSql();
  const [removed] = await sql`
    DELETE FROM ws_firm_links
    WHERE firm_id = ${firm.firmId}
    RETURNING company_guid, company_name
  `;

  if (removed) {
    await sql`
      INSERT INTO ws_audit_log (firm_id, batch_id, action, actor_id, actor_email, details_json)
      VALUES (
        ${firm.firmId}, NULL, 'FIRM_UNLINKED', ${actor.userId}, ${actor.email},
        ${sql.json({ previousCompanyGuid: removed.company_guid, previousCompanyName: removed.company_name } as any)}
      )
    `;
  }

  return {
    success: true,
    firmId: firm.firmId,
    unlinked: Boolean(removed),
  };
});
