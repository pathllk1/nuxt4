export type DatabaseKey =
  | 'mongodb'
  | 'postgres'
  | 'supaPostgres'
  | 'redis'
  | 'couchbase'
  | 'firestore';

export interface DatabasePingCheck {
  ok: boolean;
  latencyMs?: number;
  skipped?: boolean;
  configured?: boolean;
  reason?: string;
  error?: string;
}

export interface PingDatabasesOptions {
  dryRun?: boolean;
  timeoutMs?: number;
}

export interface PingDatabasesDeps {
  env?: Record<string, string | undefined>;
  pingMongo: () => Promise<void>;
  pingPostgres: () => Promise<void>;
  pingSupaPostgres: () => Promise<void>;
  pingRedis: () => Promise<void>;
  pingCouchbase: (timeoutMs: number) => Promise<void>;
  pingFirestore: () => Promise<void>;
}

const DEFAULT_TIMEOUT_MS = 8000;

export async function withPingTimeout<T>(
  label: string,
  timeoutMs: number,
  task: () => Promise<T>
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} ping timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runSingleCheck(
  name: string,
  configured: boolean,
  unconfiguredReason: string,
  dryRun: boolean,
  timeoutMs: number,
  probe: () => Promise<void>
): Promise<DatabasePingCheck> {
  if (!configured) {
    return { ok: true, skipped: true, configured: false, reason: unconfiguredReason };
  }
  if (dryRun) {
    return { ok: true, skipped: true, configured: true, reason: 'Dry run (ping skipped)' };
  }

  const startedAt = Date.now();
  try {
    await withPingTimeout(name, timeoutMs, probe);
    return {
      ok: true,
      configured: true,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err: any) {
    return {
      ok: false,
      configured: true,
      latencyMs: Date.now() - startedAt,
      error: err?.message || `${name} ping failed`,
    };
  }
}

/**
 * Pure parallel orchestrator for daily multi-database keep-alive & health checks.
 */
export async function runPingDatabasesChecks(
  options: PingDatabasesOptions,
  deps: PingDatabasesDeps
) {
  const startedAt = Date.now();
  const dryRun = Boolean(options.dryRun);
  const timeoutMs = Math.min(Math.max(Number(options.timeoutMs) || DEFAULT_TIMEOUT_MS, 1000), 25000);
  const env = deps.env || process.env;

  const hasMongo = Boolean(env.MONGODB_URI?.trim());
  const hasPostgres = Boolean(env.POSTGRES_URL?.trim() || env.DATABASE_URL?.trim());
  const hasSupa = Boolean(env.SUPA_POSTGRESS?.trim());
  const hasRedis = Boolean(
    (env.UPSTASH_REDIS_REST_URL?.trim() || env.NUXT_PUBLIC_UPSTASH_REDIS_REST_URL?.trim()) &&
      (env.UPSTASH_REDIS_REST_TOKEN?.trim() || env.NUXT_PUBLIC_UPSTASH_REDIS_REST_READ_TOKEN?.trim())
  );
  const hasCouchbase = Boolean(
    env.COUCHBASE_URL?.trim() && env.COUCHBASE_USERNAME?.trim() && env.COUCHBASE_PASSWORD?.trim()
  );
  const hasFirestore = Boolean(
    env.FIREBASE_SERVICE_ACCOUNT_BASE64?.trim() || env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()
  );

  const [mongodb, postgres, supaPostgres, redis, couchbase, firestore] = await Promise.all([
    runSingleCheck('MongoDB', hasMongo, 'MONGODB_URI not configured', dryRun, timeoutMs, deps.pingMongo),
    runSingleCheck(
      'PostgreSQL',
      hasPostgres,
      'POSTGRES_URL / DATABASE_URL not configured',
      dryRun,
      timeoutMs,
      deps.pingPostgres
    ),
    runSingleCheck(
      'Supabase PostgreSQL',
      hasSupa,
      'SUPA_POSTGRESS not configured',
      dryRun,
      timeoutMs,
      deps.pingSupaPostgres
    ),
    runSingleCheck(
      'Upstash Redis',
      hasRedis,
      'Upstash Redis env vars not configured',
      dryRun,
      timeoutMs,
      deps.pingRedis
    ),
    runSingleCheck(
      'Couchbase',
      hasCouchbase,
      'Couchbase credentials not configured',
      dryRun,
      timeoutMs,
      () => deps.pingCouchbase(timeoutMs)
    ),
    runSingleCheck(
      'Firebase Firestore',
      hasFirestore,
      'Firebase service account not configured',
      dryRun,
      timeoutMs,
      deps.pingFirestore
    ),
  ]);

  const checks: Record<DatabaseKey, DatabasePingCheck> = {
    mongodb,
    postgres,
    supaPostgres,
    redis,
    couchbase,
    firestore,
  };

  const values = Object.values(checks);
  const failed = values.filter((c) => !c.ok).length;
  const skipped = values.filter((c) => c.skipped).length;
  const healthy = values.filter((c) => c.ok && !c.skipped).length;

  return {
    ok: failed === 0,
    dryRun,
    summary: {
      total: values.length,
      healthy,
      skipped,
      failed,
    },
    checks,
    durationMs: Date.now() - startedAt,
    checkedAt: new Date().toISOString(),
  };
}
