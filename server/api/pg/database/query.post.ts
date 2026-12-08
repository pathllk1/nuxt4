import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { getSql } from '~~/server/utils/pg.config';
import { logSecurityEvent } from '~~/server/utils/security';
import { isReadOnlySqlQuery } from '~~/shared/utils/admin-safety';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);

  try {
    const body = (await readBody(event).catch(() => ({}))) || {};
    const query = String(body.query || '').trim();
    const allowWrite = Boolean(body.allowWrite);
    const reason = String(body.reason || '').trim();

    if (!query) {
      throw createError({ statusCode: 400, statusMessage: 'Query string is required' });
    }

    const readOnlyCheck = isReadOnlySqlQuery(query);
    if (!readOnlyCheck.allowed) {
      if (!allowWrite) {
        throw createError({
          statusCode: 403,
          statusMessage: readOnlyCheck.reason || 'Read-only mode blocks write queries.',
        });
      }
      if (reason.length < 5) {
        throw createError({
          statusCode: 400,
          statusMessage: 'An audit reason (minimum 5 characters) is required to execute write/DDL SQL.',
        });
      }
    }

    const sql = getSql();
    if (!sql) {
      throw createError({ statusCode: 503, statusMessage: 'PostgreSQL connection not ready' });
    }

    if (!readOnlyCheck.allowed && allowWrite) {
      await logSecurityEvent({
        userId: admin.id,
        email: admin.email,
        action: 'admin_action',
        event,
        severity: 'high',
        metadata: {
          subAction: 'pg_write_query',
          reason,
          queryPreview: query.slice(0, 500),
        },
      });
    }

    const startTime = process.hrtime();
    const result = await sql.unsafe(query);
    const diff = process.hrtime(startTime);
    const executionTimeMs = (diff[0] * 1000 + diff[1] / 1000000).toFixed(2);

    return {
      success: true,
      readOnly: readOnlyCheck.allowed,
      data: Array.isArray(result) ? result : [result],
      count: Array.isArray(result) ? result.length : 1,
      executionTimeMs,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 400,
      statusMessage: error.statusMessage || error.message || 'SQL execution failed',
    });
  }
});
