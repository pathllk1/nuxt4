import { closeSupaPostgres, connectSupaPostgres } from '../utils/supa-pg.config';

export default defineNitroPlugin((nitroApp) => {
  console.log('Initializing independent Supabase PostgreSQL (SUPA_POSTGRESS) Nitro plugin...');

  // Non-blocking and crash-proof: a missing, slow, or unreachable SUPA_POSTGRESS
  // database will NEVER delay incoming requests or crash the server.
  Promise.resolve()
    .then(async () => {
      await connectSupaPostgres();
    })
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('⚠️ [Supa-Postgres] Plugin startup caught unexpected error safely:', msg);
    });

  nitroApp.hooks.hook('close', async () => {
    await closeSupaPostgres();
  });
});
