import { defineEventHandler } from 'h3';
import { getCommonCronOptions } from '../../cron/_shared';
import { parseCronBoolFlag, parseCronInt } from '../../cron/cron-pure';
import { runCleanupSessionsCron } from '../../cron/cleanup-sessions';

export default defineEventHandler(async (event) => {
  const { query, dryRun } = getCommonCronOptions(event);
  const inactiveDays = parseCronInt(query.inactiveDays, 30, 7, 365);
  const cleanupTelegramTokens = query.telegramTokens === undefined
    ? true
    : parseCronBoolFlag(query.telegramTokens);

  return await runCleanupSessionsCron({
    dryRun,
    inactiveDays,
    cleanupTelegramTokens,
  });
});
