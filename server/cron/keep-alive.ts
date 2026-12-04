import mongoose from 'mongoose';
import { connectDB } from '../plugins/mongodb';
import { connectPostgres, getSql } from '../utils/pg.config';
import { useRedis } from '../utils/redis';
import { setCachedToolData } from '../utils/tools-helpers';

export interface KeepAliveOptions {
  checkPostgres?: boolean;
  warmForex?: boolean;
}

/**
 * Lightweight keep-alive & health probe for cron-job.org.
 * Pings MongoDB and Upstash Redis by default.
 * Postgres ping is opt-in (`?pg=1`) so Neon free-tier compute hours are not consumed unnecessarily.
 */
export async function runKeepAliveCron(options: KeepAliveOptions = {}) {
  const startedAt = Date.now();
  const checks: Record<string, { ok: boolean; latencyMs?: number; skipped?: boolean; error?: string }> = {};

  // 1. MongoDB ping
  const mongoStart = Date.now();
  try {
    const connected = await connectDB();
    if (connected && mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().ping();
      checks.mongodb = { ok: true, latencyMs: Date.now() - mongoStart };
    } else {
      checks.mongodb = { ok: false, latencyMs: Date.now() - mongoStart, error: 'Not connected' };
    }
  } catch (err: any) {
    checks.mongodb = { ok: false, latencyMs: Date.now() - mongoStart, error: err?.message || 'Ping failed' };
  }

  // 2. Upstash Redis ping
  const redisStart = Date.now();
  const redis = useRedis();
  if (!redis) {
    checks.redis = { ok: true, skipped: true };
  } else {
    try {
      await redis.ping();
      checks.redis = { ok: true, latencyMs: Date.now() - redisStart };
    } catch (err: any) {
      checks.redis = { ok: false, latencyMs: Date.now() - redisStart, error: err?.message || 'Ping failed' };
    }
  }

  // 3. Optional PostgreSQL ping (disabled by default to preserve serverless compute hours)
  if (options.checkPostgres) {
    const pgStart = Date.now();
    try {
      const sql = getSql() || await connectPostgres();
      if (sql) {
        await sql`SELECT 1`;
        checks.postgres = { ok: true, latencyMs: Date.now() - pgStart };
      } else {
        checks.postgres = { ok: false, latencyMs: Date.now() - pgStart, error: 'Not configured' };
      }
    } catch (err: any) {
      checks.postgres = { ok: false, latencyMs: Date.now() - pgStart, error: err?.message || 'Ping failed' };
    }
  } else {
    checks.postgres = { ok: true, skipped: true };
  }

  // 4. Optional forex rate cache warm-up (USD & INR)
  if (options.warmForex) {
    const forexStart = Date.now();
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD', {
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; BusinessProSuite/1.0)', Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const json = await res.json();
        if (json?.rates && typeof json.rates === 'object') {
          setCachedToolData('forex:USD', {
            rates: json.rates,
            source: 'open.er-api',
            timestamp: new Date().toISOString(),
          }, 60 * 60 * 1000);
          checks.forexWarm = { ok: true, latencyMs: Date.now() - forexStart };
        } else {
          checks.forexWarm = { ok: false, latencyMs: Date.now() - forexStart, error: 'Invalid payload' };
        }
      } else {
        checks.forexWarm = { ok: false, latencyMs: Date.now() - forexStart, error: `HTTP ${res.status}` };
      }
    } catch (err: any) {
      checks.forexWarm = { ok: false, latencyMs: Date.now() - forexStart, error: err?.message || 'Fetch failed' };
    }
  }

  const allOk = Object.values(checks).every((c) => c.ok);
  return {
    ok: allOk,
    checks,
    durationMs: Date.now() - startedAt,
    checkedAt: new Date().toISOString(),
  };
}
