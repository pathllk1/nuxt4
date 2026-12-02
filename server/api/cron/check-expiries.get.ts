import { defineEventHandler, getQuery } from 'h3';
import { runTelegramExpiryCheck } from '../../utils/telegram-expiry-checker';
import { assertCronAuth } from '../../utils/telegram-security';

export default defineEventHandler(async (event) => {
  assertCronAuth(event);
  const query = getQuery(event);
  const dryRun = query.dryRun === '1' || query.dryRun === 'true';
  const force = query.force === '1' || query.force === 'true';

  return await runTelegramExpiryCheck({ dryRun, force });
});
