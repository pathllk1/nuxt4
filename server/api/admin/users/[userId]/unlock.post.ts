import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import User from '~~/server/models/User';
import { connectDB } from '~~/server/utils/db';
import { logSecurityEvent } from '~~/server/utils/security';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  const userId = event.context.params?.userId;
  if (!userId) {
    throw createError({ statusCode: 400, statusMessage: 'User ID is required' });
  }

  try {
    const user = await User.findByIdAndUpdate(
      userId,
      {
        $set: {
          'securitySettings.isAccountLocked': false,
          'securitySettings.failedLoginAttempts': 0,
          'securitySettings.accountLockedUntil': null,
          'securitySettings.suspiciousActivityCount': 0,
        },
      },
      { returnDocument: 'after' }
    ).select('email name');

    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'User not found' });
    }

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: 'medium',
      metadata: {
        subAction: 'account_unlocked',
        targetUserId: userId,
        targetEmail: user.email,
      },
    });

    return {
      success: true,
      message: `Account unlocked and failed login counters reset for ${user.email}`,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to unlock account',
    });
  }
});
