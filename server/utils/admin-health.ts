import { getSql, connectPostgres } from '~~/server/utils/pg.config';
import { connectSupaPostgres, getSupaPgStatus } from '~~/server/utils/supa-pg.config';
import { useRedis } from '~~/server/utils/redis';
import { CouchbaseService } from '~~/server/utils/couchbase';
import { isB2Configured } from '~~/server/utils/documents-db';
import { getFirestoreDb } from '~~/server/utils/firebase';
import mongoose from 'mongoose';
import os from 'os';

async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function collectSystemHealthMetrics() {
  // 1. Primary PostgreSQL
  const pgProbe = async () => {
    const start = Date.now();
    let sql = getSql();
    if (!sql) {
      try { sql = await connectPostgres(); } catch { sql = null; }
    }
    if (!sql) {
      return {
        configured: Boolean(process.env.POSTGRES_URL || process.env.DATABASE_URL),
        status: 'disconnected',
        size: '0 B',
        tablesCount: 0,
        latencyMs: Date.now() - start,
        error: 'Connection not established',
      };
    }
    try {
      const [sizeRes] = await sql`SELECT pg_size_pretty(pg_database_size(current_database())) as size`;
      const [tblRes] = await sql`
        SELECT COUNT(*)::int as cnt FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      `;
      return {
        configured: true,
        status: 'connected',
        size: sizeRes?.size || '0 B',
        tablesCount: Number(tblRes?.cnt || 0),
        latencyMs: Date.now() - start,
        error: null,
      };
    } catch (err: any) {
      return {
        configured: true,
        status: 'error',
        size: '0 B',
        tablesCount: 0,
        latencyMs: Date.now() - start,
        error: err?.message || 'Query failed',
      };
    }
  };

  // 2. Supabase PostgreSQL
  const supaProbe = async () => {
    const start = Date.now();
    const pre = getSupaPgStatus();
    if (!pre.configured) {
      return { configured: false, status: 'unconfigured', latencyMs: 0, error: null };
    }
    const client = await connectSupaPostgres();
    const post = getSupaPgStatus();
    return {
      configured: true,
      status: client && post.ready ? 'connected' : 'error',
      latencyMs: Date.now() - start,
      error: post.lastError,
    };
  };

  // 3. MongoDB
  const mongoProbe = async () => {
    const start = Date.now();
    const state = mongoose.connection.readyState;
    const status =
      state === 1 ? 'connected' : state === 2 ? 'connecting' : state === 3 ? 'disconnecting' : 'disconnected';
    let size = '0 B';
    let collectionsCount = 0;
    if (state === 1 && mongoose.connection.db) {
      try {
        const stats = await mongoose.connection.db.stats();
        size = `${(stats.dataSize / (1024 * 1024)).toFixed(2)} MB`;
        collectionsCount = stats.collections;
      } catch {
        // ignore stats failure
      }
    }
    return {
      configured: Boolean(process.env.MONGODB_URI),
      status,
      size,
      collectionsCount,
      latencyMs: Date.now() - start,
    };
  };

  // 4. Upstash Redis
  const redisProbe = async () => {
    const start = Date.now();
    const redis = useRedis();
    if (!redis) {
      return { configured: false, status: 'fallback_memory', latencyMs: 0, error: null };
    }
    try {
      await redis.ping();
      return { configured: true, status: 'connected', latencyMs: Date.now() - start, error: null };
    } catch (err: any) {
      return { configured: true, status: 'error', latencyMs: Date.now() - start, error: err?.message || 'Ping failed' };
    }
  };

  // 5. Couchbase Capella
  const couchbaseProbe = async () => {
    const configured = Boolean(process.env.COUCHBASE_URL && process.env.COUCHBASE_USERNAME);
    if (!configured) {
      return { configured: false, status: 'unconfigured', latencyMs: 0, message: 'Not configured' };
    }
    const res = await CouchbaseService.ping(5000);
    return {
      configured: true,
      status: res.ok ? 'connected' : 'error',
      latencyMs: res.elapsedMs,
      message: res.message,
    };
  };

  // 6. Backblaze B2
  const b2Probe = async () => {
    const configured = isB2Configured();
    if (!configured) {
      return { configured: false, status: 'unconfigured', latencyMs: 0, error: null };
    }
    const start = Date.now();
    try {
      const keyId = String(process.env.B2_APPLICATION_KEY_ID || '').trim();
      const appKey = String(process.env.B2_APPLICATION_KEY || '').trim();
      const basicAuth = Buffer.from(`${keyId}:${appKey}`).toString('base64');
      const resp = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
        headers: { Authorization: `Basic ${basicAuth}` },
      });
      return {
        configured: true,
        status: resp.ok ? 'connected' : 'error',
        latencyMs: Date.now() - start,
        error: resp.ok ? null : `HTTP ${resp.status}`,
      };
    } catch (err: any) {
      return { configured: true, status: 'error', latencyMs: Date.now() - start, error: err?.message || 'Reachability error' };
    }
  };

  // 7. Firebase Firestore (Live RPC probe)
  const firebaseProbe = async () => {
    const configured = Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64 || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!configured) {
      return { configured: false, status: 'unconfigured', collectionsCount: 0, latencyMs: 0, error: null };
    }
    const start = Date.now();
    try {
      const db = getFirestoreDb();
      const collections = await db.listCollections();
      return {
        configured: true,
        status: 'connected',
        collectionsCount: collections.length,
        latencyMs: Date.now() - start,
        error: null,
      };
    } catch (err: any) {
      return {
        configured: true,
        status: 'error',
        collectionsCount: 0,
        latencyMs: Date.now() - start,
        error: err?.message || 'Firestore RPC failed',
      };
    }
  };

  const [postgres, supaPostgres, mongodb, redis, couchbase, backblazeB2, firebase] = await Promise.all([
    withTimeout(pgProbe(), 6000, { configured: true, status: 'timeout', size: '0 B', tablesCount: 0, latencyMs: 6000, error: 'Timed out' }),
    withTimeout(supaProbe(), 6000, { configured: true, status: 'timeout', latencyMs: 6000, error: 'Timed out' }),
    withTimeout(mongoProbe(), 6000, { configured: true, status: 'timeout', size: '0 B', collectionsCount: 0, latencyMs: 6000 }),
    withTimeout(redisProbe(), 4000, { configured: true, status: 'timeout', latencyMs: 4000, error: 'Timed out' }),
    withTimeout(couchbaseProbe(), 6000, { configured: true, status: 'timeout', latencyMs: 6000, message: 'Timed out' }),
    withTimeout(b2Probe(), 5000, { configured: true, status: 'timeout', latencyMs: 5000, error: 'Timed out' }),
    withTimeout(firebaseProbe(), 5000, { configured: true, status: 'timeout', collectionsCount: 0, latencyMs: 5000, error: 'Timed out' }),
  ]);

  const coreHealthy = mongodb.status === 'connected' && postgres.status === 'connected';
  const configuredServices = [supaPostgres, redis, couchbase, backblazeB2, firebase].filter((s) => s.configured);
  const anySecondaryDown = configuredServices.some((s) => s.status !== 'connected');

  const systemStatus: 'Healthy' | 'Degraded' | 'Outage' = !coreHealthy
    ? 'Outage'
    : anySecondaryDown
      ? 'Degraded'
      : 'Healthy';

  const memoryUsage = process.memoryUsage();
  const systemMemory = {
    total: os.totalmem(),
    free: os.freemem(),
    used: os.totalmem() - os.freemem(),
  };

  return {
    systemStatus,
    metrics: {
      uptime: process.uptime(),
      nodeVersion: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuCores: os.cpus().length,
      cpuModel: os.cpus()[0]?.model || 'Unknown',
      memory: {
        process: {
          rss: memoryUsage.rss,
          heapTotal: memoryUsage.heapTotal,
          heapUsed: memoryUsage.heapUsed,
          external: memoryUsage.external,
        },
        system: systemMemory,
      },
      databases: {
        postgres,
        supaPostgres,
        mongodb,
        redis,
        couchbase,
        backblazeB2,
        firebase,
      },
      integrations: {
        telegramBotConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_BOT_USERNAME),
        gstApiConfigured: Boolean(process.env.GST_ACCELERATOR_API_KEY),
        cronSecretConfigured: Boolean(process.env.CRON_SECRET),
      },
    },
  };
}
