import { defineEventHandler, setResponseStatus } from 'h3';
import { assertCronRequest } from '../../cron/_shared';
import { parseCronBoolFlag } from '../../cron/cron-pure';
import { runKeepAliveCron } from '../../cron/keep-alive';

export default defineEventHandler(async (event) => {
  const query = assertCronRequest(event);
  const checkPostgres = parseCronBoolFlag(query.pg);
  const warmForex = parseCronBoolFlag(query.warmForex);

  const result = await runKeepAliveCron({
    checkPostgres,
    warmForex,
  });

  if (!result.ok) {
    setResponseStatus(event, 503);
  }

  return result;
});
