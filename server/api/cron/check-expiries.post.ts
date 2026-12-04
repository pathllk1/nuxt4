import { defineEventHandler, getQuery } from 'h3';
import { runTelegramExpiryCheck } from '../../cron/check-expiries';
import { assertCronAuth } from '../../cron/_shared';

export default defineEventHandler(async (event) => {
  assertCronAuth(event);
  const query = getQuery(event);
  const dryRun = query.dryRun === '1' || query.dryRun === 'true';
  const force = query.force === '1' || query.force === 'true';

  return await runTelegramExpiryCheck({ dryRun, force });
});
