import postgres from 'postgres';

export interface SupaPgStatus {
  configured: boolean;
  ready: boolean;
  lastError: string | null;
}

let supaSql: postgres.Sql<any> | null = null;
let supaPgReady = false;
let lastSupaError: string | null = null;
let connectPromise: Promise<postgres.Sql<any> | null> | null = null;

/**
 * Redacts credentials if an error message happens to echo a connection URI.
 */
function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  return raw.replace(/postgres(?:ql)?:\/\/[^\s]+/gi, '[REDACTED_POSTGRES_URI]');
}

function resolveSslOption(connectionString: string): false | { rejectUnauthorized: false } {
  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');
  return isLocal ? false : { rejectUnauthorized: false };
}

/**
 * Validates basic Postgres URI syntax without throwing, preventing driver-level
 * crashes on malformed environment values.
 */
function isValidPostgresUri(connectionString: string): boolean {
  try {
    const parsed = new URL(connectionString);
    return parsed.protocol === 'postgres:' || parsed.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

async function safelyCloseClient(client: postgres.Sql<any> | null): Promise<void> {
  if (!client) return;
  try {
    await client.end({ timeout: 2 });
  } catch {
    // Ignore close errors during cleanup/reconnect
  }
}

/**
 * Connects to the independent Supabase PostgreSQL instance via `SUPA_POSTGRESS`.
 * Guaranteed crash-proof: catches all configuration, network, TLS, and auth errors,
 * cleans up failed pools, and returns `null` instead of throwing.
 */
export const connectSupaPostgres = async (): Promise<postgres.Sql<any> | null> => {
  if (supaSql && supaPgReady) {
    try {
      await supaSql`SELECT 1`;
      lastSupaError = null;
      return supaSql;
    } catch (testErr) {
      const msg = sanitizeErrorMessage(testErr);
      console.warn('⚠️ [Supa-Postgres] Existing connection stale/dropped, reconnecting:', msg);
      await safelyCloseClient(supaSql);
      supaSql = null;
      supaPgReady = false;
      lastSupaError = msg;
    }
  }

  const rawConn = process.env.SUPA_POSTGRESS?.trim();
  if (!rawConn) {
    lastSupaError = 'SUPA_POSTGRESS is not set';
    console.warn('⚠️ [Supa-Postgres] Connection skipped: SUPA_POSTGRESS is not configured');
    return null;
  }

  if (!isValidPostgresUri(rawConn)) {
    lastSupaError = 'SUPA_POSTGRESS is not a valid postgres:// or postgresql:// URI';
    console.error('⚠️ [Supa-Postgres] Connection skipped: Invalid SUPA_POSTGRESS URI format');
    return null;
  }

  if (connectPromise) {
    return connectPromise;
  }

  const currentAttempt = (async (): Promise<postgres.Sql<any> | null> => {
    let candidate: postgres.Sql<any> | null = null;
    const isServerless = !!process.env.VERCEL;

    try {
      candidate = postgres(rawConn, {
        ssl: resolveSslOption(rawConn),
        connect_timeout: 10,
        idle_timeout: 20,
        max_lifetime: 60 * 15,
        max: isServerless ? 2 : 5,
        prepare: false, // Required for Supabase PgBouncer transaction pooler
        onnotice: () => {},
      });

      await candidate`SELECT 1`;

      supaSql = candidate;
      supaPgReady = true;
      lastSupaError = null;
      console.log('✅ [Supa-Postgres] Independent Supabase PostgreSQL connected');
      return supaSql;
    } catch (err) {
      const msg = sanitizeErrorMessage(err);
      lastSupaError = msg;
      supaPgReady = false;
      supaSql = null;
      console.error('⚠️ [Supa-Postgres] Connection failed safely (server unaffected):', msg);
      await safelyCloseClient(candidate);
      return null;
    }
  })().finally(() => {
    if (connectPromise === currentAttempt) {
      connectPromise = null;
    }
  });

  connectPromise = currentAttempt;
  return currentAttempt;
};

export const getSupaSql = (): postgres.Sql<any> | null => (supaPgReady ? supaSql : null);

export const isSupaPgReady = (): boolean => supaPgReady;

export const getSupaPgStatus = (): SupaPgStatus => ({
  configured: Boolean(process.env.SUPA_POSTGRESS?.trim()),
  ready: supaPgReady,
  lastError: lastSupaError,
});

export const closeSupaPostgres = async (): Promise<void> => {
  const client = supaSql;
  supaSql = null;
  supaPgReady = false;
  await safelyCloseClient(client);
};
