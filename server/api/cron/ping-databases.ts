import { defineEventHandler, setResponseStatus } from 'h3';
import { assertCronRequest } from '../../cron/_shared';
import { parseCronBoolFlag, parseCronInt } from '../../cron/cron-pure';
import { runPingDatabasesCron } from '../../cron/ping-databases';

export default defineEventHandler(async (event) => {
  const query = assertCronRequest(event);
  const dryRun = parseCronBoolFlag(query.dryRun);
  const timeoutMs = parseCronInt(query.timeoutMs, 8000, 1000, 25000);

  const result = await runPingDatabasesCron({
    dryRun,
    timeoutMs,
  });

  if (!result.ok) {
    setResponseStatus(event, 503);
  }

  return result;
});
