import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '../../../../utils/admin-guard';
import SystemConfig from '../../../../models/SystemConfig';
import { connectDB } from '../../../../utils/db';
import { invalidateSystemSettingsCache } from '../../../../utils/system-config';
import { logSecurityEvent } from '../../../../utils/security';

const ALLOWED_SYSTEM_CONFIG_KEYS = new Set([
  'maintenanceMode',
  'allowNewSignups',
  'rateLimitStrictness',
  'systemAlertMessage',
]);

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  try {
    const { key, value } = (await readBody(event)) || {};
    if (!key || !ALLOWED_SYSTEM_CONFIG_KEYS.has(String(key))) {
      throw createError({ statusCode: 400, statusMessage: 'Invalid or unsupported config key' });
    }

    const updated = await SystemConfig.findOneAndUpdate(
      { key: String(key) },
      { $set: { value, updatedAt: new Date() } },
      { upsert: true, returnDocument: 'after' }
    );

    invalidateSystemSettingsCache();

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: key === 'maintenanceMode' ? 'high' : 'medium',
      metadata: {
        subAction: 'system_config_updated',
        key,
        value,
      },
    });

    return {
      success: true,
      message: `System config '${key}' saved`,
      config: updated,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to update system config',
    });
  }
});
