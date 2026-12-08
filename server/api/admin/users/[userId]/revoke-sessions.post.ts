import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import User from '~~/server/models/User';
import { connectDB } from '~~/server/utils/db';
import { logSecurityEvent, revokeAllSessions } from '~~/server/utils/security';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);
  await connectDB();

  const userId = event.context.params?.userId;
  if (!userId) {
    throw createError({ statusCode: 400, statusMessage: 'User ID is required' });
  }

  try {
    const user = await User.findById(userId).select('email name').lean();
    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'User not found' });
    }

    await revokeAllSessions(userId, `All sessions forcefully revoked by superadmin (${admin.email})`);

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'session_terminated',
      event,
      severity: 'high',
      metadata: {
        subAction: 'force_revoke_user_sessions',
        targetUserId: userId,
        targetEmail: (user as any).email,
      },
    });

    return {
      success: true,
      message: `All active sessions revoked for ${(user as any).email}`,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to revoke user sessions',
    });
  }
});
