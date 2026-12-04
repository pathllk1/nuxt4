import { createError, defineEventHandler } from 'h3';
import mongoose from 'mongoose';
import { getCommonCronOptions } from '../../cron/_shared';
import { runWorkTrackerRetainersCron } from '../../cron/work-tracker-retainers';

export default defineEventHandler(async (event) => {
  const { query, dryRun, force } = getCommonCronOptions(event);
  const month = typeof query.month === 'string' && query.month.trim() ? query.month.trim() : undefined;
  const userId = typeof query.userId === 'string' && query.userId.trim() ? query.userId.trim() : undefined;

  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid month format. Expected YYYY-MM.',
    });
  }

  if (userId && !mongoose.Types.ObjectId.isValid(userId)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Invalid userId format.',
    });
  }

  return await runWorkTrackerRetainersCron({
    dryRun,
    force,
    month,
    userId,
  });
});
