import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { collectSystemHealthMetrics } from '~~/server/utils/admin-health';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);

  try {
    const result = await collectSystemHealthMetrics();
    return {
      success: true,
      ...result,
    };
  } catch (error: any) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message || 'Failed to fetch system metrics',
    });
  }
});
