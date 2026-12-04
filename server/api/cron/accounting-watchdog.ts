import { createError, defineEventHandler } from 'h3';
import mongoose from 'mongoose';
import { getCommonCronOptions } from '../../cron/_shared';
import { parseCronBoolFlag } from '../../cron/cron-pure';
import { runAccountingWatchdogCron } from '../../cron/accounting-watchdog';

export default defineEventHandler(async (event) => {
  const { query, dryRun, force, firmId } = getCommonCronOptions(event);

  if (firmId && !mongoose.Types.ObjectId.isValid(firmId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid firmId format.',
    });
  }

  const reconcileOnly = parseCronBoolFlag(query.reconcileOnly);
  const imprestOnly = parseCronBoolFlag(query.imprestOnly);

  return await runAccountingWatchdogCron({
    dryRun,
    force,
    firmId,
    includeReconcile: !imprestOnly,
    includeImprest: !reconcileOnly,
  });
});
