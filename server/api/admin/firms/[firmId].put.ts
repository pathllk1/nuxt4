import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import Firm from '~~/server/models/Firm';
import FirmSettings from '~~/server/models/FirmSettings';
import { connectDB } from '~~/server/utils/db';
import { invalidateCachePrefix } from '~~/server/utils/cache';
import { logSecurityEvent } from '~~/server/utils/security';
import { processFirmLocations, syncFirmLegacyLocationFields } from '~~/server/utils/firm-locations';
import { pickAllowedFirmFields } from '~~/shared/utils/firm-onboarding';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  const firmId = event.context.params?.firmId;
  if (!firmId) {
    throw createError({ statusCode: 400, statusMessage: 'Firm ID is required' });
  }

  try {
    const rawBody = (await readBody(event)) || {};
    const updateFields = pickAllowedFirmFields(rawBody);

    if (updateFields.name) {
      const clash = await Firm.findOne({ name: updateFields.name, _id: { $ne: firmId } }).lean();
      if (clash) {
        throw createError({ statusCode: 409, statusMessage: 'Another firm with this name already exists' });
      }
    }

    if (updateFields.code) {
      const codeClash = await Firm.findOne({ code: updateFields.code, _id: { $ne: firmId } }).lean();
      if (codeClash) {
        throw createError({ statusCode: 409, statusMessage: `Firm code "${updateFields.code}" is already in use` });
      }
    }

    if (updateFields.locations) {
      updateFields.locations = processFirmLocations(updateFields.locations);
      const legacy = syncFirmLegacyLocationFields(updateFields.locations);
      Object.assign(updateFields, legacy);
    }

    if (rawBody.gst_enabled === false) {
      updateFields.enable_e_invoice = false;
    }

    const firm = await Firm.findByIdAndUpdate(firmId, { $set: updateFields }, { returnDocument: 'after' });
    if (!firm) {
      throw createError({ statusCode: 404, statusMessage: 'Firm not found' });
    }

    if (rawBody.gst_enabled !== undefined) {
      await FirmSettings.findOneAndUpdate(
        { firmId: firm._id, settingKey: 'gst_enabled' },
        { $set: { settingValue: rawBody.gst_enabled ? 'true' : 'false' } },
        { upsert: true, returnDocument: 'after' }
      );
    }

    await invalidateCachePrefix('nitro:handlers:_:api:firms');

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'low',
      metadata: {
        subAction: 'firm_updated',
        firmId,
        firmName: firm.name,
      },
    });

    return {
      success: true,
      message: 'Firm updated successfully',
      data: firm,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Error updating firm',
    });
  }
});
