import { defineEventHandler, createError, readBody } from 'h3';
import { requireSuperAdmin } from '~~/server/utils/admin-guard';
import { logSecurityEvent } from '~~/server/utils/security';
import { runAccountingWatchdogCron } from '~~/server/cron/accounting-watchdog';
import { runTelegramExpiryCheck } from '~~/server/cron/check-expiries';
import { runCleanupSessionsCron } from '~~/server/cron/cleanup-sessions';

export default defineEventHandler(async (event) => {
  const admin = await requireSuperAdmin(event);

  try {
    const body = (await readBody(event).catch(() => ({}))) || {};
    const job = String(body.job || '').trim();
    const dryRun = body.dryRun !== false; // default safe dryRun unless explicitly false
    const force = Boolean(body.force);
    const firmId = body.firmId ? String(body.firmId).trim() : undefined;

    if (!['accounting-watchdog', 'check-expiries', 'cleanup-sessions'].includes(job)) {
      throw createError({ statusCode: 400, statusMessage: 'Unsupported cron job identifier' });
    }

    let result: any;
    if (job === 'accounting-watchdog') {
      result = await runAccountingWatchdogCron({ dryRun, force, firmId });
    } else if (job === 'check-expiries') {
      result = await runTelegramExpiryCheck({ dryRun, force, firmId });
    } else {
      result = await runCleanupSessionsCron({ dryRun });
    }

    await logSecurityEvent({
      userId: admin.id,
      email: admin.email,
      action: 'admin_action',
      event,
      severity: dryRun ? 'low' : 'medium',
      metadata: {
        subAction: 'cron_triggered',
        job,
        dryRun,
        force,
        firmId: firmId || 'ALL',
      },
    });

    return {
      success: true,
      job,
      dryRun,
      result,
    };
  } catch (error: any) {
    throw createError({
      statusCode: error.statusCode || 500,
      statusMessage: error.statusMessage || error.message || 'Cron execution failed',
    });
  }
});
