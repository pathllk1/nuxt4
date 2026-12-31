import crypto from 'crypto';
import { createError, defineEventHandler, readBody } from 'h3';
import { requireWebSyncFirmAdmin } from '../../../utils/web-sync/ws-auth';
import { WS_TABLE_MAP, requireWebSyncSql } from '../../../utils/web-sync/ws-pg-schema';
import { validatePlanRequest } from '../../../utils/web-sync/ws-validators';

/**
 * POST /api/web-sync/batches/plan
 * Two-phase Verify step: compares client (record_key, row_hash) manifest strictly against
 * SUPA_POSTGRESS rows scoped to firm_id, enforces explicit firm<->company_guid binding,
 * and stores an immutable delta plan inside ws_sync_batches (status = 'Planned').
 */
export default defineEventHandler(async (event) => {
  const rawBody = await readBody(event);
  const req = validatePlanRequest(rawBody);
  const { actor, firm } = await requireWebSyncFirmAdmin(event, req.firmId);
  const sql = await requireWebSyncSql();

  // Enforce explicit company_guid <-> firm_id binding (NEVER silently mix two Tally companies!)
  const [existingLink] = await sql`
    SELECT company_guid, company_name FROM ws_firm_links WHERE firm_id = ${firm.firmId}
  `;

  if (existingLink && String(existingLink.company_guid).toLowerCase() !== req.companyGuid.toLowerCase()) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Conflict',
      message: `Firm '${firm.name}' is already linked to Tally company '${existingLink.company_name}' (${existingLink.company_guid}). Refusing to mix data with '${req.companyName}' (${req.companyGuid}). Unlink explicitly first.`,
    });
  }

  const batchId = `WS-${Date.now()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const planEntities: Record<string, { toInsert: string[]; toUpdate: string[]; toDelete: string[]; unchanged: number }> = {};
  const summary: Array<{
    entity: string;
    localCount: number;
    cloudCount: number;
    toInsert: number;
    toUpdate: number;
    toDelete: number;
    unchanged: number;
  }> = [];
  const plannedCounts: Record<string, { insert: number; update: number; delete: number; unchanged: number }> = {};

  for (const manifest of req.manifests) {
    const tableName = WS_TABLE_MAP[manifest.entity];
    const cloudRows = await sql`
      SELECT record_key, row_hash
      FROM ${sql(tableName)}
      WHERE firm_id = ${firm.firmId}
        AND is_deleted = FALSE
    `;

    const cloudMap = new Map<string, string>();
    for (const r of cloudRows) {
      cloudMap.set(String(r.record_key), String(r.row_hash).toLowerCase());
    }

    const localMap = new Map<string, string>();
    for (const item of manifest.items) {
      localMap.set(item.key, item.hash.toLowerCase());
    }

    const toInsert: string[] = [];
    const toUpdate: string[] = [];
    let unchanged = 0;

    for (const [key, localHash] of localMap) {
      const cloudHash = cloudMap.get(key);
      if (cloudHash === undefined) {
        toInsert.push(key);
      } else if (cloudHash !== localHash) {
        toUpdate.push(key);
      } else {
        unchanged++;
      }
    }

    const toDelete: string[] = [];
    for (const cloudKey of cloudMap.keys()) {
      if (!localMap.has(cloudKey)) {
        toDelete.push(cloudKey);
      }
    }

    planEntities[manifest.entity] = { toInsert, toUpdate, toDelete, unchanged };
    plannedCounts[manifest.entity] = {
      insert: toInsert.length,
      update: toUpdate.length,
      delete: toDelete.length,
      unchanged,
    };
    summary.push({
      entity: manifest.entity,
      localCount: localMap.size,
      cloudCount: cloudMap.size,
      toInsert: toInsert.length,
      toUpdate: toUpdate.length,
      toDelete: toDelete.length,
      unchanged,
    });
  }

  await sql`
    INSERT INTO ws_sync_batches (
      batch_id, firm_id, company_guid, company_name, status,
      plan_json, planned_counts, uploaded_counts,
      created_by_id, created_by_email
    ) VALUES (
      ${batchId}, ${firm.firmId}, ${req.companyGuid}, ${req.companyName}, 'Planned',
      ${sql.json(planEntities as any)}, ${sql.json(plannedCounts as any)}, ${sql.json({})},
      ${actor.userId}, ${actor.email}
    )
  `;

  await sql`
    INSERT INTO ws_audit_log (firm_id, batch_id, action, actor_id, actor_email, details_json)
    VALUES (
      ${firm.firmId}, ${batchId}, 'PLAN_CREATED', ${actor.userId}, ${actor.email},
      ${sql.json({ companyGuid: req.companyGuid, companyName: req.companyName, plannedCounts } as any)}
    )
  `;

  return {
    success: true,
    batchId,
    firmId: firm.firmId,
    firmName: firm.name,
    companyGuid: req.companyGuid,
    companyName: req.companyName,
    alreadyLinked: Boolean(existingLink),
    summary,
    // Return exact keys so desktop uploads ONLY changed/new rows!
    deltaKeys: Object.fromEntries(
      Object.entries(planEntities).map(([entity, p]) => [entity, [...p.toInsert, ...p.toUpdate]])
    ),
  };
});
