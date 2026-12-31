import { defineEventHandler } from 'h3';
import { getAuthorizedWebSyncFirms, requireWebSyncUser } from '../../utils/web-sync/ws-auth';
import { requireWebSyncSql } from '../../utils/web-sync/ws-pg-schema';

/**
 * GET /api/web-sync/firms
 * Returns ONLY the firms where the signed-in user is superadmin or firm-level Owner/Admin,
 * enriched with the current SUPA_POSTGRESS link (company_guid, last_sync_at).
 */
export default defineEventHandler(async (event) => {
  const actor = requireWebSyncUser(event);
  const authorizedFirms = await getAuthorizedWebSyncFirms(actor);

  if (authorizedFirms.length === 0) {
    return {
      success: true,
      user: {
        id: actor.userId,
        name: actor.name,
        email: actor.email,
        role: actor.role,
      },
      firms: [],
    };
  }

  const sql = await requireWebSyncSql();
  const firmIds = authorizedFirms.map((f) => f.firmId);

  const links = await sql`
    SELECT firm_id, company_guid, company_name, linked_by, linked_at, last_sync_at, last_batch_id
    FROM ws_firm_links
    WHERE firm_id = ANY(${firmIds}::text[])
  `;

  const linkMap = new Map<string, any>();
  for (const row of links) {
    linkMap.set(String(row.firm_id), row);
  }

  return {
    success: true,
    user: {
      id: actor.userId,
      name: actor.name,
      email: actor.email,
      role: actor.role,
    },
    firms: authorizedFirms.map((f) => {
      const link = linkMap.get(f.firmId);
      return {
        ...f,
        linkedCompanyGuid: link ? String(link.company_guid) : null,
        linkedCompanyName: link ? String(link.company_name) : null,
        lastSyncAt: link?.last_sync_at ? new Date(link.last_sync_at).toISOString() : null,
        lastBatchId: link?.last_batch_id ? String(link.last_batch_id) : null,
      };
    }),
  };
});
