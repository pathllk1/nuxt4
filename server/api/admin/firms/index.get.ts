import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getEnrichedAdminFirms } from '~~/server/utils/admin-telemetry';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  await connectDB();

  try {
    const enriched = await getEnrichedAdminFirms();
    return {
      success: true,
      data: enriched,
    };
  } catch (error: any) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message || 'Failed to fetch firms',
    });
  }
});
