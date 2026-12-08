import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getEnrichedAdminUsers } from '~~/server/utils/admin-telemetry';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  await connectDB();

  try {
    const formatted = await getEnrichedAdminUsers();
    return {
      success: true,
      data: formatted,
    };
  } catch (error: any) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message || 'Failed to fetch users directory',
    });
  }
});
