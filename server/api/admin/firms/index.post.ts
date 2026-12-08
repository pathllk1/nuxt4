import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import Firm from '~~/server/models/Firm';
import FirmSettings from '~~/server/models/FirmSettings';
import User from '~~/server/models/User';
import BankAccount from '~~/server/models/BankAccount';
import ChartOfAccounts from '~~/server/models/ChartOfAccounts';
import { connectDB } from '~~/server/utils/db';
import { hashPassword } from '~~/server/utils/crypto-hash';
import { invalidateCachePrefix } from '~~/server/utils/cache';
import { logSecurityEvent } from '~~/server/utils/security';
import { processFirmLocations, syncFirmLegacyLocationFields } from '~~/server/utils/firm-locations';
import { pickAllowedFirmFields } from '~~/shared/utils/firm-onboarding';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  try {
    const rawBody = (await readBody(event)) || {};
    const firmFields = pickAllowedFirmFields(rawBody);

    if (!firmFields.name) {
      throw createError({ statusCode: 400, statusMessage: 'Firm name is required' });
    }

    const existingFirm = await Firm.findOne({ name: firmFields.name }).lean();
    if (existingFirm) {
      throw createError({ statusCode: 409, statusMessage: 'A firm with this name already exists' });
    }

    if (firmFields.code) {
      const codeClash = await Firm.findOne({ code: firmFields.code }).lean();
      if (codeClash) {
        throw createError({ statusCode: 409, statusMessage: `Firm code "${firmFields.code}" is already in use` });
      }
    }

    // Validate owner provisioning payload BEFORE creating the firm so we fail fast cleanly
    const ownerMode: 'create' | 'existing' | 'skip' =
      rawBody.owner_mode === 'existing'
        ? 'existing'
        : rawBody.owner_mode === 'skip'
          ? 'skip'
          : rawBody.admin_account?.email
            ? 'create'
            : 'skip';

    const adminAcc = rawBody.admin_account || {};
    let existingOwnerDoc: any = null;

    if (ownerMode === 'create') {
      const ownerEmail = String(adminAcc.email || '').trim().toLowerCase();
      const ownerPassword = String(adminAcc.password || '');
      if (!ownerEmail) {
        throw createError({ statusCode: 400, statusMessage: 'Owner email is required when creating a new owner account' });
      }
      if (ownerPassword.length < 8) {
        throw createError({ statusCode: 400, statusMessage: 'Owner password must be at least 8 characters' });
      }
      const emailTaken = await User.findOne({ email: ownerEmail }).lean();
      if (emailTaken) {
        throw createError({
          statusCode: 409,
          statusMessage: `A user with email "${ownerEmail}" already exists. Switch to "Assign Existing User" to link them as Owner.`,
        });
      }
    } else if (ownerMode === 'existing') {
      const targetUserId = String(rawBody.existing_owner_user_id || '').trim();
      if (!targetUserId) {
        throw createError({ statusCode: 400, statusMessage: 'Please select an existing user to assign as Owner' });
      }
      existingOwnerDoc = await User.findById(targetUserId);
      if (!existingOwnerDoc) {
        throw createError({ statusCode: 404, statusMessage: 'Selected existing owner user was not found' });
      }
    }

    const gstEnabled = rawBody.gst_enabled !== false;
    const processedLocations = gstEnabled ? processFirmLocations(firmFields.locations || []) : [];
    const legacy = syncFirmLegacyLocationFields(processedLocations);

    const firm = await Firm.create({
      ...firmFields,
      locations: processedLocations,
      ...legacy,
      country: firmFields.country || 'India',
      status: firmFields.status ?? 'approved',
      currency: firmFields.currency ?? 'INR',
      timezone: firmFields.timezone ?? 'Asia/Kolkata',
      enable_e_invoice: gstEnabled ? !!firmFields.enable_e_invoice : false,
    });

    // Save FirmSettings gst_enabled explicitly
    await FirmSettings.findOneAndUpdate(
      { firmId: firm._id, settingKey: 'gst_enabled' },
      { $set: { settingValue: gstEnabled ? 'true' : 'false' } },
      { upsert: true, returnDocument: 'after' }
    );

    // Owner provisioning
    let ownerSummary = 'Skipped';
    if (ownerMode === 'create') {
      const ownerEmail = String(adminAcc.email).trim().toLowerCase();
      const hashedPassword = await hashPassword(String(adminAcc.password));
      await User.create({
        name: String(adminAcc.name || `${firm.name} Owner`).trim(),
        email: ownerEmail,
        password: hashedPassword,
        role: 'standard',
        status: 'active',
        firms: [{ firm: firm._id, grade: 'Owner' }],
        securitySettings: {
          failedLoginAttempts: 0,
          trustedIPs: [],
          suspiciousActivityCount: 0,
        },
      });
      ownerSummary = `Created ${ownerEmail}`;
    } else if (ownerMode === 'existing' && existingOwnerDoc) {
      const alreadyLinked = (existingOwnerDoc.firms || []).some(
        (f: any) => String(f.firm?._id || f.firm) === String(firm._id)
      );
      if (!alreadyLinked) {
        existingOwnerDoc.firms.push({ firm: firm._id, grade: 'Owner' });
        await existingOwnerDoc.save();
      }
      ownerSummary = `Linked ${existingOwnerDoc.email}`;
    }

    // Optional Accounting BankAccount + COA provisioning
    let bankProvisioned = false;
    if (
      rawBody.provision_bank_account === true &&
      firmFields.bank_name &&
      firmFields.bank_account_number &&
      firmFields.ifsc_code
    ) {
      const accountName = `${firmFields.bank_name} (${String(firmFields.bank_account_number).slice(-4)})`;
      await BankAccount.create({
        firm_id: firm._id,
        firmId: firm._id,
        account_name: accountName,
        account_holder_name: firmFields.legal_name || firmFields.name,
        bank_name: firmFields.bank_name,
        branch_name: firmFields.bank_branch || null,
        account_number: firmFields.bank_account_number,
        ifsc_code: firmFields.ifsc_code,
        account_type: 'CURRENT',
        is_default: true,
        status: 'ACTIVE',
      });
      await ChartOfAccounts.create({
        firm_id: firm._id,
        firmId: firm._id,
        account_name: accountName,
        account_type: 'BANK',
        is_system: true,
        is_active: true,
        created_by: admin.id,
      }).catch(() => {});
      bankProvisioned = true;
    }

    await invalidateCachePrefix('nitro:handlers:_:api:firms');

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'medium',
      metadata: {
        subAction: 'firm_created',
        firmId: String(firm._id),
        firmName: firm.name,
        gstEnabled,
        ownerSummary,
        bankProvisioned,
      },
    });

    return {
      success: true,
      message: `Firm "${firm.name}" registered successfully (${ownerSummary}${bankProvisioned ? ', Bank Account provisioned' : ''})`,
      data: firm,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Error creating firm',
    });
  }
});
