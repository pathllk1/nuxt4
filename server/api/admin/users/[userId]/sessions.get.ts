import { defineEventHandler, createError } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import Session from '~~/server/models/Session';
import User from '~~/server/models/User';
import { connectDB } from '~~/server/utils/db';

export default defineEventHandler(async (event) => {
  await requireSuperAdmin(event);
  await connectDB();

  const userId = event.context.params?.userId;
  if (!userId) {
    throw createError({ statusCode: 400, statusMessage: 'User ID is required' });
  }

  try {
    const [user, sessions] = await Promise.all([
      User.findById(userId).select('name email role status securitySettings').lean(),
      Session.find({ userId, isActive: true, expiresAt: { $gt: new Date() } })
        .select('_id ipAddress userAgent deviceInfo location lastActivity createdAt expiresAt isActive')
        .sort({ lastActivity: -1 })
        .lean(),
    ]);

    if (!user) {
      throw createError({ statusCode: 404, statusMessage: 'User not found' });
    }

    return {
      success: true,
      user: {
        id: String((user as any)._id),
        name: (user as any).name,
        email: (user as any).email,
        role: (user as any).role,
        status: (user as any).status,
      },
      sessions: sessions.map((s: any) => ({
        id: String(s._id),
        ipAddress: s.ipAddress,
        userAgent: s.userAgent,
        deviceInfo: s.deviceInfo || {},
        location: s.location || {},
        lastActivity: s.lastActivity,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
      })),
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Failed to fetch user sessions',
    });
  }
});
