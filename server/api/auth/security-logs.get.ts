import { defineEventHandler, createError, getQuery } from 'h3';
import SecurityLog from '../../models/SecurityLog';
import { requireSuperAdmin } from '../../utils/admin-guard';
import { requireAuthSession } from '../../utils/auth';

export default defineEventHandler(async (event) => {
  try {
    const userPayload = event.context.user;
    const role = userPayload?.role;

    let userId: string | undefined;

    if (role === 'superadmin') {
      const admin = await requireSuperAdmin(event);
      userId = admin.id;
    } else {
      const session = await requireAuthSession(event);
      userId = session._id.toString();
    }

    const query = getQuery(event);
    const limit = Math.min(Math.max(parseInt(String(query.limit || '50'), 10) || 50, 1), 200);
    const page = Math.max(parseInt(String(query.page || '1'), 10) || 1, 1);
    const skip = (page - 1) * limit;

    const filter: Record<string, any> = {};
    if (role !== 'superadmin' && userId) {
      filter.userId = userId;
    } else {
      const severity = query.severity ? String(query.severity).trim() : '';
      const action = query.action ? String(query.action).trim() : '';
      const search = query.search ? String(query.search).trim() : '';
      const dateFrom = query.dateFrom ? String(query.dateFrom).trim() : '';
      const dateTo = query.dateTo ? String(query.dateTo).trim() : '';

      if (severity && severity !== 'all') filter.severity = severity;
      if (action && action !== 'all') filter.action = action;
      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { email: { $regex: escaped, $options: 'i' } },
          { ipAddress: { $regex: escaped, $options: 'i' } },
          { action: { $regex: escaped, $options: 'i' } },
        ];
      }
      if (dateFrom || dateTo) {
        filter.timestamp = {};
        if (dateFrom) filter.timestamp.$gte = new Date(`${dateFrom}T00:00:00.000Z`);
        if (dateTo) filter.timestamp.$lte = new Date(`${dateTo}T23:59:59.999Z`);
      }
    }

    const [logs, total] = await Promise.all([
      SecurityLog.find(filter)
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      role === 'superadmin' ? SecurityLog.countDocuments(filter) : Promise.resolve(0),
    ]);

    const sanitizedLogs =
      role === 'superadmin'
        ? logs.map((log: any) => ({
            ...log,
            ip: log.ipAddress || log.ip || '',
          }))
        : logs.map((log: any) => ({
            _id: log._id,
            action: log.action,
            timestamp: log.timestamp,
            severity: log.severity,
          }));

    return {
      success: true,
      statusCode: 200,
      logs: sanitizedLogs,
      total: role === 'superadmin' ? total : sanitizedLogs.length,
      page,
      limit,
      totalPages: role === 'superadmin' ? Math.max(1, Math.ceil(total / limit)) : 1,
    };
  } catch (error: any) {
    console.error('Get security logs error:', error);
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || 'Error fetching security logs',
    });
  }
});
