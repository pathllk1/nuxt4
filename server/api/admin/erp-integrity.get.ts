import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { connectDB } from '~~/server/utils/db';
import { getErpIntegritySnapshot } from '~~/server/utils/admin-telemetry';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  await connectDB();

  try {
    const snapshot = await getErpIntegritySnapshot();
    return {
      success: true,
      ...snapshot,
    };
  } catch (error: any) {
    throw createError({
      statusCode: 500,
      statusMessage: error.message || 'Failed to compute ERP integrity telemetry',
    });
  }
});
