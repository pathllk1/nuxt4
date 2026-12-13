import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  runPingDatabasesChecks,
  type PingDatabasesDeps,
} from '../../server/cron/ping-databases-pure.ts';

const fullEnv = {
  MONGODB_URI: 'mongodb://localhost:27017/test',
  POSTGRES_URL: 'postgres://user:pass@localhost:5432/test',
  SUPA_POSTGRESS: 'postgres://user:pass@localhost:5432/supa',
  UPSTASH_REDIS_REST_URL: 'https://redis.example.com',
  UPSTASH_REDIS_REST_TOKEN: 'secret-token',
  COUCHBASE_URL: 'couchbases://cb.example.com',
  COUCHBASE_USERNAME: 'cbuser',
  COUCHBASE_PASSWORD: 'cbpassword',
  FIREBASE_SERVICE_ACCOUNT_BASE64: 'e30=',
};

const okDeps = (overrides: Partial<PingDatabasesDeps> = {}): PingDatabasesDeps => ({
  env: fullEnv,
  pingMongo: async () => {},
  pingPostgres: async () => {},
  pingSupaPostgres: async () => {},
  pingRedis: async () => {},
  pingCouchbase: async () => {},
  pingFirestore: async () => {},
  ...overrides,
});

describe('Daily Database Ping Cron Runner', () => {
  it('skips unconfigured databases gracefully without failing', async () => {
    const res = await runPingDatabasesChecks({}, okDeps({ env: {} }));
    assert.equal(res.ok, true);
    assert.equal(res.summary.total, 6);
    assert.equal(res.summary.skipped, 6);
    assert.equal(res.summary.healthy, 0);
    assert.equal(res.summary.failed, 0);
  });

  it('reports configured databases in dryRun mode without executing live pings', async () => {
    let called = false;
    const res = await runPingDatabasesChecks(
      { dryRun: true },
      okDeps({
        pingMongo: async () => { called = true; },
        pingPostgres: async () => { called = true; },
        pingSupaPostgres: async () => { called = true; },
        pingRedis: async () => { called = true; },
        pingCouchbase: async () => { called = true; },
        pingFirestore: async () => { called = true; },
      })
    );

    assert.equal(called, false);
    assert.equal(res.ok, true);
    assert.equal(res.dryRun, true);
    assert.equal(res.summary.skipped, 6);
    assert.equal(res.checks.mongodb.configured, true);
    assert.equal(res.checks.supaPostgres.configured, true);
  });

  it('pings all 6 configured databases successfully in parallel', async () => {
    const res = await runPingDatabasesChecks({}, okDeps());

    assert.equal(res.ok, true);
    assert.equal(res.summary.total, 6);
    assert.equal(res.summary.healthy, 6);
    assert.equal(res.summary.skipped, 0);
    assert.equal(res.summary.failed, 0);
  });

  it('isolates failures and reports non-ok when one or more databases fail', async () => {
    const res = await runPingDatabasesChecks(
      { timeoutMs: 1000 },
      okDeps({
        pingSupaPostgres: async () => {
          throw new Error('Supabase paused');
        },
        pingCouchbase: async () => {
          throw new Error('HTTP 503');
        },
      })
    );

    assert.equal(res.ok, false);
    assert.equal(res.summary.healthy, 4);
    assert.equal(res.summary.failed, 2);
    assert.equal(res.checks.mongodb.ok, true);
    assert.equal(res.checks.supaPostgres.ok, false);
    assert.match(res.checks.supaPostgres.error || '', /Supabase paused/);
    assert.equal(res.checks.couchbase.ok, false);
    assert.match(res.checks.couchbase.error || '', /HTTP 503/);
  });

  it('times out a hung database probe cleanly within timeoutMs', async () => {
    const res = await runPingDatabasesChecks(
      { timeoutMs: 1000 },
      okDeps({
        env: { MONGODB_URI: 'mongodb://localhost:27017/test' },
        pingMongo: () => new Promise(() => {}),
      })
    );

    assert.equal(res.ok, false);
    assert.equal(res.checks.mongodb.ok, false);
    assert.match(res.checks.mongodb.error || '', /timed out after 1000ms/);
    assert.equal(res.checks.postgres.skipped, true);
  });
});
